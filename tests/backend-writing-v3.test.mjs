import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioService, domainSpec, toolParameters, legacyToolParameters, writingSchema } from '../src/store.js';
import { contentHash } from '../src/writing-system.js';
import { createAIService, parseCandidate } from '../src/ai.js';
import { bodyDraft, stageValue } from './writing-fixtures.mjs';

const clone = value => structuredClone(value);
function database() {
  const tables = new Map(Object.keys(domainSpec.tables).map(name => [name, new Map()]));
  const db = { tables, beforePut: undefined, commits: [], table(name) { const records = tables.get(name); return { get: id => clone(records.get(id)), entries: () => clone(records).entries(), async put(id, value) { const parsed = domainSpec.tables[name].valueSchema.parse(value); await db.beforePut?.(name, clone(parsed)); records.set(id, clone(parsed)); db.commits.push({ table: name, value: clone(parsed) }); } }; }, async close() {} };
  return db;
}
function harness(output = stageValue, { modelInfo, initialSelection = { provider: 'fixture-weak', model: 'small-exact', reasoningEffort: 'low' } } = {}) {
  const calls = [], selections = [], handles = [], db = database();
  let selectionsRead = 0, modelResolves = 0;
  const ctx = {
    agentDefaultModel: { currentSelection() { selectionsRead++; return clone(initialSelection); } },
    llm: { async resolveModelInfo(provider, model) { modelResolves++; assert.equal(provider, 'fixture-weak'); assert.equal(model, 'small-exact'); return clone(modelInfo); } },
    sessionPersistence: { async flush() {} },
    agents: { async create(options) {
      const events = []; let payload, cancelled = false;
      const agent = {
        model: { select(selection) { selections.push(clone(selection)); } }, session: { snapshotEvents: () => events },
        followup(message) { payload = JSON.parse(message.content[0].text); events.push({ type: 'user/message', data: message }); },
        cancel() { cancelled = true; },
        async whenIdle() {
          calls.push({ payload, options, saved: clone([...db.tables.get('runs').values()].find(run => options.sessionId.startsWith(`creator-${run.id}-`))) });
          const value = await output(payload, calls.length, options);
          if (cancelled || options.signal.aborted) return;
          if (value?.transportError) {
            if (value.partialText) events.push({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: value.partialText }] } } });
            events.push({ type: 'turn/end', data: { reason: { kind: 'error', error: value.transportError } } }); return;
          }
          const limited = value && Object.hasOwn(value, 'maxTokensText');
          const raw = limited ? value.maxTokensText : typeof value === 'string' ? value : JSON.stringify(value);
          events.push({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text: raw }] }, ...(limited && value.interrupted ? { interrupted: true } : {}) } });
          events.push({ type: 'turn/end', data: { reason: { kind: limited ? 'max-tokens' : 'completed' } } });
        },
      };
      const policies = {};
      options.setup({ tools: { restrict(value) { policies.restrict = value; }, guard(fn) { policies.guard = fn; } }, systemPrompt: { suppressRuntimeContext() {}, section(value) { policies.system = value; } }, on(name, fn) { policies[name] = fn; } }, agent);
      assert.deepEqual(policies.restrict, { allow: [] }); assert.ok(policies.guard({}));
      assert.equal(policies.system.complete, true);
      const { maxTokens, ...optionSelection } = options.agentOptions;
      assert.equal(maxTokens, 12000); assert.deepEqual(selections.at(-1), optionSelection, 'Agent options and model selector use the same concrete selection');
      handles.push({ options, policies, disposed: false }); const record = handles.at(-1);
      return { agent, async dispose() { record.disposed = true; } };
    } },
  };
  const service = new StudioService(db, { ai: createAIService(ctx) });
  return { ctx, db, service, calls, handles, selections, get selectionsRead() { return selectionsRead; }, get modelResolves() { return modelResolves; } };
}
async function run(h, input = {}) {
  const started = await h.service.operate({ action: 'run.start', stage: 'full', brief: '给新手写一篇图文教程', ...input });
  await h.service.runner.wait(started.run.id);
  return (await h.service.operate({ action: 'run.read', id: started.run.id })).run;
}

test('four independent restricted Agents persist each artifact before the next call and capture one exact route', async () => {
  const h = harness();
  const result = await run(h, { recipe: 'checklist', materials: '用户提供的资料，仅检查来源出现。' });
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal(result.input.recipe, 'checklist'); assert.equal(result.input.materials, '用户提供的资料，仅检查来源出现。');
  assert.deepEqual(h.calls.map(call => call.payload.stage), ['plan', 'draft', 'package', 'review']);
  assert.equal(h.selectionsRead, 1); assert.equal(h.modelResolves, 1);
  assert.ok(h.selections.every(value => value.provider === 'fixture-weak' && value.model === 'small-exact' && value.reasoningEffort === 'low'));
  assert.equal(new Set(h.handles.map(handle => handle.options.sessionId)).size, 4); assert.ok(h.handles.every(handle => handle.disposed));
  assert.ok(h.calls[1].saved.writing.plan); assert.ok(h.calls[2].saved.writing.bodyDraft); assert.ok(h.calls[3].saved.result.body);
  assert.equal(h.calls[3].saved.writing.report.local.issues.length, 0);
  for (const call of h.calls) assert.equal(call.saved.writing.steps.at(-1).status, 'running');
  assert.equal(result.result.body, [bodyDraft.opening, ...bodyDraft.blocks.map(block => block.text), bodyDraft.closing].join('\n\n'));
  assert.equal(result.writing.recipeId, 'checklist'); assert.equal(result.writing.calls, 4);
  const summary = (await h.service.operate({ action: 'state' })).runs[0];
  assert.deepEqual(Object.keys(summary.writing).sort(), ['calls', 'recipeId', 'repairCount', 'state', 'version']);
  assert.ok(!JSON.stringify(summary).includes('用户提供的资料')); assert.equal(summary.result, undefined);
  await h.service.close();
});

