/**
 * Where the voice assistants use states: the answer to the message `getStateUsages` that admin sends to every
 * instance with `common.supportedMessages.stateUsages` (`StateUsagesRequest` / `StateUsagesAnswer` of js-controller 8,
 * defined here as `@iobroker/types` does not have them yet). admin shows it in the object browser and warns with it
 * before an object is deleted or renamed.
 *
 * The usages come from the device lists that the running instance holds for Alexa, Google Home and Alice. The
 * adapter builds them with the type detection from the rooms, functions and smart names, and builds them again
 * itself when they change, so a request only reads them:
 * - `read`: the value is read to tell the assistant the state of the device
 * - `write`: the assistant controls the device with it
 * - `trigger`: the instance follows it and reports its changes to the assistant (only while it may report)
 *
 * A state that the type detection took from the configured object, and that the user did not name, is marked
 * `runtime`. Devices the user excluded (smart name `false`) are not in the lists, so they are not reported.
 * The smart names in `common.custom` are reported by admin itself.
 */
import type { ControlStateIds } from './AlexaSmartHomeV3/Controls/Control';

/** `read`: the value is read, `write`: it is written, `trigger`: its change is reported to the assistant */
export type StateUsageAccess = 'read' | 'write' | 'trigger';

/** One usage as admin expects it (`StateUsage` of js-controller 8) */
export interface StateUsage {
    /** ID of the state or object */
    id: string;
    /** `id` is a pattern; the device lists hold only exact IDs */
    pattern?: boolean;
    access?: StateUsageAccess[];
    /** The place in the language of the request: the assistant and the device */
    where: string[];
    /** The object the device is configured on: the state, channel or device with the smart name or in the enums */
    objectId?: string;
    /** The settings of the instance */
    link?: string;
    /** `false` if the usage is not active now; the device lists hold only used devices */
    active?: boolean;
    /** The state was taken by the type detection, the user did not name it */
    runtime?: boolean;
}

/** The message of admin (`StateUsagesRequest` of js-controller 8) */
export interface StateUsagesRequest {
    /** Only the usages of these IDs; all without it */
    ids?: string[];
    /** The language of `where` */
    lang?: ioBroker.Languages;
}

/** The answer (`StateUsagesAnswer` of js-controller 8) */
export interface StateUsagesAnswer {
    version: 1;
    usages: StateUsage[];
    error?: string;
}

/** A state that a device of an assistant uses */
export interface UsedState {
    id: string;
    access: StateUsageAccess[];
    /** Taken by the type detection, not named by the user */
    runtime?: boolean;
    /** The object the device is configured on */
    objectId?: string;
}

/** A device of an assistant (or a service) with the states it uses */
export interface UsingDevice {
    /** The name of the device, with the room if known */
    name: string;
    states: UsedState[];
}

/** The devices of one assistant (or the services): the first part of `where` */
export interface UsageGroup {
    name: string;
    devices: UsingDevice[];
}

const ACCESS: StateUsageAccess[] = ['read', 'write', 'trigger'];

/**
 * Takes the IDs and the language from the message of admin and drops everything else
 *
 * @param message the message `getStateUsages`
 */
export function readStateUsagesRequest(message: unknown): StateUsagesRequest {
    const request: StateUsagesRequest = {};
    if (!message || typeof message !== 'object') {
        return request;
    }
    const { ids, lang } = message as { ids?: unknown; lang?: unknown };
    if (Array.isArray(ids)) {
        request.ids = ids.filter((id): id is string => typeof id === 'string' && !!id);
    }
    if (typeof lang === 'string' && lang) {
        request.lang = lang as ioBroker.Languages;
    }
    return request;
}

/**
 * The name of a device with its room, unless the name already says it
 *
 * @param name the name of the device
 * @param room the room, if known
 */
function withRoom(name: string | undefined, room: string | undefined): string {
    if (!name || !room) {
        return name || room || '';
    }
    return name.toLowerCase().includes(room.toLowerCase()) ? name : `${name} (${room})`;
}

/** What `alexaDevices` needs of a device of Alexa (`Device` of AlexaSmartHomeV3) */
export interface AlexaDeviceLike {
    /** The name of the device, for a device from the enums made of the room and the function */
    friendlyName: string;
    controls: { objectId?: string; stateIds: ControlStateIds }[];
}

/**
 * The devices of Alexa (Smart Home skill V3): every control reads the getters of its properties, writes the setters
 * of the properties Alexa can control and follows the getters of its supported capabilities.
 *
 * @param devices the devices of the device manager
 * @param reportsChanges the changes of the followed states are reported to Alexa (ChangeReport)
 */
export function alexaDevices(devices: AlexaDeviceLike[], reportsChanges: boolean): UsingDevice[] {
    return devices.map(device => {
        const states: UsedState[] = [];
        for (const control of device.controls) {
            const { read, write, subscribed, named } = control.stateIds;
            const add = (id: string, access: StateUsageAccess): void => {
                states.push({ id, access: [access], runtime: !named.includes(id), objectId: control.objectId });
            };
            read.forEach(id => add(id, 'read'));
            write.forEach(id => add(id, 'write'));
            if (reportsChanges) {
                subscribed.forEach(id => add(id, 'trigger'));
            }
        }
        return { name: device.friendlyName, states };
    });
}

/** What `googleDevices` needs of a device of Google Home (`GHDevice` of googleHome.ts) */
export interface GoogleDeviceLike {
    id: string;
    type?: string;
    traits?: string[];
    name?: { name?: string };
    roomHint?: string;
    /** `set_<command>`: the state the command writes, `get_<value>`: the state the value is read from */
    customData?: Record<string, string | undefined>;
    /** `X` if the device was detected by the type detection, not configured with Google traits */
    smartEnum?: string;
    /** The states were added to another device with the same name */
    merged?: boolean;
}

