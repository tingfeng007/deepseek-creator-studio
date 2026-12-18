import { taskQueueView } from './model.js';
import { dayKey } from './organizer.js';

// Treat scheduled dates as local calendar days, just like the calendar.
export function deskAgenda(posts, runs, details, isRunning, now = new Date()) {
  const today = dayKey(now);
  const notes = new Map(posts.map(post => [post.id, post]));
  const { rows, counts, pending } = taskQueueView(runs, { details, order: 'newest' });
  const scheduled = deskResults(posts, 'schedule', {}).filter(post => post.scheduledAt.slice(0, 10) === today);
  const available = post => !post.wechatDraft?.mediaId && !isRunning(post.id);
  const ready = posts.filter(post => post.status === 'ready' && !post.wechatDraft?.mediaId);
  const actions = [];
  const seen = new Set();
  function add(kind, note, run) {
    const key = run ? 'run:' + run.id : note && 'post:' + note.id;
    if (!key || seen.has(key)) return;
    seen.add(key);
    actions.push({ kind, key, note, run });
  }
  const confirm = rows.find(run => run.status === 'awaiting-confirm');
  if (confirm) add('confirm', notes.get(confirm.noteId), confirm);
  add('schedule', scheduled.find(available));
  const latest = new Set();
  const candidates = rows.filter(run => {
    const note = notes.get(run.noteId);
    if (run.noteId && (!note || note.status === 'published' || !available(note))) return false;
    if (note) {
      const key = JSON.stringify([note.id, run.stage]);
      if (latest.has(key)) return false;
      latest.add(key);
    }
    const date = new Date(run.updatedAt || run.createdAt);
    return dayKey(date) === today;
  });
  const failed = candidates.find(run => ['failed', 'interrupted', 'unknown'].includes(run.status));
  if (failed) add('attention', notes.get(failed.noteId), failed);
  const output = candidates.find(run => run.status === 'completed' && pending(run));
  if (output) add('unadopted', notes.get(output.noteId), output);
  add('writing', posts.find(post => post.status === 'writing' && available(post) && !seen.has('post:' + post.id)));
  add('ready', ready.find(post => available(post) && !seen.has('post:' + post.id)));
  return { today, actions, counts: { ...counts, schedule: scheduled.length, ready: ready.length } };
}

