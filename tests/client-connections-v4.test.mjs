import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudioModel, settingsDraft, settingsEqual, validateConnectionSettings, catalogRoute, connectionCheckCurrent, resetSettingsPassword, passwordForEndpoint, normalizedImageEndpoint, validateNewSettingsPassword } from '../src/model.js';
import { dictionaries } from '../src/locales.js';
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const settings = (revision = 1) => ({ revision, text: { provider: '', model: '' }, image: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', size: '1024x1536', quality: 'auto', hasKey: true } });
const stateResponse = saved => ({ notes: [], accounts: [], runs: [], settings: saved });
const diagnostic = (target, revision = 1, status = 'ready') => ({ target, kind: target === 'text' ? 'registry' : 'models-directory', status, code: 'fixture', message: 'Static diagnostic', checkedAt: '2026-11-09T12:00:00Z', latencyMs: 4, settingsRevision: revision });

test('public draft projection excludes secrets and readonly fields while preserving custom parameters', () => {
  const value = settings(); value.image.apiKey = 'never-project'; value.image.quality = 'custom-quality';
  const draft = settingsDraft(value);
  assert.equal(JSON.stringify(draft).includes('never-project'), false);
  assert.equal(Object.hasOwn(draft.image, 'hasKey'), false);
  assert.equal(draft.image.quality, 'custom-quality');
  assert.equal(settingsEqual(value, { ...value, revision: 5, image: { ...value.image, hasKey: false } }), true);
});

test('validation rejects malformed endpoints, partial manual routes and control characters; custom parameters remain possible', () => {
  const valid = settingsDraft(settings());
  assert.deepEqual(validateConnectionSettings(valid), {});
  for (const baseUrl of ['not a URL', 'ftp://api.example/v1', 'https://user:password@api.example/v1', 'https://api.example/v1?key=value', 'https://api.example/v1#fragment']) assert.equal(validateConnectionSettings({ ...valid, image: { ...valid.image, baseUrl } }).baseUrl, 'invalidEndpoint');
  assert.equal(validateConnectionSettings({ ...valid, text: { provider: 'local', model: '' } }).textModel, 'routePairRequired');
  assert.equal(validateConnectionSettings({ ...valid, text: { provider: 'local', model: 'm\nsecret' } }).textModel, 'invalidRoute');
  assert.equal(validateConnectionSettings(valid, { hasNewKey: true, clearKey: true }).apiKey, 'keyIntentConflict');
  assert.deepEqual(validateConnectionSettings({ ...valid, image: { ...valid.image, size: 'provider-specific', quality: 'custom' } }), {});
});

test('catalog selection preserves manual IDs and explicitly distinguishes system default', () => {
  const catalog = { defaultSelection: { provider: 'p', model: 'm' }, providers: [{ id: 'p', name: 'Provider', models: [{ id: 'm', name: 'Model' }] }] };
  assert.equal(catalogRoute(catalog, { provider: '', model: '' }).mode, 'default');
  assert.deepEqual(catalogRoute(catalog, {}).selection, catalog.defaultSelection);
  assert.equal(catalogRoute(catalog, { provider: 'p', model: 'm' }).mode, 'catalog');
  assert.equal(catalogRoute(catalog, { provider: 'p', model: 'not-listed' }).mode, 'manual');
  assert.equal(catalogRoute(null, { provider: 'p', model: 'm' }).mode, 'manual');
});

test('component password transitions clear secrets and removal on a different endpoint, retaining equivalent addresses', () => {
  const password = { apiKey: 'new-local-only', clearKey: false };
  assert.equal(passwordForEndpoint(password, 'https://API.EXAMPLE:443/v1/', 'https://api.example/v1'), password);
  assert.deepEqual(passwordForEndpoint(password, 'https://api.example/v1', 'https://api.example/v2'), resetSettingsPassword());
  assert.deepEqual(passwordForEndpoint({ apiKey: '', clearKey: true }, 'https://api.example/v1', 'https://other.example/v1'), resetSettingsPassword());
  assert.equal(normalizedImageEndpoint('https://API.EXAMPLE:443/v1/'), 'https://api.example/v1');
});

test('dirty or different-revision diagnostics are never current', () => {
  assert.equal(connectionCheckCurrent(diagnostic('text'), settings()), true);
  assert.equal(connectionCheckCurrent(diagnostic('text'), settings(), true), false);
  assert.equal(connectionCheckCurrent(diagnostic('text'), settings(2)), false);
});

test('model only loads connection catalog on explicit request and latest catalog response wins', async () => {
  const first = deferred(), second = deferred(); let reads = 0; const calls = [];
  const model = createStudioModel(payload => { calls.push(payload.action); if (payload.action === 'state') return stateResponse(settings()); return ++reads === 1 ? first.promise : second.promise; });
  try {
    await model.refresh(); assert.deepEqual(calls, ['state']);
    const a = model.loadConnectionsCatalog(), b = model.loadConnectionsCatalog();
    second.resolve({ catalog: { providers: [{ id: 'new' }] } }); await b;
    first.resolve({ catalog: { providers: [{ id: 'old' }] } }); await a;
    assert.equal(model.getSnapshot().connectionCatalog.providers[0].id, 'new');
  } finally { model.dispose(); }
});

test('out-of-order checks cannot clear a newer pending request or replace its result', async () => {
  const gates = [deferred(), deferred()]; let index = 0;
  const model = createStudioModel(payload => payload.action === 'state' ? stateResponse(settings()) : gates[index++].promise);
  try {
    await model.refresh(); const old = model.checkConnection('text'), latest = model.checkConnection('text');
    gates[0].resolve({ check: diagnostic('text', 1, 'warning') }); await old;
    assert.equal(model.getSnapshot().pending['check:text'], true);
    assert.equal(model.getSnapshot().connectionChecks.text, null);
    gates[1].resolve({ check: diagnostic('text') }); await latest;
    assert.equal(model.getSnapshot().connectionChecks.text.status, 'ready');
    assert.equal(model.getSnapshot().pending['check:text'], false);
  } finally { model.dispose(); }
});

test('editing invalidates in-flight checks even when the saved revision has not changed', async () => {
  const gate = deferred(); const model = createStudioModel(payload => payload.action === 'state' ? stateResponse(settings()) : gate.promise);
  try {
    await model.refresh(); const work = model.checkConnection('image');
    model.invalidateConnectionChecks(); gate.resolve({ check: diagnostic('image') });
    assert.equal(await work, null); assert.equal(model.getSnapshot().connectionChecks.image, undefined);
    assert.equal(model.getSnapshot().pending['check:image'], false);
  } finally { model.dispose(); }
});

test('refresh rejects regressing settings revisions and discards diagnostics for a new saved revision', async () => {
  let saved = settings(2); const model = createStudioModel(payload => payload.action === 'state' ? stateResponse(saved) : { check: diagnostic('text', 2) });
  try {
    await model.refresh(); await model.checkConnection('text');
    saved = settings(1); await model.refresh(); assert.equal(model.getSnapshot().settings.revision, 2);
    assert.equal(model.getSnapshot().connectionChecks.text.settingsRevision, 2);
    saved = settings(3); await model.refresh(); assert.equal(model.getSnapshot().connectionChecks.text, undefined);
  } finally { model.dispose(); }
});

test('error-status diagnostics are per-card data and never a success or global operation error', async () => {
  const model = createStudioModel(payload => payload.action === 'state' ? stateResponse(settings()) : { check: diagnostic('image', 1, 'error') });
  try {
    await model.refresh(); assert.equal((await model.checkConnection('image')).status, 'error');
    assert.equal(model.getSnapshot().connectionChecks.image.status, 'error');
    assert.equal(model.getSnapshot().error, null);
  } finally { model.dispose(); }
});

test('settings save sends UI authority and baseline revision, clears checks, and never stores a submitted key', async () => {
  const calls = []; const model = createStudioModel(payload => { calls.push(payload); if (payload.action === 'state') return stateResponse(settings()); if (payload.action === 'connections.check') return { check: diagnostic('image') }; return { settings: settings(2) }; });
  try {
    await model.refresh(); await model.checkConnection('image');
    const input = { ...settingsDraft(settings()), image: { ...settingsDraft(settings()).image, apiKey: 'component-local-key' } };
    await model.saveSettings(input);
    assert.equal(calls.at(-1).userAction, true); assert.equal(calls.at(-1).settingsRevision, 1);
    assert.equal(model.getSnapshot().settings.revision, 2); assert.equal(model.getSnapshot().connectionChecks.image, undefined);
    assert.equal(JSON.stringify(model.getSnapshot()).includes('component-local-key'), false);
  } finally { model.dispose(); }
});

test('settings conflict retains public configuration, makes no retry and sanitizes errors that echo a password', async () => {
  let writes = 0; const model = createStudioModel(payload => { if (payload.action === 'state') return stateResponse(settings()); writes++; throw Object.assign(new Error('server echoed private-password'), { code: 'conflict' }); });
  try {
    await model.refresh(); const draft = { ...settingsDraft(settings()), image: { ...settingsDraft(settings()).image, apiKey: 'private-password' } };
    assert.equal(await model.saveSettings(draft), null); assert.equal(writes, 1);
    assert.equal(draft.image.apiKey, 'private-password');
    assert.equal(model.getSnapshot().settings.revision, 1); assert.equal(model.getSnapshot().settingsError.code, 'settings-conflict');
    assert.equal(JSON.stringify(model.getSnapshot()).includes('private-password'), false);
  } finally { model.dispose(); }
});

test('invalid settings never reach RPC and pending saves prevent saved-config tests', async () => {
  const gate = deferred(); let writes = 0; const model = createStudioModel(payload => { if (payload.action === 'state') return stateResponse(settings()); writes++; return gate.promise; });
  try {
    await model.refresh(); const draft = settingsDraft(settings());
    assert.equal(await model.saveSettings({ ...draft, text: { provider: 'p', model: '' } }), null); assert.equal(writes, 0);
    const save = model.saveSettings(draft); assert.equal(await model.checkConnection('image'), null); assert.equal(writes, 1);
    gate.resolve({ settings: settings(2) }); await save;
  } finally { model.dispose(); }
});

test('disposal aborts catalog and checks, ignores late results and does not publish errors', async () => {
  const signals = [], gates = [];
  const model = createStudioModel((payload, signal) => { if (payload.action === 'state') return stateResponse(settings()); signals.push(signal); const gate = deferred(); gates.push(gate); return gate.promise; });
  await model.refresh(); const catalog = model.loadConnectionsCatalog(), check = model.checkConnection('image');
  const snapshot = model.getSnapshot(); model.dispose();
  assert.equal(signals.every(signal => signal.aborted), true);
  gates[0].resolve({ catalog: { providers: [] } }); gates[1].resolve({ check: diagnostic('image') }); await Promise.all([catalog, check]);
  assert.equal(model.getSnapshot(), snapshot);
});

test('new password validation stays local and rejects invalid keys without including their value in state', async () => {
  assert.equal(validateNewSettingsPassword('x'.repeat(8192)), null);
  assert.equal(validateNewSettingsPassword('x'.repeat(8193)), 'invalidApiKey');
  assert.equal(validateNewSettingsPassword('key\nprivate'), 'invalidApiKey');
  let writes = 0;
  const model = createStudioModel(payload => { if (payload.action === 'state') return stateResponse(settings()); writes++; return { settings: settings(2) }; });
  try {
    await model.refresh();
    assert.equal(await model.saveSettings({ image: { apiKey: 'key\nprivate' } }), null);
    assert.equal(writes, 0); assert.equal(JSON.stringify(model.getSnapshot()).includes('private'), false);
    await model.saveSettings({ image: { apiKey: 'valid-local' } });
    assert.equal(writes, 1); assert.equal(model.getSnapshot().settings.revision, 2);
  } finally { model.dispose(); }
});

test('save response older than a concurrent refresh retains the newer configuration and reports conflict', async () => {
  const gate = deferred(); let saved = settings();
  const model = createStudioModel(payload => payload.action === 'state' ? stateResponse(saved) : gate.promise);
  try {
    await model.refresh(); const work = model.saveSettings(settingsDraft(settings()));
    saved = settings(3); await model.refresh();
    gate.resolve({ settings: settings(2) }); assert.equal(await work, null);
    assert.equal(model.getSnapshot().settings.revision, 3);
    assert.equal(model.getSnapshot().settingsError.code, 'settings-conflict');
  } finally { model.dispose(); }
});

test('connection labels have matching bilingual keys and placeholders', () => {
  assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort());
  for (const key of Object.keys(dictionaries.zh)) assert.deepEqual([...dictionaries.zh[key].matchAll(/\{(\w+)\}/g)].map(item => item[1]).sort(), [...dictionaries.en[key].matchAll(/\{(\w+)\}/g)].map(item => item[1]).sort(), key);
});
