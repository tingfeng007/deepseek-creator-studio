import { atelierKey, shelfItems, findClippings, publicationTotals, proseSignals } from './atelier.js';

export function createAtelier(
  React,
  { c, Icon, RootModalPortal, readLocalVault, analyzeVoiceSamplesLocal, downloadTextFile },
) {
  const { createElement: h, useState, useEffect, useMemo } = React;
  const btn = (label, onClick, props) => h('button', { type: 'button', onClick, ...props }, label);
  const line = (...children) => h('div', { className: c('qa-line') }, ...children);
  const hint = (text) => h('p', { className: c('qa-hint') }, text);
  const primary = { className: c('qa-primary') };
  const field = (label, value, update, props = {}) =>
    h(props.rows ? 'textarea' : 'input', {
      'aria-label': label,
      placeholder: label,
      value,
      onChange: (e) => update(e.target.value),
      ...props,
    });
  const select = (label, options, value, change, disabled) =>
    h(
      'select',
      {
        'aria-label': label,
        value,
        onChange: (e) => change(e.target.value),
        disabled,
      },
      ...options.map(([id, name]) => h('option', { key: id, value: id }, name)),
    );
  const stats = (items) =>
    h(
      'div',
      { className: c('qa-stats') },
      ...items.map(([name, value]) =>
        h('div', { key: name }, h('small', null, name), h('strong', null, value.toLocaleString())),
      ),
    );

  function Shelf({ tr, account, model, note, input, attach, prompt, report }) {
    const key = atelierKey(account?.id);
    const [items, setItems] = useState(() => shelfItems(readLocalVault(key, [])));
    const [query, setQuery] = useState('');
    const [title, setTitle] = useState('');
    const [text, setText] = useState('');
    const [kind, setKind] = useState('reference');
    const [editing, setEditing] = useState(null);
    const [removing, setRemoving] = useState(null);
    const [url, setUrl] = useState('');
    const [busy, setBusy] = useState(false);
    const results = useMemo(() => findClippings(items, query), [items, query]);
    const reset = () => {
      setEditing(null);
      setTitle('');
      setText('');
      setUrl('');
    };
    const store = (list) => {
      try {
        localStorage.setItem(key, JSON.stringify(list));
        setItems(list);
        reset();
        report('');
        setQuery('');
      } catch {
        report(tr('本机存储空间不足，请导出后清理资料。', 'Local storage is full. Export and remove some items.'));
      }
    };
    const fill = (name, body) => {
      if (!body?.trim() || body.length > 60000)
        return report(tr('请选择 1 至 60,000 字的资料。', 'Choose a source of 1–60,000 characters.'));
      setTitle(name.slice(0, 200));
      setText(body);
      report('');
    };
    const fetchLink = async () => {
      setBusy(true);
      try {
        const source = await model.fetchReference(url.trim());
        if (!source?.content) throw new Error(source?.message || tr('未提取到正文', 'No article text found'));
        fill(source.title || url, url.trim() + '\n' + source.content);
      } catch (e) {
        report(e.message);
      } finally {
        setBusy(false);
      }
    };
    const save = () => {
      const next = { title: title.trim() || text.trim().slice(0, 36), text: text.trim(), prompt: kind === 'prompt' };
      store([next, ...items.filter((item) => item !== editing)]);
    };
    return h(
      'section',
      null,
      hint(
        (account?.name || tr('公共资料', 'General')) +
          tr(
            ' · 资料仅保存在本机。选用后会加入参考素材，发送时提供给当前模型。',
            ' · Stored locally. Attached excerpts go to the model when you send.',
          ),
      ),
      line(
        field(tr('检索标题和正文', 'Search titles and text'), query, setQuery, { type: 'search' }),
        btn(tr('按选题查找', 'Match brief'), () => setQuery((input || note?.title || '').slice(0, 160)), {
          disabled: !input && !note?.title,
        }),
        btn(tr('新增资料', 'Add source'), () => {
          reset();
          setEditing({});
        }),
      ),
      (editing || !items.length) &&
        h(
          'div',
          { className: c('qa-box') },
          line(
            select(
              tr('类型', 'Type'),
              [
                ['reference', tr('资料', 'Reference')],
                ['prompt', tr('提示词', 'Prompt')],
              ],
              kind,
              setKind,
            ),
            field(tr('标题（可选）', 'Optional title'), title, setTitle, { maxLength: 200 }),
          ),
          field(
            tr('粘贴文章、个人经历、观点或常用提示词…', 'Paste an article, experience or reusable prompt…'),
            text,
            setText,
            { rows: 5, maxLength: 60000 },
          ),
          line(
            field(tr('文章链接', 'Article URL'), url, setUrl, { type: 'url' }),
            btn(tr('提取正文', 'Fetch'), fetchLink, { disabled: busy || !url.trim() }),
          ),
          line(
            h(
              'label',
              { className: c('qa-file') },
              tr('导入 TXT / MD', 'Load TXT / MD'),
              h('input', {
                type: 'file',
                accept: '.md,.txt',
                onChange: async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  try {
                    if (f.size > 240000) throw new Error(tr('文件过大', 'File too large'));
                    fill(f.name, await f.text());
                  } catch (err) {
                    report(err.message);
                  }
                },
              }),
            ),
            note?.body && btn(tr('载入当前稿', 'Use draft'), () => fill(note.title, note.body)),
            input &&
              btn(tr('载入输入框', 'Use brief'), () => {
                setKind('prompt');
                fill('', input);
              }),
            !!items.length && btn(tr('取消', 'Cancel'), reset),
            btn(tr('保存到本机', 'Save locally'), save, { ...primary, disabled: busy || !text.trim() }),
          ),
        ),
      !!items.length &&
        !results.length &&
        hint(tr('没有找到相关资料，试试更短的关键词。', 'No matches. Try a shorter query.')),
      ...results.map(({ item, start, excerpt }, i) =>
        h(
          'article',
          { key: i, className: c('qa-box') },
          line(
            h('strong', null, item.title),
            h('small', null, item.prompt ? tr('提示词', 'Prompt') : tr('资料', 'Source')),
          ),
          h('p', null, excerpt.slice(0, 180), start + 180 < item.text.length ? '…' : ''),
          line(
            btn(tr('编辑', 'Edit'), () => {
              setEditing(item);
              setTitle(item.title);
              setText(item.text);
              setKind(item.prompt ? 'prompt' : 'reference');
            }),
            removing === item
              ? h(
                  React.Fragment,
                  null,
                  btn(tr('取消', 'Cancel'), () => setRemoving(null)),
                  btn(tr('确认移除', 'Confirm removal'), () => {
                    store(items.filter((x) => x !== item));
                    setRemoving(null);
                  }),
                )
              : btn(tr('移除', 'Remove'), () => setRemoving(item)),
            item.prompt
              ? btn(tr('追加到输入框', 'Append to brief'), () => prompt(item.text), primary)
              : btn(
                  item.text.length > 1200 ? tr('引用匹配片段', 'Attach excerpt') : tr('引用资料', 'Attach'),
                  () => attach('【' + item.title + '】\n' + excerpt),
                  primary,
                ),
          ),
        ),
      ),
    );
  }

  function StyleReview({ tr, note, input, account, prompt, items }) {
    const [body, setBody] = useState(note?.body || input);
    const signals = useMemo(() => proseSignals(body), [body]);
    const [samples, setSamples] = useState([]);
    const dna = useMemo(
      () => (samples.length ? analyzeVoiceSamplesLocal(samples) : account?.voiceDna),
      [samples, account],
    );
    const actions = {
      repeat: tr('句子重复，考虑删去一处', 'Repeated sentence. Keep one occurrence.'),
      filler: tr('删去套话，直接写场景或判断', 'Start with the scene or claim.'),
      abstract: tr('用具体动作和结果解释概念', 'Describe the action and outcome.'),
      claim: tr('核对依据，写明适用条件', 'Check evidence and qualify the claim.'),
      long: tr('句子偏长，尝试按意思拆分', 'Split this long sentence.'),
    };
    const refs = items.filter((x) => !x.prompt && x.text.length >= 40);
    return h(
      'section',
      null,
      hint(
        tr(
          '只在本机分析句式。选择自己的旧作来比较节奏，结果供编辑参考。',
          'Local editing hints. Compare cadence with your own previous work.',
        ),
      ),
      field(tr('粘贴或编辑待检查的正文', 'Paste or edit your draft'), body, setBody, { rows: 6, maxLength: 200000 }),
      stats([
        [tr('句数', 'Sentences'), signals.count],
        [tr('平均句长', 'Avg. length'), signals.average],
        [tr('样本句长', 'Sample length'), dna?.avgSentenceLen ?? '—'],
        [tr('编辑建议', 'Suggestions'), signals.issues.length],
      ]),
      refs.length
        ? h(
            'details',
            null,
            h('summary', null, tr('从知识库选择文风样本', 'Select writing samples') + ' · ' + samples.length + '/10'),
            ...refs.map((r, i) =>
              h(
                'label',
                { key: i },
                h('input', {
                  type: 'checkbox',
                  checked: samples.includes(r.text),
                  disabled: samples.length >= 10 && !samples.includes(r.text),
                  onChange: (e) =>
                    setSamples(e.target.checked ? [...samples, r.text] : samples.filter((v) => v !== r.text)),
                }),
                r.title,
              ),
            ),
          )
        : hint(
            tr(
              '可在知识库保存自己的文章作为样本，每篇至少 40 字。',
              'Save your own articles in Sources as samples, at least 40 characters each.',
            ),
          ),
      dna && hint([dna.cadence, dna.argumentStyle].filter(Boolean).join(' · ')),
      ...signals.issues
        .slice(0, 20)
        .map(({ text, reason }, i) =>
          h('article', { className: c('qa-box'), key: i }, h('strong', null, actions[reason]), h('p', null, text)),
        ),
      line(
        btn(
          tr('将润色要求加入输入框', 'Append revision brief'),
          () =>
            prompt(
              [
                tr(
                  '请润色以下文字，保留事实和个人语气。避免套话，写清动作和结果，不补造经历或数据。',
                  'Polish this text. Keep my voice and facts. Use specific actions without inventing details.',
                ),
                dna?.promptRule,
                ...signals.issues.slice(0, 6).map((x) => actions[x.reason] + ' ' + x.text.slice(0, 60)),
                body === note?.body ? '' : body,
              ]
                .filter(Boolean)
                .join('\n'),
            ),
          { ...primary, disabled: !body.trim() },
        ),
      ),
    );
  }

  function Comparison({ tr, state, model, platform, input, report, saveDraft }) {
    const routes = (state.connectionCatalog?.providers || []).flatMap((p) =>
      (p.models || []).map((m) => ({
        id: JSON.stringify([p.id, m.id]),
        name: p.name + ' / ' + (m.name || m.id),
        model: { provider: p.id, model: m.id },
      })),
    );
    const [first, setFirst] = useState('');
    const [second, setSecond] = useState('');
    const [brief, setBrief] = useState(input.slice(0, 10000));
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState([]);
    const [reveal, setReveal] = useState(false);
    const [merged, setMerged] = useState('');
    const [title, setTitle] = useState('');
    const [saving, setSaving] = useState(false);
    const a = first || routes[0]?.id,
      b = second || routes[1]?.id;
    const compare = async () => {
      setBusy(true);
      setReveal(false);
      setResult([]);
      report('');
      const choices = (Math.random() < 0.5 ? [a, b] : [b, a]).map((id) => routes.find((r) => r.id === id));
      if (choices.some((r) => !r)) {
        report(tr('请重新选择模型。', 'Choose the models again.'));
        setBusy(false);
        return;
      }
      const data = await Promise.all(
        choices.map(async (r) => {
          const start = Date.now();
          try {
            return {
              ...(await model.compareDraft(platform, brief, r.model)),
              name: r.name,
              seconds: Math.round((Date.now() - start) / 1000),
            };
          } catch (e) {
            return { error: e.message, name: r.name };
          }
        }),
      );
      setResult(data);
      setBusy(false);
    };
    const options = routes.map((r) => [r.id, r.name]);
    return h(
      'section',
      null,
      hint(
        tr(
          '同一需求将分别发送给两个模型，可能产生两次费用。仅发送下方文本（最多 10,000 字）。关闭窗口会丢弃未保存的结果。',
          'Two requests may incur charges. Only the text below is sent (10,000 characters max). Closing discards unsaved results.',
        ),
      ),
      line(select('A', options, a, setFirst, busy), select('B', options, b, setSecond, busy)),
      field(tr('描述要写的内容', 'Describe the assignment'), brief, setBrief, {
        rows: 4,
        maxLength: 10000,
        disabled: busy,
      }),
      (!a || !b || a === b) &&
        hint(tr('请在设置中启用并选择两个不同的模型。', 'Enable and select two different models in Settings.')),
      line(
        btn(busy ? tr('正在写作…', 'Writing…') : tr('开始双模型盲测', 'Run blind comparison'), compare, {
          ...primary,
          disabled: busy || !a || !b || a === b || !brief.trim() || brief.length > 10000,
        }),
        !!result.length && btn(tr('揭晓模型', 'Reveal models'), () => setReveal(true)),
      ),
      h(
        'div',
        { className: c('qa-pair') },
        ...result.map((r, i) =>
          h(
            'article',
            { key: i, className: c('qa-box') },
            h('strong', null, reveal ? r.name : 'AB'[i], r.seconds != null ? ' · ' + r.seconds + 's' : ''),
            r.error
              ? hint(r.error)
              : h(
                  React.Fragment,
                  null,
                  r.truncated && hint(tr('模型输出被截断', 'Model output truncated')),
                  h('h3', null, r.title),
                  ...r.body
                    .split(/\n\s*\n/)
                    .map((s, k) =>
                      btn(s, () => setMerged((m) => [m, s].filter(Boolean).join('\n\n')), {
                        key: k,
                        className: c('qa-paragraph'),
                        title: tr('添加段落', 'Add paragraph'),
                      }),
                    ),
                  btn(tr('追加全文', 'Append full text'), () => {
                    setTitle((t) => t || r.title || '');
                    setMerged((m) => [m, r.body].filter(Boolean).join('\n\n'));
                  }),
                ),
          ),
        ),
      ),
      (!!result.length || !!merged) &&
        h(
          'div',
          null,
          hint(
            tr('点击段落自由组合，编辑后另存为新稿。', 'Click paragraphs to combine, edit and save as a new draft.'),
          ),
          field(tr('新稿标题', 'Draft title'), title, setTitle, { maxLength: 500 }),
          field(tr('组合稿', 'Combined draft'), merged, setMerged, { rows: 5 }),
          btn(
            tr('另存为草稿', 'Save new draft'),
            async () => {
              setSaving(true);
              try {
                await saveDraft(title.trim() || brief.slice(0, 60), merged);
              } finally {
                setSaving(false);
              }
            },
            { ...primary, disabled: busy || saving || !merged.trim() || merged.length > 200000 },
          ),
        ),
    );
  }

  function DataDesk({ tr, model, state, note, platform, report, prompt }) {
    const [scope, setScope] = useState(platform);
    const [owner, setOwner] = useState('');
    const [id, setId] = useState(note?.id || '');
    const [draft, setDraft] = useState(null);
    const [values, setValues] = useState({});
    const [saving, setSaving] = useState(false);
    const posts = state.notes.filter((n) => n.platform === scope && (!owner || n.accountId === owner));
    const totals = publicationTotals(posts);
    const current = posts.find((n) => n.id === id) || totals.rows[0] || posts[0];
    const wc = scope === 'wechat';
    const fields = [
      ['views', tr('阅读量', 'Views')],
      ['likes', tr('点赞', 'Likes')],
      ['comments', tr('评论', 'Comments')],
      ['follows', tr('新增关注', 'Follows')],
      ...(wc
        ? [
            ['shares', tr('分享', 'Shares')],
            ['openRate', tr('打开率 %', 'Open %')],
            ['readThroughRate', tr('读完率 %', 'Completion %')],
            ['wowCount', tr('在看', 'Wow')],
            ['highlights', tr('划线', 'Highlights')],
          ]
        : [
            ['saves', tr('收藏', 'Saves')],
            ['ctr', tr('点击率 %', 'CTR %')],
          ]),
    ];
    useEffect(() => {
      let active = true;
      setDraft(null);
      setValues({});
      if (current)
        model
          .inspectNote(current.id)
          .then((n) => {
            if (active && n) {
              setDraft(n);
              setValues(n.metrics || {});
            }
          })
          .catch((e) => {
            if (active) report(e.message);
          });
      return () => {
        active = false;
      };
    }, [current?.id]);
    const history = [...(draft?.metricsHistory || []), draft?.metrics].filter(Boolean);
    const max = Math.max(1, ...history.map((x) => x.views || 0));
    const submit = async (e) => {
      e.preventDefault();
      setSaving(true);
      report('');
      try {
        const metrics = { ...values, recordedAt: new Date().toISOString() };
        for (const [k] of fields) {
          if (values[k] === '' || values[k] == null) delete metrics[k];
          else metrics[k] = Number(values[k]);
        }
        const next = await model.recordMetrics(draft, metrics);
        setDraft(next);
        setId(next.id);
        setValues(next.metrics);
      } catch (err) {
        report(err.message);
      } finally {
        setSaving(false);
      }
    };
    const exportRows = () => {
      const data = [
        [tr('作品', 'Post'), ...fields.map((f) => f[1]), tr('记录时间', 'Recorded')],
        ...totals.rows.map((n) => [n.title, ...fields.map(([k]) => n.metrics[k]), n.metrics.recordedAt]),
      ];
      downloadTextFile(
        scope + '-metrics.csv',
        '\ufeff' +
          data
            .map((r) =>
              r
                .map(
                  (v) =>
                    '"' +
                    String(v ?? '')
                      .replace(/^[\s]*[=+\-@]/, "'$&")
                      .replaceAll('"', '""') +
                    '"',
                )
                .join(','),
            )
            .join('\r\n'),
        'text/csv;charset=utf-8',
      );
    };
    return h(
      'section',
      null,
      line(
        select(
          tr('平台', 'Platform'),
          [
            ['xiaohongshu', tr('小红书', 'RedNote')],
            ['wechat', tr('公众号', 'WeChat')],
          ],
          scope,
          setScope,
          saving,
        ),
        select(
          tr('账号', 'Account'),
          [['', tr('所有账号', 'All accounts')], ...state.accounts.map((a) => [a.id, a.name])],
          owner,
          setOwner,
          saving,
        ),
        btn(tr('导出 CSV', 'Export CSV'), exportRows, { disabled: !totals.rows.length }),
      ),
      stats([
        [tr('已录入作品', 'Measured'), totals.rows.length],
        [tr('总阅读', 'Views'), totals.views],
        [tr('总点赞', 'Likes'), totals.likes],
        wc ? [tr('总分享', 'Shares'), totals.shares] : [tr('总收藏', 'Saves'), totals.saves],
      ]),
      hint(
        tr(
          '仅统计当前已填阅读量的作品，每篇计一次。点击作品查看或更新数据。',
          'Totals use current records with view counts. Select a post to update its metrics.',
        ),
      ),
      ...totals.rows
        .slice(0, 5)
        .map((n) =>
          btn(
            h(
              React.Fragment,
              null,
              h('span', null, n.title || '—'),
              h('meter', { min: 0, max: Math.max(totals.rows[0].metrics.views, 1), value: n.metrics.views }),
              n.metrics.views.toLocaleString(),
            ),
            () => setId(n.id),
            { key: n.id, disabled: saving, className: c('qa-rank'), 'aria-pressed': current?.id === n.id },
          ),
        ),
      !!totals.rows.length &&
        btn(tr('用数据规划下周选题', 'Plan next week from results'), () =>
          prompt(
            tr(
              '根据以下作品最近的累计数据规划下周选题。说明样本量与局限，不把相关性当因果。',
              'Plan next week from cumulative totals. Mention sample size and limitations.',
            ) +
              '\n' +
              totals.rows
                .slice(0, 20)
                .map(
                  (n) =>
                    n.title +
                    ' · ' +
                    fields
                      .filter(([k]) => n.metrics[k] != null)
                      .map(([k, label]) => label + ' ' + n.metrics[k])
                      .join(' / '),
                )
                .join('\n'),
          ),
        ),
      current
        ? select(
            tr('选择作品', 'Choose post'),
            posts.map((n) => [n.id, n.title || '—']),
            current.id,
            setId,
            saving,
          )
        : hint(tr('还没有作品，请先保存草稿或切换账号。', 'Save a draft or change accounts.')),
      draft &&
        draft.id === current?.id &&
        h(
          'form',
          { onSubmit: submit, className: c('qa-box') },
          h(
            'div',
            { className: c('qa-fields') },
            ...fields.map(([k, label]) =>
              h(
                'label',
                { key: k },
                label,
                field(label, values[k] ?? '', (v) => setValues({ ...values, [k]: v }), {
                  type: 'number',
                  min: 0,
                  max: label.includes('%') ? 100 : 100000000,
                  step: label.includes('%') ? 0.01 : 1,
                  required: k === 'views',
                }),
              ),
            ),
          ),
          field(tr('复盘心得', 'Notes'), values.memo || '', (memo) => setValues({ ...values, memo }), {
            rows: 2,
            maxLength: 2000,
          }),
          line(
            h('button', { type: 'submit', ...primary, disabled: saving }, tr('保存本次快照', 'Save snapshot')),
            hint(tr('保留最近 90 条历史记录', 'Keeps up to 90 earlier records')),
          ),
          !!history.length &&
            h(
              'details',
              { open: true },
              h('summary', null, tr('阅读量变化', 'View history') + ' · ' + history.length),
              ...history
                .slice()
                .reverse()
                .map((x, i) =>
                  h(
                    'div',
                    { className: c('qa-rank'), key: i },
                    h('span', null, x.recordedAt ? new Date(x.recordedAt).toLocaleString() : '—'),
                    h('meter', { min: 0, max, value: x.views || 0 }),
                    x.views ?? '—',
                  ),
                ),
            ),
        ),
    );
  }

  return function Atelier({
    pane,
    open,
    close,
    t,
    note,
    state,
    model,
    input,
    account,
    platform,
    onPrompt,
    onAttach,
  }) {
    const [error, report] = useState('');
    const [visited, setVisited] = useState([]);
    useEffect(() => {
      setVisited((ids) => (!pane ? [] : ids.includes(pane) ? ids : [...ids, pane]));
    }, [pane]);
    const tr = (zh, en) => (t('platformXhs') === '小红书' ? zh : en);
    const label = { shelf: t('qaShelf'), style: t('qaStyle'), data: t('qaData'), compare: t('qaCompare') };
    const props = {
      tr,
      note,
      state,
      model,
      input,
      account,
      platform,
      report,
      attach: (s) => {
        if (onAttach(s)) close();
        else report(tr('参考素材超过 60,000 字。', 'References exceed 60,000 characters.'));
      },
      prompt: (s) => {
        if (onPrompt(s)) close();
        else report(tr('输入框内容超过 50,000 字。', 'Brief exceeds 50,000 characters.'));
      },
      saveDraft: async (title, body) => {
        const saved = await model
          .importNoteDraft({ platform, title, body, status: 'writing', accountId: account?.id }, { select: false })
          .catch(() => null);
        if (saved) model.select(saved.id);
        if (saved) close();
        else report(tr('保存失败，组合稿仍在本页。', 'Could not save. Your combined text is still here.'));
      },
    };
    useEffect(() => {
      report('');
    }, [pane]);
    return h(RootModalPortal, {
      open: !!pane,
      onEscape: close,
      render: () =>
        h(
          'div',
          { className: c('modal-backdrop') },
          h(
            'section',
            { className: c('qa-panel'), role: 'dialog', 'aria-modal': true, 'aria-label': label[pane] },
            h(
              'header',
              null,
              h('span', null, 'QUILLAXIS'),
              h('strong', null, label[pane]),
              btn(h(Icon, { kind: 'close', size: 18 }), close, { 'aria-label': t('close') }),
            ),
            h(
              'nav',
              null,
              ...Object.entries(label).map(([id, name]) =>
                btn(name, () => open(id), { key: id, 'aria-pressed': id === pane }),
              ),
            ),
            error && h('p', { role: 'alert' }, error),
            h(
              'div',
              { className: c('qa-body'), key: account?.id || 'default' },
              ...Object.entries({ shelf: Shelf, style: StyleReview, data: DataDesk, compare: Comparison }).map(
                ([key, Component]) =>
                  (key === pane || visited.includes(key)) &&
                  h(
                    'div',
                    { key, hidden: key !== pane },
                    h(Component, {
                      ...props,
                      ...(key === 'style' ? { items: shelfItems(readLocalVault(atelierKey(account?.id), [])) } : {}),
                    }),
                  ),
              ),
            ),
          ),
        ),
    });
  };
}

