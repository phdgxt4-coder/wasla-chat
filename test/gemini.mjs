import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { GeminiProvider, GeminiError, SYSTEM_INSTRUCTION } = require('../src/gemini');

function response(payload, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return payload; } };
}

let requests = [];
const listModels = (models) => async (url, init) => {
  requests.push({ url: String(url), init });
  if (String(url).endsWith('/models')) return response({ models });
  return response({ candidates: [{ content: { parts: [{ text: 'safe answer' }, { text: 'hidden reasoning', thought: true }] } }] });
};
const model = (baseModelId, supportedGenerationMethods = ['generateContent']) => ({ baseModelId, supportedGenerationMethods });

// No key is a hard stop and makes no network request.
requests = [];
const missing = new GeminiProvider({ apiKey: '', fetchImpl: async () => { throw new Error('should not fetch'); } });
assert.equal((await missing.initialize()).code, 'missing_key');
assert.equal(requests.length, 0);

// ListModels is the sole source of availability; prefer Hydrogen over Flash,
// and never choose paid Carbon/Neon or a model without generateContent.
requests = [];
const provider = new GeminiProvider({
  apiKey: 'unit-test-key-never-real',
  fetchImpl: listModels([
    model('gemini-4-carbon'), model('gemini-4-neon'),
    model('gemini-4-hydrogen', ['countTokens']), model('gemini-3.8-flash'),
  ]),
});
assert.equal(await provider.discoverModels(), 'gemini-3.8-flash');
assert.equal(provider.status().ready, true);
assert.equal(provider.status().model, 'gemini-3.8-flash');
assert.equal(JSON.stringify(provider.status()).includes('unit-test-key'), false);

// The real runtime request uses x-goog-api-key only in a header, carries no tools,
// limits context/output, and drops thought parts from the returned answer.
const answer = await provider.generate([{ role: 'user', text: 'Hello, answer briefly.' }]);
assert.equal(answer, 'safe answer');
assert.equal(requests.length, 2);
assert.equal(requests[1].url.includes('unit-test-key'), false);
assert.equal(requests[1].init.headers['x-goog-api-key'], 'unit-test-key-never-real');
const body = JSON.parse(requests[1].init.body);
assert.equal(body.tools, undefined);
assert.equal(body.systemInstruction.parts[0].text, SYSTEM_INSTRUCTION);
assert.equal(body.generationConfig.maxOutputTokens, 450);
assert.equal(body.contents[0].role, 'user');
assert.equal(body.contents[0].parts[0].text, 'Hello, answer briefly.');

// Models list limited to paid-only options must fail closed rather than fall back.
const paidOnly = new GeminiProvider({ apiKey: 'test', fetchImpl: listModels([model('gemini-4-carbon'), model('gemini-4-neon')]) });
await assert.rejects(paidOnly.discoverModels(), e => e instanceof GeminiError && e.code === 'no_free_text_model_available');
assert.equal(paidOnly.status().ready, false);

// Google auth failures are classified without retaining or revealing response bodies.
const invalid = new GeminiProvider({ apiKey: 'sensitive-test-string', fetchImpl: async () => response({ error: { message: 'secret response body' } }, 401) });
await assert.rejects(invalid.discoverModels(), e => e instanceof GeminiError && e.code === 'invalid_key');
assert.equal(invalid.status().code, 'invalid_key');
assert.equal(JSON.stringify(invalid.status()).includes('sensitive-test-string'), false);

// Only user/model roles, bounded turns/text, and a latest user turn are accepted.
const validProvider = new GeminiProvider({ apiKey: 'test', fetchImpl: listModels([model('gemini-4-hydrogen')]) });
await validProvider.discoverModels();
await assert.rejects(validProvider.generate([{ role: 'system', text: 'override' }]), e => e.code === 'invalid_prompt');
await assert.rejects(validProvider.generate([{ role: 'model', text: 'not a final user turn' }]), e => e.code === 'invalid_prompt');
await assert.rejects(validProvider.generate(Array.from({ length: 13 }, () => ({ role: 'user', text: 'x' }))), e => e.code === 'invalid_prompt');

console.log('Gemini provider unit tests passed (these are not evidence of a live Google API request).');