const routeOnly = { provider: 'fixture-weak', model: 'small-exact' };
const reasoningInfo = ids => ({ reasoning: { efforts: ids.map(id => ({ id, name: id })), defaultEffort: ids.includes('high') ? 'high' : ids[0] } });

test('declared off/low capabilities select and durably record stage efforts without changing route or defaults', async () => {
  const h = harness(stageValue, { modelInfo: reasoningInfo(['off', 'low', 'high']), initialSelection: routeOnly });
  const originalSettings = clone(h.service.settings());
  const result = await run(h);
  assert.equal(result.status, 'completed', JSON.stringify(result)); assert.equal(result.writing.calls, 4);
  assert.deepEqual(h.selections.map(selection => selection.reasoningEffort), ['low', 'off', 'off', 'low']);
  assert.deepEqual(result.writing.sessions.map(session => session.reasoningEffort), ['low', 'off', 'off', 'low']);
  assert.ok(h.selections.every(selection => selection.provider === routeOnly.provider && selection.model === routeOnly.model));
  assert.deepEqual(result.modelSelection, routeOnly, 'top-level strict selection retains route only');
  assert.equal(h.selectionsRead, 1); assert.equal(h.modelResolves, 1);
  assert.match(result.writing.warnings[0], /分步推理档位/); assert.match(result.writing.warnings[0], /不代表.*计费上限/);
  for (const call of h.calls) assert.equal(call.saved.writing.sessions.at(-1).reasoningEffort, call.options.agentOptions.reasoningEffort);
  assert.deepEqual(h.service.settings(), originalSettings); await h.service.close();
});

test('models without declared off capability retain omitted effort instead of guessing a low or none setting', async () => {
  for (const modelInfo of [undefined, reasoningInfo(['low', 'high']), reasoningInfo(['none', 'low', 'high'])]) {
    const h = harness(stageValue, { modelInfo, initialSelection: routeOnly });
    const result = await run(h);
    assert.equal(result.status, 'completed');
    assert.ok(h.selections.every(selection => !Object.hasOwn(selection, 'reasoningEffort')));
    assert.ok(h.handles.every(handle => !Object.hasOwn(handle.options.agentOptions, 'reasoningEffort')));
    assert.ok(result.writing.sessions.every(session => !Object.hasOwn(session, 'reasoningEffort')));
    assert.equal(result.writing.warnings.length, 0); await h.service.close();
  }
});

test('off-capable model without low uses off for all writing stages while explicit user effort remains untouched', async () => {
  const offOnly = harness(stageValue, { modelInfo: reasoningInfo(['off', 'high']), initialSelection: routeOnly });
  const result = await run(offOnly);
  assert.equal(result.status, 'completed'); assert.ok(offOnly.selections.every(selection => selection.reasoningEffort === 'off'));
  assert.ok(result.writing.sessions.every(session => session.reasoningEffort === 'off')); await offOnly.service.close();
  const explicit = harness(stageValue, { modelInfo: reasoningInfo(['off', 'low', 'high']), initialSelection: { ...routeOnly, reasoningEffort: 'high' } });
  const preserved = await run(explicit);
  assert.equal(preserved.status, 'completed'); assert.ok(explicit.selections.every(selection => selection.reasoningEffort === 'high'));
  assert.ok(preserved.writing.sessions.every(session => session.reasoningEffort === 'high'));
  assert.equal(preserved.writing.warnings.length, 0); await explicit.service.close();
});

test('correction, repair and recheck retain their stage effort and seven-call budget', async () => {
  const h = harness(prompt => {
    if (prompt.stage === 'plan' && !prompt.correction) return '{}';
    const value = stageValue(prompt);
    if (prompt.stage === 'package') value.pages[1].copy = '超长文案'.repeat(50);
    if (prompt.stage === 'repair') return { pages: [{ id: prompt.candidate.pages[1].id, copy: '列出读者情境，再核对这篇图文是否回应了一个实际困难。' }] };
    return value;
  }, { modelInfo: reasoningInfo(['off', 'low', 'high']), initialSelection: routeOnly });
  const result = await run(h);
  assert.equal(result.status, 'completed', JSON.stringify(result)); assert.equal(result.writing.calls, 7);
  assert.deepEqual(h.calls.map(call => call.payload.stage), ['plan', 'plan', 'draft', 'package', 'review', 'repair', 'recheck']);
  assert.deepEqual(h.selections.map(selection => selection.reasoningEffort), ['low', 'low', 'off', 'off', 'low', 'off', 'low']);
  assert.deepEqual(result.writing.sessions.map(session => session.reasoningEffort), ['low', 'low', 'off', 'off', 'low', 'off', 'low']);
  assert.equal(result.writing.repairCount, 1); await h.service.close();
});

test('non-writing stages retain ordinary model selection even when off is advertised', async () => {
  const h = harness(stageValue, { modelInfo: reasoningInfo(['off', 'low', 'high']), initialSelection: routeOnly });
  const result = await run(h, { stage: 'topics' });
  assert.equal(result.status, 'completed'); assert.equal(h.calls.length, 1);
  assert.deepEqual(h.selections, [routeOnly]); assert.equal(result.writing, undefined); await h.service.close();
});

test('one global JSON/schema correction is shared across stages; valid prior stages remain after failure', async () => {
  const h = harness(prompt => prompt.stage === 'plan' && !prompt.correction || prompt.stage === 'draft' ? 'invalid JSON' : stageValue(prompt));
  const result = await run(h);
  assert.equal(result.status, 'failed'); assert.equal(result.error.code, 'invalid-model-output');
  assert.deepEqual(h.calls.map(call => call.payload.stage), ['plan', 'plan', 'draft']);
  assert.equal(result.writing.calls, 3); assert.ok(result.writing.plan); assert.equal(result.writing.bodyDraft, undefined);
  assert.deepEqual(result.writing.steps.map(step => step.status), ['failed', 'completed', 'failed']);
  assert.ok(h.calls[1].payload.correction.error); assert.equal(h.calls[2].payload.correction, undefined);
  assert.equal(result.writing.state, 'blocked'); await h.service.close();
});

