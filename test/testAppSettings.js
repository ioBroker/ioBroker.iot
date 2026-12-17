const assert = require('node:assert');
const { APP_SETTINGS, confirmAppSetting, confirmAppSettings } = require('../build/lib/appSettings');

/** An adapter that keeps its states in memory and records what it confirms and subscribes */
function fakeAdapter(states = {}) {
    const adapter = {
        namespace: 'iot.0',
        states,
        written: [],
        subscribed: [],
        getStateAsync: async id => adapter.states[id] || null,
        setStateAsync: async (id, val, ack) => {
            adapter.written.push([id, val, ack]);
            adapter.states[id] = { val, ack, ts: Date.now() };
        },
        subscribeStatesAsync: async pattern => {
            adapter.subscribed.push(pattern);
        },
    };
    return adapter;
}

describe('Settings of the messages to the app', () => {
    it('confirms a new title, expiry and priority, with their value', async () => {
        const adapter = fakeAdapter();
        assert.strictEqual(await confirmAppSetting(adapter, 'iot.0.app.title', { val: 'Alarm', ack: false }), true);
        assert.strictEqual(await confirmAppSetting(adapter, 'iot.0.app.expire', { val: 600, ack: false }), true);
        assert.strictEqual(await confirmAppSetting(adapter, 'iot.0.app.priority', { val: 'high', ack: false }), true);
        assert.deepStrictEqual(adapter.written, [
            ['iot.0.app.title', 'Alarm', true],
            ['iot.0.app.expire', 600, true],
            ['iot.0.app.priority', 'high', true],
        ]);
    });

    it('leaves alone what is confirmed, deleted, the message itself and the states of other instances', async () => {
        const adapter = fakeAdapter();
        // its own confirmation comes back as a change too
        assert.strictEqual(await confirmAppSetting(adapter, 'iot.0.app.title', { val: 'Alarm', ack: true }), false);
        assert.strictEqual(await confirmAppSetting(adapter, 'iot.0.app.title', null), false);
        // the message is confirmed only when the app got it
        assert.strictEqual(await confirmAppSetting(adapter, 'iot.0.app.message', { val: 'Hello', ack: false }), false);
        assert.strictEqual(await confirmAppSetting(adapter, 'iot.1.app.title', { val: 'Alarm', ack: false }), false);
        assert.strictEqual(await confirmAppSetting(adapter, 'iot.0.app.title.x', { val: 'Alarm', ack: false }), false);
        assert.deepStrictEqual(adapter.written, []);
    });

    it('at the start, subscribes the settings and confirms those written while the adapter did not run', async () => {
        const adapter = fakeAdapter({
            'iot.0.app.title': { val: 'Boat', ack: false },
            'iot.0.app.priority': { val: 'normal', ack: true },
            'iot.0.app.message': { val: 'Not delivered', ack: false },
        });
        await confirmAppSettings(adapter);
        assert.deepStrictEqual(adapter.subscribed, APP_SETTINGS);
        assert.deepStrictEqual(adapter.written, [['iot.0.app.title', 'Boat', true]]);
        assert.strictEqual(adapter.states['iot.0.app.message'].ack, false);
    });
});
