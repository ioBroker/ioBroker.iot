import type { Types } from '@iobroker/type-detector';

import AlexaResponse from '../Alexa/AlexaResponse';
import { firstLower, className, denormalize_0_100, normalize_0_100, ensureValueInRange } from '../Helpers/Utils';
import Logger from '../Helpers/Logger';
import AdapterProvider from '../Helpers/AdapterProvider';
import type { ControlStateInitObject, Base as PropertiesBase } from '../Alexa/Properties/Base';
import PowerState from '../Alexa/Properties/PowerState';
import DetectionState from '../Alexa/Properties/DetectionState';
import type {
    AlexaV3Category,
    AlexaV3DirectiveValue,
    AlexaV3ReportedState,
    AlexaV3Request,
    IotExternalDetectorState,
    IotExternalPatternControl,
    SmartName,
} from '../types';
import type { Base as CapabilitiesBase } from '../Alexa/Capabilities/Base';

export type StateName =
    | 'ACTUAL'
    | 'BLUE'
    | 'BRIGHTNESS'
    | 'DIMMER'
    | 'GREEN'
    | 'HUE'
    | 'MODE'
    | 'MUTE'
    | 'ON'
    | 'ON_ACTUAL'
    | 'ON_SET'
    | 'POWER'
    | 'RED'
    | 'RGB'
    | 'RGBW'
    | 'SATURATION'
    | 'SECOND'
    | 'SET'
    | 'TEMPERATURE'
    | 'UNREACH'
    | 'WHITE';

/** The states a control uses, for the message `getStateUsages` */
export interface ControlStateIds {
    /** Read to report the state of the device to Alexa */
    read: string[];
    /** Written by the directives of Alexa */
    write: string[];
    /** Followed by the device manager, which reports their changes to Alexa if it may */
    subscribed: string[];
    /** Configured by the user: the object of the control and the states with an own smart name */
    named: string[];
}

/**
 * Represents the base functionality for a control in a smart device. A smart device has at least one control.
 * The specific functionality, natively supported capabilities, etc. are defined in derived classes.
 */
export default class Control {
    static stateKeys: StateName[] = [
        'ACTUAL',
        'BLUE',
        'BRIGHTNESS',
        'DIMMER',
        'GREEN',
        'HUE',
        'MODE',
        'MUTE',
        'ON',
        'ON_ACTUAL',
        'ON_SET',
        'POWER',
        'RED',
        'RGB',
        'RGBW',
        'SATURATION',
        'SECOND',
        'SET',
        'TEMPERATURE',
        'UNREACH',
        'WHITE',
    ];
    public readonly log: Logger;
    protected _supported: CapabilitiesBase[];
    protected _enforced: CapabilitiesBase[];
    protected readonly _states: Record<string, IotExternalDetectorState | undefined> = {};
    protected smartName: SmartName | undefined;
    /** The state, channel or device the control was detected in (with a smart name or as member of an enum) */
    public readonly objectId: string | undefined;

    /**
     * @param detectedControl - The detected control in terms of iobroker type detector.
     */
    constructor(detectedControl: IotExternalPatternControl) {
        this.log = new Logger(this);
        this.log.silly(`created instance`);
        this.objectId = detectedControl.object?.id;
        // find smartName
        const stateWithSmartName = detectedControl.states.find(s => s.smartName);
        this.smartName = stateWithSmartName?.smartName;

        this.initStates(detectedControl);
        this._supported = [];
        this._enforced = [];
    }

    get allCapabilities(): CapabilitiesBase[] {
        return this.supported.concat(this.enforced);
    }

    static get type(): Types {
        return firstLower(className(this.toString())) as Types;
    }
    /**
     * Getter for Alexa categories
     */
    get categories(): AlexaV3Category[] {
        return ['OTHER'];
    }

