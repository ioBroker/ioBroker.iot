const assert = require('node:assert');
const { readdirSync, readFileSync } = require('node:fs');
const AdapterProvider = require('../build/lib/AlexaSmartHomeV3/Helpers/AdapterProvider').default;
const DeviceManager = require('../build/lib/AlexaSmartHomeV3/DeviceManager').default;
const {
    alexaDevices,
    alisaDevices,
    collectStateUsages,
    googleDevices,
    readStateUsagesRequest,
    serviceDevices,
    text2commandInstance,
} = require('../build/lib/stateUsages');

const LINK = '#tab-instances/config/system.adapter.iot.0';

/** A state of a control as the type detection finds it */
function state(name, id, smartName) {
    return { name, id, smartName, common: {} };
}

/** A device of Alexa, built by the device manager from the detected controls */
function alexaDevice(friendlyName, ...detectedControls) {
    const manager = new DeviceManager();
    manager.toDevice({
        detectedControls,
        friendlyName,
        autoDetected: true,
        possibleTypes: [],
        typeWasDetected: true,
    });
    return manager.endpoints[0];
}

/** The usages of the devices of one assistant, by ID */
function usagesById(name, devices, ids) {
    const result = {};
    for (const usage of collectStateUsages([{ name, devices }], ids, LINK)) {
        result[usage.id] = usage;
    }
    return result;
}

