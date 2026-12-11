import type { device as DeviceModule } from 'aws-iot-device-sdk';

import DeviceManager from './AlexaSmartHomeV3/DeviceManager';
import AdapterProvider from './AlexaSmartHomeV3/Helpers/AdapterProvider';
import IotProxy from './AlexaSmartHomeV3/Helpers/IotProxy';
import RateLimiter from './AlexaSmartHomeV3/Helpers/RateLimiter';
import type { AlexaSH3ControlDescription, AlexaSH3DeviceDescription, AlexaV3Request } from './AlexaSmartHomeV3/types';
import type AlexaResponse from './AlexaSmartHomeV3/Alexa/AlexaResponse';
import type Device from './AlexaSmartHomeV3/Device';
import type IotAdapter from '../main';

export default class AlexaSH3 {
    private readonly deviceManager: DeviceManager;

    constructor(options: { adapter: IotAdapter; iotDevice: DeviceModule; iotClientId: string }) {
        this.deviceManager = new DeviceManager();
        AdapterProvider.init(options.adapter);
        IotProxy.init(options.iotDevice, options.iotClientId, options.adapter.login);
        RateLimiter.init().catch((err: Error) => options.adapter.log.error(err.message));
        // Subscribe on enum changes
        options.adapter.subscribeForeignObjects('enum.functions.*');
        options.adapter.subscribeForeignObjects('enum.rooms.*');
    }

    setLanguage(lang: ioBroker.Languages): void {
        this.deviceManager.language = lang;
    }

    async process(event: AlexaV3Request): Promise<AlexaResponse> {
        return await this.deviceManager.handleAlexaEvent(event);
    }

    async updateDevices(): Promise<void> {
        await this.deviceManager.collectEndpoints();
    }

    setValidTill(validTill: number): void {
        this.deviceManager?.setValidTill(validTill);
    }

    /** The devices as they were last collected, for the message `getStateUsages` */
    get devices(): Device[] {
        return this.deviceManager.endpoints;
    }

    /** The changes of the followed states are reported to Alexa (ChangeReport) */
    get reportsChanges(): boolean {
        return this.deviceManager.validTill > Date.now();
    }

    async getDevices(collectDevices: boolean): Promise<AlexaSH3DeviceDescription[]> {
        if (this.deviceManager && collectDevices) {
            await this.deviceManager.collectEndpoints();
        }
        const endpoints = this.deviceManager?.endpoints || [];

        const result: AlexaSH3DeviceDescription[] = [];

        for (let p = 0; p < endpoints.length; p++) {
            const endpoint = endpoints[p];
            const controls: AlexaSH3ControlDescription[] = [];

            for (let c = 0; c < endpoint.controls.length; c++) {
                const control = endpoint.controls[c];
                let supported: string[] = [];
                let enforced: string[] = [];
                control.supported.forEach(item =>
                    item.properties.forEach(
                        prop => !supported.includes(prop.constructor.name) && supported.push(prop.constructor.name),
                    ),
                );
                control.enforced.forEach(item =>
                    item.properties.forEach(
                        prop => !enforced.includes(prop.constructor.name) && enforced.push(prop.constructor.name),
                    ),
                );

                supported = supported.map(prop => prop.replace(/^[A-Z]/, c => c.toLowerCase())).sort();

                enforced = enforced.map(prop => prop.replace(/^[A-Z]/, c => c.toLowerCase())).sort();

                controls.push({
                    type: control.log._component,
                    states: control.states,
                    // always sort by id, so the GUI can address the group by the first control
                    supported,
                    // always sort by id, so the GUI can address the group by the first control
                    enforced,
                    state: await control.reportState(),
                });
            }
            // always sort by id, so the GUI can address the group by the first control
            controls.sort((c1, c2) => (c1.type > c2.type ? -1 : c1.type < c2.type ? 1 : 0));

            const device: AlexaSH3DeviceDescription = {
                controls,
                friendlyName: endpoint.friendlyName,
                autoDetected: endpoint.autoDetected,
                possibleTypes: endpoint.possibleTypes,
                typeWasDetected: endpoint.typeWasDetected,
                funcName: endpoint.funcName,
                roomName: endpoint.roomName,
                id: endpoint.id,
                type: endpoint.log._component,
                state: await endpoint.reportState(),
            };
            result.push(device);
        }

        return result;
    }

    async handleStateUpdate(id: string, state: ioBroker.State | null | undefined): Promise<void> {
        await this.deviceManager.handleStateUpdate(id, state);
    }

    async handleObjectChange(id: string, obj: ioBroker.Object | null | undefined): Promise<void> {
        // main.ts subscribes to `*` for unrelated reasons (netatmo, appNotifications, …),
        // so this handler is hit for nearly every object change in the system. Filter to
        // changes that can actually influence the Alexa device tree, otherwise the heavy
        // `collectEndpoints()` runs constantly.
        if (!this.isAlexaRelevantChange(id, obj)) {
            return;
        }

        await this.deviceManager.collectEndpoints();
    }

    private isAlexaRelevantChange(id: string, obj: ioBroker.Object | null | undefined): boolean {
        // Room / function enum changes redefine group membership → always re-detect.
        if (id.startsWith('enum.functions.') || id.startsWith('enum.rooms.')) {
            return true;
        }
        // Cheap exclusion of namespaces that never contribute.
        if (id.startsWith('system.') || id.startsWith('script.')) {
            return false;
        }
        // State already tracked by Alexa: any change (incl. deletion) matters.
        if (this.deviceManager.isStateTracked(id)) {
            return true;
        }
        // New / modified object with a smartName → user just (de)activated it for Alexa.
        if (obj) {
            const common = obj.common as ioBroker.StateCommon | undefined;
            if (common?.smartName !== undefined) {
                return true;
            }
            const ns = AdapterProvider.get().namespace;
            const customSmart = common?.custom?.[ns]?.smartName;
            if (customSmart !== undefined) {
                return true;
            }
        }
        return false;
    }

    pauseEvents(): void {
        this.deviceManager.pauseEvents();
    }

    async destroy(): Promise<void> {
        await this.deviceManager.destroy();
        await AdapterProvider.get().unsubscribeForeignObjectsAsync('enum.functions.*');
        await AdapterProvider.get().unsubscribeForeignObjectsAsync('enum.rooms.*');
    }
}