    get name(): string {
        return `${this.constructor.name}`;
    }
    /**
     * Getter for _supported
     */
    get supported(): CapabilitiesBase[] {
        return this._supported;
    }
    /**
     * Getter for _enforced
     */
    get enforced(): CapabilitiesBase[] {
        return this._enforced;
    }
    /**
     * This function returns whether the control natively supports the passed on Alexa directive.
     *
     * @param event The event containing the Alexa directive as it comes from AWS Alexa Service
     * @returns True if the control natively supports the directive, false - otherwise
     */
    supports(event: AlexaV3Request): boolean {
        return this.supported.find(capability => capability.matches(event)) !== undefined;
    }
    /**
     * This function returns whether the control, though doesn't natively support the passed on Alexa directive, but able to handle it.
     *
     * @param event The event containing the Alexa directive as it comes from AWS Alexa Service
     * @returns True if the control can handle the directive, false - otherwise
     */
    canHandle(event: AlexaV3Request): boolean {
        return this.enforced.find(capability => capability.matches(event)) !== undefined;
    }
    /**
     * This function processes an Alexa directive. Usually the result of the processing is setting an iobroker state to some value
     * as a reaction to an interaction with Alexa via voice, app, etc.
     *
     * @param event The event containing the Alexa directive as it comes from AWS Alexa Service
     * @returns Object containing the response to be sent to Alexa Service
     */
    async handle(event: AlexaV3Request): Promise<AlexaResponse> {
        this.log.debug(`handling Alexa event`);
        this.log.silly(`${JSON.stringify(event)}`);

        const properties = this.allCapabilities
            .flatMap(item => item.properties)
            .filter(property => property.matches(event));

        let response: AlexaResponse | null = null;

        for (const property of properties) {
            let alexaValue: AlexaV3DirectiveValue;
            try {
                const setter = this.valueSetter(event);
                alexaValue = await setter(event, property);
            } catch (error) {
                this.log.debug(`${error}`);
                this.log.error(`failed handling Alexa event`);

                // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
                return Promise.reject(AlexaResponse.endpointUnreachable(event).get());
            }

            // even though the handler successfully processed the Alexa event,
            // we return an error here for ENFORCED capabilities, to prevent
            // reporting multiple successes for the same capability and
            // running into a situation of returning a wrong value back to Alexa
            if (this.enforced.find(capability => capability.matches(event))) {
                // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
                return Promise.reject(AlexaResponse.directiveNotSupportedByControl(this.name, event).get());
            }

            if (alexaValue !== undefined) {
                if (!response) {
                    response = AlexaResponse.handled(
                        event,
                        property.propertyName,
                        property.reportValue(alexaValue),
                        property.instance,
                    );
                } else {
                    response.addContextProperty({
                        namespace: event?.directive?.header?.namespace,
                        name: property.propertyName,
                        instance: property.instance,
                        value: property.reportValue(alexaValue),
                    });
                }
            }

            // though the processed directive required changing a single value, the response must contain values of all "relevant" properties
            // Please refer to this for details: https://developer.amazon.com/en-US/docs/alexa/device-apis/alexa-thermostatcontroller.html#settargettemperature-response-event
        }

        if (response) {
            this.log.silly(`${JSON.stringify(response.get())}`);
            return response.get();
        }

        const errorResponse = AlexaResponse.directiveNotSupportedByControl(this.name, event);
        this.log.silly(`${JSON.stringify(errorResponse.get())}`);
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        return Promise.reject(errorResponse.get());
    }

    valueSetter(
        _event: AlexaV3Request,
    ): (event: AlexaV3Request, property: PropertiesBase) => Promise<AlexaV3DirectiveValue> {
        return this.setValue.bind(this);
    }

    async setValue(event: AlexaV3Request, property: PropertiesBase): Promise<AlexaV3DirectiveValue> {
        // extract alexa value from event
        const alexaValue = property.alexaDirectiveValue(event);

        // convert alexa value to iobroker value
        let value: ioBroker.StateValue | undefined = property.value(alexaValue);

        // if set, the device could support toggle
        if (event.currentState) {
            // console.error(`----------------------------------- command: ${value}, current value: ${JSON.stringify(event.currentState)}`);
            const state = event.currentState.find(item => item.name === property.propertyName);
            if (state && value === true) {
                // it could support toggle.
                // get current value
                const current = property.value(state.value);
                if (current === true) {
                    // turn off
                    value = false;
                } else if (current !== false) {
                    const currentValue = await this.getOrRetrieveCurrentValue(property);
                    if (currentValue === true) {
                        // turn off
                        value = false;
                    }
                }
            }
        }

        // set iobroker state
        if (value !== undefined) {
            await this.setState(property, value);
            property.currentValue = value;
            // return value as expected by Alexa
            return property.alexaValue(value);
        }
        return undefined;
    }