// Home and writing desk share the same composer and note actions.
export function deskResults(posts, filter, items) {
  if (filter === 'favorites') return posts.filter((n) => items[n.id]?.star);
  if (filter === 'schedule')
    return posts
      .filter((n) => n.scheduledAt && n.status !== 'published')
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  return filter === 'all' ? posts : posts.filter((n) => n.platform === filter);
}
export function createStudioDesk(React, { c, Icon, assetUrl, inkLandscape, useIndex }) {
  const { createElement: h, useState } = React;
  const icon = (kind, size = 16) => h(Icon, { kind, size });
  const landscape = () => inkLandscape(h, c('qa-landscape'));
  const Landscape = React.memo ? React.memo(landscape) : landscape;
  const tools = [
    ['series', 'qaSeries', 'spark'],
    ['shelf', 'qaShelf', 'book'],
    ['style', 'qaStyle', 'studio'],
    ['compare', 'qaCompare', 'layers'],
  ];

  function useDeskDate() {
    const [today, setToday] = useState(() => new Date());
    React.useEffect(() => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const refresh = () => setToday(new Date());
      const timer = setTimeout(refresh, next.getTime() - now.getTime() + 100);
      window.addEventListener('focus', refresh);
      return () => { clearTimeout(timer); window.removeEventListener('focus', refresh); };
    }, [today]);
    return today;
  }
  function Heading({ t }) {
    const cn = t('platformXhs') === '小红书';
    const today = useDeskDate();
    const date = today.toLocaleDateString(cn ? 'zh-CN' : 'en-US', { month: 'long', day: 'numeric', weekday: 'long' });
    return h(
      'header',
      { className: c('studio-start-head') },
      h(Landscape),
      h('div', { className: c('desk-date') }, h('i'), date),
      h('h2', null, t('studioStartTitle')),
    );
  }

  function Destination({ t, platform, switchTo, accounts, accountId, selectAccount }) {
    return h(
      'div',
      { className: c('desk-route') },
      h(
        'div',
        { className: c('studio-platform-switch'), role: 'group', 'aria-label': t('accountPlatformLabel') },
        ...[
          ['xiaohongshu', 'platformXhs', 'images'],
          ['wechat', 'platformWechat', 'wechat'],
        ].map(([id, label, glyph]) =>
          h(
            'button',
            {
              key: id,
              type: 'button',
              'aria-pressed': platform === id,
              onClick: () => switchTo(id, { silent: true }),
            },
            icon(glyph),
            t(label),
          ),
        ),
      ),
      accounts.length > 0 &&
        h(
          'label',
          { className: c('desk-account') },
          icon('user', 15),
          h(
            'select',
            { 'aria-label': t('account'), value: accountId, onChange: (e) => selectAccount(e.target.value) },
            h('option', { value: '' }, t('deskGeneral')),
            ...accounts.map((item) => h('option', { key: item.id, value: item.id }, item.name)),
          ),
          icon('down', 12),
        ),
    );
  }

  function ToolStrip({ t, open, compact = false }) {
    return h(
      'section',
      { className: c('qa-launch') + (compact ? ' ' + c('desk-compact') : ''), 'aria-label': t('qaTools') },
      h(
        'div',
        null,
        ...tools.map(([id, key, glyph]) =>
          h(
            'button',
            { key: id, type: 'button', onClick: () => open(id), title: t(key + 'Hint') },
            h('span', { 'aria-hidden': true }, icon(glyph, compact ? 16 : 20)),
            h('strong', null, t(key)),
            !compact && h('small', null, t(key + 'Hint')),
          ),
        ),
      ),
    );
  }

  function Cover({ item }) {
    const asset = item.thumbnail || item.thumbnailAssetId;
    const [failed, setFailed] = useState(null);
    return h(
      'span',
      { className: c('desk-cover'), 'aria-hidden': true },
      asset && failed !== asset
        ? h('img', { src: assetUrl(asset), alt: '', loading: 'lazy', onError: () => setFailed(asset) })
        : icon(item.platform === 'wechat' ? 'wechat' : 'text', 25),
    );
  }

  function Agenda({ t, posts, runs, details, open, showAll, isRunning, openTasks, stageLabel }) {
    const now = useDeskDate();
    const { today, actions, counts } = deskAgenda(posts, runs, details, isRunning, now);
    const [choice, choose] = useState(null);
    const index = Math.max(0, actions.findIndex(item => item.key === choice?.key && choice.day === today));
    const current = actions[index];
    const labels = { writing: 'qaContinue', schedule: 'qaToday', ready: 'ready', confirm: 'taskConfirm',
      attention: 'taskAttention', unadopted: 'qaPending' };
    const visit = (kind, id) => {
      if (kind === 'schedule' || kind === 'ready') showAll(kind, today);
      else openTasks(kind, id);
    };
    const task = current?.run;
    const title = current?.note?.title || (task && (details[task.id]?.result?.title || task.result?.title ||
      task.input?.brief || stageLabel(task.stage))) || t('untitled');
    const time = current?.kind === 'schedule' ? current.note.scheduledAt.slice(11,16) : '';
    const categories = ['schedule', 'ready', 'confirm', 'unadopted', 'attention']
      .filter(kind => counts[kind] || (posts.length && ['schedule', 'ready'].includes(kind)));
    if (!current && !categories.length) return null;
    return h('div', { className: c('qa-today'), role: 'group', 'aria-label': t('deskAgenda') },
      current && h('div', { className: c('desk-reminder') },
        h('button', { type: 'button', title, onClick: () => task ? visit(current.kind, task.id) : open(current.note.id) },
          icon(task ? 'tasks' : current.kind === 'schedule' ? 'calendar' : 'text', 15),
          h('span', null, [t(labels[current.kind]), time].filter(Boolean).join(' ')),
          h('strong', null, title), icon('right', 13)),
        actions.length > 1 && h('button', { type: 'button', title: t('deskNext'), 'aria-label': t('deskNext'),
          onClick: () => choose({ day: today, key: actions[(index + 1) % actions.length].key }) },
          (index + 1) + '/' + actions.length, icon('refresh', 12))),
      h('div', { className: c('desk-links') }, ...categories.map(kind =>
        h('button', { key: kind, type: 'button', onClick: () => visit(kind) },
          t(labels[kind]), h('b', null, counts[kind])))));
  }

  function Recents({ t, posts, open, showAll, formatDate, isRunning, session, runs, details, openTasks, stageLabel }) {
    const [filter, setFilter] = useState(session?.current.recent || 'all');
    const { items } = useIndex();
    const agenda = h(Agenda, { t, posts, runs, details, open, showAll, isRunning, openTasks, stageLabel });
    if (!posts.length) return runs.length ? agenda : null;
    const visible = deskResults(posts, filter, items).slice(0, 3);
    return h(
      'section',
      { className: c('desk-recent') },
      agenda,
      h(
        'header',
        null,
        h('h3', null, t('deskRecent')),
        h(
          'div',
          { role: 'group', 'aria-label': t('deskFilter') },
          ...[
            ['all', 'platformAll'],
            ['favorites', 'deskStarred'],
            ['schedule', 'deskPlanned'],
            ['xiaohongshu', 'platformXhs'],
            ['wechat', 'platformWechat'],
          ].map(([id, key]) =>
            h(
              'button',
              {
                key: id,
                type: 'button',
                'aria-pressed': filter === id,
                onClick: () => {
                  setFilter(id);
                  if (session) session.current.recent = id;
                },
              },
              t(key),
            ),
          ),
        ),
        h(
          'button',
          { type: 'button', onClick: () => showAll(filter, visible[0]?.scheduledAt) },
          t(filter === 'schedule' ? 'orgCalendar' : 'deskAll'),
          icon('right', 13),
        ),
      ),
      visible.length
        ? h(
            'div',
            { className: c('desk-cards') },
            ...visible.map((item) =>
              h(
                'button',
                { key: item.id, type: 'button', title: item.title || t('untitled'), onClick: () => open(item.id) },
                h(Cover, { item }),
                h(
                  'span',
                  { className: c('desk-meta') },
                  h(
                    'small',
                    null,
                    t(item.platform === 'wechat' ? 'platformWechat' : 'platformXhs'),
                    h('i'),
                    filter === 'schedule' ? item.scheduledAt.slice(5, 16) : formatDate(item.updatedAt),
                  ),
                  h('strong', null, item.title || t('untitled')),
                  h(
                    'small',
                    { 'data-status': item.status },
                    h('b'),
                    isRunning(item.id) ? t('running') : t(item.status || 'writing'),
                  ),
                ),
              ),
            ),
          )
        : h(
            'p',
            null,
            t(filter === 'schedule' ? 'deskUnplanned' : filter === 'favorites' ? 'deskUnstarred' : 'deskNoPosts'),
          ),
    );
  }

  function Mode({ t, value, choose, disabled }) {
    return h(
      'div',
      { className: c('desk-mode'), role: 'group', 'aria-label': t('deskMode') },
      ...[
        ['auto', 'deskAuto', 'dualModeAuto'],
        ['write', 'deskWrite', 'proseModeWrite'],
        ['discuss', 'deskDiscuss', 'proseModeDiscuss'],
      ].map(([id, key, help]) =>
        h(
          'button',
          {
            key: id,
            type: 'button',
            disabled,
            'aria-pressed': value === id,
            onClick: () => choose(id),
            title: t(help),
          },
          t(key),
        ),
      ),
    );
  }
  return { Heading, Destination, ToolStrip, Recents, Mode };
}

// A separate recovery layer stores only unfinished drafts.
export function editComposer(cache, key, patch) {
  const previous = cache[key] || {};
  const changes = typeof patch === 'function' ? patch(previous) : patch;
  const next = { ...cache };
  delete next[key];
  next[key] = { ...previous, ...changes };
  if (Object.keys(next).length > 32) {
    const victim = Object.keys(next).find(
      (id) =>
        id !== key &&
        !id.startsWith('new-') &&
        !next[id].url &&
        !next[id].text &&
        !next[id].materials &&
        !next[id].sources?.length,
    );
    if (victim) delete next[victim];
  }
  return next;
}

// A saved draft always uses its own account, even when it is unassigned.
export function deskAccounts(accounts, platform, note, selectedId) {
  const id = note ? note.accountId : selectedId;
  const options = accounts.filter(
    (a) => (a.platform || 'xiaohongshu') === platform || a.platform === 'all' || a.id === note?.accountId,
  );
  return { options, account: options.find((a) => a.id === id) || null };
}
