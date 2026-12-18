const quickTerm = (s) =>
  String(s || '')
    .normalize('NFKC')
    .trim()
    .toLowerCase();

export function findStudioCommands(commands, query, group = 'all') {
  const q = quickTerm(query);
  const parts = q.split(/\s+/u);
  return commands
    .filter((item) => group === 'all' || item.group === group)
    .map((item) => {
      const label = quickTerm(item.name);
      const all = label + ' ' + quickTerm(item.alias);
      const score = !q
        ? 0
        : label === q
          ? 4
          : label.startsWith(q)
            ? 3
            : label.includes(q)
              ? 2
              : parts.every((s) => all.includes(s))
                ? 1
                : -1;
      return { ...item, score };
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score);
}

export function recentStudioPosts(notes, selectedId) {
  return notes
    .filter((n) => n.id !== selectedId)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, 4);
}
export function createQuickFind(React, { c, Icon, RootModalPortal }) {
  const { createElement: h, useState, useEffect, useRef } = React;
  return function QuickFind({ model, state, t, commands, onSelect, close }) {
    const tr = (zh, en) => (t('platformXhs') === '小红书' ? zh : en);
    const [query, setQuery] = useState(''),
      [group, filter] = useState('all'),
      [active, highlight] = useState(0);
    const [found, setFound] = useState(null);
    const input = useRef(null);
    const term = quickTerm(query);
    const include = group === 'posts' || group === 'all';
    useEffect(() => {
      if (!term || !include) return;
      let alive = true;
      const timer = setTimeout(async () => {
        try {
          const notes = await model.searchText(term);
          if (alive) setFound({ term, notes });
        } catch (e) {
          if (alive) setFound({ term, notes: [], error: e.message });
        }
      }, 180);
      return () => {
        alive = false;
        clearTimeout(timer);
      };
    }, [term, include]);
    const matches = !include
      ? []
      : !term
        ? recentStudioPosts(state.notes, state.selectedId)
        : found?.term === term
          ? found.notes
          : [];
    const waiting = include && term && found?.term !== term;
    const actions = findStudioCommands(commands, term, group);
    const posts = matches.map((n) => ({
      name: n.title || t('untitled'),
      id: n.id,
      group: 'posts',
      sub: term
        ? n.excerpt
        : [
            n.platform === 'wechat' ? t('platformWechat') : t('platformXhs'),
            state.accounts.find((a) => a.id === n.accountId)?.name,
          ]
            .filter(Boolean)
            .join(' · '),
      icon: n.platform === 'wechat' ? 'wechat' : 'images',
      run: () => onSelect(n.id),
    }));
    const rows = term ? [...actions, ...posts] : [...posts, ...actions];
    const index = Math.min(active, rows.length - 1);
    const go = (row) => {
      if (!row) return;
      close();
      row.run();
    };
    const labels = {
      all: tr('全部', 'All'),
      posts: tr('作品', 'Posts'),
      tools: t('qaTools'),
      pages: tr('页面', 'Pages'),
    };
    const change = (value) => {
      filter(value);
      highlight(0);
      input.current?.focus();
    };
    useEffect(() => {
      const list = input.current?.closest('section')?.querySelector('article');
      if (!list) return;
      if (!index) list.scrollTop = 0;
      else list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
    }, [index, group, term, rows.length]);
    const keydown = (e) => {
      if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
      if (['ArrowUp', 'ArrowDown'].includes(e.key) && rows.length) {
        e.preventDefault();
        highlight((index + (e.key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        go(rows[index]);
      }
    };
    return h(RootModalPortal, {
      onEscape: close,
      render: () =>
        h(
          'div',
          { className: c('modal-backdrop') },
          h(
            'section',
            {
              role: 'dialog',
              'aria-modal': true,
              'aria-label': t('qaFind'),
              className: c('qa-panel') + ' ' + c('qa-find'),
            },
            h(
              'header',
              null,
              h(Icon, { kind: 'qaFind', size: 18 }),
              h('input', {
                type: 'search',
                ref: input,
                value: query,
                maxLength: 160,
                autoFocus: true,
                role: 'combobox',
                'aria-controls': c('find-list'),
                'aria-expanded': true,
                'aria-activedescendant': index >= 0 ? c('find-' + index) : undefined,
                placeholder: t('qaFindHint'),
                'aria-label': t('qaFindHint'),
                onChange: (e) => {
                  setQuery(e.target.value);
                  highlight(0);
                },
                onKeyDown: keydown,
              }),
              h('button', { type: 'button', 'aria-label': t('close'), onClick: close }, 'Esc'),
            ),
            h(
              'nav',
              null,
              ...Object.entries(labels).map(([id, label]) =>
                h(
                  'button',
                  { type: 'button', key: id, 'aria-pressed': group === id, onClick: () => change(id) },
                  label,
                ),
              ),
            ),
            h(
              'article',
              { className: c('qa-body'), id: c('find-list'), role: 'listbox' },
              ...rows.map((row, i) =>
                h(
                  React.Fragment,
                  { key: row.id || row.name + '-' + i },
                  !term &&
                    row.group !== rows[i - 1]?.group &&
                    h(
                      'small',
                      { className: c('find-heading') },
                      row.group === 'posts' ? tr('最近编辑', 'Recently edited') : labels[row.group],
                    ),
                  h(
                    'button',
                    {
                      type: 'button',
                      tabIndex: -1,
                      id: c('find-' + i),
                      role: 'option',
                      'aria-selected': index === i,
                      onMouseDown: (e) => e.preventDefault(),
                      onClick: () => go(row),
                    },
                    h(Icon, { kind: row.icon, size: 16 }),
                    h('span', null, h('strong', null, row.name), row.sub && h('small', null, row.sub)),
                    h('small', null, index === i ? '↵' : labels[row.group]),
                  ),
                ),
              ),
              h(
                'p',
                { role: 'status' },
                waiting
                  ? t('busy')
                  : (include && term && found?.error) || (!rows.length ? t('worksRailNoMatch') : ''),
              ),
            ),
            h('footer', null, tr('↑ ↓ 选择　 Enter 打开　 Esc 关闭', '↑ ↓ Select　 Enter Open　 Esc Close')),
          ),
        ),
    });
  };
}
