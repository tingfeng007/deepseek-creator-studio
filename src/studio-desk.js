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
    ['shelf', 'qaShelf', 'book'],
    ['compare', 'qaCompare', 'layers'],
    ['style', 'qaStyle', 'studio'],
    ['data', 'qaData', 'trend'],
  ];

  function Heading({ t }) {
    const cn = t('platformXhs') === '小红书';
    const today = new Date();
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

  function Recents({ t, posts, open, showAll, formatDate, isRunning, session }) {
    const [filter, setFilter] = useState(session?.current.recent || 'all');
    const { items } = useIndex();
    if (!posts.length) return null;
    const visible = deskResults(posts, filter, items).slice(0, 3);
    return h(
      'section',
      { className: c('desk-recent') },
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
