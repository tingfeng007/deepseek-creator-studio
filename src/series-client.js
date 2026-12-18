import { dayKey } from './organizer.js';
import { atelierKey, shelfItems, findClippings } from './atelier.js';

export function seriesDates(start, interval, count) {
  const date = new Date(start + 'T12:00:00');
  if (!Number.isFinite(+date) || dayKey(date) !== start) return [];
  return Array.from({ length: count }, () => {
    const d = dayKey(date);
    date.setDate(date.getDate() + Number(interval));
    return d;
  });
}

export function seriesBrief(item, previous, english) {
  return {
    english,
    idea: item.idea.trim(),
    feedback: item.feedback || '',
    channels: previous
      ? item.items.map((row) => row.platform)
      : Array.from({ length: Number(item.count) }, (_, i) =>
          item.channel === 'both' ? (i % 2 ? 'xiaohongshu' : 'wechat') : item.channel,
        ),
    ...(previous
      ? {
          previous: {
            name: item.name,
            audience: item.audience,
            direction: item.direction,
            items: item.items.map(({ title, outline, cover }) => ({ title, outline, cover })),
          },
        }
      : {}),
  };
}

export function seriesDraft(plan, row, index, account, refs, english) {
  const compatible = account && (account.platform === 'all' || (account.platform || 'xiaohongshu') === row.platform);
  return {
    platform: row.platform,
    ...(compatible ? { accountId: account.id } : {}),
    status: 'idea',
    title: row.title.trim(),
    scheduledAt: row.date,
    idea: [
      plan.name + ' · ' + (index + 1) + ' / ' + plan.items.length,
      plan.idea,
      plan.audience,
      plan.direction,
      row.outline,
      (english ? 'Cover · ' : '封面 · ') + row.cover,
      ...refs.map((name) => (english ? 'Source · ' : '知识库 · ') + name),
    ].join('\n\n'),
    pages: [{ id: 'cover', template: 'cover', heading: row.title.trim(), copy: '', imagePrompt: row.cover }],
  };
}

