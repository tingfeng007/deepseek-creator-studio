import { createDataCenter, snapshotPoints } from './data-center.js';
import { sourcePreferenceKey,suggestSourceCategory } from './smart-shelf.js';
import { createVoicePanel } from './voice-client.js';
import { createSeriesPanel } from './series-client.js';
import { atelierKey, shelfItems, duplicateClipping, shelfView, proseSignals } from './atelier.js';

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

  function Shelf({ clip, tr, account, state, model, note, input, attach, prompt, report }) {
    const key = atelierKey(account?.id);
    const [items, setItems] = useState(() => shelfItems(readLocalVault(key, [])));
    const pref=sourcePreferenceKey(account?.id);
    const [automatic,setAutomatic]=useState(()=>readLocalVault(pref,true));
    const [query, setQuery] = useState('');
    const [title, setTitle] = useState(clip ? (note?.title||'').slice(0,200) : '');
    const [text, setText] = useState(clip||'');
    const [kind, setKind] = useState('reference');
    const [editing, setEditing] = useState(clip?{}:null);
    const [removing, setRemoving] = useState(null);
    const [url, setUrl] = useState('');
    const [busy, setBusy] = useState(false);
    const [scope, setScope] = useState('local');
    const [category, setCategory] = useState('');
    const [group, setGroup] = useState('');
    const [type, setType] = useState('');
    const [limit, setLimit] = useState(12);
    const [allowed, allowDuplicate] = useState('');
    const [suggestion,suggest]=useState('');
    useEffect(()=>{
      suggest('');
      if(category.trim()||kind==='prompt'||!text.trim())return;
      const timer=setTimeout(()=>suggest(suggestSourceCategory(items,title,text,tr(false,true))),320);
      return ()=>clearTimeout(timer);
    },[category,kind,title,text,items]);
    const editor = React.useRef(null);
    const general = tr('公共资料', 'General');
    const brief = (input?.trim() || note?.title || note?.idea || '').slice(0,240);
    const sources = useMemo(() => {
      if(scope === 'local') return items;
      const libraries = [{id:'',name:general}, ...state.accounts];
      return items.concat(libraries.filter(a => atelierKey(a.id) !== key).flatMap(a =>
        shelfItems(readLocalVault(atelierKey(a.id), [])).map(item => ({ ...item, owner:a.name || general, sourceKey:atelierKey(a.id) }))));
    }, [items, scope, key, state.accounts, general]);
    const categories = list => [...new Set(list.map(item=>item.category).filter(Boolean))];
    const results = useMemo(() => shelfView(sources, {query, category:group, type, brief}), [sources,query,group,type,brief]);
    const duplicate = useMemo(() => duplicateClipping(items,text,editing), [items,text,editing]);
    useEffect(() => { setLimit(12); setRemoving(null); }, [scope,query,group,type]);
    useEffect(() => { if (editing) editor.current?.scrollIntoView({block:'nearest'}); }, [editing]);
    const clearFilters = () => { setQuery(''); setGroup(''); setType(''); };
    const reset = () => {
      setEditing(null);
      setCategory('');
      setKind('reference');
      allowDuplicate('');
      report('');
      setTitle('');
      setText('');
      setUrl('');
    };
    const store = (list) => {
      try {
        const existing = JSON.parse(localStorage.getItem(key) ?? '[]');
        if (!Array.isArray(existing) || JSON.stringify(shelfItems(existing)) !== JSON.stringify(shelfItems(items)))
          return report(tr('资料已在其他窗口更改，请复制未保存内容后重新打开。','Sources changed elsewhere. Copy your edits and reopen.'));
        localStorage.setItem(key, JSON.stringify(list));
        setItems(list);
        window.dispatchEvent(new Event('cs-ddb4-shelf'));
        reset();
        report('');
        clearFilters();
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
      if (duplicate && allowed !== text) { allowDuplicate(text); return; }
      const next = { ...(category.trim() ? {category:category.trim()} : {}), title: title.trim() || text.trim().slice(0, 36), text: text.trim(), prompt: kind === 'prompt' };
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
        h('label',null,h('input',{type:'checkbox',checked:automatic,onChange:e=>{
          try{
            localStorage.setItem(pref,JSON.stringify(e.target.checked));
            setAutomatic(e.target.checked);
            window.dispatchEvent(new Event('cs-ddb4-shelf'));
          }catch{report(tr('推荐偏好保存失败。','Cannot save preference.'));}
        }}),tr('写作时推荐素材','Suggest while writing')),
        field(tr('搜索标题、正文或分类', 'Search title, text or category'), query, setQuery, { type: 'search' }),
        btn(tr('按选题查找', 'Match brief'), () => setQuery(brief), {
          disabled: !brief,
        }),
        btn(tr('新增资料', 'Add source'), () => {
          reset();
          setScope('local'); setEditing({});
        }, { ...primary, disabled:busy || !!editing || !!text }),
      ),
      line(
        select(tr('检索范围','Search scope'), [['local',tr('当前资料库','Current library')],['all',tr('全部账号与公共资料','All accounts and general')]],scope,value=>{setScope(value);setGroup('');},busy || !!editing || !!text),
        select(tr('分类筛选','Category filter'),[['',tr('全部分类','All categories')],...categories(sources).map(name=>[name,name])],group,setGroup),
        select(tr('资料筛选','Type filter'),[['',tr('全部类型','All types')],['reference',tr('资料','Sources')],['prompt',tr('提示词','Prompts')]],type,setType),
        (query || group || type) && btn(tr('清空筛选','Reset'),clearFilters),
      ),
      (editing || (!items.length && scope==='local')) &&
        h(
          'div',
          { className: c('qa-box'), ref:editor },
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
            field(tr('分类（可选）','Category (optional)'),category,setCategory,{maxLength:40,list:'cs-ddb4-source-groups'}),
            h('datalist',{id:'cs-ddb4-source-groups'},...categories(items).map(name=>h('option',{key:name,value:name}))),
          ),
          suggestion && !category.trim() && line(btn(tr('采用建议分类 · ','Apply category · ')+suggestion,()=>setCategory(suggestion))),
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
            btn(tr('取消', 'Cancel'), reset, {disabled:busy}),
            btn(duplicate && allowed===text ? tr('仍然保存','Save anyway') : tr('保存到本机', 'Save locally'), save, { ...primary, disabled: busy || !text.trim() }),
          ),
          duplicate && h('p',{role:'status'},tr('当前库已有相同正文：','Same content in this library: '),duplicate.title,tr('。继续保存会保留两条记录。',' Both records will be kept.')),
        ),
      (sources.length>0 || scope==='all') && hint(tr('匹配 ','Matches: ')+results.length+(scope==='all'?tr(' · 其他库仅可预览和引用',' · Other libraries are read-only') : '')),
      (sources.length>0 || scope==='all') &&
        !results.length &&
        hint(tr('没有找到相关资料，试试更短的关键词。', 'No matches. Try a shorter query.')),
      ...results.slice(0,limit).map(({ item, start, excerpt, recommended }, i) =>
        h(
          'article',
          { key: JSON.stringify([item.sourceKey, item.title, i, query, scope, group, type]), className: c('qa-box') },
          line(
            recommended && h('small',{className:c('source-match')},tr('选题相关','Relevant')),
            h('strong', null, item.title),
            item.category && h('small',null,item.category),
            scope==='all' && h('small',null,item.owner || account?.name || general),
            h('small', null, item.prompt ? tr('提示词', 'Prompt') : tr('资料', 'Source')),
          ),
          h('p', null, start ? '…' : '', excerpt.slice(0, 180), start + 180 < item.text.length ? '…' : ''),
          item.text.length>180 && h('details', {className:c('source-preview')},h('summary',null,tr('查看全文','Full text')),h('p',null,item.text)),
          line(
            !item.sourceKey && !editing && btn(tr('编辑', 'Edit'), () => {
              setCategory(item.category || '');
              setEditing(item);
              setTitle(item.title);
              setText(item.text);
              setKind(item.prompt ? 'prompt' : 'reference');
            }),
            !item.sourceKey && !editing && (removing === item
              ? h(
                  React.Fragment,
                  null,
                  btn(tr('取消', 'Cancel'), () => setRemoving(null)),
                  btn(tr('确认移除', 'Confirm removal'), () => {
                    store(items.filter((x) => x !== item));
                    setRemoving(null);
                  }),
                )
              : btn(tr('移除', 'Remove'), () => setRemoving(item))),
            !editing && (item.prompt
              ? btn(tr('追加到输入框', 'Append to brief'), () => prompt(item.text), primary)
              : btn(
                  item.text.length > 1200 ? tr('引用匹配片段', 'Attach excerpt') : tr('引用资料', 'Attach'),
                  () => attach('【' + item.title + '】\n' + excerpt),
                  primary,
                )),
          ),
        ),
      ),
      results.length>limit && btn(tr('显示更多','Show more'),()=>setLimit(limit+12)),
    );
  }

  const VoicePanel=createVoicePanel(React,{c,btn,field,hint,line,primary,analyzeVoiceSamplesLocal});
  function StyleReview({ tr, note, input, account, prompt, items, memory, model, state, platform, hold }) {
    const [body, setBody] = useState(() => (note?.body || input || '').replace(/\r\n?/g,'\n'));
    const editor = React.useRef(null);
    const [group, choose] = useState('all');
    const [limit, more] = useState(10);
    const locate = ({start,end}) => {
      const field = editor.current;
      field.focus({preventScroll:true});
      field.setSelectionRange(start,end);
      field.scrollIntoView({block:'center'});
      // Measure wrapping at the actual text width, including manual line breaks.
      const mirror = field.cloneNode();
      mirror.removeAttribute('id');
      mirror.setAttribute('aria-hidden','true');
      Object.assign(mirror.style,{position:'absolute',visibility:'hidden',height:'0',minHeight:'0',width:field.offsetWidth+'px',overflowY:'scroll'});
      field.after(mirror);
      mirror.value = field.value.slice(0,start)+'|';
      field.scrollTop = Math.max(0,mirror.scrollHeight-field.clientHeight/2);
      mirror.remove();
    };
    const signals = useMemo(() => proseSignals(body), [body]);
    const [samples, setSamples] = useState([]);
    const dna = useMemo(
      () => (samples.length ? analyzeVoiceSamplesLocal(samples.map(x=>x.text)) :
        memory.record.voice?.enabled ? {...memory.record.voice,promptRule:memory.record.voice.rule} : account?.voiceDna),
      [samples, account, memory.record.voice],
    );
    const actions = {
      opening: tr('连续三句开头相似。保留有意的排比，或换一个主语。','Three similar openings. Keep deliberate parallelism or vary the subject.'),
      premise: tr('开篇直接给出结论，检查是否缺少前提。','Check whether the opening conclusion needs a premise.'),
      transition: tr('前后两句连续使用连接词，检查转折或因果关系。','Check the adjacent transitions for a clear contrast or cause.'),
      pair: tr('出现了“一方面”，检查另一面是否交代清楚。','Check whether the other side of this argument is covered.'),
      repeat: tr('句子重复，考虑删去一处', 'Repeated sentence. Keep one occurrence.'),
      filler: tr('删去套话，直接写场景或判断', 'Start with the scene or claim.'),
      abstract: tr('用具体动作和结果解释概念', 'Describe the action and outcome.'),
      claim: tr('核对依据，写明适用条件', 'Check evidence and qualify the claim.'),
      long: tr('句子偏长，尝试按意思拆分', 'Split this long sentence.'),
    };
    const groups = [
      ['all',tr('全部','All')],
      ['style',tr('套话与空泛','Stock phrases'),['filler','abstract']],
      ['repeat',tr('重复表达','Repetition'),['repeat','opening']],
      ['flow',tr('逻辑衔接','Flow'),['premise','transition','pair']],
      ['clarity',tr('断言与长句','Clarity'),['claim','long']],
    ];
    const visible = reasons => reasons ? signals.issues.filter(x=>reasons.includes(x.reason)) : signals.issues;
    const filtered = visible(groups.find(g=>g[0]===group)[2]);
    const source = body === note?.body || body === input ? '' : body;
    const reviewFlow = () => prompt([
      tr('请只审阅这篇稿件的逻辑，不改写全文。先概括中心结论，再逐段核查论点与证据是否匹配、因果是否成立、概念是否前后一致、段落间是否缺少过渡。只列出有原文依据的关键问题，最多 5 条。每条标明段落、引用原句、说明缺口，给出具体的补证建议或过渡句。不虚构数据，无法核实的事实标注待核实。若没有明显问题，请直接说明。',
        'Review the argument without rewriting the draft. Summarize its central claim. Check evidence, causality, consistency and transitions. Report up to five supported issues with paragraph number, quotation, gap and a specific fix. Flag unverifiable claims, never invent data, and say if no significant issues are found.'),
      source,
    ].filter(Boolean).join('\n\n'));
    const polish = issue => prompt([
      tr('只修改目标句，保留事实、语气和原意。先给出修改稿，再简述理由。若缺少依据，请指出缺口，不虚构细节。','Revise only the target sentence, preserving facts and tone. Give the revision and a short reason. Flag missing evidence without inventing details.'),
      dna?.promptRule,
      actions[issue.reason],
      issue.related && tr('对照句：','Compare: ')+issue.related.text.slice(0,500),
      tr('目标句：','Target: ')+issue.text,
    ].filter(Boolean).join('\n'));
    const refs = items.filter((x) => !x.prompt && x.text.length >= 40);
    return h(
      'section',
      null,
      hint(
        tr(
          '本机检查写作习惯，不判断是否由 AI 生成。此处编辑的是临时副本，关闭前可导出修改。',
          'Local editing hints cannot identify AI authorship. Export changes before closing this temporary draft.',
        ),
      ),
      field(tr('粘贴或编辑待检查的正文', 'Paste or edit your draft'), body, value => { setBody(value); more(10); }, { ref:editor, rows: 6, maxLength: 200000 }),
      stats([
        [tr('句数', 'Sentences'), signals.count],
        [tr('平均句长', 'Avg. length'), signals.average],
        [tr('样本句长', 'Sample length'), dna?.avgSentenceLen ?? '—'],
        [tr('编辑建议', 'Suggestions'), signals.issues.length],
      ]),
      h(VoicePanel,{key:memory.id,tr,model,state,account,platform,memory,items:refs,body,hold,samples,setSamples}),
      dna && hint([dna.cadence, dna.argumentStyle].filter(Boolean).join(' · ')),
      line(
        btn(tr('加入 AI 逻辑审阅要求','Append AI logic review'), reviewFlow, {disabled:!body.trim()}),
        btn(tr('导出副本','Export copy'), () => downloadTextFile('quillaxis-review.txt',body,'text/plain;charset=utf-8'), {disabled:!body.trim()}),
        h('small',null,tr('手动发送后才会调用模型','AI runs only when you send.'))),
      h('div',{className:c('review-tabs'),role:'group','aria-label':tr('建议分类','Filter suggestions')},
        ...groups.map(([id,label,reasons])=>btn(label+' '+visible(reasons).length,()=>{choose(id);more(10);},{key:id,'aria-pressed':group===id}))),
      body.trim() && !filtered.length && hint(tr('当前范围没有匹配的提示。','No matching hints in this view.')),
      ...filtered.slice(0,limit).map((issue) =>
        h('article',{className:c('qa-box'),key:issue.start+'-'+issue.reason},
          line(h('small',null,tr('第 ','Sentence ')+issue.number+tr(' 句','')),
            issue.evidence && h('b',{className:c('review-hit')},issue.evidence),
            h('strong',null,actions[issue.reason])),
          h('p',null,issue.text.length>260?issue.text.slice(0,260)+'…':issue.text),
          line(btn(tr('定位原句','Locate'),()=>locate(issue)),
            issue.related && btn(tr('对照第 ','Compare #')+issue.related.number+tr(' 句',''),()=>locate(issue.related)),
            btn(tr('加入单句润色要求','Append sentence brief'),()=>polish(issue))))),
      filtered.length>limit && btn(tr('再看 10 条','Show 10 more'),()=>more(limit+10)),
      hint(tr('润色要求只加入输入框，发送前可以修改。整体润色会带上当前筛选的前 6 条建议。','Review the brief before sending. The full revision includes the first six filtered suggestions.')),
      line(
        btn(
          tr('加入整体润色要求', 'Append revision brief'),
          () =>
            prompt(
              [
                tr(
                  '请润色以下文字，保留事实和个人语气。避免套话，写清动作和结果，不补造经历或数据。',
                  'Polish this text. Keep my voice and facts. Use specific actions without inventing details.',
                ),
                dna?.promptRule,
                ...filtered.slice(0, 6).map((x) => actions[x.reason] + ' ' + x.text.slice(0, 60)),
                source,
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

  function SnapshotEditor({tr,model,current,report,saving,setSaving}) {
    const [draft,setDraft]=useState(null);
    const [values,setValues]=useState({});
    const [saved,showSaved]=useState(false);
    const wc=current.platform==='wechat';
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
    const [metric,chooseMetric]=useState('views');
    const points=snapshotPoints(history,metric);
    const percent=fields.find(([key])=>key===metric)?.[1].includes('%');
    const max = Math.max(1, ...points.map(x=>x.value||0));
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
        showSaved(true);
        setValues(next.metrics);
      } catch (err) {
        report(err.message);
      } finally {
        setSaving(false);
      }
    };
    return h('section',null,
      saved && h('small',{role:'status'},tr('已保存本次快照','Snapshot saved')),
      draft &&
        draft.id === current?.id &&
        h(
          'form',
          { onSubmit: submit, className: c('qa-box'),onChange:e=>{if(e.target.tagName!=='SELECT')showSaved(false);} },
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
                  required: k === 'views',disabled:saving,
                }),
              ),
            ),
          ),
          field(tr('复盘心得', 'Notes'), values.memo || '', (memo) => setValues({ ...values, memo }), {
            rows: 2,
            maxLength: 2000, disabled:saving,
          }),
          line(
            h('button', { type: 'submit', ...primary, disabled: saving }, tr('保存本次快照', 'Save snapshot')),
            hint(tr('保留最近 90 条历史记录', 'Keeps up to 90 earlier records')),
          ),
          !!history.length && h('details',{open:true},
            h('summary',null,tr('快照趋势','Snapshot history')+' · '+history.length),
            line(select(tr('趋势指标','History metric'),fields,metric,chooseMetric)),
            ...points.map(({value,change,at},i)=>h('div',{className:c('qa-rank'),key:i},
              h('span',null,at?/^\d{4}-\d\d-\d\d$/.test(at)?at:new Date(at).toLocaleString():'—'),
              value===null?h('span'):h('meter',{min:0,max,value}),
              value===null?'—':value.toLocaleString()+(percent?'%':''),
              change!==null&&h('small',null,tr('较上次 ','Change ')+(change>0?'+':'')+change.toLocaleString(undefined,{maximumFractionDigits:2})+(percent?tr(' 个百分点',' pp'):''))))),
        ),
    );
  }

  const DataDesk=createDataCenter(React,{c,btn,line,hint,primary,select,field,downloadTextFile,SnapshotEditor});
  const Series = createSeriesPanel(React,{c,btn,line,hint,primary,field,select,readLocalVault});
  return function Atelier({
    onOpenNote, memory, clip, standalone=false,session,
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
    const [working, hold] = useState(false);
    const [visited, setVisited] = useState([]);
    useEffect(() => {
      setVisited((ids) => (!pane ? [] : ids.includes(pane) ? ids : [...ids, pane]));
    }, [pane]);
    const tr = (zh, en) => (t('platformXhs') === '小红书' ? zh : en);
    const label = { series:t('qaSeries'), shelf: t('qaShelf'), style: t('qaStyle'), data: t('qaData'), compare: t('qaCompare') };
    const props = {
      tr,
      note,
      state,
      model,
      input,
      account,
      platform,
      report,
      hold, t, memory, clip, standalone,session,
      visit: id=>{close();onOpenNote(id);},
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
    if(standalone)return h('section',{className:c('qa-panel')+' '+c('dc-page')},
      h('div',{className:c('dc-title')},h('h2',null,tr('创作数据中心','Creator analytics')),
        h('small',null,tr('本机作品与手动录入的快照','Local posts and manual snapshots'))),
      error&&h('p',{role:'alert'},error),h(DataDesk,props));
    return h(RootModalPortal, {
      open: !!pane,
      onEscape: working ? ()=>{} : close,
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
              btn(h(Icon, { kind: 'close', size: 18 }), close, { disabled:working,'aria-label': t('close') }),
            ),
            h(
              'nav',
              null,
              ...Object.entries(label).map(([id, name]) =>
                btn(name, () => open(id), { disabled:working,key: id, 'aria-pressed': id === pane }),
              ),
            ),
            error && h('p', { role: 'alert' }, error),
            h(
              'div',
              { className: c('qa-body'), key: memory.id },
              ...Object.entries({ series:Series, shelf: Shelf, style: StyleReview, data: DataDesk, compare: Comparison }).map(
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
