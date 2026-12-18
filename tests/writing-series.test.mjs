import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioService, domainSpec } from '../src/store.js';
import { novelDomainSpec } from '../src/novel.js';
import { createStudioModel } from '../src/model.js';

function memory(spec) {
  const tables = new Map(Object.keys(spec.tables).map((name) => [name, new Map()]));
  return {
    table(name) {
      const table = tables.get(name);
      return {
        get: (id) => structuredClone(table.get(id)),
        entries: () => structuredClone(table).entries(),
        put: async (id, v) => table.set(id, spec.tables[name].valueSchema.parse(v)),
        delete: async (id) => table.delete(id),
      };
    },
    async close() {},
  };
}
function studio(t, ai) {
  const host = new StudioService(memory(domainSpec), { ai, openNovelDomain: async () => memory(novelDomainSpec) });
  const call = ({ userAction, ...input }) => host.operate(input, { caller: 'ui', userAction });
  const model = createStudioModel(call);
  t.after(async () => {
    model.dispose();
    await host.close();
  });
  return { host, model, call };
}

import { seriesBrief, seriesDates, seriesDraft } from '../src/series-client.js';
import { planSeries } from '../src/series.js';
const item = { title: '第一篇', outline: '第一步\n第二步', cover: '远山' };
const plan = { name: '系列', direction: '动手实践', audience: '新人', items: [item, { ...item, title: '第二篇' }] };
const form = { idea: '我的想法', channel: 'both', count: '2', feedback: '' };
const payload = { action: 'series.plan', ...seriesBrief(form, false, false) };
test('series keeps channel order, handles local dates and excludes local-only fields', () => {
  assert.deepEqual(payload.channels, ['wechat', 'xiaohongshu']);
  assert.deepEqual(seriesDates('2028-02-28', 1, 3), ['2028-02-28', '2028-02-29', '2028-03-01']);
  assert.deepEqual(seriesDates('2026-12-31', 2, 2), ['2026-12-31', '2027-01-02']);
  assert.deepEqual(seriesDates('2026-02-29', 2, 2), []);
  const revised = seriesBrief(
    {
      ...form,
      ...plan,
      feedback: '优化',
      items: plan.items.map((i) => ({ ...i, id: 'private', platform: 'wechat', refs: ['private'] })),
    },
    true,
    false,
  );
  assert.deepEqual(revised.previous, plan);
  assert.equal(revised.feedback, '优化');
  assert.ok(!JSON.stringify(revised).includes('private'));
});
test('series planner enforces count, distinct titles, structure and cancellation', async () => {
  assert.deepEqual(
    await planSeries(payload, async (options) => {
      assert.equal(options.role, 'text');
      return { raw: JSON.stringify(plan) };
    }),
    plan,
  );
  for (const items of [[item], [item, item], [item, { title: 'x' }], [...plan.items, { ...item, title: '3' }]]) {
    await assert.rejects(planSeries(payload, async () => ({ raw: JSON.stringify({ ...plan, items }) })));
  }
  await assert.rejects(planSeries(payload, async () => ({ raw: JSON.stringify(plan), truncated: true })));
  await assert.rejects(
    planSeries(payload, async () => assert.fail(), AbortSignal.abort()),
    { name: 'AbortError' },
  );
});
test('series creates scheduled ideas without publishing or switching the selected note', async (t) => {
  const { model, call } = studio(t);
  const original = await model.importNoteDraft({ title: '保留', body: '正文', platform: 'wechat' });
  const row = { ...item, platform: 'xiaohongshu', date: '2027-01-03' };
  const draft = seriesDraft(
    { ...plan, ...form },
    row,
    0,
    { platform: 'wechat', id: 'not-this-account' },
    ['资料'],
    false,
  );
  assert.equal(draft.accountId, undefined);
  const result = await model.importNoteDraft(draft, { select: false });
  assert.equal(result.status, 'idea');
  assert.equal(result.scheduledAt, row.date);
  assert.equal(result.body, '');
  assert.match(result.idea, /第一步\n第二步/);
  assert.match(result.idea, /资料/);
  assert.equal(result.pages[0].imagePrompt, '远山');
  assert.equal(model.getSnapshot().selectedId, original.id);
});
