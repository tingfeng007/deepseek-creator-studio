import test from 'node:test';
import assert from 'node:assert/strict';
import { groupWritingDiagnostics, writingDiagnosticCounts, writingBlocked, writingNeedsReview, writingAdoptionReasons, writingTextSnapshot, changedWritingFields, writingRevisionComparison, createStudioModel } from '../src/model.js';
import { dictionaries } from '../src/locales.js';

const issue = severity => ({ id: severity + '-rule', severity, field: 'body', message: severity + ' finding' });
const report = (severities = [], extra = {}) => ({ decision: 'pass', contentHash: 'after-id', local: { passed: 12, total: 12, issues: severities.map(issue) }, editorial: { checks: ['audience', 'usefulness', 'structure', 'voice', 'claims', 'promise'].map(criterion => ({ criterion, status: 'pass' })) }, ...extra });
const text = () => ({ title: 'Initial title', titles: ['First option', 'Second option'], body: 'Opening\n\nA useful step.', topics: ['example', 'steps'], pages: [{ id: 'cover', heading: 'Cover', copy: 'Question' }, { id: 'step-1', heading: 'Step one', copy: 'Do this\nCheck this' }, { id: 'step-2', heading: 'Step two', copy: 'Verify result' }] });
const repairedRun = () => {
  const before = text(), after = text(); after.body += '\n\nA boundary.';
  return { id: 'repair-run', stage: 'full', status: 'completed', result: structuredClone(after), writing: { state: 'finished', repairCount: 1, report: report(['info']), revision: { before, beforeReport: report(['warn', 'info']), applied: true, after: structuredClone(after), afterHash: 'after-id' } } };
};

test('diagnostics separate context from actionable findings without rewriting historical counts', () => {
  const saved = report(['info', 'warn', 'block', 'info']), original = structuredClone(saved);
  const groups = groupWritingDiagnostics(saved);
  assert.equal(groups.block.length, 1); assert.equal(groups.warn.length, 1); assert.equal(groups.info.length, 2);
  assert.equal(groups.info[0], saved.local.issues[0]);
  assert.deepEqual(writingDiagnosticCounts(saved), { block: 1, warn: 1, info: 2 });
  assert.deepEqual(saved, original);
  assert.deepEqual(writingDiagnosticCounts(null), { block: 0, warn: 0, info: 0 });
});

test('context alone does not require human review; saved decisions and editorial findings remain authoritative', () => {
  const run = { writing: { state: 'finished', report: report(['info']) } };
  assert.equal(writingNeedsReview(run), false); assert.equal(writingBlocked(run), false); assert.deepEqual(writingAdoptionReasons(run), []);
  run.writing.report = report(['warn']);
  assert.equal(writingNeedsReview(run), true); assert.equal(writingBlocked(run), false);
  assert.deepEqual(writingAdoptionReasons(run), [{ key: 'writingReasonWarn', count: 1 }]);
  run.writing.report = report(['info'], { decision: 'human' });
  assert.equal(writingNeedsReview(run), true); assert.deepEqual(writingAdoptionReasons(run), [{ key: 'writingReasonDecision' }]);
  run.writing.report = report(['info']); run.writing.report.editorial.checks[2].status = 'revise';
  assert.equal(writingNeedsReview(run), true); assert.deepEqual(writingAdoptionReasons(run), [{ key: 'writingReasonEditorial', count: 1 }]);
  run.writing.report = report(['block']); assert.equal(writingBlocked(run), true);
  assert.deepEqual(writingAdoptionReasons(run), [{ key: 'writingReasonBlock', count: 1 }]);
  run.writing.report = report(['info']); run.writing.state = 'blocked';
  assert.equal(writingBlocked(run), true); assert.deepEqual(writingAdoptionReasons(run), [{ key: 'writingReasonBlockedState' }]);
  run.writing = {}; assert.equal(writingNeedsReview(run), true); assert.deepEqual(writingAdoptionReasons(run), [{ key: 'writingReasonPending' }]);
});

