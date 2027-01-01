const assert = require('assert');
const helpers = require('../helpers');
const Controls = require('../../../build/lib/AlexaSmartHomeV3/Controls').default;
const DeviceManager = require('../../../build/lib/AlexaSmartHomeV3/DeviceManager').default;
const Device = require('../../../build/lib/AlexaSmartHomeV3/Device').default;
const AdapterProvider = require('../../../build/lib/AlexaSmartHomeV3/Helpers/AdapterProvider').default;
const IotProxy = require('../../../build/lib/AlexaSmartHomeV3/Helpers/IotProxy').default;
const RateLimiter = require('../../../build/lib/AlexaSmartHomeV3/Helpers/RateLimiter').default;

const endpointId = 'endpoint-001';
let deviceManager;
let blinds;

function rangeControllerRequest(name, payload) {
    return {
        directive: {
            header: {
                namespace: 'Alexa.RangeController',
                instance: 'Blind.Lift',
                name,
                messageId: 'Unique version 4 UUID',
                correlationToken: 'Opaque correlation token',
                payloadVersion: '3',
            },
            endpoint: {
                scope: { type: 'BearerToken', token: 'OAuth2.0 bearer token' },
                endpointId,
                cookie: {},
            },
            payload,
        },
    };
}

describe('AlexaSmartHomeV3 - Blind', function () {
    beforeEach(function () {
        RateLimiter.usage = new Map();
    });

    before(function () {
        AdapterProvider.init(helpers.adapterMock());
        IotProxy.publishStateChange = () => {};

        blinds = helpers.blindsControl();
        deviceManager = new DeviceManager();
        deviceManager.addDevice(
            new Device({
                id: endpointId,
                friendlyName: 'some-friendly-name',
                displayCategories: ['INTERIOR_BLIND'],
                controls: [blinds],
            }),
        );
    });

    describe('Discovery', function () {
        it('RangeController "Blind.Lift" with open/close semantics', function () {
            const capability = blinds.supported[0].alexaResponse;
            assert.equal(capability.interface, 'Alexa.RangeController');
            assert.equal(capability.instance, 'Blind.Lift');
            assert.deepEqual(capability.configuration.supportedRange, {
                minimumValue: 0,
                maximumValue: 100,
                precision: 1,
            });
            assert.equal(capability.configuration.unitOfMeasure, 'Alexa.Unit.Percent');
            assert.equal(capability.capabilityResources.friendlyNames[0].value.assetId, 'Alexa.Setting.Opening');

            const close = capability.semantics.actionMappings.find(m => m.actions.includes('Alexa.Actions.Close'));
            const open = capability.semantics.actionMappings.find(m => m.actions.includes('Alexa.Actions.Open'));
            assert.deepEqual(close.directive, { name: 'SetRangeValue', payload: { rangeValue: 0 } });
            assert.deepEqual(open.directive, { name: 'SetRangeValue', payload: { rangeValue: 100 } });
        });
    });

    describe('Matching', function () {
        it('RangeController directives', function () {
            assert.equal(blinds.supports(rangeControllerRequest('SetRangeValue', { rangeValue: 0 })), true);
        });
        it('no PercentageController directives', async function () {
            const event = await helpers.getSample(
                'PercentageController/PercentageController.SetPercentage.request.json',
            );
            assert.equal(blinds.supports(event), false);
        });
    });

    describe('Handling', function () {
        // payloads as Alexa (de-DE) sends them for the utterance in the comment
        const cases = [
            ['close (Alexa.Actions.Close)', 'SetRangeValue', { rangeValue: 0 }, 0], // "schließe Rollo"
            ['open (Alexa.Actions.Open)', 'SetRangeValue', { rangeValue: 100 }, 100], // "öffne Rollo"
            ['set to 30 %', 'SetRangeValue', { rangeValue: 30 }, 30], // "stelle Rollo auf dreißig Prozent"
            ['lower by 10 %', 'AdjustRangeValue', { rangeValueDelta: -10, rangeValueDeltaDefault: false }, 20], // "senke Rollo um zehn Prozent"
            ['down without amount', 'AdjustRangeValue', { rangeValueDelta: -1, rangeValueDeltaDefault: true }, 0], // "Rollo runter"
            ['up without amount', 'AdjustRangeValue', { rangeValueDelta: 1, rangeValueDeltaDefault: true }, 100], // "Rollo hoch"
            ['all the way down', 'AdjustRangeValue', { rangeValueDelta: -100, rangeValueDeltaDefault: false }, 0], // "fahre Rollo ganz runter"
        ];

        for (const [title, name, payload, expected] of cases) {
            it(`${title} -> ${expected}`, async function () {
                const response = await deviceManager.handleAlexaEvent(rangeControllerRequest(name, payload));
                assert.equal(await helpers.validateAnswer(response), null, 'Schema should be valid');
                assert.equal(response.context.properties[0].namespace, 'Alexa.RangeController', 'Namespace!');
                assert.equal(response.context.properties[0].instance, 'Blind.Lift', 'Instance!');
                assert.equal(response.context.properties[0].value, expected, 'Value!');

                const state = await AdapterProvider.get().getForeignStateAsync('alias.0.Wohnzimmer.Blinds.SET');
                assert.equal(state.val, expected, 'State!');
            });
        }
    });

    describe('Together with a slider in one device', function () {
        const mixedId = 'endpoint-002';
        let manager;
        let device;

        before(function () {
            manager = new DeviceManager();
            device = new Device({
                id: mixedId,
                friendlyName: 'blind-and-slider',
                controls: [helpers.blindsControl(), helpers.sliderControl()],
            });
            manager.addDevice(device);
        });

        function request(instance, rangeValue) {
            const event = rangeControllerRequest('SetRangeValue', { rangeValue });
            event.directive.header.instance = instance;
            event.directive.endpoint.endpointId = mixedId;
            return event;
        }

        it('discovers both RangeController instances', function () {
            const instances = device.capabilities
                .filter(capability => capability.namespace === 'Alexa.RangeController')
                .map(capability => capability.alexaResponse.instance);
            assert.deepEqual(instances.sort(), ['Blind.Lift', 'Range.Value']);
        });

        it('a "Blind.Lift" directive changes only the blind', async function () {
            await AdapterProvider.get().setForeignStateAsync('alias.0.Wohnzimmer.Backofen.SET', 150);
            const response = await manager.handleAlexaEvent(request('Blind.Lift', 40));
            assert.equal(response.context.properties[0].instance, 'Blind.Lift', 'Instance!');
            assert.equal(response.context.properties[0].value, 40, 'Value!');
            const blind = await AdapterProvider.get().getForeignStateAsync('alias.0.Wohnzimmer.Blinds.SET');
            const slider = await AdapterProvider.get().getForeignStateAsync('alias.0.Wohnzimmer.Backofen.SET');
            assert.equal(blind.val, 40, 'Blind!');
            assert.equal(slider.val, 150, 'Slider!');
        });

        it('a "Range.Value" directive changes only the slider', async function () {
            const response = await manager.handleAlexaEvent(request('Range.Value', 200));
            assert.equal(response.context.properties[0].instance, 'Range.Value', 'Instance!');
            assert.equal(response.context.properties[0].value, 200, 'Value!');
            const blind = await AdapterProvider.get().getForeignStateAsync('alias.0.Wohnzimmer.Blinds.SET');
            const slider = await AdapterProvider.get().getForeignStateAsync('alias.0.Wohnzimmer.Backofen.SET');
            assert.equal(blind.val, 40, 'Blind!');
            assert.equal(slider.val, 200, 'Slider!');
        });

        it('reports the values of both instances', async function () {
            const properties = (await device.reportState()).filter(p => p.name === 'rangeValue');
            assert.deepEqual(
                properties.map(p => [p.instance, p.value]).sort(),
                [
                    ['Blind.Lift', 40],
                    ['Range.Value', 200],
                ],
            );
        });
    });

    // 0 % = open, 100 % = closed (#1335)
    describe('Inverted', function () {
        const stateId = 'alias.0.Wohnzimmer.Blinds.SET';

        function blindConfig(stateSmartName, channelSmartName) {
            const config = JSON.parse(JSON.stringify(require('../Resources/blinds.json')));
            config.type = 'blind';
            config.states[0].smartName = stateSmartName;
            config.object.common.smartName = channelSmartName;
            return config;
        }

        function actionValue(blind, action) {
            const { actionMappings } = blind.supported[0].alexaResponse.semantics;
            return actionMappings.find(m => m.actions.includes(action)).directive.payload.rangeValue;
        }

        it('reads the option from the smart name of the state or of the channel', function () {
            const cases = [
                [{ de: 'Rollo', inverted: true }, undefined, true],
                [undefined, { de: 'Rollo', inverted: true }, true],
                [{ smartType: 'blind' }, { de: 'Rollo', inverted: true }, true],
                [{ inverted: false }, { de: 'Rollo', inverted: true }, false],
                [{ de: 'Rollo' }, undefined, false],
                ['Rollo', undefined, false],
                [null, false, false],
                [undefined, undefined, false],
            ];
            for (const [stateSmartName, channelSmartName, expected] of cases) {
                const blind = new Controls.Blind(blindConfig(stateSmartName, channelSmartName));
                assert.equal(blind.inverted, expected, JSON.stringify([stateSmartName, channelSmartName]));
            }
        });

        it('swaps the semantics, but not the range', function () {
            const blind = new Controls.Blind(blindConfig({ inverted: true }));
            assert.equal(actionValue(blind, 'Alexa.Actions.Close'), 100);
            assert.equal(actionValue(blind, 'Alexa.Actions.Lower'), 100);
            assert.equal(actionValue(blind, 'Alexa.Actions.Open'), 0);
            assert.equal(actionValue(blind, 'Alexa.Actions.Raise'), 0);
            assert.deepEqual(blind.supported[0].alexaResponse.configuration.supportedRange, {
                minimumValue: 0,
                maximumValue: 100,
                precision: 1,
            });
        });

        const cases = [
            ['set to 30 %', 80, 'SetRangeValue', { rangeValue: 30 }, 30],
            ['lower by 10 %', 30, 'AdjustRangeValue', { rangeValueDelta: -10, rangeValueDeltaDefault: false }, 40],
            ['raise by 10 %', 40, 'AdjustRangeValue', { rangeValueDelta: 10, rangeValueDeltaDefault: false }, 30],
            ['down without amount', 30, 'AdjustRangeValue', { rangeValueDelta: -1, rangeValueDeltaDefault: true }, 100],
            ['up without amount', 30, 'AdjustRangeValue', { rangeValueDelta: 1, rangeValueDeltaDefault: true }, 0],
            ['all the way down', 30, 'AdjustRangeValue', { rangeValueDelta: -100, rangeValueDeltaDefault: false }, 100],
        ];

        for (const [title, start, name, payload, expected] of cases) {
            it(`${title}: ${start} -> ${expected}`, async function () {
                await AdapterProvider.get().setForeignStateAsync(stateId, start);
                const manager = new DeviceManager();
                manager.addDevice(
                    new Device({
                        id: endpointId,
                        friendlyName: 'inverted-blind',
                        controls: [new Controls.Blind(blindConfig({ inverted: true }))],
                    }),
                );
                const event = rangeControllerRequest(name, { ...payload });

                const response = await manager.handleAlexaEvent(event);
                assert.equal(response.context.properties[0].value, expected, 'Value!');
                const state = await AdapterProvider.get().getForeignStateAsync(stateId);
                assert.equal(state.val, expected, 'State!');
                assert.deepEqual(event.directive.payload, payload, 'The event must not be modified');
            });
        }

        it('warns about blinds with different directions in one device', function () {
            const warnings = [];
            const adapter = helpers.adapterMock();
            adapter.log.warn = message => warnings.push(message);
            const previous = AdapterProvider.get();
            AdapterProvider.init(adapter);
            try {
                const manager = new DeviceManager();
                const inverted = blindConfig({ inverted: true });
                const normal = blindConfig({ de: 'Rollo' });
                manager.toDevice({ friendlyName: 'Same', detectedControls: [inverted, inverted] });
                assert.equal(warnings.length, 0);
                manager.toDevice({ friendlyName: 'Mixed', detectedControls: [inverted, normal] });
                assert.equal(warnings.length, 1);
                assert.ok(warnings[0].includes('"Mixed"'));
                assert.equal(manager.endpoints.length, 2);
            } finally {
                AdapterProvider.init(previous);
            }
        });
    });
});
