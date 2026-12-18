export function manuscriptDocx(book, codec) {
  const xml = (value) =>
    value
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  const ns = 'http://schemas.openxmlformats.org/';
  const word = ns + 'wordprocessingml/2006/main';
  function paragraph(text, style = 'Normal', page = false) {
    return (
      '<w:p><w:pPr><w:pStyle w:val="' +
      style +
      '"/>' +
      (page ? '<w:pageBreakBefore/>' : '') +
      '</w:pPr><w:r><w:t xml:space="preserve">' +
      xml(text) +
      '</w:t></w:r></w:p>'
    );
  }
  const body =
    paragraph(book.title, 'Title') +
    paragraph(book.author) +
    book.sections
      .map(
        (s) =>
          paragraph(s.title, 'Heading1', true) +
          s.body
            .split(/\r\n?|\n/)
            .map((line) => paragraph(line))
            .join(''),
      )
      .join('');
  const types = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
  const rel = (kind, target) =>
    '<Relationships xmlns="' +
    ns +
    'package/2006/relationships"><Relationship Id="rId1" Type="' +
    ns +
    'officeDocument/2006/relationships/' +
    kind +
    '" Target="' +
    target +
    '"/></Relationships>';
  const styles = ['Normal', 'Title', 'Heading1']
    .map(
      (id, i) =>
        '<w:style w:type="paragraph" w:styleId="' +
        id +
        '"><w:name w:val="' +
        (i === 2 ? 'heading 1' : id) +
        '"/><w:pPr><w:spacing w:after="180" w:line="380"/>' +
        (i === 2 ? '<w:outlineLvl w:val="0"/>' : '') +
        '</w:pPr><w:rPr>' +
        (i ? '<w:b/>' : '') +
        '<w:sz w:val="' +
        [24, 48, 34][i] +
        '"/></w:rPr></w:style>',
    )
    .join('');
  const utf = codec.strToU8;
  return codec.zipSync({
    '[Content_Types].xml': utf(
      '<Types xmlns="' +
        ns +
        'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="' +
        types +
        'document.main+xml"/><Override PartName="/word/styles.xml" ContentType="' +
        types +
        'styles+xml"/></Types>',
    ),
    '_rels/.rels': utf(rel('officeDocument', 'word/document.xml')),
    'word/_rels/document.xml.rels': utf(rel('styles', 'styles.xml')),
    'word/document.xml': utf('<w:document xmlns:w="' + word + '"><w:body>' + body + '</w:body></w:document>'),
    'word/styles.xml': utf('<w:styles xmlns:w="' + word + '">' + styles + '</w:styles>'),
  });
}

