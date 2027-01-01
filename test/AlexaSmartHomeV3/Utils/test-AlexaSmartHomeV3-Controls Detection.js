const assert = require('assert');
const Utils = require('../../../build/lib/AlexaSmartHomeV3/Helpers/Utils');
const Controls = require('../../../build/lib/AlexaSmartHomeV3/Controls').default;
const AdapterProvider = require('../../../build/lib/AlexaSmartHomeV3/Helpers/AdapterProvider').default;
const helpers = require('../helpers');

// Object from https://github.com/ioBroker/ioBroker.iot/issues/1268
const THERMOSTAT_ID = 'javascript.0.Geraete.Heizung.Temperaturwunsch_Wohnzimmer';
const BLIND_ID = 'javascript.0.Geraete.Rollo.Wohnzimmer';

function thermostatObjects(smartName) {
    return {
        [THERMOSTAT_ID]: {
            type: 'state',
            common: {
                read: true,
                write: true,
                max: 25,
                min: 0,
                def: 21,
                name: 'Temperaturwunsch_Wohnzimmer',
                type: 'number',
                role: 'level.temperature',
                unit: '°C',
                smartName,
            },
        },
    };
}

describe('AlexaSmartHomeV3 - Controls Detection', function () {
    before(function () {
        AdapterProvider.init(helpers.adapterMock());
    });

    it('Thermostat with smartType THERMOSTAT', async function () {
        const adapter = helpers.adapterMock(
            thermostatObjects({ de: 'Temperaturwunsch Wohnzimmer', smartType: 'THERMOSTAT' }),
        );
        const controls = await Utils.controls(adapter, 'de');

        assert.equal(controls.length, 1);
        assert.equal(controls[0].type, 'thermostat');
        assert.equal(controls[0].states.find(s => s.name === 'SET')?.id, THERMOSTAT_ID);
    });

    it('Thermostat without smartType', async function () {
        const adapter = helpers.adapterMock(thermostatObjects({ de: 'Temperaturwunsch Wohnzimmer' }));
        const controls = await Utils.controls(adapter, 'de');

        assert.equal(controls.length, 1);
        assert.equal(controls[0].type, 'thermostat');
        assert.equal(controls[0].states.find(s => s.name === 'SET')?.id, THERMOSTAT_ID);
    });

    // https://github.com/ioBroker/ioBroker.iot/issues/1335
    for (const noCommon of [false, true]) {
        it(`Inverted blind with the smartName in common${noCommon ? '.custom' : ''}`, async function () {
            const smartName = { de: 'Rollo', smartType: 'blind', inverted: true };
            const adapter = helpers.adapterMock({
                [BLIND_ID]: {
                    type: 'state',
                    common: {
                        read: true,
                        write: true,
                        min: 0,
                        max: 100,
                        name: 'Rollo',
                        type: 'number',
                        role: 'level.blind',
                        unit: '%',
                        ...(noCommon ? { custom: { 'iot.0': { smartName } } } : { smartName }),
                    },
                },
            });
            adapter.config.noCommon = noCommon;
            const controls = await Utils.controls(adapter, 'de');

            assert.equal(controls.length, 1);
            assert.equal(controls[0].type, 'blind');
            assert.equal(Controls.factory(controls[0]).inverted, true);
        });
    }
});
