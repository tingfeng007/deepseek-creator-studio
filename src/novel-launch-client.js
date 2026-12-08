import { NOVEL_GENRES, NOVEL_PLATFORMS, NOVEL_READER_RESEARCH, NOVEL_SHORT_PLATFORMS, NOVEL_SHORT_SCALES, NOVEL_SHORT_TOTAL_PRESETS, novelPlanShortLength, novelPresetGuide, novelPresetLabel, novelShortPlatformGuide, rankNovelGenres } from './novel-presets.js';

export function createNovelLaunchPanel({ React, h, c, Button, Icon, Field }) {
  const { useEffect, useRef, useState } = React;
  const FLAVOR_KEYS = ['fast', 'farming', 'twist', 'comeback', 'grounded', 'infogap', 'nogold'];
  const SHORT_FLAVOR_KEYS = ['hook300', 'bigtwist', 'payoff', 'angst', 'identity', 'rules', 'grounded'];
  const SHORT_SCALE_KEYS = ['quick', 'single', 'standard', 'long'];
  const POV_LABEL_KEYS = { first: 'novelPovFirst', 'third-limited': 'novelPovLimited', 'third-omniscient': 'novelPovOmniscient' };
  const SPARKS = [
    { key: '1', genreId: 'speculative', platformId: 'fanqie' },
    { key: '2', genreId: 'mystery', platformId: 'qidian' },
    { key: '3', genreId: 'slice', platformId: 'fanqie' },
  ];
  const SHORT_SPARKS = [
    { key: '1', genreId: 'speculative', platformId: 'fanqie' },
    { key: '2', genreId: 'romance', platformId: 'qimao' },
    { key: '3', genreId: 'mystery', platformId: 'fanqie' },
  ];
  return function NovelLaunchPanel({ t, request, draft, result, trialRound = 0, busy, inputRef, onChange, onGenerate, onUse, onCreateAndPlan, onManual }) {
    const [market, setMarket] = useState({ sources: [], scope: null });
    const [refreshing, setRefreshing] = useState(false);
    const [marketError, setMarketError] = useState(false);
    const [marketStaleHost, setMarketStaleHost] = useState(false);
    const [reload, setReload] = useState(null);
    const usedReload = useRef(null);
    const uiLanguage = t('novelLanguageDefault');
    const useSources = draft.useMarket && draft.platformId !== 'independent';
    const scope = draft.platformId;
    useEffect(() => {
      if (!useSources) { setRefreshing(false); return; }
      const controller = new AbortController();
      setRefreshing(true);
      setMarketError(false);
      setMarketStaleHost(false);
      const refresh = reload?.scope === scope && usedReload.current !== reload;
      if (refresh) usedReload.current = reload;
      request({ action: 'novel.market', platformId: scope, refresh }, controller.signal)
        .then(data => { if (!controller.signal.aborted) setMarket({ ...data, scope }); })
        .catch(err => {
          if (!controller.signal.aborted) {
            if (/Invalid discriminator value/i.test(String(err?.message || ''))) setMarketStaleHost(true);
            else setMarketError(true);
          }
        })
        .finally(() => { if (!controller.signal.aborted) setRefreshing(false); });
      return () => controller.abort();
    }, [request, scope, useSources, reload]);

    const isShort = draft.format === 'short';
    const clampInt = (val, min, max, fallback) => {
      const n = Math.round(Number(val));
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };
    const shortSections = clampInt(draft.customChapterCount, 1, 24, 4);
    const shortPerSection = clampInt(draft.customTarget, 500, 10000, uiLanguage === 'en' ? 1200 : 2000);
    const shortTotalValue = draft.customTotal === '' ? '' : clampInt(draft.customTotal, 0, 240000, shortSections * shortPerSection);
    const shortTotalDisplay = Number(shortTotalValue) > 0 ? Number(shortTotalValue) : shortSections * shortPerSection;
    const shortPresets = NOVEL_SHORT_TOTAL_PRESETS[uiLanguage] || NOVEL_SHORT_TOTAL_PRESETS.zh;
    const serialPresets = uiLanguage === 'en' ? [1200, 2000, 3000, 4000] : [2000, 3000, 4000, 5000];
    const sources = useSources && market.scope === scope ? market.sources : [];
    const rankedGenres = rankNovelGenres({ platformId: scope, idea: draft.idea, sources, useResearch: useSources });
    const topGenres = rankedGenres.slice(0, 4);
    const selectedPlatform = isShort && NOVEL_SHORT_PLATFORMS[scope] ? NOVEL_SHORT_PLATFORMS[scope] : NOVEL_PLATFORMS[scope];
    const selectedGenre = NOVEL_GENRES[draft.genreId];
    const name = preset => novelPresetLabel(preset, uiLanguage);
    const sourceName = source => uiLanguage === 'zh' ? source.label : source.english;
    const option = (id, label) => h('option', { key: id, value: id }, label);
    const sourceLink = (source, label = sourceName(source)) => h('a', { href: source.url, target: '_blank', rel: 'noopener noreferrer' }, label);
    const observedDate = item => item.observedAt ? new Date(item.observedAt).toLocaleString(uiLanguage === 'zh' ? 'zh-CN' : 'en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const select = (key, label, options) => h(Field, { label, key }, h('select', {
      disabled: busy, value: draft[key], onChange: event => onChange(key, event.target.value),
    }, ...options));
    const creativeNote = String(draft.creativeNote || '');
    const activeFlavorKeys = isShort ? SHORT_FLAVOR_KEYS : FLAVOR_KEYS;
    const activeSparks = isShort ? SHORT_SPARKS : SPARKS;
    const platformEntries = isShort
      ? [
          ...['fanqie', 'qimao', 'independent'].map(id => [id, NOVEL_SHORT_PLATFORMS[id]]),
          ...Object.entries(NOVEL_PLATFORMS).filter(([id]) => !['fanqie', 'qimao', 'independent'].includes(id)),
        ]
      : Object.entries(NOVEL_PLATFORMS);
    const toggleFlavor = flavorLabel => {
      const sep = uiLanguage === 'zh' ? '、' : ', ';
      const parts = creativeNote.split(/[、,，]+/).map(s => s.trim()).filter(Boolean);
      const next = parts.includes(flavorLabel)
        ? parts.filter(p => p !== flavorLabel)
        : [...parts, flavorLabel];
      onChange('creativeNote', next.join(sep).slice(0, 400));
    };

    const sourcePanel = useSources && h('details', { className: c('novel-market') },
      h('summary', null, t('novelMarketSources'), h('small', null, refreshing ? t('novelMarketLoading')
        : marketStaleHost ? t('novelMarketBuiltinMode')
        : t('novelMarketAvailable', { count: sources.filter(source => source.status !== 'unavailable').length }))),
      h('div', { className: c('novel-market-body') },
        h('div', { className: c('row') }, h('p', { className: c('muted') }, t('novelMarketScope')),
          !marketStaleHost && h(Button, { small: true, disabled: refreshing, onClick: () => setReload({ scope }) }, h(Icon, { kind: 'refresh', size: 14 }), t('novelMarketRefresh'))),
        marketStaleHost && h('p', { className: c('muted'), role: 'status' }, t('novelMarketStaleHost')),
        marketError && !marketStaleHost && h('p', { className: c('muted'), role: 'status' }, t('novelMarketFallback')),
        sources.length > 0 && h('ul', { className: c('novel-market-list') }, ...sources.map(source => h('li', { key: source.id },
          h('div', { className: c('row') }, sourceLink(source), h('small', { className: c('novel-market-status') }, t('novelMarketState_' + source.status))),
          h('small', { className: c('muted') }, [uiLanguage === 'zh' ? source.scope : source.scopeEnglish, source.period,
            source.sampleSize ? t(source.kind === 'rank' ? 'novelMarketRankCount' : 'novelMarketCategoryCount', { count: source.sampleSize }) : '', observedDate(source)].filter(Boolean).join(' · ')),
          source.categories.length > 0 && h('p', null, source.categories.slice(0, 4).map(entry => name(NOVEL_GENRES[entry.genreId])).join(' · '))))),
        h('p', { className: c('novel-market-research') }, sourceLink(NOVEL_READER_RESEARCH, name(NOVEL_READER_RESEARCH)), ' · ', NOVEL_READER_RESEARCH.date)));

    const proposals = result?.proposals || [];
    return h('div', { className: c('novel-desk-body') + ' ' + c('novel-launch') },
      h('div', { className: c('novel-format-switch'), role: 'tablist', 'aria-label': t('novelFormatLabel') },
        h('button', {
          type: 'button', role: 'tab', 'aria-selected': !isShort, disabled: busy,
          className: c('novel-format-tab') + (!isShort ? ' ' + c('novel-format-tab-active') : ''),
          onClick: () => onChange('format', 'serial'),
        }, t('novelFormatSerialTab')),
        h('button', {
          type: 'button', role: 'tab', 'aria-selected': isShort, disabled: busy,
          className: c('novel-format-tab') + (isShort ? ' ' + c('novel-format-tab-active') : ''),
          onClick: () => onChange('format', 'short'),
        }, t('novelFormatShortTab'))),
      isShort && h('p', { className: c('novel-short-banner') }, t('novelShortBannerHint')),
      h(Field, { label: t(isShort ? 'novelShortLaunchIdea' : 'novelLaunchIdea') }, h('textarea', {
        className: c('novel-launch-idea'), rows: 4, ref: inputRef, value: draft.idea, disabled: busy, maxLength: 4200,
        placeholder: t(isShort ? 'novelShortLaunchIdeaHint' : 'novelLaunchIdeaHint'),
        onChange: event => onChange('idea', event.target.value),
        onKeyDown: event => {
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing && !busy && draft.idea.trim().length >= 2) {
            event.preventDefault();
            onGenerate();
          }
        },
      })),
      !draft.idea.trim() && h('div', { className: c('novel-sparks') },
        h('small', { className: c('muted') }, t('novelLaunchSparksLabel')),
        ...activeSparks.map(sp => h(Button, {
          key: sp.key, small: true, subtle: true, disabled: busy,
          onClick: () => {
            onChange('idea', t((isShort ? 'novelShortSpark' : 'novelLaunchSpark') + sp.key + 'Idea'));
            if (draft.genreId === 'auto') onChange('genreId', sp.genreId);
            if (draft.platformId === 'auto') onChange('platformId', sp.platformId);
          },
        }, h(Icon, { kind: 'spark', size: 12 }), t((isShort ? 'novelShortSpark' : 'novelLaunchSpark') + sp.key + 'Title')))),
      h('div', { className: c('novel-launch-selects') },
        select('platformId', t('novelLaunchPlatform'), [option('auto', t('novelLaunchAutoPlatform')), ...platformEntries.map(([id, preset]) => option(id, name(preset)))]),
        select('genreId', t('novelLaunchGenre'), [option('auto', t('novelLaunchAutoGenre')), ...rankedGenres.map(id => option(id, name(NOVEL_GENRES[id])))]),
        select('language', t('novelField_language'), [option('zh', t('novelLanguageZh')), option('en', t('novelLanguageEn'))])),
      isShort
        ? h('div', { className: c('novel-length-box') },
            h('div', { className: c('novel-length-head') },
              h('strong', null, t('novelCustomLengthTitle')),
              h('small', { className: c('muted') }, t('novelCustomLengthLive', {
                sections: shortSections,
                target: shortPerSection.toLocaleString(),
                total: (shortSections * shortPerSection).toLocaleString(),
              }))),
            h('div', { className: c('novel-length-grid') },
              h(Field, { label: t('novelCustomTotalLabel'), key: 'customTotal' }, h('input', {
                type: 'number', min: 500, max: 240000, step: 100, disabled: busy,
                value: draft.customTotal ?? shortTotalDisplay,
                onChange: event => {
                  const raw = event.target.value;
                  if (raw === '') { onChange('customTotal', ''); return; }
                  const n = Number(raw);
                  if (!Number.isFinite(n) || n < 500) { onChange('customTotal', raw); return; }
                  const plan = novelPlanShortLength(n, uiLanguage);
                  onChange('shortLength', { total: Math.round(n), chapterCount: plan.chapterCount, target: plan.target });
                },
                onBlur: () => {
                  const n = Number(draft.customTotal);
                  if (draft.customTotal === '' || !Number.isFinite(n) || n < 500 || n > 240000) {
                    const fallback = shortSections * shortPerSection;
                    const clamped = clampInt(draft.customTotal === '' ? fallback : n, 500, 240000, fallback);
                    const plan = novelPlanShortLength(clamped, uiLanguage);
                    onChange('shortLength', { total: clamped, chapterCount: plan.chapterCount, target: plan.target });
                  }
                },
              })),
              h(Field, { label: t('novelCustomSectionsLabel'), key: 'customChapterCount' }, h('input', {
                type: 'number', min: 1, max: 24, step: 1, disabled: busy,
                value: draft.customChapterCount ?? shortSections,
                onChange: event => {
                  const raw = event.target.value;
                  if (raw === '') { onChange('customChapterCount', ''); return; }
                  const sec = clampInt(raw, 1, 24, shortSections);
                  const per = clampInt(Math.round(shortTotalDisplay / sec), 500, 10000, shortPerSection);
                  onChange('shortLength', { total: sec * per, chapterCount: sec, target: per });
                },
                onBlur: () => {
                  if (draft.customChapterCount === '' || !Number.isFinite(Number(draft.customChapterCount))) {
                    onChange('shortLength', { total: shortSections * shortPerSection, chapterCount: shortSections, target: shortPerSection });
                  }
                },
              })),
              h(Field, { label: t('novelCustomPerSectionLabel'), key: 'customTarget' }, h('input', {
                type: 'number', min: 500, max: 10000, step: 100, disabled: busy,
                value: draft.customTarget ?? shortPerSection,
                onChange: event => {
                  const raw = event.target.value;
                  if (raw === '') { onChange('customTarget', ''); return; }
                  const n = Number(raw);
                  if (!Number.isFinite(n) || n < 500) { onChange('customTarget', raw); return; }
                  const per = clampInt(n, 500, 10000, shortPerSection);
                  onChange('shortLength', { total: shortSections * per, chapterCount: shortSections, target: per });
                },
                onBlur: () => {
                  const n = Number(draft.customTarget);
                  if (draft.customTarget === '' || !Number.isFinite(n) || n < 500 || n > 10000) {
                    const per = clampInt(draft.customTarget === '' ? shortPerSection : n, 500, 10000, shortPerSection);
                    onChange('shortLength', { total: shortSections * per, chapterCount: shortSections, target: per });
                  }
                },
              }))),
            h('div', { className: c('novel-length-presets') },
              h('small', { className: c('muted') }, t('novelCustomQuickLabel')),
              ...shortPresets.map(total => {
                const plan = novelPlanShortLength(total, uiLanguage);
                const active = shortSections === plan.chapterCount && shortPerSection === plan.target;
                return h('button', {
                  type: 'button', key: total, disabled: busy,
                  className: c('novel-scale-chip') + (active ? ' ' + c('novel-scale-chip-active') : ''),
                  onClick: () => onChange('shortLength', { total, chapterCount: plan.chapterCount, target: plan.target }),
                }, t('novelCustomTotalChip', { total: total.toLocaleString() }));
              }),
              h('button', {
                type: 'button', key: 'single-6000', disabled: busy,
                className: c('novel-scale-chip') + (shortSections === 1 && shortPerSection === (uiLanguage === 'en' ? 3500 : 6000) ? ' ' + c('novel-scale-chip-active') : ''),
                onClick: () => {
                  const singleVal = uiLanguage === 'en' ? 3500 : 6000;
                  onChange('shortLength', { total: singleVal, chapterCount: 1, target: singleVal });
                },
              }, t('novelCustomSingleChip', { total: (uiLanguage === 'en' ? 3500 : 6000).toLocaleString() }))))
        : h('div', { className: c('novel-length-box') },
            h('div', { className: c('novel-length-grid') },
              h(Field, { label: t('novelSerialCustomTargetLabel'), key: 'serialCustomTarget' }, h('input', {
                type: 'number', min: 500, max: 10000, step: 100, disabled: busy,
                value: draft.customTarget ?? '',
                placeholder: t('novelSerialCustomTargetPlaceholder'),
                onChange: event => onChange('customTarget', event.target.value),
              }))),
            h('div', { className: c('novel-length-presets') },
              h('button', {
                type: 'button', key: 'auto', disabled: busy,
                className: c('novel-scale-chip') + (!draft.customTarget ? ' ' + c('novel-scale-chip-active') : ''),
                onClick: () => onChange('customTarget', ''),
              }, t('novelSerialCustomAutoChip')),
              ...serialPresets.map(val => h('button', {
                type: 'button', key: val, disabled: busy,
                className: c('novel-scale-chip') + (Number(draft.customTarget) === val ? ' ' + c('novel-scale-chip-active') : ''),
                onClick: () => onChange('customTarget', String(val)),
              }, t('novelCustomTotalChip', { total: val.toLocaleString() }))))),
      selectedPlatform && h('p', { className: c('muted'), key: scope + '-' + (isShort ? 'short' : 'serial') },
        isShort ? novelShortPlatformGuide(scope, uiLanguage) : novelPresetGuide(selectedPlatform, uiLanguage)),
      selectedGenre ? h('p', { className: c('muted') }, novelPresetGuide(selectedGenre, uiLanguage))
        : h('div', { className: c('novel-launch-chips') }, h('small', { className: c('muted') }, t('novelLaunchSuggestedGenres')),
            ...topGenres.map(id => h(Button, { key: id, small: true, subtle: true, disabled: busy, onClick: () => onChange('genreId', id) }, name(NOVEL_GENRES[id])))),
      h('div', { className: c('novel-flavors') },
        h('small', { className: c('muted') }, t(isShort ? 'novelShortFlavorLabel' : 'novelLaunchFlavorLabel')),
        ...activeFlavorKeys.map(fk => {
          const flabel = t((isShort ? 'novelShortFlavor_' : 'novelLaunchFlavor_') + fk);
          const active = creativeNote.includes(flabel);
          return h('button', {
            type: 'button', key: fk, disabled: busy, 'aria-pressed': active,
            className: c('novel-flavor-chip') + (active ? ' ' + c('novel-flavor-chip-active') : ''),
            onClick: () => toggleFlavor(flabel),
          }, flabel);
        }),
        h('input', {
          className: c('novel-flavor-note'), value: creativeNote, disabled: busy, maxLength: 360,
          placeholder: t(isShort ? 'novelShortFlavorInputHint' : 'novelLaunchFlavorInputHint'),
          'aria-label': t(isShort ? 'novelShortFlavorLabel' : 'novelLaunchFlavorLabel'),
          onChange: event => onChange('creativeNote', event.target.value),
        })),
      h('div', { className: c('novel-launch-controls') },
        h('div', { className: c('actions') },
          h(Button, { primary: true, disabled: busy || draft.idea.trim().length < 2, onClick: onGenerate }, h(Icon, { kind: 'spark', size: 16 }),
            t(proposals.length ? (isShort ? 'novelShortReroll' : 'novelLaunchRegenerate') : (isShort ? 'novelShortLaunchGenerate' : 'novelLaunchGenerate'))),
          h(Button, { subtle: true, disabled: busy, onClick: () => onManual(false) }, t('novelLaunchManual')),
          h(Button, { subtle: true, disabled: busy, onClick: () => onManual(true) }, t('novelImportTitle'))),
        scope !== 'independent' && h('label', { className: c('novel-market-switch') }, h('input', { type: 'checkbox', checked: draft.useMarket, disabled: busy,
          onChange: event => onChange('useMarket', event.target.checked) }), t('novelMarketUse'))),
      sourcePanel,
      proposals.length > 0 && h('section', { className: c('novel-proposal-section'), 'aria-label': t('novelLaunchOptions'), 'aria-live': 'polite' },
        h('div', { className: c('novel-proposal-head') },
          h('div', null,
            h('h4', null, t(isShort ? 'novelShortOptionsTitle' : 'novelLaunchOptions')),
            h('small', { className: c('muted') }, trialRound > 1 && isShort ? t('novelShortTrialRoundHint', { round: trialRound }) : t('novelLaunchOptionsSub'))),
          result?.fallbackMode === 'prose-chat' && h('span', { className: c('novel-proposal-badge') }, t('novelLaunchFallbackBadge')),
          h(Button, { small: true, subtle: true, disabled: busy || draft.idea.trim().length < 2, onClick: onGenerate },
            h(Icon, { kind: 'refresh', size: 13 }), t(isShort ? 'novelShortReroll' : 'novelLaunchRegenerate'))),
        h('div', { className: c('novel-proposals') }, ...proposals.map(proposal => {
          const { brief, sourceLinks } = proposal;
          const { direction, genreId, platformId, opening, engine, audience, tradeoff } = brief.launch;
          const links = (sourceLinks || []).map(link => ({ link, source: (result.sources || []).find(item => item.id === link.id) })).filter(item => item.source);
          const platPreset = (isShort && NOVEL_SHORT_PLATFORMS[platformId]) ? NOVEL_SHORT_PLATFORMS[platformId] : NOVEL_PLATFORMS[platformId];
          const estTotal = (Number(brief.chapterCount) || 1) * (Number(brief.target) || 2000);
          return h('article', { className: c('novel-proposal'), key: direction, 'data-direction': direction },
            h('div', { className: c('novel-proposal-meta') },
              h('small', { className: c('novel-proposal-direction') }, t((isShort ? 'novelShortDirection_' : 'novelLaunchDirection_') + direction)),
              h('small', { className: c('muted') }, [
                name(NOVEL_GENRES[genreId]),
                name(platPreset),
                t(POV_LABEL_KEYS[brief.pov] || 'novelPovLimited'),
                ...(isShort ? [t('novelShortCardScale', { sections: brief.chapterCount, units: estTotal.toLocaleString() })] : []),
              ].join(' · '))),
            h('h4', null, brief.title),
            h('p', { className: c('novel-proposal-summary') }, brief.premise),
            h('div', { className: c('novel-proposal-grid') },
              h('div', { className: c('novel-proposal-item') },
                h('small', { className: c('muted') }, t(isShort ? 'novelShortOpeningLabel' : 'novelLaunchOpening')),
                h('p', null, opening)),
              h('div', { className: c('novel-proposal-item') },
                h('small', { className: c('muted') }, t(isShort ? 'novelShortEngineLabel' : 'novelLaunchEngine')),
                h('p', null, engine))),
            h('details', null, h('summary', null, t('novelLaunchMoreDetails')),
              h('dl', null,
                h('dt', null, t('novelLaunchAudience')), h('dd', null, audience),
                h('dt', null, t('novelLaunchTradeoff')), h('dd', null, tradeoff),
                brief.voice && h(React.Fragment, null, h('dt', null, t('novelField_voice')), h('dd', null, brief.voice))),
              links.length > 0 && h('ul', { className: c('novel-proposal-sources') }, ...links.map(({ link, source }) => h('li', { key: source.id }, sourceLink(source),
                ' · ', link.labels.slice(0, 2).join('、'), ' · ', t('novelMarketState_' + source.status))))),
            h('div', { className: c('novel-proposal-actions') },
              onCreateAndPlan && h(Button, { primary: true, small: true, disabled: busy, onClick: () => onCreateAndPlan(brief) },
                h(Icon, { kind: 'spark', size: 13 }), t('novelLaunchUseAndPlan')),
              h(Button, { small: true, subtle: true, disabled: busy, onClick: () => onUse(brief) }, t('novelLaunchEditBrief'))));
        }))));
  };
}