    async adjustValue(event: AlexaV3Request, property: PropertiesBase): Promise<AlexaV3DirectiveValue> {
        // extract Alexa delta value from event
        const delta = property.alexaDirectiveValue(event);
        // get current value
        const currentValue = await this.getOrRetrieveCurrentValue(property);
        // convert the current value to Alexa value
        const valueToAdjust = property.alexaValue(currentValue);
        // adjust Alexa value
        const adjustedValue = ensureValueInRange(
            parseFloat((valueToAdjust as string) || '0') + parseFloat((delta as string) || '0'),
            property.valuesRangeMin as number,
            property.valuesRangeMax as number,
        );
        // convert adjusted value to iobroker value
        const value = property.value(adjustedValue);

        // set iobroker state
        await this.setState(property, value as ioBroker.StateValue);

        return adjustedValue;
    }

    protected async getOrRetrieveCurrentValue(property: PropertiesBase): Promise<ioBroker.StateValue> {
        if (property.currentValue === undefined) {
            const id = property.getId;
            if (!id && property.propertyName === 'connectivity') {
                // this is an exception
                property.currentValue = false;
            } else {
                if (!id) {
                    throw new Error(`no ID defined for property "${property.propertyName}" of "${this.name}"`);
                }
                property.currentValue = await AdapterProvider.getState(id);
            }
        }

        if (property.currentValue === undefined) {
            throw new Error(`unable to retrieve ${property.getId}`);
        }

        return property.currentValue;
    }

    async reportState(): Promise<AlexaV3ReportedState[]> {
        const propertiesToReport: AlexaV3ReportedState[] = [];

        for (const capability of this.supported) {
            for (const property of capability.properties) {
                try {
                    await this.getOrRetrieveCurrentValue(property);

                    // Skip properties whose underlying state has no value yet (e.g. just after
                    // adapter restart). Reporting `{value: null}` to Alexa is rejected as
                    // invalid. Connectivity is exempt because `false` is a valid value there.
                    if (property.currentValue === null && property.propertyName !== 'connectivity') {
                        this.log.debug(
                            `skipping property "${property.propertyName}" of "${this.name}" — value is null`,
                        );
                        continue;
                    }

                    const toReport: AlexaV3ReportedState = {
                        namespace: capability.namespace,
                        instance: property.instance,
                        name: property.propertyName,
                        value: property.reportValue(property.alexaValue(property.currentValue)),
                    };

                    if (!toReport.instance) {
                        delete toReport.instance;
                    }

                    propertiesToReport.push(toReport);
                } catch (error) {
                    this.log.error(`failed reporting state for property "${property.propertyName}" of "${this.name}"`);
                    if (error.stack) {
                        this.log.debug(`${error.stack}`);
                    }
                    this.log.debug(`${error}`);
                }
            }
        }

        this.log.debug(`reporting state: ${JSON.stringify(propertiesToReport)}`);
        return propertiesToReport;
    }

    toString(): string {
        return `${this.constructor.name}`;
    }

    private initStates(ctrl: IotExternalPatternControl): void {
        for (const stateKey of Control.stateKeys) {
            this._states[stateKey] = ctrl.states.find(s => s.name === stateKey);
        }
    }

    get states(): Record<string, IotExternalDetectorState | undefined> {
        return this._states;
    }

