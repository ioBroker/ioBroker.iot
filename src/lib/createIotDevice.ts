import type { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { device as DeviceModule, type DeviceOptions } from 'aws-iot-device-sdk';

type ExistsSync = (path: fs.PathLike | undefined | null) => boolean;

/**
 * Creates the AWS IoT device.
 *
 * aws-iot-device-sdk (common/lib/tls-reader.js) always calls `fs.existsSync(options.keyPath)`, `certPath` and
 * `caPath`, even if the certificates are given as Buffers. Node.js 24 warns about `fs.existsSync(undefined)`
 * (DEP0187). The certificates of this adapter are stored in states, not in files, so during the synchronous
 * constructor `existsSync` answers `undefined`/`null` itself with `false` - exactly what Node.js returns today.
 *
 * @param options options of the device
 */
export function createIotDevice(options: DeviceOptions): DeviceModule {
    const writableFs = fs as unknown as { existsSync: ExistsSync };
    const originalExistsSync = writableFs.existsSync;
    writableFs.existsSync = path => (path === undefined || path === null ? false : originalExistsSync(path));
    let device: DeviceModule;
    try {
        device = new DeviceModule(options);
    } finally {
        writableFs.existsSync = originalExistsSync;
    }
    guardErrors(device);
    return device;
}

const ignoreError = (): void => undefined;

/**
 * Network errors (e.g. "getaddrinfo EAI_AGAIN") are emitted asynchronously as "error" events. An EventEmitter
 * without an "error" listener throws them as an uncaught exception and terminates the adapter. So the client of the
 * SDK and - if reachable - its internal MQTT client and socket always get a passive listener.
 *
 * @param device the SDK client
 */
export function guardErrors(device: EventEmitter): void {
    const internal = (device as unknown as { device?: { stream?: unknown } }).device;
    for (const emitter of [device, internal, internal?.stream]) {
        if (emitter && typeof (emitter as EventEmitter).on === 'function') {
            (emitter as EventEmitter).on('error', ignoreError);
        }
    }
}

/**
 * Remove the adapter's listeners after closing the cloud connection.
 *
 * @param device the discarded SDK client
 */
export function detachIotDevice(device: EventEmitter): void {
    // The SDK can still forward transport errors after end() has completed, so the passive listener is set
    // before the adapter's listeners are removed: there is no moment without an "error" listener.
    if (!device.listeners('error').includes(ignoreError)) {
        device.on('error', ignoreError);
    }
    for (const event of device.eventNames()) {
        if (event !== 'error') {
            device.removeAllListeners(event);
        }
    }
    for (const listener of device.listeners('error')) {
        if (listener !== ignoreError) {
            device.removeListener('error', listener as (...args: unknown[]) => void);
        }
    }
}