test('max-tokens with actual truncated JSON uses the one global correction in a fresh session', async () => {
  const h = harness(prompt => prompt.stage === 'draft' && !prompt.correction ? { maxTokensText: JSON.stringify(stageValue(prompt)).slice(0, 85), interrupted: true } : stageValue(prompt));
  const result = await run(h);
  assert.equal(result.status, 'completed', JSON.stringify(result)); assert.equal(result.writing.calls, 5);
  assert.deepEqual(h.calls.map(call => call.payload.stage), ['plan', 'draft', 'draft', 'package', 'review']);
  assert.equal(result.writing.steps[1].status, 'failed'); assert.equal(result.writing.steps[2].attempt, 2);
  assert.notEqual(h.handles[1].options.sessionId, h.handles[2].options.sessionId);
  assert.equal(h.calls[2].saved.writing.bodyDraft, undefined, 'partial output was not accepted');
  assert.ok(h.calls[2].saved.writing.plan); assert.ok(h.calls[2].saved.writing.warnings.some(warning => warning.includes('max-tokens: draft attempt 1')));
  assert.match(h.calls[2].payload.correction.instruction, /shorter, complete object/); assert.match(h.calls[2].payload.correction.instruction, /only schema JSON/);
  assert.ok(h.selections.every(selection => selection.model === 'small-exact')); assert.equal(h.selectionsRead, 1);
  await h.service.close();
});

test('second truncation terminates without a second correction and preserves completed artifacts', async () => {
  for (const secondStage of ['draft', 'review']) {
    const h = harness(prompt => (prompt.stage === 'draft' && (!prompt.correction || secondStage === 'draft')) || prompt.stage === secondStage && secondStage === 'review' ? { maxTokensText: JSON.stringify(stageValue(prompt)).slice(0, 85) } : stageValue(prompt));
    const result = await run(h);
    assert.equal(result.status, 'failed'); assert.equal(result.error.code, 'max-tokens'); assert.ok(result.writing.calls <= 7);
    assert.equal(result.writing.calls, secondStage === 'draft' ? 3 : 5);
    assert.equal(h.calls.filter(call => call.payload.correction).length, 1);
    assert.ok(result.writing.plan); assert.equal(result.writing.steps.at(-1).status, 'failed');
    if (secondStage === 'review') { assert.ok(result.writing.bodyDraft); assert.ok(result.result.body); assert.ok(result.writing.report); }
    else { assert.equal(result.writing.bodyDraft, undefined); assert.equal(result.result, undefined); }
    await h.service.close();
  }
});

test('valid JSON terminated at max-tokens is still explicitly corrected, never silently accepted', async () => {
  const h = harness(prompt => prompt.stage === 'draft' && !prompt.correction ? { maxTokensText: JSON.stringify(stageValue(prompt)) } : stageValue(prompt));
  const result = await run(h);
  assert.equal(result.status, 'completed'); assert.equal(result.writing.calls, 5);
  assert.equal(h.calls[2].payload.stage, 'draft'); assert.ok(h.calls[2].payload.correction);
  assert.equal(h.calls[2].saved.writing.bodyDraft, undefined); await h.service.close();
});

test('truncation shares schema correction budget and combined repair path stays within seven calls', async () => {
  const h = harness(prompt => {
    if (prompt.stage === 'draft' && !prompt.correction) return { maxTokensText: '{"title":"未完成' };
    const value = stageValue(prompt);
    if (prompt.stage === 'package') value.pages[1].copy = '超长文案'.repeat(50);
    if (prompt.stage === 'repair') return { pages: [{ id: prompt.candidate.pages[1].id, copy: '列出读者情境，选择一个小问题，核对是否回应了实际困难。' }] };
    return value;
  });
  const result = await run(h);
  assert.equal(result.status, 'completed', JSON.stringify(result)); assert.equal(result.writing.calls, 7); assert.equal(result.writing.repairCount, 1);
  assert.deepEqual(h.calls.map(call => call.payload.stage), ['plan', 'draft', 'draft', 'package', 'review', 'repair', 'recheck']);
  const used = harness(prompt => prompt.stage === 'plan' && !prompt.correction ? '{}' : prompt.stage === 'draft' ? { maxTokensText: '{"title":"未完成' } : stageValue(prompt));
  const failed = await run(used);
  assert.equal(failed.status, 'failed'); assert.equal(failed.error.code, 'max-tokens'); assert.equal(failed.writing.calls, 3);
  assert.ok(failed.writing.plan); await used.service.close(); await h.service.close();
});

test('max-tokens without text and AUTH or network failures with partial text do not retry', async () => {
  for (const output of [{ maxTokensText: '' }, { transportError: { code: 'AUTH', message: 'Denied' }, partialText: '{"recipeId":' }, { transportError: { code: 'NETWORK', message: 'Offline' }, partialText: '{"recipeId":' }]) {
    const h = harness(() => output); const result = await run(h);
    assert.equal(result.status, 'failed'); assert.equal(result.writing.calls, 1);
    assert.equal(result.error.code, output.transportError?.code ?? 'max-tokens');
    assert.equal(h.calls[0].payload.correction, undefined); await h.service.close();
  }
});

test('package cannot rewrite server-owned body, title or topics; a corrected package preserves body-stage text', async () => {
  const h = harness(prompt => {
    const value = stageValue(prompt);
    return prompt.stage === 'package' && !prompt.correction ? { ...value, title: '伪造标题', body: '伪造正文', topics: ['伪造'] } : value;
  });
  const result = await run(h);
  assert.equal(result.status, 'completed', JSON.stringify(result)); assert.equal(result.writing.calls, 5);
  assert.equal(result.result.title, bodyDraft.title); assert.ok(result.result.body.startsWith(bodyDraft.opening)); assert.deepEqual(result.result.topics, bodyDraft.topics);
  await h.service.close();
});