    /** The states the control reads, writes and follows, for the message `getStateUsages` */
    get stateIds(): ControlStateIds {
        const read = new Set<string>();
        const write = new Set<string>();
        for (const capability of this.allCapabilities) {
            for (const property of capability.properties) {
                const ids = property.stateIds;
                ids.read.forEach(id => read.add(id));
                if (capability.controllable) {
                    ids.write.forEach(id => write.add(id));
                }
            }
        }
        // like DeviceManager.collectEndpoints(): the getters of the supported capabilities
        const subscribed = new Set(
            this.supported
                .flatMap(capability => capability.properties)
                .map(property => property.getId)
                .filter(id => id),
        );
        const named = Object.values(this._states)
            .filter(state => state?.id && state.smartName)
            .map(state => state!.id);
        if (this.objectId) {
            named.push(this.objectId);
        }
        return { read: [...read], write: [...write], subscribed: [...subscribed], named };
    }

    get statesMap(): { [lowCaseName: string]: StateName } {
        const map: { [lowCaseName: string]: StateName } = {};
        for (const stateKey of Control.stateKeys) {
            map[stateKey.toLowerCase()] = stateKey;
        }
        return map;
    }

    async setState(property: PropertiesBase, value: ioBroker.StateValue): Promise<void> {
        await AdapterProvider.setState(property.setId, value);
        property.currentValue = value;
    }

    //-------------------------------------------------------
    // standard property init objects
    //

    protected blankInitObject(): ControlStateInitObject {
        // const states = this.initStates(ctrl);
        const map = this.statesMap;
        return {
            setState: this.states[map.actual]!,
            getState: this.states[map.actual]!,
        };
    }

    protected connectivityInitObject(alwaysReturn?: boolean): ControlStateInitObject | null {
        const map = this.statesMap;
        const state = this.states[map.unreach];
        // STICKY_UNREACH stays true till it is acknowledged; the current reachability is in UNREACH
        if (state?.id.toLowerCase().includes('sticky_')) {
            state.id = state.id.replace(/\.sticky_/i, '.');
        }
        if (!state) {
            if (alwaysReturn) {
                return {
                    getState: { id: '', smartName: '', common: {}, name: 'UNREACH' },
                    setState: { id: '', smartName: '', common: {}, name: 'UNREACH' },
                };
            }
            return null;
        }
        return {
            setState: this.states[map.unreach],
            getState: this.states[map.unreach],
        };
    }

    protected powerStateInitObject(): ControlStateInitObject {
        // const states = this.initStates(ctrl);
        const map = this.statesMap;

        return {
            setState: this.states[map.set]!,
            getState: this.states[map.actual] || this.states[map.set]!,
            alexaSetter: function (alexaValue) {
                return alexaValue === PowerState.ON;
            },
            alexaGetter: function (value) {
                return value ? PowerState.ON : PowerState.OFF;
            },
        };
    }

    protected detectedStateInitObject(): ControlStateInitObject {
        const map = this.statesMap;
        return {
            setState: this.states[map.actual]!,
            getState: this.states[map.actual]!,
            alexaSetter: function (_alexaValue: AlexaV3DirectiveValue): ioBroker.StateValue | undefined {
                // should be never called
                return 0;
            },
            alexaGetter: function (value: ioBroker.StateValue | undefined): AlexaV3DirectiveValue {
                return value ? DetectionState.DETECTED : DetectionState.NOT_DETECTED;
            },
        };
    }

    protected percentageInitObject(): ControlStateInitObject {
        const map = this.statesMap;
        // const range = configuredRangeOrDefault(this.states[map.set]);
        return {
            setState: this.states[map.set]!,
            getState: this.states[map.actual]!,
            alexaSetter: function (this: PropertiesBase, alexaValue: AlexaV3DirectiveValue): ioBroker.StateValue {
                return (
                    denormalize_0_100(alexaValue as number, this.valueRealMin as number, this.valueRealMax as number) ||
                    0
                );
            },
            alexaGetter: function (
                this: PropertiesBase,
                value: ioBroker.StateValue | undefined,
            ): AlexaV3DirectiveValue {
                return normalize_0_100(value as number, this.valueRealMin as number, this.valueRealMax as number);
            },
            percentage: true,
        };
    }
}
