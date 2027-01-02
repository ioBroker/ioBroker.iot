const assert = require('assert');
const helpers = require('../helpers');
const AdapterProvider = require('../../../build/lib/AlexaSmartHomeV3/Helpers/AdapterProvider').default;
const Controls = require('../../../build/lib/AlexaSmartHomeV3/Controls').default;

const ctConfig = {
    states: [{ name: 'TEMPERATURE', id: 'alias.0.Wohnzimmer.CtLamp.TEMPERATURE' }],
    type: 'ct',
};

const lights = {
    Ct: () => ctConfig,
    Hue: () => helpers.hueConfig(),
    Rgb: () => helpers.rgbwConfig(),
    RgbSingle: () => helpers.rgbSingleConfig(),
    RgbwSingle: () => helpers.rgbwSingleConfig(),
};

describe('AlexaSmartHomeV3 - ColorTemperatureController', function () {
    let adapter;

    beforeEach(function () {
        adapter = helpers.adapterMock();
        AdapterProvider.init(adapter);
    });

    /** Creates the control with the given `common` of the color temperature and the given value of the state */
    function createLight(type, common, value) {
        // the resources are shared between the tests
        const config = JSON.parse(JSON.stringify(lights[type]()));
        const state = config.states.find(s => s.name === 'TEMPERATURE');
        state.common = { type: 'number', ...common };
        adapter.states[state.id] = { val: value, ack: true };
        return { control: new Controls[type](config), id: state.id };
    }

    /** Sends the directive and returns the value written to the state and the value reported to Alexa */
    async function send(light, directive, kelvin) {
        const event = await helpers.getSample(
            `ColorTemperatureController/ColorTemperatureController.${directive}.request.json`,
        );
        if (kelvin !== undefined) {
            event.directive.payload.colorTemperatureInKelvin = kelvin;
        }
        const response = await light.control.handle(event);
        const property = response.context.properties[0];
        assert.equal(property.name, 'colorTemperatureInKelvin', 'Properties Name!');
        return { written: await AdapterProvider.getState(light.id), reported: property.value };
    }

    async function report(light) {
        const properties = await light.control.reportState();
        return properties.find(p => p.name === 'colorTemperatureInKelvin').value;
    }

    Object.keys(lights).forEach(type => {
        describe(type, function () {
            ['mired', 'mireds'].forEach(unit => {
                it(`SetColorTemperature with the unit ${unit}`, async function () {
                    const light = createLight(type, { unit }, 300);
                    assert.deepEqual(await send(light, 'SetColorTemperature', 5000), { written: 200, reported: 5000 });
                });

                it(`IncreaseColorTemperature with the unit ${unit}`, async function () {
                    const light = createLight(type, { unit }, 200);
                    assert.deepEqual(await send(light, 'IncreaseColorTemperature'), { written: 143, reported: 6993 });
                });

                it(`DecreaseColorTemperature with the unit ${unit}`, async function () {
                    const light = createLight(type, { unit }, 200);
                    assert.deepEqual(await send(light, 'DecreaseColorTemperature'), { written: 250, reported: 4000 });
                });

                it(`ReportState with the unit ${unit}`, async function () {
                    assert.equal(await report(createLight(type, { unit }, 455)), 2198);
                });
            });

            it('mired within the limits of the state', async function () {
                const common = { unit: 'mired', min: 150, max: 400 };
                let light = createLight(type, common, 200);
                assert.deepEqual(await send(light, 'SetColorTemperature', 7000), { written: 150, reported: 6667 });
                assert.deepEqual(await send(light, 'SetColorTemperature', 2200), { written: 400, reported: 2500 });

                light = createLight(type, common, 200);
                assert.deepEqual(await send(light, 'IncreaseColorTemperature'), { written: 150, reported: 6667 });

                light = createLight(type, common, 370);
                assert.deepEqual(await send(light, 'DecreaseColorTemperature'), { written: 400, reported: 2500 });
            });

            it('Kelvin is not converted', async function () {
                const common = { unit: '°K', min: 2200, max: 6500 };
                let light = createLight(type, common, 5000);
                assert.equal(await report(light), 5000);
                assert.deepEqual(await send(light, 'IncreaseColorTemperature'), { written: 7000, reported: 7000 });

                light = createLight(type, common, 5000);
                assert.deepEqual(await send(light, 'DecreaseColorTemperature'), { written: 4000, reported: 4000 });
                assert.deepEqual(await send(light, 'SetColorTemperature', 5000), { written: 5000, reported: 5000 });
            });
        });
    });

    it('the unit is trimmed and case-insensitive', async function () {
        const light = createLight('Ct', { unit: ' Mired ' }, 300);
        assert.deepEqual(await send(light, 'SetColorTemperature', 5000), { written: 200, reported: 5000 });
    });

    it('only one limit is defined', async function () {
        let light = createLight('Ct', { unit: 'mired', min: 150 }, 200);
        assert.equal((await send(light, 'SetColorTemperature', 7000)).written, 150);
        assert.equal((await send(light, 'SetColorTemperature', 2200)).written, 455);

        light = createLight('Ct', { unit: 'mired', max: 400 }, 200);
        assert.equal((await send(light, 'SetColorTemperature', 7000)).written, 143);
        assert.equal((await send(light, 'SetColorTemperature', 2200)).written, 400);
    });

    it('mired without a valid value', async function () {
        assert.equal(await report(createLight('Ct', { unit: 'mired' }, 0)), 2200);

        for (const value of [0, null]) {
            const light = createLight('Ct', { unit: 'mired' }, value);
            // one step above the first entry of the table: 2700 K
            assert.deepEqual(await send(light, 'IncreaseColorTemperature'), { written: 370, reported: 2703 });
        }
    });
});
