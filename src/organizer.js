// Local editorial tools. Dates are civil days, independent of UTC and DST.
export function dayKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}
export function monthDays(date) {
  const y = date.getFullYear(),
    m = date.getMonth(),
    offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const count = Math.ceil((offset + new Date(y, m + 1, 0).getDate()) / 7) * 7;
  return Array.from({ length: count }, (_, i) => dayKey(new Date(y, m, 1 + i - offset)));
}
export function reschedule(note, day) {
  return day ? day + (String(note.scheduledAt || '').match(/^[0-9-]{10}([ T]\d\d:\d\d.*)$/)?.[1] || '') : '';
}
export function reviewedEdit(body, range, result) {
  if (!range || !result || result.action !== 'patch' || result.truncated || typeof result.body !== 'string')
    return null;
  const { start, end } = range,
    after = result.body,
    tail = body.slice(end);
  if (
    start < 0 ||
    end <= start ||
    end > body.length ||
    after === body ||
    after.length < start + tail.length ||
    !after.startsWith(body.slice(0, start)) ||
    !after.endsWith(tail)
  )
    return null;
  return { before: body.slice(start, end), after: after.slice(start, after.length - tail.length), body, range };
}
export function memoryContext(record, materials) {
  const parts = [];
  if (record?.enabled && record.text?.trim()) parts.push('【作者写作偏好，仅在符合本次要求时参考】\n' + record.text.slice(0, 1800));
  if (record?.voice?.enabled && record.voice.rule?.trim()) parts.push('【个人文风，仅参考表达方式，不复述样本经历，优先满足本次要求】\n' + record.voice.rule.slice(0, 2400));
  if (!parts.length) return materials;
  const rules = parts.join('\n\n');
  return [materials.slice(0, 60000 - rules.length - 2), rules].filter(Boolean).join('\n\n');
}
export function storedInputs(cache, epoch) {
  const rows = {};
  for (const [id, b] of Object.entries(cache)) {
    if (id.startsWith('new-') && id !== 'new-' + epoch) continue;
    if (!b.text && !b.materials && !b.url && !b.sources?.length) continue;
    rows[id === 'new-' + epoch ? 'new-0' : id] = {
      text: b.text,
      materials: b.materials,
      mode: b.mode,
      url: b.url,
      sources: b.sources,
      platform: b.platform,
      accountId: b.accountId,
    };
  }
  return rows;
}
export function createOrganizer(React, { c, Icon, RootModalPortal, readLocalVault }) {
  const { createElement: h, useState, useEffect, useRef } = React;
  const ic = (kind, size = 15) => h(Icon, { kind, size });
  const base = 'cs-ddb4-organizer-v1:';
  const inputKey = base + 'inputs';
  const btn = (label, action, extra = {}, icon) =>
    h('button', { type: 'button', onClick: action, ...extra }, icon && ic(icon), label);
  function useLocal(name, defaultValue) {
    const key = base + name;
    const [data, set] = useState(() => readLocalVault(key, null) ?? defaultValue);
    const [failed, fail] = useState(false);
    useEffect(() => {
      const reload = () => set(readLocalVault(key, null) ?? defaultValue);
      window.addEventListener('cs-ddb4-restored', reload);
      return () => window.removeEventListener('cs-ddb4-restored', reload);
    }, [key]);
    function save(next) {
      try {
        localStorage.setItem(key, JSON.stringify(next));
        fail(false);
        set(next);
        return true;
      } catch {
        fail(true);
        return false;
      }
    }
    return [data, save, failed];
  }
  function useRecovery(epoch) {
    const [cache, update] = useState(() => readLocalVault(inputKey, null) || {});
    const [status, setStatus] = useState('');
    const initial = useRef(cache['new-0']);
    const latest = useRef(null);
    const saved = useRef(storedInputs(cache, epoch));
    function flush() {
      if (!latest.current) return;
      try {
        const data = storedInputs(latest.current.cache, latest.current.epoch);
        // Avoid overwriting untouched drafts saved in other windows.
        const merged = { ...readLocalVault(inputKey, {}) };
        for (const key of new Set([...Object.keys(data), ...Object.keys(saved.current)])) {
          if (JSON.stringify(saved.current[key]) === JSON.stringify(data[key])) continue;
          if (data[key]) merged[key] = data[key];
          else delete merged[key];
        }
        localStorage.setItem(inputKey, JSON.stringify(merged));
        saved.current = data;
        latest.current = null;
        setStatus(Object.keys(data).length ? 'orgSaved' : '');
      } catch {
        setStatus('orgFailed');
      }
    }
    useEffect(() => {
      window.addEventListener('pagehide', flush);
      document.addEventListener('visibilitychange', flush);
      return () => {
        window.removeEventListener('pagehide', flush);
        document.removeEventListener('visibilitychange', flush);
        flush();
      };
    }, []);
    useEffect(() => {
      latest.current = { cache, epoch };
      const timer = setTimeout(flush, 300);
      return () => clearTimeout(timer);
    }, [cache, epoch]);
    return { cache, update, status, initial: initial.current };
  }
  function Dialog({ title, close, children, t }) {
    return h(RootModalPortal, {
      open: true,
      onEscape: close,
      render: () =>
        h(
          'div',
          { className: c('modal-backdrop') },
          h(
            'section',
            {
              className: c('qa-panel') + ' ' + c('org-dialog'),
              role: 'dialog',
              'aria-modal': true,
              'aria-label': title,
            },
            h('header', null, h('h3', null, title), btn(null, close, { 'aria-label': t('close') }, 'close')),
            h('div', { className: c('org-form') }, children),
          ),
        ),
    });
  }
  function useMemory(account, platform) {
    const [all, save, failed] = useLocal('memory', {});
    const [profiles, saveProfiles, voiceFailed] = useLocal('voices', {});
    const id = platform + ':' + (account?.id || '_');
    return {
      id,
      record: { ...all[id], voice: profiles[id] },
      voiceFailed,
      saveVoice: profile => {
        const next = {...profiles};
        if (profile) next[id] = profile;
        else delete next[id];
        return saveProfiles(next);
      },
      failed,
      save: (record) => {
        const next = { ...all };
        if (record) next[id] = record;
        else delete next[id];
        return save(next);
      },
    };
  }
  function Memory({ memory, account, platform, t, close, selection, learn, canLearn }) {
    const [value, set] = useState(memory.record.text || '');
    const [on, toggle] = useState(!!memory.record.enabled);
    return h(
      Dialog,
      { title: t('orgMemory'), close, t },
      h(
        'strong',
        null,
        t(platform === 'wechat' ? 'platformWechat' : 'platformXhs'),
        ' · ',
        account?.name || t('deskGeneral'),
      ),
      h('p', null, t('orgPrivacy')),
      memory.record.voice && h('label',null,
        h('input',{type:'checkbox',checked:memory.record.voice.enabled,
          onChange:e=>memory.saveVoice({...memory.record.voice,enabled:e.target.checked})}),
        t('qaVoiceEnabled')),
      memory.voiceFailed && h('p',{role:'alert'},t('orgFailed')),
      h('textarea', {
        rows: 7,
        autoFocus: true,
        value,
        maxLength: 1800,
        'aria-label': t('orgMemory'),
        placeholder: t('orgExample'),
        onChange: (e) => set(e.target.value),
      }),
      canLearn &&
        btn(t('orgLearn'), () => set([value, learn()].filter(Boolean).join('\n').slice(0, 1800)), {}, 'studio'),
      account?.voiceDna?.promptRule &&
        btn(
          t('orgVoice'),
          () => set([value, account.voiceDna.promptRule].filter(Boolean).join('\n').slice(0, 1800)),
          {},
          'user',
        ),
      selection &&
        btn(t('orgSample'), () => set([value, selection].filter(Boolean).join('\n').slice(0, 1800)), {}, 'plus'),
      h(
        'label',
        null,
        h('input', { type: 'checkbox', checked: on, onChange: (e) => toggle(e.target.checked) }),
        t('orgEnable'),
      ),
      memory.failed && h('p', { role: 'alert' }, t('orgFailed')),
      h(
        'footer',
        null,
        memory.record.text && btn(t('orgRemove'), () => memory.save(null) && close(), {}, 'trash'),
        btn(t('save'), () => memory.save({ text: value.trim(), enabled: on }) && close(), {
          disabled: !value.trim(),
          'data-main': true,
        }),
      ),
    );
  }
  function Review({ edit, accept, close, t }) {
    const [draft, set] = useState(edit.after);
    return h(
      Dialog,
      { title: t('orgReview'), close, t },
      h('strong', null, t('orgOriginal')),
      h('blockquote', null, edit.before),
      h('strong', null, t('orgSuggestion')),
      h('textarea', {
        value: draft,
        rows: 6,
        'aria-label': t('orgSuggestion'),
        onChange: (e) => set(e.target.value),
      }),
      h(
        'footer',
        null,
        btn(t('cancel'), close),
        btn(t('orgApply'), () => accept(draft), {
          'data-main': true,
          disabled: !draft.trim() || draft === edit.before,
        }),
      ),
    );
  }
  function useIndex() {
    const [items, save, failed] = useLocal('index', {});
    function update(id, patch) {
      return save({ ...items, [id]: { ...items[id], ...patch } });
    }
    return { items, update, failed };
  }
  function Filing({ note, index, t, close, initialDay, model }) {
    const item = index.items[note.id] || {};
    const [folder, setFolder] = useState(item.folder || '');
    const [tags, setTags] = useState(item.tags?.join('，') || '');
    const [day, setDay] = useState(initialDay || note.scheduledAt?.slice(0, 10) || '');
    const [saving, setSaving] = useState(false);
    const [problem, report] = useState(false);
    const folders = [
      ...new Set(
        Object.values(index.items)
          .map((i) => i.folder)
          .filter(Boolean),
      ),
    ];
    return h(
      Dialog,
      { title: t('orgFile'), close, t },
      h('strong', null, note.title || t('untitled')),
      h(
        'label',
        null,
        t('orgFolder'),
        h('input', {
          value: folder,
          list: c('org-folders'),
          maxLength: 36,
          onChange: (e) => setFolder(e.target.value),
        }),
      ),
      h('datalist', { id: c('org-folders') }, ...folders.map((f) => h('option', { key: f, value: f }))),
      h(
        'label',
        null,
        t('orgTags'),
        h('input', { value: tags, maxLength: 160, onChange: (e) => setTags(e.target.value) }),
      ),
      h(
        'label',
        null,
        t('orgDay'),
        h('input', { type: 'date', value: day, onChange: (e) => setDay(e.target.value) }),
      ),
      h('p', null, t('orgLocal')),
      problem && h('p', { role: 'alert' }, t('orgScheduleFailed')),
      index.failed && h('p', { role: 'alert' }, t('orgFailed')),
      h(
        'footer',
        null,
        day && btn(t('orgUnschedule'), () => setDay('')),
        btn(
          t('save'),
          async () => {
            const target = reschedule(note, day);
            if (target !== (note.scheduledAt || '')) {
              setSaving(true);
              const ok = await model.setNoteSchedule(note.id, target);
              setSaving(false);
              report(!ok);
              if (!ok) return;
            }
            if (
              index.update(note.id, {
                folder: folder.trim(),
                tags: [
                  ...new Set(
                    tags
                      .split(/[,，、]/)
                      .map((x) => x.trim())
                      .filter(Boolean),
                  ),
                ],
              })
            )
              close(day);
          },
          { 'data-main': true, disabled: saving },
        ),
      ),
    );
  }
  function Calendar({ state, model, t, onOpen, session }) {
    const index = useIndex();
    const today = dayKey(new Date());
    const [day, select] = useState(session?.current.day || today),
      [editing, edit] = useState(null),
      [title, setTitle] = useState(''),
      [platform, choose] = useState('xiaohongshu');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
      if (session) session.current.day = day;
    }, [day, session]);
    const [scheduleError, setScheduleError] = useState(false);
    const date = new Date(day + 'T12:00:00'),
      month = day.slice(0, 7);
    const shift = (step) => select(dayKey(new Date(date.getFullYear(), date.getMonth() + step, 1)));
    const byDay = new Map();
    for (const note of state.notes) {
      const d = note.scheduledAt?.slice(0, 10);
      if (d) {
        if (!byDay.has(d)) byDay.set(d, []);
        byDay.get(d).push(note);
      }
    }
    const cn = t('platformXhs') === '小红书';
    const current = byDay.get(day) || [];
    const add = async () => {
      if (!title.trim() || busy) return;
      setBusy(true);
      try {
        const note = await model.create({ title: title.trim(), platform });
        if (note) {
          setTitle('');
          const ok = await model.setNoteSchedule(note.id, day);
          setScheduleError(!ok);
          if (!ok) edit(note);
        }
      } finally {
        setBusy(false);
      }
    };
    return h(
      'section',
      { className: c('page') + ' ' + c('org-calendar') },
      h(
        'header',
        null,
        h('h2', null, t('orgCalendar')),
        h(
          'div',
          null,
          btn(null, () => shift(-1), { 'aria-label': t('orgPrev') }, 'left'),
          h('strong', null, date.toLocaleDateString(cn ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'long' })),
          btn(null, () => shift(1), { 'aria-label': t('orgNext') }, 'right'),
          btn(t('orgToday'), () => select(today)),
        ),
      ),
      h(
        'div',
        { className: c('org-layout') },
        h(
          'div',
          { className: c('org-month') },
          ...(cn ? '一 二 三 四 五 六 日' : 'Mon Tue Wed Thu Fri Sat Sun')
            .split(' ')
            .map((w) => h('small', { key: w }, w)),
          ...monthDays(date).map((d) => {
            const list = byDay.get(d) || [];
            return h(
              'button',
              {
                key: d,
                type: 'button',
                'aria-label': d + ' ' + list.length,
                'aria-pressed': d === day,
                'data-other': !d.startsWith(month),
                'data-today': d === today,
                onClick: () => select(d),
                onDragOver: (e) => e.preventDefault(),
                onDrop: async (e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData('application/x-quillaxis');
                  const note = state.notes.find((n) => n.id === id);
                  if (!note) return;
                  const ok = await model.setNoteSchedule(id, reschedule(note, d));
                  if (ok) select(d);
                  setScheduleError(!ok);
                },
              },
              h('b', null, +d.slice(-2)),
              ...list.slice(0, 2).map((n) =>
                h(
                  'span',
                  {
                    key: n.id,
                    draggable: true,
                    title: n.title,
                    'data-p': n.platform,
                    onDragStart: (e) => e.dataTransfer.setData('application/x-quillaxis', n.id),
                  },
                  n.title || t('untitled'),
                ),
              ),
              list.length > 2 && h('em', null, '+', list.length - 2),
            );
          }),
        ),
        h(
          'aside',
          { className: c('org-form') },
          h('h3', null, day),
          ...current.map((n) =>
            h(
              'div',
              { key: n.id, className: c('org-event') },
              btn(n.title || t('untitled'), () => onOpen(n.id)),
              btn(null, () => edit(n), { 'aria-label': t('orgFile') }, 'calendar'),
            ),
          ),
          !current.length && h('p', null, t('orgEmpty')),
          h(
            'select',
            {
              'aria-label': t('orgPick'),
              value: '',
              onChange: (e) => {
                if (e.target.value) edit(state.notes.find((n) => n.id === e.target.value));
              },
            },
            h('option', { value: '' }, t('orgPick')),
            ...state.notes.map((n) =>
              h('option', { key: n.id, value: n.id }, (n.scheduledAt || '') + ' ' + (n.title || t('untitled'))),
            ),
          ),
          h('hr'),
          h('strong', null, t('orgNew')),
          h('input', {
            placeholder: t('orgTopic'),
            'aria-label': t('orgTopic'),
            value: title,
            maxLength: 180,
            onChange: (e) => setTitle(e.target.value),
          }),
          h(
            'select',
            { 'aria-label': t('accountPlatformLabel'), value: platform, onChange: (e) => choose(e.target.value) },
            h('option', { value: 'xiaohongshu' }, t('platformXhs')),
            h('option', { value: 'wechat' }, t('platformWechat')),
          ),
          btn(t('orgAdd'), add, { 'data-main': true, disabled: busy || !title.trim() }, 'plus'),
          h('p', null, t('orgLocal')),
          scheduleError && h('p', { role: 'alert' }, t('orgScheduleFailed')),
          index.failed && h('p', { role: 'alert' }, t('orgFailed')),
        ),
      ),
      editing &&
        h(Filing, {
          note: editing,
          t,
          index,
          model,
          initialDay: day,
          close: (next) => {
            if (typeof next === 'string') {
              setScheduleError(false);
              if (next) select(next);
            }
            edit(null);
          },
        }),
    );
  }
  return { useRecovery, useMemory, useIndex, useLocal, Calendar, Filing, Memory, Review };
}
