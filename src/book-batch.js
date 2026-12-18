export function chapterQueue(sections, start, end) {
  return sections.flatMap((s, i) => (i >= start && i <= end && !s.body.trim() && !s.candidate ? [i] : []));
}
export function chapterPayload(book, index, english, includeInterview, recall) {
  const section = book.sections[index];
  const style = book.drafting?.style || '';
  const target = book.drafting?.length || 1500;
  const context = {
    ...book,
    sections: book.sections.map((s, i) =>
      i < index && !s.body.trim() && s.candidate?.text && !s.candidate.truncated
        ? { ...s, body: s.candidate.text }
        : s,
    ),
  };
  const sources = recall(context, index, 'continue', style);
  const number = (i) => i + 1 + '. ' + (book.sections[i].title || '');
  return {
    action: 'books.assist',
    task: 'chapter',
    userAction: true,
    english,
    title: book.title,
    chapter: number(index).slice(0, 200),
    contents: book.sections
      .map((_, i) => number(i))
      .join('\n')
      .slice(0, 4000),
    selection: '',
    excerpt: '',
    instruction: ((english ? 'Target length in words: ' : '本章目标字数约 ') + target + '\n' + style).trim(),
    plan: JSON.stringify({
      current: section.guide,
      next: book.sections[index + 1]?.title,
      approach: book.direction?.approach,
      premise: book.direction?.premise,
      structure: book.direction?.structure,
      audience: book.direction?.audience,
      idea: book.direction?.idea.slice(0, 1000),
    }).slice(0, 9000),
    ...(includeInterview && book.interview?.length
      ? {
          materials: book.interview
            .map((t) => t.question + '\n' + t.answer)
            .join('\n\n')
            .slice(0, 8000),
        }
      : {}),
    ...(book.memory?.enabled === false
      ? {}
      : {
          memory: { notes: book.memory?.notes || '', current: index + 1, currentMemo: section.memo || '', sources },
        }),
  };
}

export async function runChapterQueue({ book, queue, signal, generate, commit, paused }) {
  let current = book;
  for (const i of queue) {
    signal.throwIfAborted();
    if (paused()) return 'paused';
    if (!chapterQueue(current.sections, i, i).length) continue;
    const result = await generate(current, i);
    signal.throwIfAborted();
    if (!result.text?.trim() || result.text.length > 60000) throw Error('生成结果为空或超出候选稿长度限制');
    const candidate = {
      text: result.text,
      model: String(result.model || '').slice(0, 500),
      truncated: !!result.truncated,
    };
    current = { ...current, sections: current.sections.map((s, j) => (i === j ? { ...s, candidate } : s)) };
    if (!(await commit(current, i))) return 'unsaved';
    if (candidate.truncated) return 'truncated';
  }
  return 'done';
}