test('one correction plus one targeted repair and independent recheck uses exactly seven calls', async () => {
  const h = harness(prompt => {
    if (prompt.stage === 'plan' && !prompt.correction) return '{}';
    const value = stageValue(prompt);
    if (prompt.stage === 'package') value.pages[1].copy = '超长文案'.repeat(50);
    if (prompt.stage === 'repair') return { pages: [{ id: prompt.candidate.pages[1].id, copy: '列出读者情境，选择一个能够执行的小问题，并检查是否已经回应困难。' }] };
    return value;
  });
  const result = await run(h);
  assert.equal(result.status, 'completed', JSON.stringify(result)); assert.equal(result.writing.calls, 7); assert.equal(result.writing.repairCount, 1);
  assert.deepEqual(h.calls.map(call => call.payload.stage), ['plan', 'plan', 'draft', 'package', 'review', 'repair', 'recheck']);
  const before = h.calls[5].payload.candidate;
  assert.deepEqual(result.result.design, before.design); assert.deepEqual(result.result.pages.map(page => page.imagePrompt), before.pages.map(page => page.imagePrompt));
  assert.equal(h.calls[5].payload.findings.local[0].severity, 'block');
  assert.equal(result.writing.report.repairCount, 1); assert.equal(result.writing.report.local.issues.length, 0);
  await h.service.close();
});

test('body is budgeted per component before packaging, with one shared correction for an oversized opening', async () => {
  const h = harness(prompt => {
    const value = stageValue(prompt);
    if (prompt.stage === 'draft') {
      const properties = prompt.outputSchema.properties;
      const blockMax = properties.blocks.items.properties.text.maxLength;
      assert.ok(properties.opening.maxLength + properties.closing.maxLength + blockMax * 3 + 8 <= 750);
      assert.match(prompt.voicePolicy, /不是经历或结果的证据/);
      if (!prompt.correction) value.opening = '过长的开头'.repeat(50);
    }
    return value;
  });
  const result = await run(h);
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.deepEqual(h.calls.map(call => call.payload.stage), ['plan', 'draft', 'draft', 'package', 'review']);
  assert.ok(result.result.body.length < 750); await h.service.close();
});

test('repair schema requires blocked fields and actual body/cover budgets, sharing the one correction allowance', async () => {
  for (const failure of ['overlong', 'missing-cover-copy']) {
    const normalBody = [bodyDraft.opening, ...bodyDraft.blocks.map(block => block.text), bodyDraft.closing].join('\n\n');
    const h = harness(prompt => {
      const value = stageValue(prompt);
      if (prompt.stage === 'draft') value.blocks[1].text = value.blocks[0].text;
      if (prompt.stage === 'package') value.pages[0].copy = '封面需要压缩内容'.repeat(20);
      if (prompt.stage === 'repair') {
        assert.equal(prompt.outputSchema.properties.body.maxLength, 900);
        assert.ok(prompt.outputSchema.required.includes('body'));
        assert.ok(prompt.outputSchema.required.includes('pages'));
        if (!prompt.correction) return failure === 'overlong' ? { body: '过长的正文'.repeat(250), pages: [{ id: 'p1', copy: '一个问题，一套可以核对的方法。' }] } : { body: normalBody, pages: [{ id: 'p1', heading: '只改标题无法修复封面超长' }] };
        return { body: normalBody, pages: [{ id: 'p1', copy: '一个问题，一套可以核对的方法。' }] };
      }
      return value;
    });
    const result = await run(h);
    assert.equal(result.status, 'completed', JSON.stringify(result));
    assert.equal(result.writing.calls, 7); assert.equal(result.writing.repairCount, 1);
    assert.deepEqual(h.calls.map(call => call.payload.stage), ['plan', 'draft', 'package', 'review', 'repair', 'repair', 'recheck']);
    assert.ok(result.result.body.length <= 900); assert.ok(result.result.pages[0].copy.length <= 60);
    await h.service.close();
  }
});

test('deceptive positive review cannot override remaining local blocks or permit adoption even under stale completed status', async () => {
  const h = harness(prompt => {
    const value = stageValue(prompt);
    if (prompt.stage === 'draft') value.blocks[1].text = value.blocks[0].text;
    return value;
  });
  const result = await run(h);
  assert.equal(result.status, 'failed', JSON.stringify(result)); assert.equal(result.error.code, 'writing-quality-blocked');
  assert.equal(result.writing.calls, 6); assert.equal(result.writing.repairCount, 1); assert.ok(result.writing.report.local.issues.some(issue => issue.id === 'no-duplicate-paragraphs'));
  assert.ok(result.writing.report.local.issues.some(issue => issue.severity === 'block'));
  assert.ok(result.writing.report.editorial.checks.every(check => check.status === 'pass'));
  await assert.rejects(h.service.operate({ action: 'run.adopt', id: result.id }), { code: 'writing-quality-blocked' });
  await h.service.patchRun(result.id, { status: 'completed' });
  await assert.rejects(h.service.operate({ action: 'run.adopt', id: result.id }), { code: 'writing-quality-blocked' });
  assert.equal(h.db.tables.get('notes').size, 0); await h.service.close();
});

test('review transport failures retain packaged candidate and truthful error code, without automatic retry or model upgrade', async () => {
  const h = harness(prompt => prompt.stage === 'review' ? { transportError: { code: 'AUTH', message: 'Fixture authentication failed' } } : stageValue(prompt));
  const result = await run(h);
  assert.equal(result.status, 'failed'); assert.equal(result.error.code, 'AUTH'); assert.equal(result.writing.calls, 4);
  assert.ok(result.writing.plan); assert.ok(result.writing.bodyDraft); assert.ok(result.result.body); assert.ok(result.writing.report);
  assert.equal(result.writing.steps.at(-1).status, 'failed'); assert.equal(h.selectionsRead, 1); await h.service.close();
});

test('unlocatable model evidence is human-review-only and adopts only as a draft', async () => {
  const h = harness(prompt => {
    const value = stageValue(prompt);
    if (prompt.stage === 'review') for (const check of value.checks) check.evidence = '这段话完全不在文章里';
    return value;
  });
  const result = await run(h);
  assert.equal(result.status, 'completed'); assert.equal(result.writing.calls, 4); assert.equal(result.writing.report.decision, 'human-review');
  assert.ok(result.writing.report.editorial.checks.every(check => check.status === 'human'));
  const { note } = await h.service.operate({ action: 'run.adopt', id: result.id }); assert.equal(note.status, 'writing');
  await h.service.close();
});

