const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const { join } = require('node:path');
const { createIotDevice, detachIotDevice, guardErrors } = require('../build/lib/createIotDevice');

describe('createIotDevice', () => {
    let originalExistsSync;
    let calls;

    beforeEach(() => {
        originalExistsSync = fs.existsSync;
        calls = [];
        fs.existsSync = path => {
            calls.push(path);
            return originalExistsSync(path);
        };
    });

    afterEach(() => {
        fs.existsSync = originalExistsSync;
    });

    function create(options) {
        try {
            const device = createIotDevice({
                clientId: `test-${Date.now()}`,
                host: '127.0.0.1',
                port: 1,
                debug: false,
                ...options,
            });
            device.on('error', () => {});
            device.end(true);
        } catch (error) {
            // The dummy certificates are rejected when the TLS stream is created. That happens after the
            // certificate options were checked with fs.existsSync, which is what these tests are about.
            assert.match(String(error), /PEM|key|certificate/i);
        }
    }

    it('does not pass undefined paths to fs.existsSync when certificates are Buffers (DEP0187)', () => {
        create({
            privateKey: Buffer.from('key'),
            clientCert: Buffer.from('cert'),
            caCert: Buffer.from('ca'),
        });
        assert.deepStrictEqual(calls, []);
    });

    it('still checks real paths', () => {
        const caPath = join(__dirname, '..', 'keys', 'root-CA.crt');
        create({
            privateKey: Buffer.from('key'),
            clientCert: Buffer.from('cert'),
            caPath,
        });
        assert.deepStrictEqual(calls, [caPath]);
    });

    it('restores fs.existsSync', () => {
        const spy = fs.existsSync;
        create({
            privateKey: Buffer.from('key'),
            clientCert: Buffer.from('cert'),
            caCert: Buffer.from('ca'),
        });
        assert.strictEqual(fs.existsSync, spy);
    });
});

describe('detachIotDevice', () => {
    it('keeps a passive error listener after closing and detaches the adapter callbacks', () => {
        const retired = new EventEmitter();
        const onError = () => assert.fail('the discarded client called the adapter');
        retired.on('error', onError);
        retired.on('close', () => assert.fail('the discarded client reported a disconnect'));

        detachIotDevice(retired);

        assert.strictEqual(retired.emit('close'), false);
        const listeners = retired.listeners('error');
        assert.strictEqual(listeners.length, 1);
        assert.notStrictEqual(listeners[0], onError);
        // A once-listener would protect only the first late notification.
        assert.strictEqual(retired.rawListeners('error')[0], listeners[0]);
    });

    it('does not throw DNS errors of a discarded client (#1325)', () => {
        const retired = new EventEmitter();
        retired.on('error', () => assert.fail('the discarded client called the adapter'));

        detachIotDevice(retired);
        assert.doesNotThrow(() => retired.emit('error', new Error('getaddrinfo EAI_AGAIN')));

        // detaching twice (e.g. timeout and end callback) keeps exactly one passive listener
        detachIotDevice(retired);
        assert.strictEqual(retired.listenerCount('error'), 1);
        assert.doesNotThrow(() => retired.emit('error', new Error('getaddrinfo EAI_AGAIN')));
    });

    it('does not throw DNS errors while a new client is reconnecting (#1325)', () => {
        const retired = new EventEmitter();
        const reconnecting = new EventEmitter();
        const internal = new EventEmitter();
        reconnecting.device = internal;
        internal.stream = new EventEmitter();

        detachIotDevice(retired);
        // the new client and its internal MQTT client get errors before the adapter has attached its handler
        guardErrors(reconnecting);
        assert.doesNotThrow(() => retired.emit('error', new Error('getaddrinfo EAI_AGAIN')));
        assert.doesNotThrow(() => reconnecting.emit('error', new Error('getaddrinfo EAI_AGAIN')));
        assert.doesNotThrow(() => internal.emit('error', new Error('getaddrinfo EAI_AGAIN')));
        assert.doesNotThrow(() => internal.stream.emit('error', new Error('getaddrinfo EAI_AGAIN')));
    });
});