describe('stateUsages', () => {
    before(() => {
        const nop = () => {};
        AdapterProvider.init({
            config: { functionFirst: false, concatWord: '' },
            log: { silly: nop, debug: nop, info: nop, warn: nop, error: nop },
            namespace: 'iot.0',
        });
    });

    it('reads only the IDs and the language of the request', () => {
        assert.deepStrictEqual(readStateUsagesRequest({ ids: ['a.0.b', 5, '', null], lang: 'de', other: 1 }), {
            ids: ['a.0.b'],
            lang: 'de',
        });
        assert.deepStrictEqual(readStateUsagesRequest(undefined), {});
        assert.deepStrictEqual(readStateUsagesRequest('text'), {});
    });

    describe('Alexa', () => {
        const dimmer = () =>
            alexaDevice('Wohnzimmer Licht', {
                type: 'dimmer',
                states: [
                    state('SET', 'hm-rpc.0.dim.1.LEVEL', { de: 'Licht' }),
                    state('ON_SET', 'hm-rpc.0.dim.1.ON'),
                    state('UNREACH', 'hm-rpc.0.dim.0.UNREACH'),
                ],
                object: { id: 'hm-rpc.0.dim.1' },
            });

        it('reads the getters, writes the setters and marks the detected states', () => {
            const usages = usagesById('Alexa', alexaDevices([dimmer()], false));
            assert.deepStrictEqual(Object.keys(usages).sort(), [
                'hm-rpc.0.dim.0.UNREACH',
                'hm-rpc.0.dim.1.LEVEL',
                'hm-rpc.0.dim.1.ON',
            ]);
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.LEVEL'], {
                id: 'hm-rpc.0.dim.1.LEVEL',
                access: ['read', 'write'],
                where: ['Alexa', 'Wohnzimmer Licht'],
                link: LINK,
                objectId: 'hm-rpc.0.dim.1',
            });
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.ON'].access, ['read', 'write']);
            assert.strictEqual(usages['hm-rpc.0.dim.1.ON'].runtime, true);
            // the reachability is only read
            assert.deepStrictEqual(usages['hm-rpc.0.dim.0.UNREACH'].access, ['read']);
            assert.strictEqual(usages['hm-rpc.0.dim.0.UNREACH'].runtime, true);
        });

        it('adds the trigger only while the changes are reported to Alexa', () => {
            const usages = usagesById('Alexa', alexaDevices([dimmer()], true));
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.LEVEL'].access, ['read', 'write', 'trigger']);
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.ON'].access, ['read', 'write', 'trigger']);
            assert.deepStrictEqual(usages['hm-rpc.0.dim.0.UNREACH'].access, ['read', 'trigger']);
        });

        it('never writes the states of a sensor', () => {
            const device = alexaDevice('Bad Temperatur', {
                type: 'temperature',
                states: [state('ACTUAL', 'hm-rpc.0.temp.1.TEMPERATURE'), state('SECOND', 'hm-rpc.0.temp.1.HUMIDITY')],
                object: { id: 'hm-rpc.0.temp.1' },
            });
            const usages = usagesById('Alexa', alexaDevices([device], false));
            assert.deepStrictEqual(usages['hm-rpc.0.temp.1.TEMPERATURE'].access, ['read']);
            assert.deepStrictEqual(usages['hm-rpc.0.temp.1.HUMIDITY'].access, ['read']);
        });

        it('activates a scene by writing it', () => {
            const device = alexaDevice('Abend', {
                type: 'button',
                states: [state('SET', 'scene.0.Evening', { en: 'Abend' })],
                object: { id: 'scene.0.Evening' },
            });
            const usages = usagesById('Alexa', alexaDevices([device], true));
            assert.deepStrictEqual(usages, {
                'scene.0.Evening': {
                    id: 'scene.0.Evening',
                    access: ['write'],
                    where: ['Alexa', 'Abend'],
                    link: LINK,
                    objectId: 'scene.0.Evening',
                },
            });
        });

        it('reports the separate color states of a lamp', () => {
            const rgb = alexaDevice('Küche Licht', {
                type: 'rgb',
                states: [
                    state('RED', 'zigbee.0.lamp.red'),
                    state('GREEN', 'zigbee.0.lamp.green'),
                    state('BLUE', 'zigbee.0.lamp.blue'),
                    state('WHITE', 'zigbee.0.lamp.white'),
                    state('ON', 'zigbee.0.lamp.on'),
                ],
                object: { id: 'zigbee.0.lamp' },
            });
            const hue = alexaDevice('Flur Licht', {
                type: 'hue',
                states: [
                    state('HUE', 'hue.0.lamp.hue'),
                    state('SATURATION', 'hue.0.lamp.sat'),
                    state('BRIGHTNESS', 'hue.0.lamp.bri'),
                ],
                object: { id: 'hue.0.lamp' },
            });
            const usages = usagesById('Alexa', alexaDevices([rgb, hue], false));
            assert.deepStrictEqual(usages['zigbee.0.lamp.red'].access, ['read', 'write']);
            assert.deepStrictEqual(usages['zigbee.0.lamp.blue'].access, ['read', 'write']);
            // the white is read for the color, but not written
            assert.deepStrictEqual(usages['zigbee.0.lamp.white'].access, ['read']);
            assert.deepStrictEqual(usages['zigbee.0.lamp.on'].access, ['read', 'write']);
            assert.deepStrictEqual(usages['hue.0.lamp.hue'].access, ['read', 'write']);
            assert.deepStrictEqual(usages['hue.0.lamp.sat'].access, ['read', 'write']);
            assert.deepStrictEqual(usages['hue.0.lamp.bri'].access, ['read', 'write']);
            assert.deepStrictEqual(usages['hue.0.lamp.hue'].where, ['Alexa', 'Flur Licht']);
        });
    });

    describe('Google Home', () => {
        const devices = () => [
            // detected in the enums by the type detection
            {
                id: 'hm-rpc.0.dim.1',
                type: 'action.devices.types.LIGHT',
                traits: ['action.devices.traits.OnOff', 'action.devices.traits.Brightness'],
                name: { name: 'Licht' },
                roomHint: 'Wohnzimmer',
                smartEnum: 'X',
                customData: {
                    set_on: 'hm-rpc.0.dim.1.LEVEL',
                    get_on: 'hm-rpc.0.dim.1.LEVEL',
                    set_brightness: 'hm-rpc.0.dim.1.LEVEL',
                    get_brightness: 'hm-rpc.0.dim.1.ACTUAL',
                    set_color_hue: undefined,
                },
            },
            // configured by the user with a smart name and a trait
            {
                id: 'javascript.0.pump',
                type: 'action.devices.types.SWITCH',
                traits: ['action.devices.traits.OnOff'],
                name: { name: 'Pumpe im Garten' },
                roomHint: 'Garten',
                customData: { set_on: 'javascript.0.pump', get_on: 'javascript.0.pump' },
            },
            // its states were added to the device "Pumpe im Garten"
            {
                id: 'javascript.0.pumpLevel',
                type: 'action.devices.types.SWITCH',
                traits: ['action.devices.traits.OnOff'],
                name: { name: 'Pumpe im Garten' },
                customData: { set_on: 'javascript.0.pumpLevel' },
                merged: true,
            },
            // without a type it is not sent to Google
            {
                id: 'javascript.0.unknown',
                traits: [],
                name: { name: 'Unbekannt' },
                customData: { set_on: 'javascript.0.unknown' },
            },
        ];

        it('reads the getters and writes the setters of the devices Google knows', () => {
            const usages = usagesById('Google Home', googleDevices(devices(), false));
            assert.deepStrictEqual(Object.keys(usages).sort(), [
                'hm-rpc.0.dim.1.ACTUAL',
                'hm-rpc.0.dim.1.LEVEL',
                'javascript.0.pump',
            ]);
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.LEVEL'], {
                id: 'hm-rpc.0.dim.1.LEVEL',
                access: ['read', 'write'],
                where: ['Google Home', 'Licht (Wohnzimmer)'],
                link: LINK,
                objectId: 'hm-rpc.0.dim.1',
                runtime: true,
            });
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.ACTUAL'].access, ['read']);
            // named by the user, and the name already says the room
            assert.deepStrictEqual(usages['javascript.0.pump'], {
                id: 'javascript.0.pump',
                access: ['read', 'write'],
                where: ['Google Home', 'Pumpe im Garten'],
                link: LINK,
                objectId: 'javascript.0.pump',
            });
        });

        it('adds the trigger only while the states are reported to Google', () => {
            const usages = usagesById('Google Home', googleDevices(devices(), true));
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.LEVEL'].access, ['read', 'write', 'trigger']);
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.ACTUAL'].access, ['read', 'trigger']);
        });
    });

    describe('Alice', () => {
        const entities = () => [
            {
                context: { id: 'hm-rpc.0.dim.1', name: 'Wohnzimmer Licht', room: 'Wohnzimmer' },
                STATE: { setId: 'hm-rpc.0.dim.1.LEVEL', getId: 'hm-rpc.0.dim.1.ACTUAL' },
                ATTRIBUTES: [
                    { attribute: 'brightness', getId: 'hm-rpc.0.dim.1.ACTUAL', setId: 'hm-rpc.0.dim.1.LEVEL' },
                ],
            },
            {
                context: { id: 'zigbee.0.lock', name: 'Tür', room: 'Flur' },
                STATE: { setId: 'zigbee.0.lock.SET', getId: 'zigbee.0.lock.SET', openId: 'zigbee.0.lock.OPEN' },
                ATTRIBUTES: [],
            },
            {
                context: { id: 'zigbee.0.temp.TEMP', name: 'Temperatur', room: 'Bad' },
                STATE: { setId: null, getId: 'zigbee.0.temp.TEMP' },
                ATTRIBUTES: [{ attribute: 'temperature', getId: 'zigbee.0.temp.TEMP' }],
            },
        ];

        it('reads the getters, writes the setters and follows the attributes', () => {
            const usages = usagesById('Alice', alisaDevices(entities(), true));
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.ACTUAL'], {
                id: 'hm-rpc.0.dim.1.ACTUAL',
                access: ['read', 'trigger'],
                where: ['Alice', 'Wohnzimmer Licht'],
                link: LINK,
                objectId: 'hm-rpc.0.dim.1',
                runtime: true,
            });
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.LEVEL'].access, ['write']);
            assert.deepStrictEqual(usages['zigbee.0.lock.SET'].access, ['read', 'write']);
            assert.deepStrictEqual(usages['zigbee.0.lock.OPEN'].access, ['write']);
            assert.deepStrictEqual(usages['zigbee.0.lock.OPEN'].where, ['Alice', 'Tür (Flur)']);
            // the state the device is configured on
            assert.deepStrictEqual(usages['zigbee.0.temp.TEMP'], {
                id: 'zigbee.0.temp.TEMP',
                access: ['read', 'trigger'],
                where: ['Alice', 'Temperatur (Bad)'],
                link: LINK,
                objectId: 'zigbee.0.temp.TEMP',
            });
        });

        it('does not follow the attributes while nothing is reported to Yandex', () => {
            const usages = usagesById('Alice', alisaDevices(entities(), false));
            assert.deepStrictEqual(usages['hm-rpc.0.dim.1.ACTUAL'].access, ['read']);
            assert.deepStrictEqual(usages['zigbee.0.temp.TEMP'].access, ['read']);
        });
    });

    it('reports the state the service text2command writes, only if its instance exists', () => {
        assert.deepStrictEqual(serviceDevices('', true), []);
        assert.deepStrictEqual(serviceDevices(undefined, true), []);
        assert.deepStrictEqual(serviceDevices('_', true), []);
        // the setting is "0" by default, also where text2command is not installed
        assert.deepStrictEqual(serviceDevices('0', false), []);
        const usages = usagesById('Services', serviceDevices('0', true));
        assert.deepStrictEqual(usages, {
            'text2command.0.text': {
                id: 'text2command.0.text',
                access: ['write'],
                where: ['Services', 'text2command'],
                link: LINK,
            },
        });
    });

    it('treats an empty or disabled text2command setting as not set', () => {
        assert.strictEqual(text2commandInstance(undefined), '');
        assert.strictEqual(text2commandInstance(null), '');
        assert.strictEqual(text2commandInstance(''), '');
        assert.strictEqual(text2commandInstance('_'), '');
        assert.strictEqual(text2commandInstance(' _ '), '');
        assert.strictEqual(text2commandInstance('0'), '0');
    });

    it('returns only the usages of the asked IDs, one per place and ID', () => {
        const groups = [
            {
                name: 'Alexa',
                devices: [
                    {
                        name: 'Licht',
                        states: [
                            { id: 'a.0.on', access: ['read'], runtime: true, objectId: 'a.0' },
                            { id: 'a.0.on', access: ['write'], runtime: false, objectId: 'a.0' },
                            { id: 'a.0.level', access: ['write'], runtime: true, objectId: 'a.0' },
                        ],
                    },
                    // a second device with the same name is the same place
                    { name: 'Licht', states: [{ id: 'a.0.on', access: ['trigger'], runtime: true }] },
                ],
            },
            { name: 'Google Home', devices: [{ name: 'Lampe', states: [{ id: 'a.0.on', access: ['read'] }] }] },
        ];
        assert.deepStrictEqual(collectStateUsages(groups, ['a.0.on', 'b.0.other'], LINK), [
            {
                id: 'a.0.on',
                access: ['read', 'write', 'trigger'],
                where: ['Alexa', 'Licht'],
                link: LINK,
                objectId: 'a.0',
            },
            { id: 'a.0.on', access: ['read'], where: ['Google Home', 'Lampe'], link: LINK },
        ]);
        assert.strictEqual(collectStateUsages(groups, [], LINK).length, 3);
        assert.strictEqual(collectStateUsages(groups, undefined, LINK).length, 3);
        assert.deepStrictEqual(collectStateUsages(groups, ['b.0.other'], LINK), []);
    });

    it('has the texts in all languages', () => {
        const dir = `${__dirname}/../src/i18n`;
        for (const file of readdirSync(dir)) {
            const words = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'));
            for (const key of ['Alice', 'Services']) {
                assert.ok(words[key], `${key} is missing in ${file}`);
            }
        }
    });
});
