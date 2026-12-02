const assert = require('node:assert');
const { licenseNotice, EXPIRING_DAYS } = require('../build/lib/licenseNotice');

const DAY = 24 * 3_600_000;
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const endIn = ms => new Date(NOW + ms);

describe('licenseNotice', () => {
    it('says nothing while the license runs for longer', () => {
        assert.strictEqual(licenseNotice(endIn(365 * DAY), NOW), null);
        assert.strictEqual(licenseNotice(endIn(EXPIRING_DAYS * DAY + 1000), NOW), null);
    });

    it('reports a license that ends within seven days as expiring', () => {
        assert.deepStrictEqual(licenseNotice(endIn(EXPIRING_DAYS * DAY), NOW), { kind: 'expiring', days: 7 });
        assert.deepStrictEqual(licenseNotice(endIn(3 * DAY - 1000), NOW), { kind: 'expiring', days: 3 });
        assert.deepStrictEqual(licenseNotice(endIn(1000), NOW), { kind: 'expiring', days: 1 });
    });

    it('reports an ended license as expired, not as about to expire', () => {
        assert.deepStrictEqual(licenseNotice(endIn(0), NOW), { kind: 'expired', days: 0 });
        assert.deepStrictEqual(licenseNotice(endIn(-10 * DAY - 1000), NOW), { kind: 'expired', days: 10 });
        // what iobroker.pro answered for an end of 2023 before it stopped reporting old ones
        assert.deepStrictEqual(licenseNotice(new Date('2023-02-21T22:59:59.000Z'), NOW), {
            kind: 'expired',
            days: 1379,
        });
    });

    it('says nothing about a date that cannot be read', () => {
        assert.strictEqual(licenseNotice(new Date('--'), NOW), null);
    });
});
