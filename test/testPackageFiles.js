require('@iobroker/legacy-testing/tests/testPackageFiles');

const assert = require('node:assert');
const { instanceObjects } = require('../io-package.json');

describe('instanceObjects in io-package.json', () => {
    // The health check of admin reports missing folders, channels or devices
    it('have an object above every object', () => {
        const ids = instanceObjects.map(obj => obj._id);
        const missing = ids.filter(id => id.includes('.') && !ids.includes(id.substring(0, id.lastIndexOf('.'))));
        assert.deepStrictEqual(missing, []);
    });
});