test('warning-only review adoption returns an existing ready note to draft status', async () => {
  const h = harness(prompt => {
    const value = stageValue(prompt);
    if (prompt.stage === 'review') { value.checks[4].status = 'human'; value.checks[4].fix = '需要人工核验'; }
    return value;
  });
  const created = await run(h); let { note } = await h.service.operate({ action: 'run.adopt', id: created.id });
  ({ note } = await h.service.operate({ action: 'update', id: note.id, revision: note.revision, patch: { status: 'ready' } }));
  const checked = await run(h, { stage: 'review', noteId: note.id });
  assert.equal(checked.status, 'completed'); assert.equal(checked.writing.report.decision, 'human-review');
  ({ note } = await h.service.operate({ action: 'run.adopt', id: checked.id, revision: note.revision }));
  assert.equal(note.status, 'writing'); await h.service.close();
});

test('adoption reruns pure local checks when candidate content changed after its stored report', async () => {
  const h = harness(); const result = await run(h);
  await h.service.patchRun(result.id, { result: { ...result.result, body: '短' } });
  await assert.rejects(h.service.operate({ action: 'run.adopt', id: result.id }), { code: 'writing-quality-blocked' });
  await h.service.close();
});

test('review-only legacy note retains report and review candidate even with no titles or pages', async () => {
  const h = harness(); const { note } = await h.service.operate({ action: 'create', title: '旧笔记', idea: '旧版本只有选题' });
  const result = await run(h, { stage: 'review', noteId: note.id });
  assert.equal(result.status, 'failed'); assert.equal(result.error.code, 'writing-quality-blocked'); assert.equal(result.writing.calls, 1);
  assert.ok(result.result.review.summary); assert.ok(result.writing.report.local.issues.length > 0);
  assert.equal((await h.service.operate({ action: 'read', id: note.id })).note.revision, 1); await h.service.close();
});

test('cancel/unload keeps completed plan and failed interrupted step without replay on restart', async () => {
  let entered; const reached = new Promise(resolve => { entered = resolve; });
  const h = harness(async (prompt, _count, options) => {
    if (prompt.stage === 'draft') { entered(); await new Promise(resolve => options.signal.addEventListener('abort', resolve, { once: true })); options.signal.throwIfAborted(); }
    return stageValue(prompt);
  });
  const { run: started } = await h.service.operate({ action: 'run.start', stage: 'full', brief: '图文写作' });
  await reached; assert.ok(h.db.tables.get('runs').get(started.id).writing.plan);
  await h.service.close();
  const result = h.db.tables.get('runs').get(started.id);
  assert.equal(result.status, 'interrupted'); assert.ok(result.writing.plan); assert.equal(result.writing.steps[0].status, 'completed'); assert.equal(result.writing.steps[1].status, 'failed');
  const next = new StudioService(h.db, { ai: { async generate() { assert.fail('restart must not replay'); } } });
  await next.initialize(); assert.equal(h.calls.length, 2); await next.close();
});

test('oversized source input fails before model work and tool guide is bounded and backwards compatible', async () => {
  const h = harness(); const { note } = await h.service.operate({ action: 'create', title: '长笔记' });
  await h.service.operate({ action: 'update', id: note.id, revision: note.revision, patch: { body: '文'.repeat(70000) } });
  const result = await run(h, { noteId: note.id });
  assert.equal(result.status, 'failed'); assert.equal(result.error.code, 'writing-input-too-large'); assert.equal(h.calls.length, 0); assert.equal(h.selectionsRead, 0);
  const { guide } = await h.service.operate({ action: 'writing.guide' }); assert.equal(guide.recipes.length, 5); assert.equal(guide.limits.maxModelCalls, 7);
  assert.ok(toolParameters.properties.action.enum.includes('writing.guide')); assert.equal(toolParameters.properties.materials.maxLength, 20000);
  assert.deepEqual(legacyToolParameters.properties.action.enum, ['list', 'read', 'create', 'update']);
  await assert.rejects(h.service.operate({ action: 'run.start', stage: 'full', brief: 'x', materials: '文'.repeat(20001) }), { code: 'invalid-input' }); await h.service.close();
});

test('topics reject duplicate and generic cards rather than saving a template fallback', () => {
  const value = stageValue({ stage: 'topics' }), run = { input: {}, snapshot: {} };
  value.topics.push({ ...value.topics[0], id: 'another' });
  assert.throws(() => parseCandidate('topics', JSON.stringify(value), run), { code: 'invalid-model-output' });
  value.topics = [{ ...value.topics[0], title: '干货分享' }];
  assert.throws(() => parseCandidate('topics', JSON.stringify(value), run), { code: 'invalid-model-output' });
});

const textSnapshot = candidate => ({ title: candidate.title, titles: candidate.titles ?? [], body: candidate.body, topics: candidate.topics, pages: candidate.pages.map(({ id, heading, copy }) => ({ id, heading, copy })) });
const repairedCopy = '列出读者情境，选择一个能够完成的小问题，再核对是否回应了实际困难。';
function repairOutput(prompt) {
  const value = stageValue(prompt);
  if (prompt.stage === 'package') value.pages[1].copy = '超长文案'.repeat(50);
  if (prompt.stage === 'repair') return { pages: [{ id: prompt.candidate.pages[1].id, copy: repairedCopy }] };
  return value;
}

