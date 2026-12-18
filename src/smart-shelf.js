import { atelierKey, shelfItems } from './atelier.js';

const shelfNoise = new Set(
  '帮我 给我 一篇 一下 内容 文章 这个 这些 一个 我们 你们 如何 怎么 什么 为什么 可以 需要 进行 关于 文章 写作 生成 优化 标题 正文 请用 写一 写个 让我 以及 通过 现在 继续 介绍 用的 具体 the and for with how write about this that from'.split(
    ' ',
  ),
);
function sourceTerms(value) {
  const words =
    value
      .normalize('NFKC')
      .toLowerCase()
      .replace(/写一篇|帮我|关于|如何|文章|的|以及|一个|请帮|请写/gu, ' ')
      .match(/\p{Script=Han}+|[\p{L}\d]+/gu) || [];
  const unique = new Set();
  for (const w of words) {
    if (w.length < 2 || shelfNoise.has(w)) continue;
    if (/^\p{Script=Han}/u.test(w)) {
      if (w.length <= 8) unique.add(w);
      for (let j = 0; j < w.length - 1; j++) {
        const part = w.slice(j, j + 2);
        if (!shelfNoise.has(part)) unique.add(part);
      }
    } else if (!/^\d{1,2}$/.test(w)) unique.add(w);
  }
  return [...unique].slice(0, 48);
}
function shelfContains(text, term) {
  if (!/^[a-z0-9]+$/.test(term)) return text.includes(term);
  return new RegExp('(?:^|[^a-z0-9])' + term + '(?![a-z0-9])').test(text);
}
export function relatedSources(items, brief, attached = '', limit = 4) {
  const terms = sourceTerms(brief.slice(0, 360));
  if (!terms.length) return [];
  const rows = [];
  const counts = new Map();
  const seen = new Set();
  for (const item of items) {
    if (item.prompt) continue;
    const normalized = item.text.normalize('NFKC').trim().toLowerCase();
    if (seen.has(normalized)) continue;
    const title = item.title.normalize('NFKC').toLowerCase(),
      category = (item.category || '').normalize('NFKC').toLowerCase();
    const hits = terms.filter(
      (t) => shelfContains(title, t) || shelfContains(category, t) || shelfContains(normalized, t),
    );
    if (!hits.length) continue;
    seen.add(normalized);
    hits.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
    rows.push({ item, title, category, hits });
  }
  const ranked = rows.map(({ item, title, category, hits }) => {
    const weight = (t) => (t.length >= 4 ? 1.6 : 1) * (1 + Math.log((rows.length + 1) / (counts.get(t) + 1)));
    let best = -1,
      excerpt = '',
      matches = [];
    // Overlapping windows preserve phrases across the edge of a passage.
    for (let at = 0; at < item.text.length; at += 460) {
      let part = item.text.slice(at, at + 660).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/gu, '');
      const body = part.normalize('NFKC').toLowerCase();
      const found = hits.filter((t) => shelfContains(body, t));
      const score = found.reduce((s, t) => s + weight(t), 0);
      if (score > best) {
        best = score;
        excerpt = part.trim();
        matches = found;
      }
      if (at + 660 >= item.text.length) break;
    }
    const metadata = hits.filter((t) => shelfContains(title, t) || shelfContains(category, t));
    const score = best + metadata.reduce((s, t) => s + weight(t) * (shelfContains(title, t) ? 2 : 1.3), 0);
    const reasons = [...new Set([...metadata, ...matches])].sort((a, b) => b.length - a.length);
    const keywords = [];
    for (const term of reasons) {
      if (keywords.some((word) => word.includes(term))) continue;
      const previous = keywords.at(-1);
      if (
        previous &&
        term.length === 2 &&
        previous.endsWith(term[0]) &&
        brief.includes(previous + term[1]) &&
        (title.includes(previous + term[1]) || excerpt.includes(previous + term[1]))
      )
        keywords[keywords.length - 1] += term[1];
      else keywords.push(term);
    }
    return {
      item,
      score,
      excerpt,
      terms: keywords.slice(0, 4),
    };
  });
  return ranked
    .filter((r) => r.excerpt && !attached.includes(r.excerpt))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
