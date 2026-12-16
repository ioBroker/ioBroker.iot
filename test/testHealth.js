const assert = require('node:assert');
const { healthFindings } = require('../build/lib/health');

const DAY = 24 * 3_600_000;
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0);
const at = ms => new Date(NOW + ms).toISOString();
const ok = { validTill: at(365 * DAY), loginRejected: false, accountShared: false };

describe('Findings for the system health of admin', () => {
    it('reports nothing while all is well, or the license is not known yet', () => {
        assert.deepStrictEqual(healthFindings(ok, NOW), []);
        assert.deepStrictEqual(healthFindings({ ...ok, validTill: null }, NOW), []);
        // without a license there is nothing to renew
        assert.deepStrictEqual(healthFindings({ ...ok, validTill: '--' }, NOW), []);
    });

    it('warns before the license ends and reports an ended one as an error', () => {
        const [soon] = healthFindings({ ...ok, validTill: at(3 * DAY) }, NOW);
        assert.strictEqual(soon.check, 'licenseExpires');
        assert.strictEqual(soon.severity, 'warning');
        assert.strictEqual(soon.link, 'https://iobroker.pro');
        assert.strictEqual(soon.message.en, `The ioBroker.pro license of the iot adapter ends on ${new Date(NOW + 3 * DAY).toLocaleDateString('en', { timeZone: 'UTC' })}`);
        assert.ok(soon.message.de.startsWith('Die ioBroker.pro-Lizenz des iot-Adapters endet am 19.12.2026'), soon.message.de);
        const [ended] = healthFindings({ ...ok, validTill: at(-2 * DAY) }, NOW);
        assert.strictEqual(ended.check, 'licenseExpired');
        assert.strictEqual(ended.severity, 'error');
    });

    it('reports a rejected login and an account that another system uses', () => {
        const findings = healthFindings({ ...ok, loginRejected: true, accountShared: true }, NOW);
        assert.deepStrictEqual(
            findings.map(f => [f.check, f.severity, f.lens]),
            [
                ['loginRejected', 'error', 'config'],
                ['accountShared', 'error', 'running'],
            ],
        );
        // every text in every language
        for (const finding of findings) {
            for (const texts of [finding.title, finding.message]) {
                assert.strictEqual(Object.keys(texts).length, 11);
                assert.ok(Object.values(texts).every(text => text && !text.includes('%s')));
            }
        }
    });
});
