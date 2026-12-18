const planPrefix = 'cs-ddb4-plan-v1:';
export function readPlanDraft(key) {
  try {
    return JSON.parse(localStorage.getItem(planPrefix + key));
  } catch {
    return null;
  }
}
export function clearPlanDraft(key) {
  try {
    localStorage.removeItem(planPrefix + key);
  } catch {}
}
export function planShelf() {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(planPrefix + 'new-'))
      .map((k) => readPlanDraft(k.slice(planPrefix.length)))
      .filter((d) => d?.key && typeof d.idea === 'string')
      .sort((a, b) => b.time - a.time);
  } catch {
    return [];
  }
}
export function planMatches(plan, original) {
  const refs = plan.chapters.map((ch) => ch.source).filter((n) => n !== 0);
  return refs.length === original.length && original.every((s, i) => refs.includes(i + 1));
}
export function bookPlanSource(book) {
  if (!book) return [];
  if (book.sections.length > 1) return book.sections;
  return book.sections.filter((s) => s.title.trim() || s.body || s.guide || s.memo || s.candidate);
}

export function plannedManuscript(idea, plan, book, uid) {
  const original = bookPlanSource(book);
  if (!planMatches(plan, original)) throw new Error('章节对应关系已变化，请重新规划');
  const { chapters, title, ...fields } = plan;
  const sections = chapters.map(({ source, title, guide }) => {
    const saved = original[source - 1];
    return {
      ...(saved?.candidate?{candidate:saved.candidate}:{}),
      ...(saved?.memo ? { memo: saved.memo } : {}),
      id: saved?.id || uid(),
      title,
      body: saved?.body ?? '',
      guide,
    };
  });
  return { title, author: book?.author || '', direction: { ...fields, idea: idea.trim() }, sections };
}