export function createSeriesPanel(React, { c, btn, line, hint, primary, field, select, readLocalVault }) {
  const { createElement: h, useState, useRef } = React;
  return function Series({ tr, input, state, account, model, platform, visit, hold, t }) {
    const key = 'cs-ddb4-series-v1:' + (account?.id || 'default');
    const fresh = () => ({
      key: crypto.randomUUID(),
      idea: '',
      count: '4',
      channel: platform,
      start: dayKey(new Date()),
      interval: '2',
      feedback: '',
      items: [],
    });
    const [plans, setPlans] = useState(() => {
      const saved = readLocalVault(key, []);
      return Array.isArray(saved) && saved.length && saved.every((p) => p?.key && Array.isArray(p.items))
        ? saved
        : [fresh()];
    });
    const [busy, setBusy] = useState(''),
      [confirm, ask] = useState(''),
      [message, tell] = useState(''),
      [storage, warn] = useState('');
    const lock = useRef(false);
    const plan = plans[0],
      rows = plan.items,
      english = tr(false, true);
    const save = (list) => {
      setPlans(list);
      try {
        localStorage.setItem(key, JSON.stringify(list));
        warn('');
        return true;
      } catch {
        warn(tr('本机存储不可用，计划尚未保存，请勿关闭。', 'Storage unavailable. Keep this window open.'));
        return false;
      }
    };
    const change = (patch) => {
      ask('');
      tell('');
      save([{ ...plan, ...patch }, ...plans.slice(1)]);
    };
    const edit = (i, patch) => change({ items: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
    const active = rows.filter((r) => r.id),
      pending = rows.filter((r) => !r.id && r.include);
    const notes = new Map(state.notes.map((n) => [n.id, n]));
    const published = active.filter((r) => notes.get(r.id)?.status === 'published').length;
    const channels = [
      ['wechat', t('platformWechat')],
      ['xiaohongshu', t('platformXhs')],
    ];
    const matches = React.useMemo(() => {
      const library = shelfItems(readLocalVault(atelierKey(account?.id), [])).filter((a) => !a.prompt);
      return rows.map((r) =>
        findClippings(library, (r.title + ' ' + r.outline).slice(0, 240))
          .filter((x) => x.score)
          .slice(0, 2)
          .map((x) => x.item.title),
      );
    }, [rows, account?.id]);
    const valid = (r) => r.title.trim() && r.outline.trim() && r.cover.trim() && seriesDates(r.date, 1, 1).length;
    const perform = async (action) => {
      if (lock.current) return;
      if (action === 'create' && confirm !== action) {
        ask(action);
        return;
      }
      lock.current = true;
      hold(true);
      setBusy(action);
      ask('');
      tell('');
      try {
        if (action === 'plan') {
          const brief = seriesBrief(plan, !!rows.length, english);
          const result = await model.planSeries(brief);
          const dates = seriesDates(plan.start, plan.interval, result.items.length);
          const next = {
            ...plan,
            ...result,
            version: (plan.version || 0) + 1,
            key: crypto.randomUUID(),
            feedback: '',
            items: result.items.map((row, i) => ({
              ...row,
              include: rows[i]?.include ?? true,
              date: rows[i]?.date || dates[i],
              platform: brief.channels[i],
            })),
          };
          save([next, ...(rows.length ? plans : plans.slice(1))]);
        } else {
          let current = plan;
          if (!save(plans)) return;
          for (const [i, row] of rows.entries()) {
            if (!row.include || row.id) continue;
            const draft = seriesDraft(plan, row, i, account, matches[i], english);
            const created = await model.importNoteDraft(draft, { select: false });
            if (!created)
              throw Error(tr('创建中断，已建作品已保留，可重试剩余选题。', 'Stopped. Retry the remaining items.'));
            current = { ...current, items: current.items.map((r, j) => (i === j ? { ...r, id: created.id } : r)) };
            if (!save([current, ...plans.slice(1)])) return;
          }
          tell(
            tr(
              '已建稿并加入排期。点击标题，在「方向与动态」查看提纲并开始写作。',
              'Scheduled. Open the title and see Brief & Runs for the outline.',
            ),
          );
        }
      } catch (e) {
        tell(e.message || tr('操作失败，请重试。', 'Please retry.'));
      } finally {
        lock.current = false;
        hold(false);
        setBusy('');
      }
    };
    const labeled = (name, k, max, lines) =>
      h(
        'label',
        null,
        name,
        field(name, plan[k] || '', (v) => change({ [k]: v }), {
          maxLength: max,
          rows: lines,
          disabled: !!busy || !!active.length,
        }),
      );
    const switchTo = (list) => {
      ask('');
      tell('');
      save(list);
    };
    const ready = !!plan.idea.trim() && seriesDates(plan.start, 1, 1).length > 0;
    return h(
      'section',
      { className: c('adapt-editor') + ' ' + c('series') },
      line(
        select(
          tr('我的计划', 'My plans'),
          plans.map((p) => [
            p.key,
            p.name
              ? p.name + ' · v' + p.version + ' · ' + p.items.filter((r) => r.id).length + '/' + p.items.length
              : p.idea.slice(0, 28) || tr('新计划', 'New plan'),
          ]),
          plan.key,
          (id) => switchTo([plans.find((p) => p.key === id), ...plans.filter((p) => p.key !== id)]),
          !!busy,
        ),
        btn(tr('新建系列', 'New series'), () => switchTo([fresh(), ...plans]), {
          disabled: !!busy || (!rows.length && !plan.idea),
        }),
        btn(tr('移除计划', 'Remove plan'), () => ask('remove'), { disabled: !!busy }),
      ),
      confirm === 'remove' &&
        line(
          tr('移除本机计划？已创建的作品会保留。', 'Remove local plan? Drafts stay.'),
          btn(t('cancel'), () => ask('')),
          btn(tr('确认移除', 'Remove'), () => switchTo(plans.length > 1 ? plans.slice(1) : [fresh()])),
        ),
      storage && h('p', { role: 'alert' }, storage),
      !rows.length
        ? h(
            React.Fragment,
            null,
            h('strong', null, tr('你想做一个怎样的系列？', 'What series do you have in mind?')),
            field(
              tr(
                '例如，帮职场新人用 AI 减少每周重复工作，从真实场景讲起。',
                'Describe your audience, topic and goal.',
              ),
              plan.idea,
              (v) => change({ idea: v }),
              { rows: 4, maxLength: 2000, disabled: !!busy },
            ),
            input?.trim() &&
              !plan.idea &&
              btn(tr('带入输入框内容', 'Use composer text'), () => change({ idea: input.slice(0, 2000) })),
            line(
              select(
                tr('平台', 'Channel'),
                [...channels, ['both', tr('公众号与小红书交替', 'Alternate channels')]],
                plan.channel,
                (v) => change({ channel: v }),
                !!busy,
              ),
              select(
                tr('篇数', 'Count'),
                [2, 3, 4, 5, 6, 7, 8].map((n) => [String(n), n + tr(' 篇', ' posts')]),
                plan.count,
                (v) => change({ count: v }),
                !!busy,
              ),
            ),
            line(
              h(
                'label',
                null,
                tr('首篇日期', 'Start date'),
                field(tr('首篇日期', 'Start date'), plan.start, (v) => change({ start: v }), {
                  type: 'date',
                  disabled: !!busy,
                }),
              ),
              select(
                tr('更新频率', 'Cadence'),
                [1, 2, 3, 7, 14].map((n) => [String(n), tr('每 ' + n + ' 天一篇', 'Every ' + n + ' days')]),
                plan.interval,
                (v) => change({ interval: v }),
                !!busy,
              ),
            ),
            hint(
              tr(
                '计划按当前账号保存在本机。生成时将想法和平台发给写作模型，可能计费。知识库仅在本机匹配。',
                'Saved locally for this account. AI receives your idea and channels and may incur charges. Sources stay local.',
              ),
            ),
            btn(busy ? tr('正在规划…', 'Planning…') : tr('生成系列计划', 'Plan series'), () => perform('plan'), {
              ...primary,
              disabled: !!busy || !ready,
            }),
          )
        : h(
            React.Fragment,
            null,
            line(
              h('strong', null, plan.name),
              h(
                'small',
                null,
                tr('已建稿 ', 'Drafted ') +
                  active.length +
                  ' / ' +
                  rows.length +
                  ' · ' +
                  tr('已发布 ', 'Published ') +
                  published,
              ),
            ),
            h('progress', { max: rows.length, value: active.length, 'aria-label': tr('建稿进度', 'Drafted') }),
            h('div', {className:c('series-brief')},
              h('small',null,tr('目标读者','Audience')),h('span',null,plan.audience),
              h('small',null,tr('内容方向','Direction')),h('span',null,plan.direction)),
            h(
              'details',
              { key:plan.key },
              h('summary', null, active.length ? tr('查看原始想法', 'View original idea') : tr('编辑系列定位与读者', 'Edit strategy and readers')),
              labeled(tr('原始想法', 'Idea'), 'idea', 2000, 2),
              labeled(tr('系列名称', 'Name'), 'name', 100),
              labeled(tr('目标读者', 'Audience'), 'audience', 300, 2),
              labeled(tr('内容方向', 'Direction'), 'direction', 500, 3),
            ),
            ...rows.map((row, i) => {
              const note = notes.get(row.id);
              const linked = state.accounts.find((a) => a.id === note?.accountId);
              const owner = row.id
                ? linked
                : account && (account.platform === 'all' || (account.platform || 'xiaohongshu') === row.platform)
                  ? account
                  : null;
              return h(
                'article',
                { key: i },
                line(
                  h('small', null, String(i + 1).padStart(2, '0') + ' · ' + (owner?.name || t('deskGeneral'))),
                  row.id
                    ? h(
                        'small',
                        null,
                        [
                          note?.scheduledAt,
                          note && channels.find((a) => a[0] === note.platform)?.[1],
                          note
                            ? {
                                idea: tr('选题', 'Idea'),
                                writing: tr('写作中', 'Writing'),
                                ready: tr('就绪', 'Ready'),
                                uploaded: tr('已上传', 'Uploaded'),
                                published: tr('已发布', 'Published'),
                              }[note.status]
                            : tr('找不到作品', 'Unavailable'),
                        ]
                          .filter(Boolean)
                          .join(' · '),
                      )
                    : h(
                        React.Fragment,
                        null,
                        h(
                          'label',
                          null,
                          h('input', {
                            type: 'checkbox',
                            checked: row.include,
                            disabled: !!busy,
                            onChange: (e) => edit(i, { include: e.target.checked }),
                          }),
                          tr('加入', 'Include'),
                        ),
                        select(
                          tr('平台', 'Channel') + (i + 1),
                          channels,
                          row.platform,
                          (v) => edit(i, { platform: v }),
                          !!busy,
                        ),
                        field(tr('日期', 'Date') + (i + 1), row.date, (v) => edit(i, { date: v }), {
                          type: 'date',
                          disabled: !!busy,
                        }),
                      ),
                ),
                row.id
                  ? btn(note?.title || row.title, () => visit(row.id), { disabled: !!busy || !note })
                  : field(tr('选题', 'Title') + (i + 1), row.title, (v) => edit(i, { title: v }), {
                      maxLength: 100,
                      disabled: !!busy,
                    }),
                h(
                  'details',
                  null,
                  h('summary', null, tr('写作提纲与封面建议', 'Outline and cover')),
                  ...[
                    ['outline', tr('提纲', 'Outline'), 1000, 5],
                    ['cover', tr('封面建议', 'Cover'), 300, 2],
                  ].map(([k, name, max, n]) =>
                    h(
                      'label',
                      { key: k },
                      name,
                      field(name, row[k], (v) => edit(i, { [k]: v }), {
                        rows: n,
                        maxLength: max,
                        disabled: !!busy || !!row.id,
                      }),
                    ),
                  ),
                ),
                !!matches[i].length && hint(tr('相关资料 · ', 'Related · ') + matches[i].join(' / ')),
              );
            }),
            !active.length &&
              h(
                'details',
                null,
                h('summary', null, tr('让 AI 调整计划', 'Refine with AI')),
                hint(
                  tr(
                    '发送当前计划和反馈，生成新版本并保留原计划。可能计费。',
                    'Sends plan and feedback. Keeps the original. Charges may apply.',
                  ),
                ),
                field(tr('调整要求', 'Feedback'), plan.feedback, (v) => change({ feedback: v }), {
                  maxLength: 600,
                  rows: 2,
                  disabled: !!busy,
                }),
                btn(
                  busy === 'plan' ? tr('正在调整…', 'Revising…') : tr('生成调整版', 'Create revision'),
                  () => perform('plan'),
                  {
                    disabled:
                      !!busy ||
                      !plan.feedback.trim() ||
                      !ready ||
                      !rows.every(valid) ||
                      ![plan.name, plan.audience, plan.direction].every((v) => v.trim()),
                  },
                ),
              ),
            pending.length > 0 &&
              hint(
                tr(
                  '只创建选题稿和排期，不自动写正文或发布。跨平台没有匹配账号时使用通用身份。',
                  'Creates scheduled ideas only. No automatic writing or publishing. Unmatched channels use General.',
                ),
              ),
            confirm === 'create'
              ? line(
                  tr('确认创建 ', 'Create ') + pending.length + tr(' 篇选题稿？', ' drafts?'),
                  btn(t('cancel'), () => ask('')),
                  btn(tr('确认创建', 'Confirm'), () => perform('create'), primary),
                )
              : !!pending.length &&
                  btn(
                    busy === 'create'
                      ? tr('创建中…', 'Creating…')
                      : tr('批量创建', 'Create drafts') + ' · ' + pending.length,
                    () => perform('create'),
                    {
                      ...primary,
                      disabled:
                        !!busy ||
                        !pending.every(valid) ||
                        ![plan.idea, plan.name, plan.audience, plan.direction].every((v) => v.trim()),
                    },
                  ),
          ),
      message && h('p', { role: 'status' }, message),
    );
  };
}