export function createBatchEditor({ React, h, c, recallBook }) {
  return function BatchEditor({
    book,
    index,
    request,
    edit,
    save,
    L,
    english,
    button,
    chapter,
    status,
    onSettings,
    onClose,
  }) {
    const { useState, useRef, useEffect } = React;
    const { sections } = book;
    const [selected, select] = useState(index),
      [from, start] = useState(0),
      [to, end] = useState(sections.length - 1),
      [useNotes, include] = useState(false),
      [running, run] = useState(false),
      [message, tell] = useState(''),
      [confirm, ask] = useState(false),
      [stopping, stopSoon] = useState(false);
    const job = useRef(null);
    const options = book.drafting || { style: '', length: 1500 };
    const queue = chapterQueue(sections, from, to);
    const section = sections[selected],
      candidate = section.candidate;
    const count = sections.filter((s) => s.candidate).length;
    const written = sections.filter((s) => s.body.trim()).length;
    const label = (i) => sections[i].title || chapter(i);
    const empty = !section.body.trim() && !candidate;
    useEffect(
      () => () => {
        job.current?.abort();
        job.current = null;
      },
      [],
    );
    function update(patch) {
      if (running) return;
      edit({ sections: sections.map((s, i) => (i === selected ? { ...s, ...patch } : s)) });
      ask(false);
      tell('');
    }
    async function begin(indices) {
      if (job.current || !indices.length) return;
      const ctrl = new AbortController();
      job.current = ctrl;
      run(true);
      ask(false);
      stopSoon(false);
      tell(L('正在保存书稿…', 'Saving…'));
      try {
        if (!(await save())) return;
        const result = await runChapterQueue({
          book,
          queue: indices,
          signal: ctrl.signal,
          paused: () => ctrl.pause,
          generate: (current, i) => {
            select(i);
            tell(
              L('正在起草第 ' + (i + 1) + ' 章', 'Drafting chapter ' + (i + 1)) +
                ' · ' +
                (indices.indexOf(i) + 1) +
                ' / ' +
                indices.length,
            );
            return request(chapterPayload(current, i, english, useNotes, recallBook), ctrl.signal);
          },
          commit: async (current) => {
            edit({ sections: current.sections });
            return save();
          },
        });
        if (job.current === ctrl)
          tell(
            {
              done: L('起草完成，请逐章审核。', 'Drafts ready for review.'),
              paused: L('已暂停。继续时会跳过已完成章节。', 'Paused. Completed chapters will be skipped.'),
              truncated: L('模型输出被截断，已停止。请先检查候选稿。', 'Output truncated. Review the draft.'),
              unsaved: L('保存失败，已停止。', 'Failed to save. Stopped.'),
            }[result],
          );
      } catch (e) {
        if (job.current === ctrl)
          tell(
            ctrl.signal.aborted ? L('已停止，已保存的候选稿仍在。', 'Stopped. Saved drafts retained.') : e.message,
          );
      } finally {
        if (job.current === ctrl) {
          job.current = null;
          run(false);
          stopSoon(false);
        }
      }
    }
    const nav = useRef(null);
    useEffect(() => {
      const el = nav.current?.querySelector('[aria-pressed=true]');
      if (el) nav.current.scrollLeft = el.offsetLeft - nav.current.offsetLeft - 10;
    }, [selected]);
    const menus = sections.map((s, i) => h('option', { value: i, key: s.id }, i + 1 + ' · ' + label(i)));
    const range = (text, value, change) =>
      h(
        'label',
        null,
        text,
        h('select', { disabled: running, value, onChange: (e) => change(Number(e.target.value)) }, menus),
      );
    const state = (s) =>
      s.candidate
        ? s.candidate.truncated
          ? L('未完整', 'Partial')
          : L('待审核', 'Review')
        : s.body.trim()
          ? L('已有正文', 'Written')
          : L('空白', 'Empty');
    return h(
      'div',
      { className: c('batch') },
      h(
        'header',
        null,
        button(L('‹ 返回书稿', '‹ Manuscript'), () => onClose(selected), '', { disabled: running }),
        h('strong', null, L('逐章创作', 'Chapter drafts')),
        button(L('模型设置', 'Models'), () => onSettings(), '', { disabled: running }),
      ),
      h(
        'div',
        { className: c('batch-grid') },
        h(
          'div',
          { className: c('batch-config') },
          h('h3', null, book.title || L('未命名书稿', 'Untitled')),
          h(
            'small',
            null,
            L(
              '共 ' + sections.length + ' 章 · ' + written + ' 章有正文 · ' + count + ' 份候选稿',
              sections.length + ' chapters · ' + written + ' written · ' + count + ' drafts',
            ),
          ),
          h(
            'label',
            null,
            L('全书写作要求', 'Style and instructions'),
            h('textarea', {
              disabled: running,
              maxLength: 1200,
              value: options.style,
              onChange: (e) => edit({ drafting: { ...options, style: e.target.value } }),
              placeholder: L('例如，用第一人称，从细节切入。保留对话，少做总结。', 'Voice, tone, constraints…'),
            }),
          ),
          h(
            'label',
            null,
            L('每章目标字数', 'Target words'),
            h(
              'select',
              {
                value: options.length,
                disabled: running,
                onChange: (e) => edit({ drafting: { ...options, length: Number(e.target.value) } }),
              },
              [500, 1000, 1500, 2000, 3000, 4000].map((n) => h('option', { key: n, value: n }, n)),
            ),
          ),
          !!book.interview?.length &&
            h(
              'label',
              null,
              h('input', {
                type: 'checkbox',
                checked: useNotes,
                disabled: running,
                onChange: (e) => include(e.target.checked),
              }),
              L('参考访谈记录（前 8000 字）', 'Include interview (first 8,000 characters)'),
            ),
          h(
            'div',
            { className: c('batch-range') },
            range(L('从', 'From'), from, (i) => {
              start(i);
              if (i > to) end(i);
            }),
            range(L('到', 'To'), to, (i) => {
              end(i);
              if (i < from) start(i);
            }),
          ),
          h(
            'small',
            null,
            L(
              '仅起草空白章节，每章调用一次写作模型，可能计费。发送规划、目录、写作要求和所选素材。',
              'Only empty chapters. One potentially paid call each, with the plan, contents and selected context.',
            ),
          ),
          h(
            'small',
            null,
            book.memory?.enabled === false
              ? L('全书记忆已关闭。', 'Memory off.')
              : L(
                  '已启用记忆，后章会参考前文及未审核的候选稿节选。',
                  'Memory includes excerpts of earlier chapters and pending drafts.',
                ),
          ),
          running
            ? h(
                'div',
                { className: c('batch-range') },
                button(
                  stopping ? L('等待本章完成', 'Finishing…') : L('本章后暂停', 'Pause after chapter'),
                  () => {
                    job.current.pause = true;
                    stopSoon(true);
                  },
                  'outline',
                  { disabled: stopping },
                ),
                button(L('立即停止', 'Stop'), () => job.current.abort(), 'outline'),
              )
            : button(
                L('连续起草 · ' + queue.length + ' 章', 'Draft ' + queue.length + ' chapters'),
                () => begin(queue),
                'primary',
                { disabled: !queue.length },
              ),
          message && h('div', { role: 'status' }, message),
        ),
        h(
          'div',
          { className: c('batch-pages') },
          h(
            'nav',
            { ref: nav },
            sections.map((s, i) =>
              button(
                h(React.Fragment, null, i + 1 + '. ' + label(i), h('small', null, state(s))),
                () => {
                  select(i);
                  ask(false);
                },
                '',
                { key: s.id, disabled: running, 'aria-pressed': selected === i },
              ),
            ),
          ),
          h('h2', null, label(selected)),
          section.guide && h('p', null, section.guide.goal),
          candidate
            ? h(
                React.Fragment,
                null,
                h(
                  'small',
                  null,
                  state(section) +
                    ' · ' +
                    candidate.model +
                    ' · ' +
                    candidate.text.replace(/\s/g, '').length +
                    L(' 字', ' chars') +
                    ' · ' +
                    ({ saved: L('已保存', 'Saved'), failed: L('保存失败', 'Save failed') }[status] ||
                      L('保存中', 'Saving')),
                ),
                h('textarea', {
                  key: section.id,
                  value: candidate.text,
                  disabled: running,
                  maxLength: 60000,
                  'aria-label': L('候选稿', 'Draft text'),
                  onChange: (e) => update({ candidate: { ...candidate, text: e.target.value } }),
                }),
                h(
                  'footer',
                  null,
                  confirm
                    ? h(
                        React.Fragment,
                        null,
                        button(L('取消', 'Cancel'), () => ask(false)),
                        button(L('确认丢弃', 'Discard draft'), () => update({ candidate: undefined }), 'outline'),
                      )
                    : h(
                        React.Fragment,
                        null,
                        button(L('丢弃', 'Discard'), () => ask(true), '', { disabled: running }),
                        button(
                          L('采用为正文', 'Accept draft'),
                          () => {
                            if (!section.body.trim()) update({ body: candidate.text, candidate: undefined });
                          },
                          'primary',
                          { disabled: running || !!section.body.trim() || !candidate.text.trim() },
                        ),
                      ),
                ),
                section.body.trim() &&
                  h(
                    'small',
                    null,
                    L('已存在正文，请复制需要的部分。', 'Existing text protected. Copy selected passages.'),
                  ),
              )
            : empty
              ? h(
                  React.Fragment,
                  null,
                  h(
                    'p',
                    null,
                    L(
                      '先试写这一章，满意后再连续起草。候选稿经你采用后才会写入正文。',
                      'Try this chapter first. Only accepted drafts become manuscript text.',
                    ),
                  ),
                  button(L('只起草本章', 'Draft this chapter'), () => begin([selected]), 'outline', {
                    disabled: running,
                  }),
                )
              : h(
                  React.Fragment,
                  null,
                  h('small', null, L('已有正文，起草时自动跳过。', 'Existing chapter skipped.')),
                  h('textarea', { key: section.id, readOnly: true, value: section.body }),
                ),
        ),
      ),
    );
  };
}