export function planMarkdown(plan, idea, L) {
  const lines = ['# ' + plan.title, idea];
  for (const [key, label] of [
    ['audience', L('目标读者', 'Readers')],
    ['premise', L('核心定位', 'Premise')],
    ['approach', L('叙述方式', 'Approach')],
    ['structure', L('全书结构', 'Structure')],
  ])
    lines.push('## ' + label, plan[key]);
  plan.chapters.forEach(({ title, guide }, i) => {
    if (guide && guide.part !== plan.chapters[i - 1]?.guide?.part) lines.push('## ' + guide.part);
    lines.push('### ' + (i + 1) + '. ' + title);
    if (guide) lines.push(guide.goal, guide.notes, guide.bridge);
  });
  lines.push('## ' + L('起笔建议', 'First step'), plan.firstStep);
  if (plan.questions.length) lines.push('## ' + L('待讨论', 'Questions'), ...plan.questions.map((q) => '- ' + q));
  return lines.join('\n\n');
}
export function createPlanEditor({ React, h, c, Icon, downloadTextFile }) {
  return function PlanEditor({
    book,
    draftKey,
    title,
    seed,
    request,
    onSettings,
    onApply,
    onClose,
    L,
    english,
    button,
    busy,
  }) {
    const original = bookPlanSource(book);
    const { idea: priorIdea, ...fields } = book?.direction || {};
    const signature = JSON.stringify(original.map((s) => [s.id, s.title]));
    const [saved] = React.useState(() => readPlanDraft(draftKey));
    const stale = saved && saved.signature !== signature;
    const restored = stale ? null : saved;
    const [expanded, expand] = React.useState(0);
    const [editing, toggle] = React.useState(false),
      [failed, setFailed] = React.useState(false),
      [confirm, ask] = React.useState(false);
    const [idea, describe] = React.useState(saved?.idea || priorIdea || seed || ''),
      [feedback, revise] = React.useState(saved?.feedback || ''),
      [preview, setPlan] = React.useState(
        () =>
          restored?.preview ||
          (priorIdea
            ? {
                ...fields,
                title: book.title,
                chapters: original.map((s, i) => ({ title: s.title, guide: s.guide, source: i + 1 })),
              }
            : null),
      ),
      [previous, remember] = React.useState(restored?.previous || null),
      [working, wait] = React.useState(false),
      [error, warn] = React.useState(''),
      [fresh, ready] = React.useState(restored?.fresh || false);
    const active = React.useRef(null),
      result = React.useRef(null),
      prompt = React.useRef(null),
      approved = React.useRef(restored?.approved || priorIdea);
    const [turns, setTurns] = React.useState(saved?.turns || book?.interview || []);
    const [asking, setAsking] = React.useState(false);
    const [opened, setOpened] = React.useState(!preview || Boolean(saved?.turns?.length));
    const [used, setUsed] = React.useState(restored?.used || book?.interview || []);
    const interview = turns.filter((t) => t.answer.trim()).map((t) => ({ ...t, answer: t.answer.trim() }));
    const pendingQuestion = turns.length > 0 && !turns.at(-1).answer.trim();
    const answerBox = React.useRef(null);
    const abandon = React.useRef(false);
    const [staleDraft, setStale] = React.useState(Boolean(stale));
    const dirty = Boolean(
      JSON.stringify(turns) !== JSON.stringify(book?.interview || []) ||
      fresh ||
      feedback ||
      idea !== (priorIdea || ''),
    );
    React.useEffect(() => {
      if (abandon.current || staleDraft) return;
      if (!dirty) {
        clearPlanDraft(draftKey);
        return;
      }
      try {
        localStorage.setItem(
          planPrefix + draftKey,
          JSON.stringify({
            key: draftKey,
            turns,
            used,
            time: Date.now(),
            signature,
            idea,
            feedback,
            preview,
            previous,
            fresh,
            approved: approved.current,
          }),
        );
        setFailed(false);
      } catch {
        setFailed(true);
      }
    }, [idea, feedback, preview, previous, fresh, staleDraft, turns, used]);
    function update(delta) {
      setPlan({ ...preview, ...delta });
      ready(true);
    }
    function chapterChange(i, patch) {
      update({ chapters: preview.chapters.map((ch, j) => (i === j ? { ...ch, ...patch } : ch)) });
    }
    function move(i, step) {
      const chapters = preview.chapters.slice();
      chapters.splice(i + step, 0, ...chapters.splice(i, 1));
      expand(i + step);
      update({ chapters });
    }

    React.useEffect(
      () => () => {
        active.current?.abort();
        active.current = null;
      },
      [],
    );
    const labels = {
      audience: L('写给谁，读完能得到什么', 'Readers and outcomes'),
      premise: L('这本书的核心', 'Central idea'),
      approach: L('叙述方式与取舍', 'Voice and scope'),
      structure: L('全书怎样展开', 'Structure and progression'),
    };
    function stop() {
      active.current?.abort();
      active.current = null;
      wait(false);
      setAsking(false);
    }
    async function followUp() {
      if (!idea.trim() || active.current || interview.length >= 10) return;
      const ctrl = new AbortController();
      active.current = ctrl;
      warn('');
      setAsking(true);
      wait(true);
      try {
        const { question } = await request(
          {
            action: 'books.interview',
            userAction: true,
            idea,
            english,
            interview,
            focus: preview ? [preview.premise, preview.audience].join(' ').slice(0, 1200) : '',
            skip: pendingQuestion ? turns.at(-1).question : '',
          },
          ctrl.signal,
        );
        if (active.current !== ctrl) return;
        setTurns([...(pendingQuestion ? turns.slice(0, -1) : turns), { question, answer: '' }]);
        requestAnimationFrame(() => answerBox.current?.focus());
      } catch (e) {
        if (active.current === ctrl)
          warn(e.code === 'not-configured' ? L('请先选择写作模型。', 'Select a writing model first.') : e.message);
      } finally {
        if (active.current === ctrl) {
          active.current = null;
          wait(false);
          setAsking(false);
        }
      }
    }
    async function run() {
      if (!idea.trim() || active.current) return;
      const ctrl = new AbortController();
      active.current = ctrl;
      warn('');
      wait(true);
      try {
        const plan = await request(
          {
            action: 'books.plan',
            interview,
            userAction: true,
            english,
            idea,
            feedback,
            title: book?.title || title,
            original: original.map((s) => s.title),
            ...(preview ? { previous: preview } : {}),
          },
          ctrl.signal,
        );
        if (active.current !== ctrl) return;
        remember(preview ? { plan: preview, idea: approved.current, fresh, used } : null);
        setUsed(interview);
        setTurns(interview);
        setOpened(false);
        setPlan(plan);
        toggle(false);
        setStale(false);
        approved.current = idea.trim();
        ready(true);
        revise('');
        requestAnimationFrame(() => {
          if (result.current) {
            result.current.scrollTop = 0;
            result.current.scrollIntoView({ block: 'start' });
          }
        });
      } catch (e) {
        if (active.current === ctrl)
          warn(e.code === 'not-configured' ? L('请先选择写作模型。', 'Set a writing model first.') : e.message);
      } finally {
        if (active.current === ctrl) {
          active.current = null;
          wait(false);
        }
      }
    }
    const changed =
      preview &&
      (JSON.stringify(used) !== JSON.stringify(interview) || idea.trim() !== approved.current || feedback.trim());
    const disabled = working || busy;
    const invalid =
      preview &&
      (!preview.title.trim() ||
        Object.keys(labels).some((k) => !preview[k].trim()) ||
        !preview.firstStep.trim() ||
        !preview.chapters.length ||
        !planMatches(preview, original) ||
        preview.chapters.some(
          (ch) =>
            !ch.title.trim() || (ch.guide && ['part', 'goal', 'notes', 'bridge'].some((k) => !ch.guide[k]?.trim())),
        ));
    const field = (label, value, limit, change) =>
      h(
        'label',
        { className: c('plan-field') },
        label,
        h(limit <= 200 ? 'input' : 'textarea', {
          value,
          maxLength: limit,
          disabled,
          onChange: (e) => change(e.target.value),
          'aria-label': label,
        }),
      );
    const issue =
      original.length > 40
        ? L('一次最多规划 40 章。已有正文未改动。', 'Planning supports up to 40 chapters.')
        : error;
    const textarea = (value, onChange, placeholder, maxLength, ref) =>
      h('textarea', {
        value,
        onChange: (e) => onChange(e.target.value),
        placeholder,
        maxLength,
        ref,
        'aria-label': placeholder,
        disabled,
      });
    return h(
      'div',
      { className: c('plan') },
      h(
        'header',
        null,
        button(book ? L('‹ 返回书稿', '‹ Manuscript') : L('‹ 返回书架', '‹ Library'), () => onClose(idea)),
        h('strong', null, L('全书规划', 'Book plan')),
        button(L('模型设置', 'Model settings'), () => onSettings()),
      ),
      h(
        'div',
        { className: c('plan-layout'), 'data-result': !!preview },
        h(
          'div',
          { className: c('plan-input') },
          h('small', null, preview ? 'BOOK BRIEF' : 'BOOK PLANNING'),
          h(
            'h2',
            null,
            preview ? L('创作想法', 'Your idea') : L('你想写一本怎样的书？', 'What book do you want to write?'),
          ),
          !preview &&
            h(
              'p',
              null,
              L(
                '先讲讲你想写的故事、经历或观点。一两句话就可以，书名和目录都可以稍后再定。',
                'Start with a story, an experience or an idea. One sentence is enough.',
              ),
            ),
          textarea(
            idea,
            describe,
            L(
              '比如，我想把回乡照顾父亲的三年写成一本书。从一顿顿晚饭写起，聊聊两代人怎样重新认识对方。',
              'Tell the story behind your book…',
            ),
            6000,
          ),
          h(
            'div',
            { className: c('interview') },
            h(
              'div',
              null,
              h(Icon, { kind: 'spark', size: 16 }),
              h('strong', null, L('AI 深度访谈', 'Author interview')),
              turns.length > 0 && h('small', null, interview.length, ' / 10'),
              button(opened ? L('收起', 'Hide') : L('展开', 'Open'), () => setOpened(!opened)),
            ),
            opened &&
              h(
                React.Fragment,
                null,
                !turns.length &&
                  h(
                    'p',
                    null,
                    L(
                      '从一个细节聊起。AI 会根据回答追问，随时可以转到全书规划。',
                      'Answer one question at a time. Move to planning whenever you like.',
                    ),
                  ),
                turns.map(({ question, answer }, i) => {
                  const last = i === turns.length - 1;
                  const edit = h(
                    React.Fragment,
                    null,
                    textarea(
                      answer,
                      (value) => setTurns(turns.map((t, j) => (i === j ? { ...t, answer: value } : t))),
                      L('写下你的回答…', 'Your answer…'),
                      2000,
                      last ? answerBox : null,
                    ),
                    button(L('移除这轮', 'Remove'), () => setTurns(turns.filter((_, j) => i !== j)), '', {
                      disabled,
                    }),
                  );
                  return last
                    ? h('div', { key: question }, h('p', null, question), edit)
                    : h('details', { key: question }, h('summary', null, question), edit);
                }),
                interview.length > 0 &&
                  button(
                    L('导出访谈记录', 'Export interview'),
                    () =>
                      downloadTextFile(
                        (preview?.title || title || 'Book') + '-interview.md',
                        [
                          '# ' + L('作者访谈', 'Author interview'),
                          idea,
                          ...interview.map((t, i) => '## ' + (i + 1) + '. ' + t.question + '\n\n' + t.answer),
                        ].join('\n\n'),
                        'text/markdown;charset=utf-8',
                      ),
                    'outline',
                  ),
                turns.slice(0, -1).some((t) => !t.answer.trim()) &&
                  h(
                    'p',
                    { role: 'alert' },
                    L('请补充或移除之前的空白回答。', 'Complete or remove earlier empty answers.'),
                  ),
                asking
                  ? h('p', { role: 'status' }, L('正在准备下一个问题…', 'Preparing a question…'))
                  : interview.length < 10
                    ? button(
                        !turns.length
                          ? L('开始访谈', 'Start interview')
                          : pendingQuestion
                            ? L('换个问题', 'Different question')
                            : L('继续追问', 'Ask next question'),
                        followUp,
                        'outline',
                        { disabled: disabled || !idea.trim() || turns.slice(0, -1).some((t) => !t.answer.trim()) },
                      )
                    : h('p', null, L('已完成 10 轮，可以生成规划了。', 'Ready to plan.')),
                h(
                  'p',
                  null,
                  L(
                    '只将非空回答带入规划。访谈会发送想法、暂定方向和问答给模型，可能计费。',
                    'Only answered questions inform planning. The model receives your brief, focus and answers. Charges may apply.',
                  ),
                ),
              ),
          ),
          preview &&
            h(
              React.Fragment,
              null,
              preview.questions.length > 0 &&
                h(
                  'div',
                  { className: c('plan-questions') },
                  h('strong', null, L('值得想一想', 'Open questions')),
                  preview.questions.map((q, i) => h('p', { key: i }, i + 1, '. ', q)),
                ),
              h('strong', null, L('补充想法或调整方向', 'Refine your plan')),
              textarea(
                feedback,
                revise,
                L(
                  '回答上面的问题，或直接说哪里要改。例如，改成第一人称，把童年回忆穿插到各章。',
                  'Answer questions or describe your changes…',
                ),
                3000,
                prompt,
              ),
            ),
          staleDraft &&
            h(
              'p',
              { role: 'alert' },
              L(
                '原目录已变动。已保留想法与反馈，请重新规划以匹配现有章节。',
                'Chapters changed. Regenerate to align the plan.',
              ),
            ),
          (dirty || saved) &&
            h(
              'div',
              { className: c('plan-row') },
              h(
                'small',
                { role: 'status' },
                failed
                  ? L('本机存储不可用，草稿未保存', 'Draft not saved')
                  : dirty && !staleDraft
                    ? L('草稿已存本机', 'Saved locally')
                    : '',
              ),
              confirm
                ? h(
                    React.Fragment,
                    null,
                    button(L('取消', 'Cancel'), () => ask(false)),
                    button(
                      L('确认放弃', 'Discard'),
                      () => {
                        abandon.current = true;
                        clearPlanDraft(draftKey);
                        onClose('');
                      },
                      'outline',
                    ),
                  )
                : button(L('放弃草稿', 'Discard draft'), () => ask(true), '', { disabled }),
            ),
          issue && h('p', { role: 'alert' }, issue),
          h(
            'div',
            { className: c('plan-row') },
            previous &&
              !disabled &&
              button(L('恢复上一版', 'Previous version'), () => {
                setPlan(previous.plan);
                setUsed(previous.used || []);
                setTurns(previous.used || []);
                describe(previous.idea);
                approved.current = previous.idea;
                ready(previous.fresh);
                remember(null);
                revise('');
                warn('');
              }),
            working
              ? button(L('停止生成', 'Stop'), stop, 'outline')
              : button(preview ? L('重新规划', 'Revise plan') : L('生成全书规划', 'Plan my book'), run, 'primary', {
                  disabled: !idea.trim() || Boolean(invalid && fresh) || busy || original.length > 40,
                }),
          ),
          working
            ? !asking &&
                h('p', { role: 'status' }, L('正在梳理方向、分部和每章写法…', 'Planning structure and chapters…'))
            : h(
                'p',
                null,
                L(
                  '生成时会将想法、书名、已有目录和规划发送给写作模型，可能产生费用。正文不会发送。',
                  'Generation sends the brief, title, outline and plan to the writing model. Charges may apply. Chapter text stays local.',
                ),
              ),
        ),
        preview &&
          h(
            'div',
            { className: c('plan-result'), ref: result },
            h('small', null, fresh ? L('方案预览', 'PROPOSED PLAN') : L('已保存的规划', 'SAVED PLAN')),
            button(editing ? L('完成编辑', 'Done') : L('编辑方案', 'Edit plan'), () => toggle(!editing), 'outline', {
              disabled,
              style: { float: 'right' },
            }),
            editing
              ? field(L('书名', 'Title'), preview.title, 160, (title) => update({ title }))
              : h('h1', null, preview.title || L('未命名书稿', 'Untitled')),
            Object.entries(labels).map(([key, label]) =>
              h(
                'div',
                { key },
                editing
                  ? field(label, preview[key], key === 'structure' ? 1200 : 600, (value) => update({ [key]: value }))
                  : h(React.Fragment, null, h('h3', null, label), h('p', null, preview[key])),
              ),
            ),
            h('h2', null, L('章节路线', 'Chapter map'), ' · ', preview.chapters.length),
            preview.chapters.map(({ title, guide, source }, i) =>
              h(
                'div',
                { key: i },
                guide &&
                  guide.part !== preview.chapters[i - 1]?.guide?.part &&
                  h('h3', { 'data-part': true }, guide.part),
                h(
                  'details',
                  { open: editing ? expanded === i : i === 0 || undefined },
                  h(
                    'summary',
                    editing
                      ? {
                          onClick: (e) => {
                            e.preventDefault();
                            expand(expanded === i ? -1 : i);
                          },
                        }
                      : null,
                    h('small', null, String(i + 1).padStart(2, '0')),
                    title || L('未命名章节', 'Untitled chapter'),
                    source > 0 && fresh && h('small', null, L('保留原章 ' + source, 'From ' + source)),
                  ),
                  editing
                    ? h(
                        'div',
                        null,
                        h(
                          'div',
                          { className: c('plan-row') },
                          button(L('上移', 'Up'), () => move(i, -1), 'outline', { disabled: disabled || !i }),
                          button(L('下移', 'Down'), () => move(i, 1), 'outline', {
                            disabled: disabled || i === preview.chapters.length - 1,
                          }),
                          source === 0 &&
                            button(
                              L('移除', 'Remove'),
                              () => update({ chapters: preview.chapters.filter((_, j) => j !== i) }),
                              '',
                              { disabled: disabled || preview.chapters.length === 1 },
                            ),
                        ),
                        field(L('章名', 'Chapter title'), title, 200, (title) => chapterChange(i, { title })),
                        ...[
                          ['part', L('所属部分', 'Part'), 120],
                          ['goal', L('本章目标', 'Goal'), 600],
                          ['notes', L('写法与素材', 'Notes'), 800],
                          ['bridge', L('衔接与收束', 'Transition'), 400],
                        ].map(([key, label, max]) =>
                          h(
                            'div',
                            { key },
                            field(label, guide?.[key] || '', max, (value) =>
                              chapterChange(i, { guide: { ...guide, [key]: value } }),
                            ),
                          ),
                        ),
                      )
                    : guide &&
                        h(
                          'div',
                          null,
                          h('strong', null, guide.goal),
                          h('p', null, guide.notes),
                          h('p', null, guide.bridge),
                        ),
                ),
              ),
            ),
            h('h3', null, L('第一步怎么写', 'Where to begin')),
            editing
              ? field(L('起笔建议', 'Opening'), preview.firstStep, 600, (firstStep) => update({ firstStep }))
              : h('p', null, preview.firstStep),
            h(
              'footer',
              null,
              !editing &&
                button(
                  L('导出规划', 'Export plan'),
                  () =>
                    downloadTextFile(
                      (preview.title || 'Book') + '-plan.md',
                      planMarkdown(preview, approved.current || idea, L),
                      'text/markdown;charset=utf-8',
                    ),
                  'outline',
                  { disabled },
                ),
              editing && button(L('预览', 'Preview'), () => toggle(false), 'outline', { disabled }),
              invalid && h('small', { role: 'alert' }, L('请补全规划和章节内容', 'Complete empty fields')),
              editing &&
                button(
                  L('新增章节', 'Add chapter'),
                  () => {
                    expand(preview.chapters.length);
                    update({ chapters: [...preview.chapters, { source: 0, title: L('新章节', 'New chapter') }] });
                    requestAnimationFrame(() =>
                      result.current?.querySelector('details[open]')?.scrollIntoView({ block: 'center' }),
                    );
                  },
                  'outline',
                  { disabled: disabled || preview.chapters.length >= 40 },
                ),
              !editing && button(L('再调整', 'Refine'), () => prompt.current?.focus(), 'outline'),
              fresh &&
                button(
                  book ? L('应用到书稿', 'Apply plan') : L('按规划建书', 'Create book'),
                  () => onApply(idea, preview, interview),
                  'primary',
                  { disabled: disabled || Boolean(changed) || Boolean(invalid) || staleDraft },
                ),
              changed && h('small', null, L('有新想法，请先重新规划。', 'Revise to include your changes.')),
            ),
          ),
      ),
    );
  };
}
