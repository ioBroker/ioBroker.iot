/** ioBroker APIs needed to create missing custom service parent folders without replacing existing objects. */
export type CustomServiceHierarchyAdapter = Pick<
    ioBroker.Adapter,
    'FORBIDDEN_CHARS' | 'getObjectAsync' | 'getStateAsync' | 'setObjectNotExistsAsync' | 'log'
>;

/**
 * A dot in a service name denotes a level in the ioBroker object tree. The state ID is already public and must
 * remain unchanged. Only repair explicitly allowed, non-overlapping names: a wildcard allows an intermediate
 * parent to be used as a service itself, and an object cannot be both a folder and a state.
 *
 * @param adapter adapter instance
 * @param type service name without the custom_ prefix
 * @param allowedServices configured services
 */
export async function ensureCustomServiceParents(
    adapter: CustomServiceHierarchyAdapter,
    type: string,
    allowedServices: string[] | string,
): Promise<void> {
    if (!Array.isArray(allowedServices) || allowedServices.includes('*') || !allowedServices.includes(type)) {
        return;
    }
    const parts = type.split('.');
    if (parts.length < 2 || parts.some(part => !part) || type.replace(adapter.FORBIDDEN_CHARS, '_') !== type) {
        return;
    }
    const parents = parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('.'));
    const allowedIds = new Set(allowedServices.map(name => name.replace(adapter.FORBIDDEN_CHARS, '_')));
    if (parents.some(parent => allowedIds.has(parent)) || [...allowedIds].some(name => name.startsWith(`${type}.`))) {
        return;
    }

    try {
        const leaf = await adapter.getObjectAsync(`services.custom_${type}`);
        if (leaf && leaf.type !== 'state') {
            return;
        }
        // Check the whole path before creating anything. Existing state objects or orphaned state values at any
        // proposed parent can be legitimate legacy services; never overwrite them or partially repair that path.
        const missing: string[] = [];
        for (const parent of parents) {
            const id = `services.custom_${parent}`;
            const object = await adapter.getObjectAsync(id);
            if (object) {
                if (object.type !== 'folder' && object.type !== 'channel' && object.type !== 'device') {
                    return;
                }
            } else {
                if (await adapter.getStateAsync(id)) {
                    return;
                }
                missing.push(parent);
            }
        }
        for (const parent of missing) {
            await adapter.setObjectNotExistsAsync(`services.custom_${parent}`, {
                type: 'folder',
                common: { name: parent.split('.').pop()! },
                native: {},
            });
        }
    } catch (error) {
        // Repair of metadata must not interrupt delivery or startup when the objects database is unavailable.
        adapter.log.warn(`Cannot create custom service parent folders for ${type}: ${error as string}`);
    }
}