/**
 * The devices of Google Home: like `sync()`, only the devices that are sent to Google. The `get_` states are read and
 * followed, the `set_` states are written.
 *
 * @param devices the smart devices of Google Home
 * @param reportsStates the changes of the followed states are reported to Google (ReportState)
 */
export function googleDevices(devices: GoogleDeviceLike[], reportsStates: boolean): UsingDevice[] {
    const result: UsingDevice[] = [];
    for (const device of devices) {
        if (device.merged || !device.name?.name || !device.type || !device.traits?.length) {
            continue;
        }
        const states: UsedState[] = [];
        for (const [key, id] of Object.entries(device.customData || {})) {
            let access: StateUsageAccess[];
            if (!id) {
                continue;
            } else if (key.startsWith('get_')) {
                access = reportsStates ? ['read', 'trigger'] : ['read'];
            } else if (key.startsWith('set_')) {
                access = ['write'];
            } else {
                continue;
            }
            states.push({ id, access, runtime: device.smartEnum === 'X' && id !== device.id, objectId: device.id });
        }
        result.push({ name: withRoom(device.name.name, device.roomHint), states });
    }
    return result;
}

/** What `alisaDevices` needs of an entity of Alice (`AlisaEntity` of alisa.ts) */
export interface AlisaEntityLike {
    context: { id: string; name: string; room?: string };
    /** The main state (e.g. on/off); `openId` opens a lock */
    STATE: { getId?: string | null; setId?: string | null; openId?: string };
    ATTRIBUTES: { getId?: string | null; setId?: string | null }[];
}

/**
 * The devices of Alice (Yandex): the getters are read, the setters written; the getters of the attributes are also
 * followed.
 *
 * @param entities the smart devices of Alice
 * @param reportsStates the changes of the followed states are reported to Yandex
 */
export function alisaDevices(entities: AlisaEntityLike[], reportsStates: boolean): UsingDevice[] {
    return entities.map(entity => {
        const objectId = entity.context.id;
        const states: UsedState[] = [];
        const add = (id: string | null | undefined, access: StateUsageAccess[]): void => {
            if (id) {
                states.push({ id, access, runtime: id !== objectId, objectId });
            }
        };
        add(entity.STATE.getId, ['read']);
        add(entity.STATE.setId, ['write']);
        add(entity.STATE.openId, ['write']);
        for (const attribute of entity.ATTRIBUTES || []) {
            add(attribute?.getId, reportsStates ? ['read', 'trigger'] : ['read']);
            add(attribute?.setId, ['write']);
        }
        return { name: withRoom(entity.context.name, entity.context.room), states };
    });
}

/**
 * The configured text2command instance, or an empty string if text2command is not set or disabled.
 *
 * @param text2command the instance number of text2command from the settings, empty or `_` if disabled
 */
export function text2commandInstance(text2command: string | undefined | null): string {
    const instance = text2command === undefined || text2command === null ? '' : `${text2command}`.trim();
    return instance === '_' ? '' : instance;
}

/**
 * The services of the cloud that write states: `text2command` writes the received text into the configured
 * text2command instance. The setting is "0" by default, also where text2command is not installed: the state of an
 * instance that does not exist is not reported as used.
 *
 * @param text2command the instance number of text2command from the settings, empty or `_` if disabled
 * @param installed whether this instance of text2command exists
 */
export function serviceDevices(text2command: string | undefined | null, installed: boolean): UsingDevice[] {
    const instance = text2commandInstance(text2command);
    if (!installed || !instance) {
        return [];
    }
    return [{ name: 'text2command', states: [{ id: `text2command.${instance}.text`, access: ['write'] }] }];
}

/**
 * Collects the usages: one per place (assistant and device) and ID, with all its accesses.
 *
 * @param groups the assistants and services with their devices
 * @param ids only the usages of these IDs; all if not set or empty
 * @param link the settings of the instance
 */
export function collectStateUsages(groups: UsageGroup[], ids: string[] | undefined, link: string): StateUsage[] {
    const wanted = ids?.length ? new Set(ids) : null;
    const places = new Map<
        string,
        {
            where: string[];
            ids: Map<string, { access: Set<StateUsageAccess>; runtime: boolean; objectId?: string }>;
        }
    >();
    for (const group of groups) {
        for (const device of group.devices) {
            const where = [group.name, device.name];
            const key = JSON.stringify(where);
            let place = places.get(key);
            for (const state of device.states) {
                if (!state.id || (wanted && !wanted.has(state.id))) {
                    continue;
                }
                if (!place) {
                    place = { where, ids: new Map() };
                    places.set(key, place);
                }
                const entry = place.ids.get(state.id);
                if (entry) {
                    state.access.forEach(one => entry.access.add(one));
                    entry.runtime &&= !!state.runtime;
                    entry.objectId ||= state.objectId;
                } else {
                    place.ids.set(state.id, {
                        access: new Set(state.access),
                        runtime: !!state.runtime,
                        objectId: state.objectId,
                    });
                }
            }
        }
    }

    const result: StateUsage[] = [];
    for (const place of places.values()) {
        for (const [id, entry] of place.ids) {
            const usage: StateUsage = {
                id,
                access: ACCESS.filter(one => entry.access.has(one)),
                where: place.where,
                link,
            };
            if (entry.objectId) {
                usage.objectId = entry.objectId;
            }
            if (entry.runtime) {
                usage.runtime = true;
            }
            result.push(usage);
        }
    }
    return result;
}