test('repair snapshot must commit before the repair Agent can start; initial report and text remain exact', async () => {
  const h = harness(repairOutput);
  let entered, release, gated = false;
  const pending = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  h.db.beforePut = async (name, value) => {
    if (name === 'runs' && value.writing?.revision && !gated) { gated = true; entered(value); await gate; }
  };
  const resultPromise = run(h);
  const uncommitted = await pending;
  try {
    assert.equal(uncommitted.writing.revision.applied, false);
    assert.equal(uncommitted.writing.revision.afterHash, undefined);
    assert.equal(h.calls.length, 4, 'repair cannot start while the snapshot commit is pending');
    assert.equal(h.db.tables.get('runs').get(uncommitted.id).writing.revision, undefined);
  } finally { release(); }
  const result = await resultPromise;
  assert.equal(result.status, 'completed', JSON.stringify(result));
  const repair = h.calls.find(call => call.payload.stage === 'repair');
  assert.deepEqual(repair.saved.writing.revision.before, textSnapshot(repair.payload.candidate));
  const beforeRepair = h.db.commits.findLast(commit => commit.value.writing?.state === 'checking' && commit.value.writing?.report?.editorial.checks.length === 6 && !commit.value.writing?.revision);
  assert.deepEqual(repair.saved.writing.revision.beforeReport, beforeRepair.value.writing.report);
  assert.equal(repair.saved.writing.revision.applied, false);
  assert.deepEqual(result.writing.revision.before, repair.saved.writing.revision.before);
  assert.deepEqual(result.writing.revision.beforeReport, repair.saved.writing.revision.beforeReport);
  assert.deepEqual(result.writing.revision.after, textSnapshot(result.result));
  assert.equal(result.writing.revision.applied, true);
  assert.equal(result.writing.revision.afterHash, contentHash(result.result));
  assert.equal(result.writing.report.contentHash, result.writing.revision.afterHash);
  const recheck = h.calls.find(call => call.payload.stage === 'recheck');
  assert.equal(recheck.saved.writing.revision.applied, true);
  assert.deepEqual(recheck.saved.writing.revision.after, textSnapshot(result.result));
  assert.deepEqual(h.calls[3].payload.candidate.titles, bodyDraft.titles);
  assert.deepEqual(recheck.payload.candidate.titles, result.result.titles);
  const summary = (await h.service.operate({ action: 'state' })).runs.find(item => item.id === result.id);
  assert.equal(summary.writing.revision, undefined); assert.equal(summary.writing.report, undefined);
  assert.equal(summary.result, undefined); assert.equal(summary.input, undefined); assert.equal(summary.snapshot, undefined);
  for (const text of [result.result.body, result.writing.revision.before.pages[1].copy, repairedCopy]) assert.ok(!JSON.stringify(summary).includes(text));
  assert.deepEqual(Object.keys(result.writing.revision.before).sort(), ['body', 'pages', 'title', 'titles', 'topics']);
  assert.ok(result.writing.revision.before.pages.every(page => Object.keys(page).sort().join(',') === 'copy,heading,id'));
  await h.service.close();
});

test('failed snapshot persistence prevents any repair call and never records application', async () => {
  const h = harness(repairOutput); let rejected = false;
  h.db.beforePut = async (name, value) => { if (name === 'runs' && value.writing?.revision && !rejected) { rejected = true; throw Object.assign(new Error('Snapshot disk unavailable'), { code: 'snapshot-save-failed' }); } };
  const result = await run(h);
  assert.equal(result.status, 'failed'); assert.equal(result.error.code, 'snapshot-save-failed');
  assert.deepEqual(h.calls.map(call => call.payload.stage), ['plan', 'draft', 'package', 'review']);
  assert.equal(result.writing.revision.applied, false); assert.equal(result.writing.revision.after, undefined); assert.equal(result.writing.revision.afterHash, undefined);
  assert.deepEqual(result.writing.revision.before, textSnapshot(result.result));
  await h.service.close();
});

test('repair format correction keeps the exact first snapshot and records only the accepted patch', async () => {
  const h = harness(prompt => {
    if (prompt.stage !== 'repair') return repairOutput(prompt);
    if (!prompt.correction) return '{bad JSON';
    return { ...repairOutput(prompt), title: '修订后的图文方法', titles: ['按场景组织草稿'], body: prompt.candidate.body.replace('先明确读者', '先记录读者情境'), topics: ['创作检查', '场景写作'] };
  });
  const result = await run(h);
  assert.equal(result.status, 'completed', JSON.stringify(result)); assert.equal(result.writing.calls, 7);
  const attempts = h.calls.filter(call => call.payload.stage === 'repair');
  assert.equal(attempts.length, 2); assert.deepEqual(attempts[0].saved.writing.revision, attempts[1].saved.writing.revision);
  assert.equal(attempts[1].saved.writing.revision.applied, false);
  assert.deepEqual(result.writing.revision.before, attempts[0].saved.writing.revision.before);
  assert.deepEqual(result.writing.revision.beforeReport, attempts[0].saved.writing.revision.beforeReport);
  assert.equal(result.writing.revision.after.pages[1].copy, repairedCopy);
  assert.deepEqual(result.writing.revision.after, textSnapshot(result.result));
  for (const field of ['title', 'titles', 'body', 'topics']) assert.notDeepEqual(result.writing.revision.after[field], result.writing.revision.before[field]);
  assert.equal(result.writing.revision.afterHash, contentHash(result.result));
  await h.service.close();
});

test('transport and exhausted-format repair failures preserve initial candidate and findings as not applied', async () => {
  for (const failure of ['transport', 'format']) {
    const h = harness(prompt => prompt.stage === 'repair' ? failure === 'transport' ? { transportError: { code: 'NETWORK', message: 'Repair offline' } } : '{}' : repairOutput(prompt));
    const result = await run(h); const repair = h.calls.find(call => call.payload.stage === 'repair');
    assert.equal(result.status, 'failed'); assert.equal(result.error.code, failure === 'transport' ? 'NETWORK' : 'invalid-model-output');
    assert.equal(result.writing.revision.applied, false); assert.equal(result.writing.revision.after, undefined); assert.equal(result.writing.revision.afterHash, undefined);
    assert.deepEqual(result.result, repair.saved.result);
    assert.deepEqual(result.writing.revision.before, textSnapshot(result.result));
    assert.deepEqual(result.writing.revision.beforeReport, result.writing.report);
    await assert.rejects(h.service.operate({ action: 'run.adopt', id: result.id }), { code: 'writing-quality-blocked' });
    assert.ok(result.writing.calls <= 7); await h.service.close();
  }
});

