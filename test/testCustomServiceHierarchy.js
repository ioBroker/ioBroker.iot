const assert = require('node:assert/strict');
const { ensureCustomServiceParents } = require('../build/lib/customServiceHierarchy');

function fakeAdapter(objects = {}, states = {}) {
    const adapter = {
        objects,
        states,
        created: [],
        warnings: [],
        FORBIDDEN_CHARS: /[\][*,;"'`<>?]/g,
        log: { warn: text => adapter.warnings.push(text) },
        getObjectAsync: async id => objects[id] || null,
        getStateAsync: async id => states[id] || null,
        setObjectNotExistsAsync: async (id, object) => {
            assert.ok(!objects[id], `Attempt to replace ${id}`);
            adapter.created.push(id);
            objects[id] = object;
        },
    };
    return adapter;
}

const service = 'example.group.event';
const id = 'services.custom_example';
const leaf = { type: 'state', common: { name: 'Existing service', type: 'mixed' }, native: { test: true } };

describe('Custom service object hierarchy', () => {
    it('creates missing ancestors in order before a new leaf is created', async () => {
        const adapter = fakeAdapter();
        await ensureCustomServiceParents(adapter, service, [service]);
        assert.deepEqual(adapter.created, [id, `${id}.group`]);
        assert.equal(adapter.objects[id].type, 'folder');
        assert.equal(adapter.objects[`${id}.group`].type, 'folder');
        assert.ok(!adapter.objects[`${id}.group.event`], 'Leaf creation is left to the existing adapter code');
    });

    it('repairs a missing upper parent without modifying an existing lower folder, leaf, or value', async () => {
        const group = { type: 'folder', common: { name: 'Custom group' }, native: { test: true }, acl: { object: 1604 } };
        const value = { val: 'previous value', ack: true };
        const adapter = fakeAdapter({ [`${id}.group`]: group, [`${id}.group.event`]: leaf }, { [`${id}.group.event`]: value });
        await ensureCustomServiceParents(adapter, service, [service]);
        await ensureCustomServiceParents(adapter, service, [service]);
        assert.deepEqual(adapter.created, [id]);
        assert.strictEqual(adapter.objects[`${id}.group`], group);
        assert.strictEqual(adapter.objects[`${id}.group.event`], leaf);
        assert.strictEqual(adapter.states[`${id}.group.event`], value);
    });

    it('keeps existing channel and device parents untouched', async () => {
        const adapter = fakeAdapter({ [id]: { type: 'device' }, [`${id}.group`]: { type: 'channel' } });
        await ensureCustomServiceParents(adapter, service, [service]);
        assert.deepEqual(adapter.created, []);
    });

    it('does not add folders for wildcard, ordinary, invalid or unlisted names', async () => {
        const adapter = fakeAdapter();
        for (const [name, allowed] of [
            [service, ['*']],
            [service, [service, '*']],
            ['example', ['example']],
            ['example..event', ['example..event']],
            ['example.bad,segment', ['example.bad,segment']],
            [service, ['another.service']],
        ]) {
            await ensureCustomServiceParents(adapter, name, allowed);
        }
        assert.deepEqual(adapter.created, []);
    });

    it('does not add folders when any ancestor is explicitly allowed as its own service', async () => {
        const adapter = fakeAdapter();
        await ensureCustomServiceParents(adapter, service, ['example', service]);
        await ensureCustomServiceParents(adapter, service, [service, 'example.group']);
        await ensureCustomServiceParents(adapter, 'example.group', [service, 'example.group']);
        assert.deepEqual(adapter.created, []);
    });

    it('does not overwrite a legacy state or partially repair a path with a conflicting ancestor', async () => {
        const adapter = fakeAdapter({ [`${id}.group`]: leaf });
        await ensureCustomServiceParents(adapter, service, [service]);
        assert.deepEqual(adapter.created, []);
        assert.strictEqual(adapter.objects[`${id}.group`], leaf);
    });

    it('does not overwrite a parent with an orphaned state value or a leaf that is a folder', async () => {
        const parentValue = { val: 'legacy', ack: true };
        const adapter = fakeAdapter({}, { [id]: parentValue });
        await ensureCustomServiceParents(adapter, service, [service]);
        assert.deepEqual(adapter.created, []);
        assert.strictEqual(adapter.states[id], parentValue);
        const adapter2 = fakeAdapter({ [`${id}.group.event`]: { type: 'folder' } });
        await ensureCustomServiceParents(adapter2, service, [service]);
        assert.deepEqual(adapter2.created, []);
    });

    it('does not interrupt delivery or startup if the database read fails', async () => {
        const adapter = fakeAdapter();
        adapter.getObjectAsync = async () => { throw new Error('test database error'); };
        await ensureCustomServiceParents(adapter, service, [service]);
        assert.deepEqual(adapter.created, []);
        assert.match(adapter.warnings[0], /test database error/);
    });
});

// Exercise the compiled adapter methods with a small local adapter-core double, without credentials or network.
const { EventEmitter } = require('node:events');
class FakeAdapter extends EventEmitter {
    constructor() {
        super();
        Object.assign(this, fakeAdapter());
        this.namespace = 'iot.0';
        this.config = { allowedServices: [service] };
        this.log.debug = () => {};
        this.log.error = text => this.warnings.push(text);
        this.getObjectViewAsync = async () => ({
            rows: Object.entries(this.objects).filter(([, object]) => object.type === 'state').map(([id]) => ({ id: `${this.namespace}.${id}` })),
        });
        this.setStateAsync = async (id, val, ack) => { this.states[id] = { val, ack }; };
        this.delStateAsync = async id => { delete this.states[id.replace(`${this.namespace}.`, '')]; };
    }
}

function loadAdapterFactory() {
    const path = require.resolve('@iobroker/adapter-core');
    const previous = require.cache[path];
    require.cache[path] = { id: path, filename: path, loaded: true, exports: { Adapter: FakeAdapter } };
    try {
        return require('../build/main.js');
    } finally {
        if (previous) {
            require.cache[path] = previous;
        } else {
            delete require.cache[path];
        }
    }
}

describe('Custom service adapter entry points', () => {
    let createAdapter;
    before(() => { createAdapter = loadAdapterFactory(); });

    it('synchronizes and repairs a whitelisted service with its existing value untouched', async () => {
        const adapter = createAdapter();
        const group = { type: 'folder', common: { name: 'Existing group' }, native: {} };
        adapter.objects[`${id}.group`] = group;
        adapter.objects[`${id}.group.event`] = leaf;
        const existingValue = { val: 'previous value', ack: true };
        adapter.states[`${id}.group.event`] = existingValue;
        await adapter.syncServiceStates();
        assert.deepEqual(adapter.created, [id]);
        assert.strictEqual(adapter.objects[`${id}.group`], group);
        assert.strictEqual(adapter.states[`${id}.group.event`], existingValue);
    });

    it('creates a new whitelisted leaf only after its parents, then delivers to its original ID', async () => {
        const adapter = createAdapter();
        await adapter.syncServiceStates();
        assert.deepEqual(adapter.created, [id, `${id}.group`, `${id}.group.event`]);
        assert.equal(adapter.objects[`${id}.group.event`].type, 'state');
        const response = await adapter.processMessage(`custom_${service}`, 'payload');
        assert.deepEqual(response, { result: 'Ok' });
        assert.deepEqual(adapter.states[`${id}.group.event`], { val: 'payload', ack: true });
    });

    it('creates ancestors on the first request before creating and writing the service state', async () => {
        const adapter = createAdapter();
        const response = await adapter.processMessage(`custom_${service}`, 'payload');
        assert.deepEqual(response, { result: 'Ok' });
        assert.deepEqual(adapter.created, [id, `${id}.group`, `${id}.group.event`]);
        assert.equal(adapter.objects[`${id}.group.event`].type, 'state');
        assert.deepEqual(adapter.states[`${id}.group.event`], { val: 'payload', ack: true });
    });

    it('does not perform parent repair on ordinary messages to an existing state', async () => {
        const adapter = createAdapter();
        adapter.objects[`${id}.group.event`] = leaf;
        const reads = [];
        const getObject = adapter.getObjectAsync;
        adapter.getObjectAsync = async id => { reads.push(id); return getObject(id); };
        const response = await adapter.processMessage(`custom_${service}`, 'payload');
        assert.deepEqual(response, { result: 'Ok' });
        assert.deepEqual(reads, [`${id}.group.event`]);
        assert.deepEqual(adapter.created, []);
        assert.deepEqual(adapter.states[`${id}.group.event`], { val: 'payload', ack: true });
    });

    it('does not interfere with a legacy direct service that overlaps a nested name', async () => {
        const adapter = createAdapter();
        adapter.config.allowedServices = ['example', service];
        await adapter.syncServiceStates();
        assert.deepEqual(adapter.created, [id, `${id}.group.event`]);
        assert.equal(adapter.objects[id].type, 'state');
        assert.deepEqual(await adapter.processMessage('custom_example', 'payload'), { result: 'Ok' });
        assert.deepEqual(adapter.states[id], { val: 'payload', ack: true });
    });

    it('leaves wildcard service creation unchanged', async () => {
        const adapter = createAdapter();
        adapter.config.allowedServices = ['*'];
        await adapter.processMessage(`custom_${service}`, 'payload');
        assert.deepEqual(adapter.created, [`${id}.group.event`]);
        assert.deepEqual(adapter.states[`${id}.group.event`], { val: 'payload', ack: true });
    });

    it('rejects a conflicting direct service instead of writing a state value to a folder', async () => {
        const adapter = createAdapter();
        await adapter.syncServiceStates();
        adapter.config.allowedServices = ['example'];
        const response = await adapter.processMessage('custom_example', 'payload');
        assert.match(response.error, /conflicts with an existing folder/);
        assert.equal(adapter.objects[id].type, 'folder');
        assert.equal(adapter.states[id], undefined);
    });

    it('does not write a value if another object appears while creating a new service state', async () => {
        const adapter = createAdapter();
        adapter.config.allowedServices = ['example'];
        adapter.setObjectNotExistsAsync = async id => { adapter.objects[id] = { type: 'folder' }; };
        const response = await adapter.processMessage('custom_example', 'payload');
        assert.match(response.error, /has no state object/);
        assert.equal(adapter.states[id], undefined);
    });
});