test('changed fields cover title alternatives, body and topics while pairing reordered pages by stable id', () => {
  const before = text(), after = text();
  after.title = 'Revised title'; after.titles[1] = 'Revised option'; after.body += '\n\nNew paragraph'; after.topics = ['steps', 'example'];
  after.pages = [after.pages[2], after.pages[0], after.pages[1]];
  after.pages[2].copy = 'Changed action\nChanged check';
  after.pages[0].heading = 'Changed result heading';
  const original = structuredClone(before), fields = changedWritingFields(before, after);
  assert.deepEqual(fields.map(field => field.key), ['title', 'titles', 'body', 'topics', 'pages:step-1:copy', 'pages:step-2:heading']);
  assert.deepEqual(fields.find(field => field.pageId === 'step-1'), { key: 'pages:step-1:copy', field: 'copy', pageId: 'step-1', before: 'Do this\nCheck this', after: 'Changed action\nChanged check' });
  assert.equal(fields.find(field => field.field === 'titles').before, 'First option\nSecond option');
  assert.equal(fields.find(field => field.field === 'body').after, after.body);
  assert.equal(fields.find(field => field.field === 'topics').after, 'steps\nexample');
  assert.deepEqual(before, original);
});

test('unchanged content, image metadata and page reordering do not invent changed text fields', () => {
  const before = text(), after = text(); after.pages.reverse(); after.pages[0].assetId = 'new-image'; after.design = { style: 'new' };
  assert.deepEqual(changedWritingFields(before, after), []);
  after.pages = after.pages.filter(page => page.id !== 'step-1'); after.pages.push({ id: 'step-3', heading: 'New step', copy: 'New action' });
  const fields = changedWritingFields(before, after);
  assert.deepEqual(fields.map(field => field.key), ['pages:step-1:heading', 'pages:step-1:copy', 'pages:step-3:heading', 'pages:step-3:copy']);
  assert.equal(fields[0].after, ''); assert.equal(fields[2].before, '');
});

test('text snapshot rejects incomplete or ambiguous stable ids and excludes source, design and assets', () => {
  const candidate = { ...text(), materials: 'private source', design: { style: 'extra' } }; candidate.pages[0].rawAssetId = 'image';
  assert.deepEqual(writingTextSnapshot(candidate), text());
  for (const patch of [{ titles: undefined }, { body: null }, { topics: [null] }, { pages: [{ id: 'duplicate', heading: 'one', copy: 'one' }, { id: 'duplicate', heading: 'two', copy: 'two' }] }, { pages: [{ heading: 'No id', copy: '' }] }]) {
    assert.equal(writingTextSnapshot({ ...text(), ...patch }), null);
    assert.deepEqual(changedWritingFields(text(), { ...text(), ...patch }), []);
  }
});

test('applied comparison requires exact saved after text and counts only a matching server report identifier', () => {
  const run = repairedRun(), comparison = writingRevisionComparison(run);
  assert.equal(comparison.status, 'available'); assert.deepEqual(comparison.fields.map(field => field.key), ['body']);
  assert.deepEqual(comparison.beforeCounts, { block: 0, warn: 1, info: 1 }); assert.deepEqual(comparison.afterCounts, { block: 0, warn: 0, info: 1 });
  run.writing.report.contentHash = 'old-report-id';
  assert.equal(writingRevisionComparison(run).status, 'available'); assert.equal(writingRevisionComparison(run).afterCounts, null);
  delete run.writing.report;
  assert.equal(writingRevisionComparison(run).afterCounts, null);
});

test('each compared text field participates in stale-candidate protection while image-only metadata is ignored', () => {
  const edits = [value => value.title += ' edited', value => value.titles.push('extra'), value => value.body += '\nedit', value => value.topics.push('extra'), value => value.pages[1].heading += ' edited', value => value.pages[1].copy += ' edited', value => value.pages.reverse()];
  for (const edit of edits) {
    const run = repairedRun(); edit(run.result);
    assert.deepEqual(writingRevisionComparison(run), { status: 'mismatch', fields: [], beforeCounts: { block: 0, warn: 1, info: 1 } });
  }
  const run = repairedRun(); run.result.pages[0].assetId = 'new'; run.result.review = { summary: 'new', issues: [] };
  assert.equal(writingRevisionComparison(run).status, 'available');
});