export function createQuickFind(React, { c, Icon, RootModalPortal }) {
  const { createElement: h, useState, useEffect } = React;
  return function QuickFind({ model, t, commands, onSelect, close }) {
    const [query, setQuery] = useState('');
    const [matches, setMatches] = useState([]);
    const [status, setStatus] = useState('');
    const term = query.trim().toLowerCase();
    useEffect(() => {
      setMatches([]);
      if (!term) {
        setStatus('');
        return;
      }
      setStatus(t('busy'));
      let active = true;
      const timer = setTimeout(async () => {
        try {
          const notes = await model.searchText(term);
          if (active) {
            setMatches(notes);
            setStatus('');
          }
        } catch (error) {
          if (active) setStatus(error.message);
        }
      }, 180);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }, [term]);
    const rows = commands
      .filter((x) => x.name.toLowerCase().includes(term))
      .concat(
        matches.map((n) => ({
          name: n.title || t('untitled'),
          sub: n.excerpt,
          icon: n.platform === 'wechat' ? 'wechat' : 'images',
          run: () => onSelect(n.id),
        })),
      );
    const go = (row) => {
      close();
      row.run();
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
              onKeyDown: (e) => {
                if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
                const all = [...e.currentTarget.querySelectorAll('input,article button')];
                e.preventDefault();
                all[(all.indexOf(e.target) + (e.key === 'ArrowUp' ? -1 : 1) + all.length) % all.length].focus();
              },
            },
            h(
              'header',
              null,
              h('input', {
                type: 'search',
                value: query,
                maxLength: 160,
                placeholder: t('qaFindHint'),
                'aria-label': t('qaFindHint'),
                onChange: (e) => setQuery(e.target.value),
                onKeyDown: (e) => {
                  if (e.key === 'Enter' && !e.nativeEvent?.isComposing && rows.length) go(rows[0]);
                },
              }),
              h('button', { type: 'button', 'aria-label': t('close'), onClick: close }, 'Esc'),
            ),
            h(
              'article',
              { className: c('qa-body') },
              ...rows.map((row, i) =>
                h(
                  'button',
                  { type: 'button', key: i, onClick: () => go(row) },
                  h(Icon, { kind: row.icon, size: 16 }),
                  h('span', null, row.name, row.sub && h('small', null, row.sub)),
                ),
              ),
              h('p', { role: 'status' }, status || (!rows.length ? t('worksRailNoMatch') : '')),
            ),
          ),
        ),
    });
  };
}