export function createBooksPanel({ React, h, c, Icon, downloadTextFile }) {
  const { useState, useRef, useEffect } = React;
  const BatchEditor = createBatchEditor({ React, h, c, recallBook });
  const PlanEditor = createPlanEditor({ React, h, c, Icon, downloadTextFile });
  const uid = () => crypto.randomUUID();
  const blank = () => ({ id: uid(), title: '', body: '' });
  const count = (s) => s.replace(/\s/g, '').length;

  function BookAssistant({ L, book, index, area, request, edit, button, onSettings, onClose, chapter, english }) {
    const section = book.sections[index];
    const [task, pick] = useState(() =>
      area.current?.selectionEnd > area.current?.selectionStart
        ? 'polish'
        : section.body
          ? 'continue'
          : book.sections.length === 1 && !section.title
            ? 'outline'
            : 'continue',
    );
    const [instruction, write] = useState(''),
      [preview, setPreview] = useState(null),
      [loading, wait] = useState(false),
      [problem, fail] = useState(''),
      [undo, remember] = useState(null),
      [copied, copyLabel] = useState(false);
    const active = useRef(null);
    const results = useRef(null);
    const hasOutput = Boolean(preview && !loading);
    useEffect(() => {
      if (hasOutput && results.current) {
        const panel = results.current.parentElement;
        if (panel.scrollHeight > panel.clientHeight) panel.scrollTop = panel.scrollHeight;
      }
    }, [hasOutput]);
    const [range, rangeTo] = useState([0, 0]);
    useEffect(() => {
      const el = area.current;
      const sync = () => rangeTo([el.selectionStart, el.selectionEnd]);
      sync();
      el.addEventListener('select', sync);
      el.addEventListener('keyup', sync);
      el.addEventListener('mouseup', sync);
      return () => {
        el.removeEventListener('select', sync);
        el.removeEventListener('keyup', sync);
        el.removeEventListener('mouseup', sync);
        active.current?.abort();
        active.current = null;
      };
    }, [section.id]);
    const tasks = {
      outline: [
        L('拟目录', 'Outline'),
        L(
          '这本书写给谁？想探讨什么？例如，给新手父母的八章育儿随笔。',
          'Describe your subject, readers and structure.',
        ),
      ],
      continue: [
        section.body ? L('续写', 'Continue') : L('写开篇', 'Start'),
        L('希望接下来写什么？可以指定语气、情节或字数。', 'What should come next?'),
      ],
      polish: [
        L('润色', 'Polish'),
        L('例如，保留我的语气，让句子更简洁。', 'Keep my voice and simplify the wording.'),
      ],
      expand: [L('扩写', 'Expand'), L('例如，用具体场景展现人物的心情。', 'Add details or develop an argument.')],
      review: [L('审阅', 'Review'), L('例如，找出论证跳跃和重复的段落。', 'What should the editor look for?')],
      check: [
        L('跨章检查', 'Continuity'),
        L('例如，核对前后章节的时间线和人物经历。', 'Compare dates, claims and character details.'),
      ],
      ask: [L('问 AI', 'Ask'), L('关于这本书，你想讨论什么？', 'What would you like to discuss?')],
    };
    const replace = task === 'polish' || task === 'expand',
      advise = task === 'check' || task === 'review' || task === 'ask';
    const [start, end] = range;
    const selected = section.body.slice(start, end);
    const [pin, setPin] = useState('');
    const enabled = book.memory?.enabled !== false;
    const notes = book.memory?.notes || '';
    const sources = React.useMemo(
      () => recallBook(book, index, task, instruction, replace ? selected : '', pin),
      [book.sections, enabled, index, task, instruction, replace, selected, pin],
    );
    const memory = enabled ? { notes, current: index + 1, currentMemo: section.memo || '', sources } : undefined;
    const invalid =
      task === 'check' && !sources.length
        ? L('请启用全书记忆，并在其他章节写入正文或要点。', 'Enable memory and add material in another chapter.')
        : replace
          ? !selected.trim()
            ? L('请先在正文中选中一段文字。', 'Select text in the chapter first.')
            : selected.length > 8000
              ? L('请将选区缩短到 8000 字以内。', 'Select up to 8,000 characters.')
              : ''
          : (task === 'review' || task === 'check') && !section.body.trim()
            ? L('先写一段正文再审阅。', 'Write some text before review.')
            : '';
    function stop() {
      active.current?.abort();
      active.current = null;
      wait(false);
    }
    async function run() {
      if (active.current || invalid) return;
      const controller = new AbortController();
      active.current = controller;
      wait(true);
      fail('');
      copyLabel(false);
      const body = section.body;
      const excerpt = replace
        ? body.slice(Math.max(0, start - 1200), end + 1200)
        : task === 'continue'
          ? body.slice(-8000)
          : task === 'outline'
            ? body.slice(0, 2000)
            : body.slice(0, 16000);
      try {
        const result = await request(
          {
            action: 'books.assist',
            memory,
            userAction: true,
            task,
            instruction,
            english,
            title: book.title,
            ...(book.direction
              ? {
                  plan: JSON.stringify({
                    ...book.direction,
                    idea: book.direction.idea.slice(0, 1000),
                    questions: undefined,
                    current: section.guide,
                    next: book.sections[index + 1]?.title,
                  }).slice(0, 9000),
                }
              : {}),
            chapter: section.title || chapter(index),
            contents: book.sections
              .map((s) => s.title.trim())
              .filter(Boolean)
              .join('\n')
              .slice(0, 4000),
            selection: replace ? selected : '',
            excerpt,
          },
          controller.signal,
        );
        if (active.current === controller)
          setPreview({ ...result, start, end, body, source: book.sections, refs: sources, settings: book.memory });
      } catch (e) {
        if (active.current === controller)
          fail(
            e.code === 'not-configured'
              ? L('请先在设置中选择写作模型。', 'Choose a writing model in settings.')
              : e.message,
          );
      } finally {
        if (active.current === controller) {
          active.current = null;
          wait(false);
        }
      }
    }
    const outdated =
      preview &&
      (preview.settings !== book.memory ||
        preview.source !== book.sections ||
        (replace && (preview.start !== start || preview.end !== end)));
    const existing = new Set(book.sections.map((s) => s.title.trim()));
    const titles =
      task === 'outline' && preview
        ? [
            ...new Set(
              preview.text
                .split(/\r?\n/)
                .map((s) => s.replace(/^\s*(?:#+\s*|[-*•]\s+|\d+[、.)]\s*)/, '').trim())
                .filter((s) => s && !existing.has(s)),
            ),
          ]
        : [];
    const badList =
      task === 'outline' && (!titles.length || titles.length > 30 || titles.some((t) => t.length > 200));
    const empty =
      book.sections.length === 1 &&
      !section.body &&
      !section.title &&
      !section.candidate &&
      !section.memo &&
      !section.guide;
    function apply() {
      if (!preview || outdated || preview.truncated || badList || advise) return;
      let next;
      if (task === 'outline') {
        next = [
          ...(empty ? [] : book.sections),
          ...titles.map((title, i) => ({ ...blank(), id: empty && i === 0 ? section.id : uid(), title })),
        ];
        if (next.length > 3000) {
          fail(L('目录超过章节上限。', 'Chapter limit exceeded.'));
          return;
        }
      } else {
        const body = replace
          ? preview.body.slice(0, preview.start) + preview.text + preview.body.slice(preview.end)
          : preview.body + (preview.body.trim() ? '\n\n' : '') + preview.text;
        if (body.length > 3000000) {
          fail(L('本章超过长度上限。', 'Chapter limit exceeded.'));
          return;
        }
        next = book.sections.map((s, i) => (i === index ? { ...s, body } : s));
      }
      remember({ before: book.sections, after: next });
      edit({ sections: next });
      setPreview(null);
      fail('');
      if (task === 'continue')
        requestAnimationFrame(() => {
          if (area.current) area.current.scrollTop = area.current.scrollHeight;
        });
    }
    const info = replace
      ? invalid || L('已选 ' + selected.length + ' 字', 'Selected ' + selected.length + ' characters')
      : task === 'outline'
        ? L('已有章节将保留。', 'Existing chapters stay intact.')
        : task === 'continue'
          ? L('新内容将追加到章末。', 'Draft at the chapter end.')
          : section.body.length > 16000
            ? L('仅参考本章前 16000 字。', 'First 16,000 characters only.')
            : L('建议仅供参考，不改动正文。', 'Feedback only. No edits.');
    return h(
      'div',
      { className: c('books-ai'), 'aria-label': L('AI 写作助手', 'AI assistant') },
      h(
        'header',
        null,
        h(Icon, { kind: 'spark', size: 18 }),
        h('strong', null, L('AI 写作助手', 'AI assistant')),
        button('×', onClose, '', { title: L('关闭', 'Close') }),
      ),
      h(
        'div',
        { className: c('books-actions') },
        Object.entries(tasks).map(([id, [name]]) =>
          button(
            name,
            () => {
              if (task === id) return;
              pick(id);
              setPreview(null);
              fail('');
              copyLabel(false);
              write('');
            },
            '',
            {
              key: id,
              'aria-pressed': id === task,
              disabled: loading,
              style: id === 'check' ? { gridColumn: '1 / -1', gridRow: 3 } : undefined,
            },
          ),
        ),
      ),
      h(
        'details',
        { className: c('books-memory') },
        h(
          'summary',
          null,
          L('全书记忆', 'Book memory'),
          ' · ',
          enabled ? L('将发送 ' + sources.length + ' 章节选', 'Excerpts: ' + sources.length) : L('已关闭', 'Off'),
        ),
        h(
          'label',
          null,
          h('input', {
            type: 'checkbox',
            checked: enabled,
            disabled: loading,
            onChange: (e) => edit({ memory: { enabled: e.target.checked, notes } }),
          }),
          L('生成时参考记忆', 'Include in generation'),
        ),
        enabled &&
          h(
            React.Fragment,
            null,
            h(
              'label',
              null,
              L('全书约定', 'Book notes'),
              h('textarea', {
                disabled: loading,
                maxLength: 2000,
                value: notes,
                placeholder: L('人物关系、时间线、专有名词、写作边界…', 'Names, dates, terminology…'),
                onChange: (e) => edit({ memory: { enabled, notes: e.target.value } }),
              }),
            ),
            h(
              'label',
              null,
              L('本章要点', 'Chapter notes'),
              h('textarea', {
                disabled: loading,
                maxLength: 500,
                value: section.memo || '',
                placeholder: L('记下这一章的关键事件或论点…', 'Key facts or events…'),
                onChange: (e) =>
                  edit({ sections: book.sections.map((s, i) => (i === index ? { ...s, memo: e.target.value } : s)) }),
              }),
            ),
            h(
              'label',
              null,
              L('优先参考', 'Prioritize'),
              h(
                'select',
                { disabled: loading, value: pin, onChange: (e) => setPin(e.target.value) },
                h('option', { value: '' }, L('自动匹配', 'Automatic')),
                book.sections.map((s, i) =>
                  i !== index &&
                  (i < index || ['review', 'ask', 'outline', 'check'].includes(task)) &&
                  (s.memo?.trim() || s.body.trim())
                    ? h('option', { key: s.id, value: s.id }, chapter(i) + ' ' + s.title)
                    : null,
                ),
              ),
            ),
            h(
              'small',
              null,
              L(
                '本次将发送全书约定、本章要点及下列节选。点开可核对原文。',
                'The notes and excerpts below will be sent.',
              ),
            ),
            sources.map((r) =>
              h(
                'details',
                { key: r.chapter },
                h('summary', null, chapter(r.chapter - 1), ' ', r.title),
                r.memo && h('p', null, L('要点 · ', 'Note · '), r.memo),
                h('p', null, r.excerpt),
              ),
            ),
            !sources.length &&
              h(
                'small',
                null,
                L('暂无可参考的章节。续写只取前文。', 'No sources yet. Drafting uses earlier chapters only.'),
              ),
          ),
      ),
      h('small', null, invalid || info),
      replace && !invalid && h('blockquote', null, selected.slice(0, 120) + (selected.length > 120 ? '…' : '')),
      h('textarea', {
        value: instruction,
        onChange: (e) => write(e.target.value),
        maxLength: 2000,
        placeholder: tasks[task][1],
        disabled: loading,
        'aria-label': L('写作要求', 'Instructions'),
      }),
      h(
        'div',
        { className: c('books-controls') },
        button(L('模型设置', 'Settings'), onSettings, '', { disabled: loading }),
        loading
          ? button(L('停止', 'Stop'), stop, 'outline')
          : button(preview ? L('重新生成', 'Retry') : L('生成预览', 'Generate'), run, 'primary', {
              disabled: Boolean(invalid) || (task === 'ask' && !instruction.trim()),
            }),
      ),
      problem && h('div', { role: 'alert' }, problem),
      undo &&
        undo.after === book.sections &&
        h(
          'div',
          { className: c('books-controls') },
          L('已采用', 'Applied'),
          button(
            L('撤销', 'Undo'),
            () => {
              edit({ sections: undo.before });
              remember(null);
              setPreview(null);
            },
            'outline',
            { disabled: loading },
          ),
        ),
      loading
        ? h('p', { role: 'status' }, L('正在生成，请稍候…', 'Generating…'))
        : preview
          ? h(
              React.Fragment,
              null,
              preview.refs.length > 0 &&
                h(
                  'details',
                  { className: c('books-memory') },
                  h('summary', null, L('已发送的参考章节', 'Sent chapters'), ' · ', preview.refs.length),
                  preview.refs.map((r) =>
                    h(
                      'details',
                      { key: r.chapter },
                      h('summary', null, chapter(r.chapter - 1), ' ', r.title),
                      r.memo && h('p', null, r.memo),
                      h('p', null, r.excerpt),
                    ),
                  ),
                ),
              h('small', null, preview.model || 'AI', '  ·  ', L('预览', 'Preview')),
              h('textarea', {
                'data-output': true,
                ref: results,
                'aria-label': L('生成结果', 'Result'),
                value: preview.text,
                onChange: (e) => {
                  setPreview({ ...preview, text: e.target.value });
                  copyLabel(false);
                },
              }),
              (outdated || preview.truncated || badList) &&
                h(
                  'small',
                  { role: 'alert' },
                  outdated
                    ? L('书稿或选区已改动，请重新生成。', 'Text or selection changed. Regenerate.')
                    : preview.truncated
                      ? L('生成结果不完整，请缩短要求后重试。', 'Incomplete result. Request a shorter response.')
                      : L(
                          '请保留 1 至 30 个新章名，每行一个，单行最多 200 字。',
                          'Use 1–30 new titles, one per line, up to 200 characters.',
                        ),
                ),
              h(
                'div',
                { className: c('books-controls') },
                button(
                  copied ? L('已复制', 'Copied') : L('复制', 'Copy'),
                  async () => {
                    try {
                      await navigator.clipboard.writeText(preview.text);
                      copyLabel(true);
                    } catch {
                      fail(L('请选中结果手动复制。', 'Select and copy manually.'));
                    }
                  },
                  'outline',
                ),
                !advise &&
                  button(
                    task === 'outline'
                      ? L('添加 ' + titles.length + ' 章', 'Add ' + titles.length)
                      : replace
                        ? L('替换选区', 'Replace selection')
                        : L('追加到章末', 'Append'),
                    apply,
                    'primary',
                    { disabled: Boolean(outdated || badList || preview.truncated || !preview.text.trim()) },
                  ),
              ),
            )
          : h(
              'small',
              null,
              L(
                '生成将发送书名、目录、规划、本章节选及已启用的记忆，可能计费。',
                'Generation sends the title, outline, plan, excerpt and enabled memory to your model. Charges may apply.',
              ),
            ),
    );
  }

  return function BooksPanel({ visible, request, t, onSettings }) {
    const en = t('booksTitle') === 'Books',
      L = (zh, eng) => (en ? eng : zh);
    const [newDraft, chooseDraft] = useState(null);
    function startPlan() {
      chooseDraft('new-' + uid());
      setMode('plan');
    }
    const [seed, setSeed] = useState('');
    const [shelf, list] = useState(null),
      [book, show] = useState(null),
      [index, select] = useState(0),
      [title, name] = useState(''),
      [error, warn] = useState(''),
      [status, mark] = useState(''),
      [mode, setMode] = useState(''),
      [busy, lock] = useState(false);
    const draft = useRef(null),
      pending = useRef(null),
      timer = useRef(),
      file = useRef(),
      heading = useRef(),
      area = useRef(),
      position = useRef(new Map());
    const untitled = L('未命名书稿', 'Untitled book'),
      chapter = (i) => L('第 ' + (i + 1) + ' 章', 'Chapter ' + (i + 1));
    const report = (e) => warn(e.message || String(e));
    const button = (text, action, kind = '', extra = {}) =>
      h('button', { type: 'button', onClick: action, 'data-kind': kind, ...extra }, text);
    const words = (n) => n.toLocaleString() + L(' 字', ' characters');
    async function refresh() {
      warn('');
      try {
        list(await request({ action: 'books.list' }));
      } catch (e) {
        report(e);
      }
    }
    function enter(b) {
      const { id, title, author, sections, revision } = b;
      draft.current = {
        id,
        title,
        author,
        sections,
        revision,
        drafting: b.drafting,
        memory: b.memory,
        interview: b.interview,
        direction: b.direction,
      };
      show(draft.current);
      select(
        Math.max(
          0,
          sections.findIndex((s) => s.id === position.current.get(id)),
        ),
      );
      setMode('');
      mark('saved');
      warn('');
    }
    async function open(id) {
      lock(true);
      try {
        enter(await request({ action: 'books.open', id }));
      } catch (e) {
        report(e);
      } finally {
        lock(false);
      }
    }
    async function create(data) {
      lock(true);
      warn('');
      try {
        const sections = data ? data.sections.map((s) => ({ ...s, id: uid() })) : [blank()];
        const b = {
          id: uid(),
          title: data ? data.title : title.trim() || untitled,
          author: data ? data.author : '',
          direction: data?.direction,
          interview: data?.interview,
          drafting: data?.drafting,
          memory: data?.memory,
          sections,
          revision: 0,
        };
        const result = await request({ action: 'books.save', book: b });
        enter({ ...b, revision: result.revision });
        name('');
        setSeed('');
        return true;
      } catch (e) {
        report(e);
      } finally {
        lock(false);
      }
    }
    async function importBook(e) {
      const input = e.target,
        f = input.files[0];
      input.value = '';
      if (!f) return;
      try {
        if (f.size > 17500000) throw Error();
        const data = JSON.parse(await f.text());
        if (
          !Array.isArray(data.sections) ||
          !data.sections.length ||
          data.sections.some((s) => typeof s.title !== 'string' || typeof s.body !== 'string')
        )
          throw Error();
        await create(data);
      } catch {
        warn(L('请选择有效的书稿 JSON 备份', 'Choose a valid manuscript backup'));
      }
    }
    const dirty = useRef(false);
    function save() {
      clearTimeout(timer.current);
      if (pending.current) return pending.current;
      if (!dirty.current) return Promise.resolve(true);
      pending.current = (async () => {
        try {
          while (dirty.current) {
            const snapshot = draft.current;
            mark('saving');
            const meta = await request({ action: 'books.save', book: snapshot });
            dirty.current = snapshot !== draft.current;
            draft.current = { ...draft.current, revision: meta.revision };
          }
          mark('saved');
          warn('');
          return true;
        } catch (e) {
          report(e);
          mark('failed');
          return false;
        } finally {
          pending.current = null;
        }
      })();
      return pending.current;
    }
    function edit(changes) {
      draft.current = { ...draft.current, ...changes };
      show(draft.current);
      dirty.current = true;
      mark('dirty');
      clearTimeout(timer.current);
      timer.current = setTimeout(save, 650);
    }
    useEffect(() => {
      if (!visible) {
        void save();
        return;
      }
      const refreshShelf = () => { if (!draft.current) void refresh(); };
      refreshShelf();
      window.addEventListener('cs-ddb4-restored', refreshShelf);
      const key = (e) => {
        if (e.key === 'Escape' && mode !== 'plan' && mode !== 'batch') setMode('');
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          void save();
        }
      };
      window.addEventListener('keydown', key);
      return () => {
        window.removeEventListener('keydown', key);
        window.removeEventListener('cs-ddb4-restored', refreshShelf);
        void save();
      };
    }, [visible, mode === 'plan', mode === 'batch']);
    useEffect(() => {
      const leave = (e) => {
        if (dirty.current) {
          void save();
          e.preventDefault();
          e.returnValue = '';
        }
      };
      window.addEventListener('beforeunload', leave);
      return () => window.removeEventListener('beforeunload', leave);
    }, []);
    const focusTitle = useRef(false);
    const counts = useRef(new WeakMap());
    const section = book?.sections[index];
    React.useLayoutEffect(() => {
      if (focusTitle.current) heading.current?.focus();
      focusTitle.current = false;
    }, [section?.id]);
    useEffect(() => {
      if (section) {
        position.current.set(book.id, section.id);
        if (area.current) area.current.scrollTop = 0;
      }
    }, [section?.id]);
    if (!visible && mode !== 'plan') return null;
    const panel = (...children) =>
      h(
        'section',
        {
          className: c('books'),
          style: visible ? undefined : { display: 'none' },
          'aria-busy': busy,
          inert: busy ? true : undefined,
        },
        error && h('div', { role: 'alert' }, error, ' ', button(L('重试', 'Retry'), book ? save : refresh)),
        ...children,
      );
    const icon = (kind, size = 16) => h(Icon, { kind, size });
    if (mode === 'batch')
      return panel(
        h(BatchEditor, {
          book,
          index,
          request,
          edit,
          save,
          L,
          english: en,
          button,
          chapter,
          status,
          onSettings,
          onClose: (i) => {
            select(i);
            setMode('');
          },
        }),
      );
    if (mode === 'plan')
      return panel(
        h(PlanEditor, {
          book,
          title,
          seed: book ? '' : seed,
          draftKey: book ? 'book-' + book.id : newDraft,
          request,
          onSettings,
          L,
          english: en,
          button,
          busy,
          onClose: (idea) => {
            if (!book) {
              setSeed('');
              chooseDraft(null);
            }
            setMode('');
          },
          onApply: async (idea, plan, interview) => {
            const data = { ...plannedManuscript(idea, plan, book, uid), interview };
            if (!book) {
              if (await create(data)) {
                clearPlanDraft(newDraft);
                chooseDraft(null);
              }
              return;
            }
            edit(data);
            select(
              Math.max(
                0,
                data.sections.findIndex((s) => s.id === section.id),
              ),
            );
            setMode('');
            if (await save()) clearPlanDraft('book-' + book.id);
          },
        }),
      );
    if (!book)
      return panel(
        h(
          'div',
          { className: c('books-shelf') },
          h(
            'header',
            null,
            h('div', null, h('small', null, 'PERSONAL LIBRARY'), h('h1', null, L('我的书房', 'My library'))),
            h('input', { type: 'file', accept: '.json', hidden: true, ref: file, onChange: importBook }),
            button(L('导入备份', 'Import backup'), () => file.current.click(), 'outline', { disabled: busy }),
          ),
          h(
            'form',
            {
              onSubmit: (e) => {
                e.preventDefault();
                if (!busy) {
                  if (seed.trim()) startPlan();
                  else void create();
                }
              },
            },
            h(
              'div',
              null,
              h('h2', null, L('从一个想法开始', 'Start with an idea')),
              h(
                'p',
                null,
                L(
                  '说说你想写什么。可以先和 AI 聊一聊，也可以直接生成全书规划。',
                  'Work with AI to shape your idea, structure and chapters.',
                ),
              ),
              h(
                'div',
                { className: c('books-idea') },
                h('textarea', {
                  value: seed,
                  maxLength: 6000,
                  placeholder: L('我想写一本关于……', 'I want to write about…'),
                  onChange: (e) => setSeed(e.target.value),
                }),
                button(
                  h(React.Fragment, null, icon('spark'), L('AI 规划全书', 'Plan with AI')),
                  startPlan,
                  'primary',
                ),
              ),
              (!seed.trim() || title.trim()) &&
                h(
                  'div',
                  { className: c('books-start') },
                  h('input', {
                    value: title,
                    maxLength: 160,
                    onChange: (e) => name(e.target.value),
                    placeholder: L('输入书名，也可以稍后再取', 'Working title (optional)'),
                  }),
                  h(
                    'button',
                    { type: 'submit', 'data-kind': 'outline', disabled: busy },
                    seed.trim() ? L('进入规划', 'Plan') : L('开始写书', 'Start writing'),
                  ),
                ),
            ),
            h(
              'svg',
              {
                viewBox: '0 0 240 180',
                'aria-hidden': true,
                fill: 'none',
                stroke: 'currentColor',
                strokeWidth: 1.5,
                strokeLinejoin: 'round',
              },
              h('circle', { cx: 163, cy: 50, r: 32, fill: 'currentColor', opacity: 0.09, stroke: 'none' }),
              ...[
                'M15 108Q60 79 114 119Q138 79 206 74L220 130Q163 130 119 150Q73 120 23 131Z',
                'M15 108L33 91Q82 88 114 119L119 150M114 119Q129 85 188 62L206 74',
                'M24 133L14 141Q61 126 118 157Q172 136 227 139L219 128',
                'M119 151L118 157M124 151L140 165L142 156L154 157L141 144',
                'M71 101Q62 58 117 10Q122 65 83 83L88 73L76 83M107 32Q84 61 71 101',
                'M43 101L57 104M42 108L63 112M40 115L75 120M152 103L186 89M159 108L195 96M157 116L190 105',
              ].map((d, i) => h('path', { d, key: i })),
            ),
          ),
          ...planShelf().map((d) =>
            button(
              h(
                React.Fragment,
                null,
                h('small', null, L('规划草稿', 'Draft')),
                h('strong', null, d.preview?.title || d.idea),
                h('span', null, L('继续规划 ›', 'Resume ›')),
              ),
              () => {
                chooseDraft(d.key);
                setMode('plan');
              },
              'resume',
              { key: d.key, disabled: busy },
            ),
          ),
          h('h3', null, L('书架', 'Manuscripts'), '  ·  ', shelf?.length ?? '…'),
          shelf?.length === 0
            ? h('p', null, L('新建的书稿会保存在这里，随时回来继续写。', 'Your books will appear here.'))
            : h(
                'div',
                { className: c('books-grid') },
                shelf?.map((b) =>
                  button(
                    h(
                      React.Fragment,
                      null,
                      h('strong', null, b.title || untitled),
                      h('span', null, b.author || L('未署名', 'Anonymous')),
                      h('small', null, b.chapters, L(' 章   ·   ', ' chapters   ·   '), words(b.count)),
                      h('small', null, new Date(b.updatedAt).toLocaleDateString(), '   ↗'),
                    ),
                    () => open(b.id),
                    'cover',
                    { key: b.id, disabled: busy },
                  ),
                ),
              ),
        ),
      );

    const { sections } = book;
    const total = sections.reduce((n, s) => {
      if (!counts.current.has(s)) counts.current.set(s, count(s.body));
      return n + counts.current.get(s);
    }, 0);
    function change(delta) {
      edit({ sections: sections.map((s, i) => (i === index ? { ...s, ...delta } : s)) });
    }
    function go(i) {
      select(i);
      setMode((m) => (m === 'focus' ? m : ''));
    }
    function move(step) {
      const next = [...sections];
      next.splice(index, 1);
      next.splice(index + step, 0, section);
      edit({ sections: next });
      select(index + step);
    }
    function add() {
      edit({ sections: [...sections, blank()] });
      go(sections.length);
      focusTitle.current = true;
    }
    async function back(discard = false) {
      lock(true);
      try {
        if (!discard && !(await save())) return;
        clearTimeout(timer.current);
        dirty.current = false;
        draft.current = null;
        show(null);
        setMode('');
        list(null);
        await refresh();
      } finally {
        lock(false);
      }
    }
    async function remove() {
      lock(true);
      try {
        if (!(await save())) return;
        const { id, revision } = draft.current;
        await request({ action: 'books.delete', id, revision });
        clearPlanDraft('book-' + id);
        await back();
      } catch (e) {
        report(e);
      } finally {
        lock(false);
      }
    }
    function output(ext) {
      const data = {
        ...draft.current,
        title: book.title || untitled,
        sections: sections.map((s, i) => ({ ...s, title: s.title || chapter(i) })),
      };
      const md = ext === 'md';
      try {
        const value =
          ext === 'json'
            ? JSON.stringify(draft.current, null, 2)
            : ext === 'docx'
              ? manuscriptDocx(data, workspaceCodec)
              : [
                  (md ? '# ' : '') + data.title,
                  data.author,
                  ...data.sections.map((s) => (md ? '## ' : '') + s.title + '\n\n' + s.body),
                ]
                  .filter(Boolean)
                  .join('\n\n');
        downloadTextFile(
          data.title + '.' + ext,
          value,
          ext === 'docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : ext === 'json'
              ? 'application/json'
              : 'text/plain;charset=utf-8',
        );
        setMode('');
      } catch (e) {
        report(e);
      }
    }
    const toggle = (m) => () => setMode(mode === m ? '' : m);
    const focus = mode === 'focus';
    const field = (value, placeholder, onChange, maxLength, ref) =>
      h('input', {
        ref,
        value,
        placeholder,
        'aria-label': placeholder,
        maxLength,
        onChange: (e) => onChange(e.target.value),
      });
    const labels = {
      saved: L('已保存', 'Saved'),
      dirty: L('待保存', 'Unsaved'),
      saving: L('保存中…', 'Saving…'),
      failed: L('保存失败', 'Failed'),
    };
    const confirm = (label, fn) =>
      h(
        'div',
        { className: c('books-row') },
        h('strong', null, label),
        button(L('取消', 'Cancel'), () => setMode('')),
        button(L('确认', 'Confirm'), fn, 'primary', { disabled: busy }),
      );
    return panel(
      h(
        'header',
        null,
        button(L('‹  书架', '‹  Shelf'), () => back(), 'back', { disabled: busy }),
        button(book.title || untitled, toggle('info'), 'title', { title: L('编辑书名和作者', 'Book details') }),
        button(labels[status], save, 'status', { title: 'Ctrl + S' }),
        !focus && button(L('逐章创作', 'Draft chapters'), () => setMode('batch'), 'outline'),
        button(focus ? L('退出专注', 'Exit') : L('专注', 'Focus'), toggle('focus')),
        button(L('导出', 'Export'), toggle('export'), 'primary'),
      ),
      mode === 'export' &&
        h(
          'div',
          { className: c('books-row') },
          ...['docx', 'txt', 'md', 'json'].map((ext, i) =>
            button(
              ['Word (.docx)', 'TXT', 'Markdown', L('书稿备份 (.json)', 'Backup (.json)')][i],
              () => output(ext),
              'outline',
              { key: ext },
            ),
          ),
        ),
      mode === 'info' &&
        h(
          'div',
          { className: c('books-row') },
          field(book.title, L('书名', 'Book title'), (title) => edit({ title }), 160),
          field(book.author, L('作者', 'Author'), (author) => edit({ author }), 100),
          button(L('删除本书', 'Delete book'), () => setMode('delete')),
          button(L('完成', 'Done'), () => setMode(''), 'primary'),
        ),
      mode === 'delete' && confirm(L('永久删除整本书稿？', 'Permanently delete this book?'), remove),
      mode === 'cut' &&
        confirm(L('删除当前章节及正文？', 'Delete chapter and text?'), () => {
          edit({ sections: sections.filter((_, i) => i !== index) });
          go(Math.min(index, sections.length - 2));
        }),
      status === 'failed' &&
        (mode === 'discard'
          ? confirm(L('放弃未保存的修改？', 'Discard unsaved edits?'), () => back(true))
          : h(
              'div',
              { className: c('books-row') },
              button(L('备份当前稿', 'Back up draft'), () => output('json')),
              button(L('放弃修改', 'Discard edits'), () => setMode('discard')),
            )),
      h(
        'div',
        { className: c('books-work'), 'data-focus': focus, 'data-toc': mode === 'toc', 'data-assist': mode === 'ai' },
        !focus &&
          mode !== 'ai' &&
          h(
            'aside',
            null,
            button(
              h(
                React.Fragment,
                null,
                icon('manuscript', 24),
                h('strong', null, book.title || untitled),
                h('small', null, book.author || L('填写作者', 'Add author'), '   ✎'),
              ),
              toggle('info'),
              'info',
            ),
            h(
              'header',
              null,
              h('strong', null, L('目录', 'Contents'), ' · ', sections.length),
              button(L('＋ 加章', '＋ Add'), add, 'outline'),
            ),
            h(
              'nav',
              null,
              sections.map((s, i) =>
                button(
                  h(
                    React.Fragment,
                    null,
                    h('small', null, String(i + 1).padStart(2, '0')),
                    h('span', null, s.title || chapter(i)),
                  ),
                  () => go(i),
                  i === index ? 'selected' : 'item',
                  { key: s.id, title: s.title || chapter(i) },
                ),
              ),
            ),
            h(
              'footer',
              null,
              button(L('上移', 'Up'), () => move(-1), '', { disabled: index === 0 }),
              button(L('下移', 'Down'), () => move(1), '', { disabled: index === sections.length - 1 }),
              button(L('删章', 'Remove'), () => setMode('cut'), '', { disabled: sections.length === 1 }),
            ),
          ),
        h(
          'article',
          null,
          h(
            'header',
            null,
            !focus && mode !== 'ai' && button(L('目录', 'Contents'), toggle('toc'), 'toc'),
            h('small', null, 'CHAPTER  /  ', String(index + 1).padStart(2, '0')),
            !focus && button(L('全书规划', 'Book plan'), () => setMode('plan'), 'plan'),
            !focus &&
              button(h(React.Fragment, null, icon('spark'), L('AI 助手', 'AI assistant')), toggle('ai'), 'assist', {
                'aria-pressed': mode === 'ai',
              }),
          ),
          field(section.title, chapter(index), (title) => change({ title }), 200, heading),
          !focus &&
            section.candidate &&
            button(
              L('本章有待审核的候选稿 · 查看 ›', 'Review pending draft ›'),
              () => setMode('batch'),
              'pending-chapter',
            ),
          !focus &&
            section.guide &&
            h(
              'details',
              { className: c('books-guide'), key: section.id + '-guide' },
              h('summary', null, L('本章写法', 'Chapter guide'), ' · ', section.guide.part),
              h('strong', null, section.guide.goal),
              h('p', null, section.guide.notes),
              h('p', null, section.guide.bridge),
            ),
          h('textarea', {
            ref: area,
            key: section.id,
            'aria-label': L('章节正文', 'Chapter text'),
            value: section.body,
            placeholder: L('在这里写下第一句话……', 'Write your first sentence here…'),
            onChange: (e) => change({ body: e.target.value }),
            spellCheck: false,
          }),
          h(
            'footer',
            null,
            h('small', null, words(count(section.body)), L('   /   全书 ', '   /   Total '), words(total)),
            button(L('上一章', 'Previous'), () => go(index - 1), '', { disabled: !index }),
            index === sections.length - 1
              ? button(L('＋ 新章节', '＋ Chapter'), add)
              : button(L('下一章', 'Next'), () => go(index + 1)),
          ),
        ),
        mode === 'ai' &&
          h(BookAssistant, {
            key: section.id,
            L,
            book,
            index,
            area,
            request,
            edit,
            button,
            onSettings,
            onClose: () => setMode(''),
            chapter,
            english: en,
          }),
      ),
    );
  };
}
