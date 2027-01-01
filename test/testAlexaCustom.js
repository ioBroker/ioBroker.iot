const assert = require('node:assert/strict');
const AlexaCustom = require('../build/lib/alexaCustom').default;

/**
 * Adapter as far as the custom skill needs it
 *
 * @param onWrite called when a state is published and before the write is confirmed, as a fast script would see it
 */
function fakeAdapter(onWrite) {
    return {
        config: {},
        states: {},
        log: { debug() {}, info() {}, warn() {}, error() {} },
        getForeignStateAsync: async () => null,
        setState(id, val) {
            this.states[id] = val;
        },
        async setStateAsync(id, val) {
            this.states[id] = val;
            onWrite?.(id, val);
            // the confirmation of the database comes later than the event for the script
            await new Promise(resolve => setTimeout(resolve, 20));
        },
    };
}

const intentRequest = (text, sessionId = 'amzn1.echo-api.session.1') => ({
    customSkillV2: true,
    session: { sessionId, new: true, user: { userId: 'user' } },
    request: {
        type: 'IntentRequest',
        requestId: 'request',
        dialogState: 'STARTED',
        intent: { name: 'queryIntent', slots: { query: { name: 'query', value: text } } },
    },
});

describe('Alexa custom skill', () => {
    it('takes the answer of a script that is faster than the confirmation of the written command (#675)', async () => {
        const adapter = fakeAdapter((id, val) => {
            if (id === 'smart.lastCommandObj') {
                const { sessionId, words } = JSON.parse(val);
                custom.setResponse(
                    JSON.stringify({ sessionId, responseText: `Answer to ${words.join(' ')}`, shouldEndSession: false }),
                );
            }
        });
        const custom = new AlexaCustom(adapter);
        const result = await custom.process(intentRequest('today'), true);
        assert.equal(result.response.outputSpeech.text, 'Answer to today');
        assert.equal(result.response.shouldEndSession, false);
        // the timeout must not replace the answer afterwards
        await new Promise(resolve => setTimeout(resolve, 300));
        assert.equal(adapter.states['smart.lastResponse'], 'Answer to today');
        custom.deleteSession('amzn1.echo-api.session.1');
    });

    it('takes an answer that comes within 200 ms after the command was written', async () => {
        const custom = new AlexaCustom(
            fakeAdapter(id => {
                if (id === 'smart.lastCommandObj') {
                    setTimeout(() => custom.setResponse('Plain answer'), 120);
                }
            }),
        );
        const result = await custom.process(intentRequest('today'), true);
        assert.equal(result.response.outputSpeech.text, 'Plain answer');
        custom.deleteSession('amzn1.echo-api.session.1');
    });

    it('says that the text cannot be processed if nobody answers', async () => {
        const custom = new AlexaCustom(fakeAdapter());
        custom.setLanguage('en');
        const result = await custom.process(intentRequest('today'), true);
        assert.equal(result.response.outputSpeech.text, 'Processing of queryIntent today is not possible!');
        custom.deleteSession('amzn1.echo-api.session.1');
    });

    it('survives that the user closes the session while the script still works', async () => {
        const custom = new AlexaCustom(fakeAdapter());
        custom.setLanguage('en');
        const pending = custom.process(intentRequest('today'), true);
        setTimeout(() => custom.deleteSession('amzn1.echo-api.session.1'), 60);
        const result = await pending;
        assert.equal(result.response.outputSpeech.text, 'Processing of queryIntent today is not possible!');
    });

    it('tells who speaks if Alexa recognized the voice (#83)', async () => {
        const adapter = fakeAdapter();
        const custom = new AlexaCustom(adapter);
        const request = intentRequest('today');
        request.context = { System: { device: { deviceId: 'device' }, person: { personId: 'amzn1.ask.person.1' } } };
        await custom.process(request, true);
        assert.equal(JSON.parse(adapter.states['smart.lastCommandObj']).personId, 'amzn1.ask.person.1');

        await custom.process(intentRequest('today'), true);
        assert.ok(!('personId' in JSON.parse(adapter.states['smart.lastCommandObj'])));
        custom.deleteSession('amzn1.echo-api.session.1');
    });
});