export function suggestSourceCategory(items, title, text, english) {
  const query = (title + ' ' + text.slice(0, 220)).trim();
  if (!query) return '';
  const history = relatedSources(
    items.filter((x) => x.category),
    query,
    '',
    3,
  );
  const match = history.find((r) => r.score >= 4);
  if (match) return match.item.category;
  const rules = [
    [/访谈|问答|采访|interview/i, '访谈', 'Interviews'],
    [/调查|报告|数据|统计|样本|同比|研究|statistics|survey|report/i, '数据研究', 'Research'],
    [/经历|亲历|那年|那天|昨天|回忆|亲身|日记|diary/i, '个人经历', 'Experiences'],
    [/清单|步骤|教程|指南|流程|方法|攻略|guide|checklist/i, '方法清单', 'Guides'],
    [/案例|复盘|实战|分析|case study/i, '案例复盘', 'Cases'],
  ];
  return rules.find(([re]) => re.test(query))?.[english ? 2 : 1] || '';
}
export function sourceBundle(rows) {
  return rows.map(({ item, excerpt }) => '【' + item.title + '】\n' + excerpt).join('\n\n');
}
export function sourcePreferenceKey(accountId) {
  return 'cs-ddb4-suggest-v1:' + (accountId || 'default');
}
export function createSmartShelf(React, { RootModalPortal, readLocalVault, c, Icon }) {
  const { createElement: h, useState, useEffect } = React;
  return function SmartShelf({ t, brief, accountId, attached, body, attach, openShelf, busy }) {
    const tr = (zh, en) => (t('platformXhs') === '小红书' ? zh : en);
    const [rows, setRows] = useState([]),
      [picked, pick] = useState(null),
      [error, report] = useState(''),
      [epoch, refresh] = useState(0),
      [dismiss, hide] = useState('');
    const key = atelierKey(accountId),
      pref = sourcePreferenceKey(accountId);
    useEffect(() => {
      const update = () => {
        refresh((i) => i + 1);
        pick(null);
        hide('');
      };
      const listen = (e) => {
        if (!e.key || e.key === key || e.key === pref) update();
      };
      window.addEventListener('storage', listen);
      window.addEventListener('cs-ddb4-restored', update);
      window.addEventListener('cs-ddb4-shelf', update);
      return () => {
        window.removeEventListener('storage', listen);
        window.removeEventListener('cs-ddb4-restored', update);
        window.removeEventListener('cs-ddb4-shelf', update);
      };
    }, [key, pref]);
    useEffect(() => {
      pick(null);
      setRows([]);
      if (!brief.trim() || brief === dismiss || !readLocalVault(pref, true)) return;
      const timer = setTimeout(
        () => setRows(relatedSources(shelfItems(readLocalVault(key, [])), brief, attached+'\n'+body)),
        360,
      );
      return () => clearTimeout(timer);
    }, [brief, key, pref, attached, body, epoch, dismiss]);
    if (!rows.length) return null;
    const close = () => pick(null);
    const selected = rows.filter((_, i) => picked?.includes(i));
    const save = () => {
      if (!selected.length || busy) return;
      if (!attach(sourceBundle(selected)))
        return report(tr('参考素材空间不足，请减少引用或清理已有素材。', 'Not enough room. Select fewer excerpts.'));
      close();
    };
    return h(
      React.Fragment,
      null,
      h(
        'div',
        { className: c('smart-strip') },
        h(
          'button',
          {
            type: 'button',
            disabled: busy,
            onClick: () => {
              pick([]);
              report('');
            },
          },
          h(Icon, { kind: 'book', size: 14 }),
          h('strong', null, tr('相关素材', 'Sources') + ' · ' + rows.length),
          h('span', null, rows[0].item.title),
        ),
        h(
          'button',
          { type: 'button', 'aria-label': tr('忽略本次推荐', 'Dismiss suggestions'), onClick: () => hide(brief) },
          h(Icon, { kind: 'close', size: 12 }),
        ),
      ),
      picked &&
        h(RootModalPortal, {
          onEscape: close,
          render: () =>
            h(
              'div',
              { className: c('modal-backdrop') },
              h(
                'section',
                {
                  className: c('qa-panel'),
                  role: 'dialog',
                  'aria-modal': true,
                  'aria-label': tr('相关素材', 'Related sources'),
                },
                h(
                  'header',
                  null,
                  h('strong', null, tr('相关素材', 'Related sources')),
                  h('span', null, tr('本地匹配', 'Local matches')),
                  h(
                    'button',
                    { type: 'button', 'aria-label': t('close'), onClick: close },
                    h(Icon, { kind: 'close', size: 16 }),
                  ),
                ),
                h(
                  'div',
                  { className: c('qa-body') },
                  h(
                    'section',
                    null,
                    h(
                      'small',
                      null,
                      tr(
                        '选择要引用的片段，发送消息时才会交给模型。',
                        'Select passages. They go to the model only when you send your message.',
                      ),
                    ),
                    ...rows.map(({ item, excerpt, terms }, i) =>
                      h(
                        'article',
                        { key: i, className: c('qa-box') + ' ' + c('smart-result') },
                        h(
                          'label',
                          null,
                          h('input', {
                            type: 'checkbox',
                            checked: picked.includes(i),
                            onChange: (e) => pick(e.target.checked ? [...picked, i] : picked.filter((j) => j !== i)),
                          }),
                          item.title,
                        ),
                        h(
                          'small',
                          null,
                          [item.category, tr('匹配词 · ', 'Matched · ') + terms.join(' / ')]
                            .filter(Boolean)
                            .join('　'),
                        ),
                        h('p', null, excerpt),
                        item.text.trim() !== excerpt &&
                          h(
                            'details',
                            { className: c('source-preview') },
                            h('summary', null, tr('查看完整资料', 'Full source')),
                            h('p', null, item.text),
                          ),
                      ),
                    ),
                    error && h('p', { role: 'alert' }, error),
                  ),
                ),
                h(
                  'footer',
                  { className: c('adapt-footer') },
                  h(
                    'button',
                    {
                      type: 'button',
                      onClick: () => {
                        close();
                        openShelf();
                      },
                    },
                    t('qaShelf'),
                  ),
                  h('small', null, sourceBundle(selected).length + tr(' 字', ' characters')),
                  h(
                    'button',
                    { type: 'button', className: c('qa-primary'), disabled: busy || !selected.length, onClick: save },
                    tr('加入参考素材', 'Attach excerpts') + ' · ' + selected.length,
                  ),
                ),
              ),
            ),
        }),
    );
  };
}