test('cancelling a repair preserves the committed snapshot without claiming repaired output', async () => {
  let reached; const entered = new Promise(resolve => { reached = resolve; });
  const h = harness(async (prompt, _count, options) => {
    if (prompt.stage === 'repair') { reached(); await new Promise(resolve => options.signal.addEventListener('abort', resolve, { once: true })); options.signal.throwIfAborted(); }
    return repairOutput(prompt);
  });
  const { run: started } = await h.service.operate({ action: 'run.start', stage: 'full', brief: '图文写作' });
  await entered;
  const committed = clone(h.db.tables.get('runs').get(started.id));
  await h.service.operate({ action: 'run.cancel', id: started.id }); await h.service.runner.wait(started.id);
  const result = (await h.service.operate({ action: 'run.read', id: started.id })).run;
  assert.equal(result.status, 'cancelled'); assert.equal(result.writing.revision.applied, false);
  assert.deepEqual(result.writing.revision, committed.writing.revision); assert.deepEqual(result.result, committed.result);
  assert.deepEqual(result.writing.revision.beforeReport, result.writing.report);
  assert.equal(result.writing.steps.at(-1).status, 'failed'); await h.service.close();
});

test('recheck failure preserves an actually applied repair and both text snapshots', async () => {
  const h = harness(prompt => prompt.stage === 'recheck' ? { transportError: { code: 'NETWORK', message: 'Recheck offline' } } : repairOutput(prompt));
  const result = await run(h);
  assert.equal(result.status, 'failed'); assert.equal(result.error.code, 'NETWORK');
  assert.equal(result.writing.revision.applied, true); assert.equal(result.writing.revision.afterHash, contentHash(result.result));
  assert.deepEqual(result.writing.revision.after, textSnapshot(result.result));
  assert.notEqual(result.writing.revision.before.pages[1].copy, result.writing.revision.after.pages[1].copy);
  assert.ok(result.writing.revision.beforeReport.local.issues.some(issue => issue.severity === 'block'));
  await assert.rejects(h.service.operate({ action: 'run.adopt', id: result.id }), { code: 'not-ready' });
  await h.service.close();
});

test('info-only source context persists and can adopt; actual warnings remain human-review and draft-only', async () => {
  for (const warn of [false, true]) {
    const h = harness(prompt => {
      const value = stageValue(prompt);
      if (prompt.stage === 'plan') value.sources = [{ id: 'supplied', source: 'materials', quote: '资料中的原文' }];
      if (warn && prompt.stage === 'package') value.pages[0].copy += '亲测有用。';
      return value;
    });
    const result = await run(h, { materials: '资料中的原文' });
    assert.equal(result.status, 'completed', JSON.stringify(result)); assert.equal(result.writing.calls, 4);
    assert.equal(result.writing.report.decision, warn ? 'human-review' : 'pass');
    assert.ok(result.writing.report.local.issues.some(issue => issue.id === 'source-occurrence-only' && issue.severity === 'info'));
    assert.equal(result.writing.revision, undefined);
    if (!warn) { assert.equal(result.writing.report.local.passed, result.writing.report.local.total); assert.deepEqual(result.result.review.issues, []); }
    else { assert.ok(result.writing.report.local.issues.some(issue => issue.severity === 'warn')); assert.ok(result.result.review.issues.length > 0); }
    const { note } = await h.service.operate({ action: 'run.adopt', id: result.id }); assert.equal(note.status, 'writing');
    const checked = await run(h, { stage: 'review', noteId: note.id }); assert.equal(checked.writing.revision, undefined);
    await h.service.close();
  }
});

test('V2 saved reports and writing without snapshots read unchanged under domain V4', async () => {
  const h = harness(); const generated = await run(h);
  const record = clone(h.db.tables.get('runs').get(generated.id));
  record.writing.version = '1.0.4'; record.writing.report.version = '1.0.4';
  record.writing.report.local.issues = [{ id: 'source-occurrence-only', severity: 'warn', field: 'materials', message: 'Historical warning text' }];
  record.writing.report.decision = 'human-review'; delete record.writing.revision;
  h.db.tables.get('runs').set(record.id, clone(record));
  const commits = h.db.commits.length;
  assert.deepEqual(writingSchema.parse(record.writing), record.writing);
  const reopened = new StudioService(h.db); await reopened.initialize();
  const read = (await reopened.operate({ action: 'run.read', id: record.id })).run;
  assert.deepEqual(read.writing, record.writing); assert.equal(h.db.commits.length, commits, 'reading historical reports never rescales or rewrites them');
  assert.equal(read.writing.revision, undefined); assert.deepEqual(domainSpec.compatibleVersions, [1, 2, 3, 4, 5]);
  const oversized = clone(record.writing); oversized.revision = { before: { ...textSnapshot(record.result), body: 'x'.repeat(200001) }, beforeReport: record.writing.report, applied: false };
  assert.equal(writingSchema.safeParse(oversized).success, false, 'new snapshots retain existing bounded text shapes');
  await reopened.close(); await h.service.close();
});

