import RangeController from '../Alexa/Capabilities/RangeController';
import EndpointHealth from '../Alexa/Capabilities/EndpointHealth';
import RangeValue from '../Alexa/Properties/RangeValue';
import AdjustableControl from './AdjustableControl';
import type { Base as PropertiesBase, ControlStateInitObject } from '../Alexa/Properties/Base';
import type {
    AlexaV3ActionMapping,
    AlexaV3Category,
    AlexaV3DirectiveValue,
    AlexaV3Namespace,
    AlexaV3Request,
    IotExternalPatternControl,
    SmartName,
    SmartNameObject,
} from '../types';

const INSTANCE = 'Blind.Lift';
// Alexa values in percent; level.blind: min = fully closed, max = fully open (swapped for an inverted blind)
const CLOSED = 0;
const OPEN = 100;

function setRangeValue(actions: string[], rangeValue: number): AlexaV3ActionMapping {
    return { '@type': 'ActionsToDirective', actions, directive: { name: 'SetRangeValue', payload: { rangeValue } } };
}

/** Reads the option "inverted" (0 % = open, 100 % = closed) from the smart name of SET, of another state or of the channel/device */
function isInverted(detectedControl: IotExternalPatternControl): boolean {
    const common = detectedControl.object?.common as { smartName?: SmartName } | undefined;
    const smartNames: (SmartName | undefined)[] = [
        detectedControl.states.find(s => s.name === 'SET')?.smartName,
        ...detectedControl.states.map(s => s.smartName),
        common?.smartName,
    ];
    const smartName = smartNames.find(name => typeof name === 'object' && typeof name?.inverted === 'boolean');
    return !!(smartName as SmartNameObject | undefined)?.inverted;
}

/**
 * Amazon's model for blinds: Alexa.RangeController with the instance "Blind.Lift" and semantics.
 * With it Alexa understands "open/close the blind" and knows that 0 % means closed and 100 % means open
 * (or vice versa for an inverted blind).
 *
 * @see https://developer.amazon.com/en-US/docs/alexa/device-apis/alexa-rangecontroller.html#discover-blinds
 */
class BlindLiftController extends RangeController {
    private readonly inverted: boolean;

    constructor(opts: ControlStateInitObject, inverted: boolean) {
        super(opts);
        this.inverted = inverted;
    }

    // the base class derives the namespace from the class name
    get namespace(): AlexaV3Namespace {
        return 'Alexa.RangeController';
    }

    get alexaResponse(): RangeController['alexaResponse'] {
        return {
            interface: this.namespace,
            instance: this.instance,
            version: this.version,
            properties: this.discoverableProperties,
            capabilityResources: {
                friendlyNames: [{ '@type': 'asset', value: { assetId: 'Alexa.Setting.Opening' } }],
            },
            configuration: {
                supportedRange: { minimumValue: 0, maximumValue: 100, precision: 1 },
                unitOfMeasure: 'Alexa.Unit.Percent',
            },
            // no stateMappings yet: they only serve questions like "Is the blind open?"
            semantics: {
                actionMappings: [
                    setRangeValue(['Alexa.Actions.Close', 'Alexa.Actions.Lower'], this.inverted ? OPEN : CLOSED),
                    setRangeValue(['Alexa.Actions.Open', 'Alexa.Actions.Raise'], this.inverted ? CLOSED : OPEN),
                ],
            },
        };
    }
}

export default class Blind extends AdjustableControl {
    /** 0 % = open and 100 % = closed */
    public readonly inverted: boolean;

    constructor(detectedControl: IotExternalPatternControl) {
        super(detectedControl);
        this.inverted = isInverted(detectedControl);
        this._supported = [
            new BlindLiftController({ ...this.percentageInitObject(), instance: INSTANCE }, this.inverted),
        ];
        const health = this.connectivityInitObject();
        if (health) {
            this._supported.push(new EndpointHealth(health));
        }
    }

    get categories(): AlexaV3Category[] {
        return ['INTERIOR_BLIND'];
    }

    adjustableProperties(): (typeof PropertiesBase)[] {
        return [RangeValue];
    }

    /**
     * "Alexa, blind down/up" without an amount arrives as AdjustRangeValue with rangeValueDeltaDefault = true
     * and rangeValueDelta = -1/+1. For a blind this means fully closed/open.
     * An explicit amount ("lower the blind by 10 percent") stays relative.
     * Alexa sends a negative delta for "down" regardless of the semantics, so an inverted blind needs the opposite sign.
     */
    async adjustValue(event: AlexaV3Request, property: PropertiesBase): Promise<AlexaV3DirectiveValue> {
        const { payload } = event.directive;
        const { rangeValueDelta, rangeValueDeltaDefault } = payload;
        if (rangeValueDeltaDefault && rangeValueDelta) {
            const down = rangeValueDelta < 0;
            const target = down === this.inverted ? OPEN : CLOSED;
            await this.setState(property, property.value(target) as ioBroker.StateValue);
            return target;
        }
        if (this.inverted && rangeValueDelta) {
            // the same event goes to all controls of the device, so pass on a copy
            const directive = { ...event.directive, payload: { ...payload, rangeValueDelta: -rangeValueDelta } };
            return super.adjustValue({ ...event, directive }, property);
        }
        return super.adjustValue(event, property);
    }
}