test('failed repair never exposes an after result or after counts, even with a leftover snapshot', () => {
  const run = repairedRun(); run.writing.revision.applied = false;
  const comparison = writingRevisionComparison(run);
  assert.deepEqual(comparison, { status: 'not-applied', fields: [], beforeCounts: { block: 0, warn: 1, info: 1 } });
});

test('historical and incomplete repairs do not fabricate comparison from bodyDraft', () => {
  for (const change of [run => delete run.writing.revision, run => delete run.writing.revision.after, run => delete run.writing.revision.before, run => delete run.writing.revision.afterHash]) {
    const run = repairedRun(); run.writing.bodyDraft = { title: 'Unrelated body draft', opening: 'Initial draft' }; change(run);
    const comparison = writingRevisionComparison(run); assert.equal(comparison.status, 'unavailable'); assert.deepEqual(comparison.fields, []);
  }
  assert.deepEqual(writingRevisionComparison({ stage: 'review', writing: { repairCount: 0, bodyDraft: text() } }), { status: 'none', fields: [] });
  assert.equal(writingRevisionComparison({ writing: { steps: [{ key: 'repair', status: 'failed' }] } }).status, 'unavailable');
});

test('pure helper handles long multiline text without truncating or deriving character diffs or scores', () => {
  const run = repairedRun(); run.writing.revision.after.body = 'Line\n'.repeat(20000); run.result.body = run.writing.revision.after.body;
  const comparison = writingRevisionComparison(run);
  assert.equal(comparison.fields[0].after, run.result.body); assert.equal(Object.hasOwn(comparison, 'score'), false);
  assert.deepEqual(Object.keys(comparison.fields[0]), ['key', 'field', 'before', 'after']);
});

test('info-only candidates remain adoptable, but block and dirty candidate protections still prevent calls', async () => {
  const calls = [], run = repairedRun(); run.noteId = 'post'; run.baseRevision = 1;
  const saved = { id: 'post', revision: 1, title: 'Saved', body: '', idea: '', topics: [], pages: [], status: 'writing', createdAt: '2026-11-09', updatedAt: '2026-11-09' };
  const model = createStudioModel(async payload => {
    calls.push(payload);
    if (payload.action === 'create') return { note: structuredClone(saved) };
    if (payload.action === 'run.read') return { run: structuredClone(run) };
    if (payload.action === 'run.adopt') return { note: { ...saved, revision: 2 } };
    throw new Error('Unexpected action ' + payload.action);
  }, 10000);
  try {
    await model.create(); await model.readRun(run.id); assert.ok(await model.adopt(run.id));
    assert.equal(calls.filter(value => value.action === 'run.adopt').length, 1);
    run.writing.report = report(['block']); await model.readRun(run.id); assert.equal(await model.adopt(run.id), null);
    run.writing.report = report(['info']); await model.readRun(run.id); model.change(saved.id, { body: 'Unsaved editor change' }); assert.equal(await model.adopt(run.id), null);
    assert.equal(calls.filter(value => value.action === 'run.adopt').length, 1);
  } finally { model.dispose(); }
});

test('new diagnostic and comparison labels have matching zh/en keys', () => {
  const keys = Object.keys(dictionaries.zh).filter(key => /^(writingReportHistory|writingDiagnostic|writingGroup|writingReason|writingComparison|writingBefore$|writingAfter$|writingInitialFindings)/u.test(key));
  assert.ok(keys.length >= 25);
  for (const key of keys) { assert.equal(typeof dictionaries.en[key], 'string', key); assert.ok(dictionaries.en[key].length > 0, key); }
});