test('direct revise uses 1 call, passes currentNote/lengthBudget/concreteRecs, and auto-repairs short generic fluff', async () => {
  const longConcreteBody = [
    '收藏夹里存了几十个AI网站，真要写方案或查资料时却不知道打开哪一个？其实普通人日常工作只需要按四个高频场景留4款工具就够了。',
    '第一步：深度思考与长文起草，保留 DeepSeek 和 Claude。写周报、拆解复杂项目方案时，把零散记录直接贴进 DeepSeek，让它按「已完成事项、卡点、下周动作」输出结构并标明缺失项；需要润色自然口语和长文逻辑时再切 Claude，重点对比哪一版更贴近读者真实场景，不要让同一款模型从头写到尾。',
    '第二步：联网查资料与信源核对，保留 秘塔AI搜索 和 Perplexity。遇到陌生行业名词或要确认最新政策，不要靠大模型凭空回答，直接用秘塔AI搜索或 Perplexity 检索带原始出处链接的结果，先点开原网页核对发布时间、数据口径和适用地区，再整理进自己的笔记正文。',
    '第三步：读长文档与整理个人知识库，保留 Kimi 和 NotebookLM。几十页的PDF研报、合同条款或长会议纪要丢进 Kimi 先提炼核心结论、冲突点与待核对问题；如果需要把多份参考资料合在一起反复追问、交叉比对并生成文章大纲，就用 NotebookLM 建立独立笔记本，避免不同项目的资料互相串味。',
    '第四步：碎片灵感收集与日常沉淀，保留 Flomo 和 Notion。通勤、看书或开会时冒出来的点子先用 Flomo 三秒记下并打上主题标签，周末集中筛选出能写成图文的内容，再同步整理进 Notion 的选题库、脚本草稿与发布进度清单里，形成稳定的内容输入输出闭环。',
    '第五步：配图与演示快速成型，按需补充 Gamma 和 剪映。需要把文字提纲快速转成结构化演示卡片时，用 Gamma 生成初版框架再手动微调重点；涉及到口播字幕、录屏演示或短视频切片时，直接用剪映完成剪辑与自动识别字幕，不必为了小功能再去注册一堆陌生网站。',
    '最后给一个清理旧收藏的检查动作：现在打开浏览器书签栏，把过去30天一次没点开过的AI网站全部移进「待归档」文件夹，只把上面这几款放进首屏固定栏。先用固定组合跑顺两周真实工作流，比每天收藏十个新工具更有用。'
  ].join('\n\n');
  assert.ok(Array.from(longConcreteBody).length >= 760 && Array.from(longConcreteBody).length <= 1050);
  const shortGenericBody = '收藏了很多AI工具却不知道怎么用，其实可以先用工具A整理思路，再用某AI工具润色文字，最后按自己的节奏整理归档。只要先列出场景、明确目标、选顺手的常用工具，就能慢慢建立适合自己的工作流，避免信息过载。';
  const revisedPages = [
    { id: 'p1', heading: '别再收藏几十个AI工具', copy: '按4个真实工作场景，只留最常用的几款就够了。', imagePrompt: '极简杂志风封面' },
    { id: 'p2', heading: '写方案与长文：DeepSeek + Claude', copy: 'DeepSeek 梳理项目结构，Claude 润色自然表达，分工清晰不混乱。', imagePrompt: '对比卡片布局' },
    { id: 'p3', heading: '查资料与读PDF：秘塔 + NotebookLM', copy: '秘塔AI搜索核对原始信源，Kimi 和 NotebookLM 啃下长文档。', imagePrompt: '步骤卡片布局' },
    { id: 'p4', heading: '留存与清理：Flomo + Notion', copy: 'Flomo 记碎片灵感，Notion 管选题库，30天没用的书签先归档。', imagePrompt: '清单收尾布局' },
  ];

  // Case 1: Model obeys directly -> finishes in 1 single call and allows >900 chars up to lengthBudget.max
  const h1 = harness(prompt => {
    if (prompt.stage === 'draft' && prompt.currentNote) {
      assert.match(prompt.userInstruction, /900字/);
      assert.equal(prompt.lengthBudget.target, 900);
      assert.ok(prompt.lengthBudget.max >= 1100);
      assert.equal(prompt.requireConcreteRecommendations, true);
      assert.equal(prompt.outputSchema.properties.body.maxLength, prompt.lengthBudget.max);
      return { title: '只留这4组AI工具就够了', titles: ['AI工具断舍离清单'], body: longConcreteBody, topics: ['AI工具', '效率提升'], pages: revisedPages };
    }
    return stageValue(prompt);
  });
  const created1 = (await h1.service.operate({ action: 'create', title: '旧标题' })).note;
  const note = (await h1.service.operate({ action: 'update', id: created1.id, revision: created1.revision, patch: { body: shortGenericBody, pages: revisedPages } })).note;
  const okRun = await run(h1, { stage: 'revise', noteId: note.id, instruction: '重新把字数扩到900字，要有实际的工具推荐' });
  assert.equal(okRun.status, 'completed', JSON.stringify(okRun));
  assert.equal(okRun.writing.calls, 1, 'direct revise should only use 1 model call when compliant');
  assert.ok(Array.from(okRun.result.body).length >= 760);
  const adopted = await h1.service.operate({ action: 'run.adopt', id: okRun.id, revision: note.revision });
  assert.equal(adopted.note.body, longConcreteBody);
  await h1.service.close();

  // Case 2: Lazy model returns 300-char fluff with "工具A" -> blocked locally and auto-repaired in 1 repair call
  const h2 = harness(prompt => {
    if (prompt.stage === 'draft' && prompt.currentNote) {
      return { title: 'AI工具整理方法', titles: ['少装工具更高效'], body: shortGenericBody, topics: ['AI工具'], pages: revisedPages };
    }
    if (prompt.stage === 'repair') {
      assert.ok(prompt.findings.local.some(i => i.id === 'body-length' && i.severity === 'block'));
      assert.ok(prompt.findings.local.some(i => i.id === 'concrete-recommendation-signal' && i.severity === 'block'));
      assert.ok(prompt.outputSchema.properties.body.maxLength >= 1100);
      return { body: longConcreteBody };
    }
    return stageValue(prompt);
  });
  const created2 = (await h2.service.operate({ action: 'create', title: '旧标题' })).note;
  const note2 = (await h2.service.operate({ action: 'update', id: created2.id, revision: created2.revision, patch: { body: shortGenericBody, pages: revisedPages } })).note;
  const repairedRun = await run(h2, { stage: 'revise', noteId: note2.id, instruction: '重新把字数扩到900字，要有实际的工具推荐' });
  assert.equal(repairedRun.status, 'completed', JSON.stringify(repairedRun));
  assert.equal(repairedRun.writing.calls, 2, 'direct revise + 1 targeted repair = 2 calls total');
  assert.equal(repairedRun.writing.repairCount, 1);
  assert.ok(Array.from(repairedRun.result.body).length >= 760);
  await h2.service.close();
});
