export function voiceCandidates(notes, accountId, platform) {
  return notes.filter((n) => n.platform === platform && (n.accountId || '') === (accountId || ''));
}
export function voiceSample(text) {
  const body = String(text || '')
    .trim()
    .replace(/\r\n?/g, '\n');
  if (body.length < 40) return '';
  return body.slice(0, 15000).replace(/[\uD800-\uDBFF]$/u, '');
}
export function voicePayload(samples) {
  return {
    mode: 'ai',
    samples: samples.slice(0, 8).map((s) => s.text.slice(0, 4500).replace(/[\uD800-\uDBFF]$/u, '')),
  };
}
export function voiceRecord(stats, rule, mode) {
  return {
    enabled: true,
    rule: rule.trim().slice(0, 2400),
    mode,
    sampleCount: stats.sampleCount,
    avgSentenceLen: stats.avgSentenceLen,
    shortPunchRatio: stats.shortPunchRatio,
  };
}
export function createVoicePanel(React, { c, btn, field, hint, line, primary, analyzeVoiceSamplesLocal }) {
  const { createElement: h, useState, useMemo } = React;
  return function VoicePanel({
    tr,
    model,
    state,
    account,
    platform,
    memory,
    items,
    body,
    hold,
    samples,
    setSamples,
  }) {
    const profile = memory.record.voice;
    const [draft, setDraft] = useState(null),
      [busy, setBusy] = useState(false),
      [question, ask] = useState(''),
      [message, tell] = useState(''),
      [query, search] = useState(''),
      [limit, more] = useState(8);
    const [source, choose] = useState('posts');
    const stats = useMemo(
      () => (samples.length ? analyzeVoiceSamplesLocal(samples.map((s) => s.text)) : null),
      [samples],
    );
    const current = useMemo(
      () => (profile && voiceSample(body) ? analyzeVoiceSamplesLocal([voiceSample(body)]) : null),
      [body, profile],
    );
    const candidates = source === 'posts' ? voiceCandidates(state.notes, account?.id, platform) : items;
    const results = candidates.filter((x) => (x.title || '').toLowerCase().includes(query.trim().toLowerCase()));
    const change = (next) => {
      setSamples(next);
      ask('');
      tell('');
      setDraft(null);
    };
    const add = async (item) => {
      if (busy || samples.length >= 10) return;
      setBusy(true);
      try {
        const value = item.text ?? (await model.inspectNote(item.id))?.body;
        const text = voiceSample(value);
        if (!text) return tell(tr('正文不足 40 字，请换一篇。', 'Select an article with at least 40 characters.'));
        if (samples.some((s) => s.text === text))
          return tell(tr('已选择相同正文。', 'This sample is already selected.'));
        change([...samples, { text, title: item.title || tr('无标题', 'Untitled') }]);
      } catch {
        tell(tr('未能读取正文，请重试。', 'Could not load this article.'));
      } finally {
        setBusy(false);
      }
    };
    const learn = async (mode) => {
      if (!stats || busy) return;
      if (mode === 'ai' && question !== 'ai') {
        ask('ai');
        return;
      }
      ask('');
      tell('');
      if (mode === 'local') {
        setDraft(voiceRecord(stats, stats.promptRule.split('\n').slice(1).join('\n'), 'local'));
        return;
      }
      setBusy(true);
      hold(true);
      try {
        const result = await model.extractVoiceDna(voicePayload(samples));
        if (result?.mode !== 'ai' || !result.voiceDna?.promptRule)
          throw Error(
            result?.error?.message || tr('AI 暂不可用，可先使用本机分析。', 'AI unavailable. Try local analysis.'),
          );
        setDraft(voiceRecord(stats, result.voiceDna.promptRule, 'ai'));
      } catch (e) {
        tell(e.message);
      } finally {
        setBusy(false);
        hold(false);
      }
    };
    const save = (next) => {
      if (memory.saveVoice(next)) {
        ask('');
        setDraft(null);
        if (next?.enabled) setSamples([]);
        tell(next ? tr('文风设置已保存。', 'Style saved.') : tr('已移除个人文风。', 'Style removed.'));
      }
    };
    const scope =
      (platform === 'wechat' ? tr('公众号', 'WeChat') : tr('小红书', 'Xiaohongshu')) +
      ' · ' +
      (account?.name || tr('不绑定账号', 'General'));
    return h(
      'details',
      { className: c('voice') },
      h(
        'summary',
        null,
        tr('个人文风学习', 'Personal style') +
          ' · ' +
          (profile
            ? profile.enabled
              ? tr('已启用', 'On')
              : tr('已暂停', 'Paused')
            : tr('选择旧作', 'Choose samples')),
      ),
      h(
        'div',
        { className: c('voice-inner') },
        h('strong', null, scope),
        profile &&
          h(
            'article',
            null,
            line(
              h(
                'small',
                null,
                profile.sampleCount +
                  tr(' 篇样本', ' samples') +
                  ' · ' +
                  tr('平均句长 ', 'Avg. length ') +
                  profile.avgSentenceLen +
                  ' · ' +
                  tr('短句 ', 'Short sentences ') +
                  profile.shortPunchRatio +
                  '%',
              ),
              btn(
                profile.enabled ? tr('暂停使用', 'Pause') : tr('重新启用', 'Enable'),
                () => save({ ...profile, enabled: !profile.enabled }),
                { disabled: busy || !!draft },
              ),
            ),
            current &&
              hint(
                tr('当前稿件平均句长 ', 'Current average ') +
                  current.avgSentenceLen +
                  tr(' 字，短句占比 ', ' · Short sentences ') +
                  current.shortPunchRatio +
                  '%',
              ),
            h('details', null, h('summary', null, tr('查看已保存规则', 'Saved rules')), h('p', null, profile.rule)),
            line(
              btn(
                tr('编辑规则', 'Edit rules'),
                () => {
                  setDraft(profile);
                  ask('');
                },
                { disabled: busy || !!draft },
              ),
              btn(tr('移除文风', 'Remove style'), () => ask('remove'), { disabled: busy || !!draft }),
            ),
          ),
        confirmRow(),
        !draft &&
          h(
            React.Fragment,
            null,
            hint(
              tr(
                '选择自己的原创文章，每篇至少 40 字，本机最多分析前 15000 字。只保存规则和统计值，启用后会随工作台写作请求发送规则。',
                'Pick your own writing, 40+ characters. Local analysis uses up to 15,000 characters per sample. Only rules and statistics are saved. Enabled rules accompany writing requests.',
              ),
            ),
            line(
              ...[
                ['posts', tr('作品库', 'Posts')],
                ['shelf', tr('知识库', 'Sources')],
              ].map(([k, label]) =>
                btn(
                  label,
                  () => {
                    choose(k);
                    search('');
                    more(8);
                  },
                  { key: k, disabled: busy, 'aria-pressed': source === k },
                ),
              ),
              field(
                tr('搜索标题', 'Search titles'),
                query,
                (v) => {
                  search(v);
                  more(8);
                },
                { disabled: busy },
              ),
            ),
            voiceSample(body) &&
              btn(
                tr('添加上方正文为样本', 'Use text above as sample'),
                () => add({ title: tr('当前正文', 'Current text'), text: body }),
                { disabled: busy || samples.length >= 10 },
              ),
            h(
              'div',
              { className: c('voice-list') },
              results.length
                ? results.slice(0, limit).map((item, i) =>
                    btn('+ ' + (item.title || tr('无标题', 'Untitled')), () => add(item), {
                      key: i,
                      disabled: busy || samples.length >= 10,
                    }),
                  )
                : hint(tr('没有匹配的文章，可切换来源。', 'No matches. Try the other source.')),
              results.length > limit && btn(tr('更多', 'More'), () => more(limit + 12)),
            ),
            h('small', null, tr('已选 ', 'Selected ') + samples.length + '/10'),
            samples.length > 0 &&
              line(
                ...samples.map((s, i) =>
                  btn(s.title.slice(0, 22) + ' ×', () => change(samples.filter((_, j) => j !== i)), {
                    key: i,
                    disabled: busy,
                    'aria-label': tr('移除样本 ', 'Remove sample ') + s.title,
                  }),
                ),
              ),
            line(
              btn(tr('本机提炼', 'Analyze locally'), () => learn('local'), { ...primary, disabled: !stats || busy }),
              btn(busy ? tr('处理中…', 'Working…') : tr('AI 深度分析', 'AI analysis'), () => learn('ai'), {
                disabled: !stats || busy || samples.length > 8,
              }),
            ),
            samples.length > 8 && hint(tr('AI 分析最多选择 8 篇。', 'AI accepts up to eight samples.')),
            question === 'ai' &&
              h(
                'div',
                null,
                hint(
                  tr(
                    '将发送所选每篇的前 4500 字给写作模型，可能计费。',
                    'Sends up to 4,500 characters per sample to your writing model. Charges may apply.',
                  ),
                ),
                line(
                  btn(tr('取消', 'Cancel'), () => ask('')),
                  btn(tr('确认发送样本', 'Send samples'), () => learn('ai'), primary),
                ),
              ),
          ),
        draft &&
          h(
            React.Fragment,
            null,
            h('strong', null, tr('预览并修改写作规则', 'Review and edit rules')),
            field(tr('个人文风规则', 'Personal style rules'), draft.rule, (v) => setDraft({ ...draft, rule: v }), {
              rows: 8,
              maxLength: 2400,
            }),
            hint(
              tr(
                '保存后立即用于当前平台和账号的工作台写作。手写偏好保持不变。',
                'Applies to writing in this channel and account. Manual preferences are preserved.',
              ),
            ),
            line(
              btn(tr('取消', 'Cancel'), () => setDraft(null)),
              btn(
                profile ? tr('替换并启用', 'Replace and enable') : tr('保存并启用', 'Save and enable'),
                () => save({ ...draft, enabled: true, rule: draft.rule.trim() }),
                { ...primary, disabled: !draft.rule.trim() },
              ),
            ),
          ),
        memory.voiceFailed && h('p', { role: 'alert' }, tr('本地保存失败，请检查空间。', 'Local save failed.')),
        message && h('p', { role: 'status' }, message),
      ),
    );
    function confirmRow() {
      return (
        question === 'remove' &&
        line(
          tr('移除当前文风规则？', 'Remove these rules?'),
          btn(tr('取消', 'Cancel'), () => ask('')),
          btn(tr('确认移除', 'Remove'), () => save(null)),
        )
      );
    }
  };
}
