import Control from './Control';
import { Base as PropertiesBase, type ControlStateInitObject } from '../Alexa/Properties/Base';
import type ColorTemperatureInKelvin from '../Alexa/Properties/ColorTemperatureInKelvin';
import { closestFromList, ensureValueInRange } from '../Helpers/Utils';
import type { AlexaV3DirectiveValue, AlexaV3Request } from '../types';

export default abstract class AdjustableControl extends Control {
    abstract adjustableProperties(): (typeof PropertiesBase)[];

    isAdjustDirective(event: AlexaV3Request): boolean {
        return this.adjustableProperties().some(
            property => property.matches(event) && property.directive(event) === PropertiesBase.ADJUST,
        );
    }

    valueSetter(
        event: AlexaV3Request,
    ): (event: AlexaV3Request, property: PropertiesBase) => Promise<AlexaV3DirectiveValue> {
        return this.isAdjustDirective(event) ? this.adjustValue.bind(this) : super.valueSetter(event);
    }

    /** Alexa works with Kelvin, the state of the color temperature could be in Kelvin or in mired */
    protected composeInitObjectColorTemperature(): ControlStateInitObject {
        const map = this.statesMap;
        const common = this.states[map.temperature]?.common;
        const unit = common?.unit?.trim().toLowerCase();
        const isMired = unit === 'mired' || unit === 'mireds';

        const miredToKelvin = (value: ioBroker.StateValue | undefined): number | undefined =>
            (value as number) > 0 ? Math.round(1000000 / (value as number)) : undefined;

        // use only the limits defined in the object and not the defaults 0/100 of valuesRangeMin/valuesRangeMax
        const kelvinToMired = (kelvin: number): number =>
            ensureValueInRange(
                Math.round(1000000 / kelvin),
                typeof common?.min === 'number' ? common.min : -Infinity,
                typeof common?.max === 'number' ? common.max : Infinity,
            );

        return {
            setState: this.states[map.temperature]!,
            getState: this.states[map.temperature]!,
            alexaSetter: function (
                this: ColorTemperatureInKelvin,
                alexaValue: AlexaV3DirectiveValue,
            ): ioBroker.StateValue {
                let kelvin = alexaValue as number;

                if (alexaValue === 1 || alexaValue === -1) {
                    // increase or decrease directive
                    const table = this.colorTemperatureTable;
                    const current = isMired ? miredToKelvin(this.currentValue) : (this.currentValue as number);
                    const closest = closestFromList(current || table[0], table);
                    const index = table.indexOf(closest) + (alexaValue === 1 ? 1 : -1);
                    kelvin = table[ensureValueInRange(index, 0, table.length - 1)];
                }

                return isMired ? kelvinToMired(kelvin) : kelvin;
            },
            alexaGetter: function (
                this: ColorTemperatureInKelvin,
                value: ioBroker.StateValue | undefined,
            ): AlexaV3DirectiveValue {
                if (isMired) {
                    // 0 is no valid value in mired
                    return miredToKelvin(value) || this.colorTemperatureTable[0];
                }
                return value as number;
            },
        };
    }
}
