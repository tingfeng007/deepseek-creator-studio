// Platform profiles express editorial starting points. The live sample is tracked separately.
const novelProfile = (label, english, tags, chineseGuide, englishGuide, target = 2000, pov = 'third-limited') => ({
  label, english, tags, chineseGuide, englishGuide, target, pov,
});

export const NOVEL_GENRES = {
  mystery: novelProfile('悬疑推理', 'Mystery', ['悬疑', '推理', '刑侦', '断案', '查案', '谜案', '失踪', '档案', 'mystery', 'detective', 'clue'],
    '先交代可追踪的异常。线索、错误解释和回收各有原文依据。', 'Open on a traceable anomaly. Earn misdirection and payoffs with visible evidence.', 2100),
  xianxia: novelProfile('仙侠修真', 'Cultivation fantasy', ['仙侠', '修仙', '修真', '宗门', '炼丹', '剑修', '渡劫', 'cultivation'],
    '力量成长需要代价。宗门、资源和人情账推动更长的情节。', 'Give advancement a cost and let sects, scarcity and obligations sustain the story.', 2500),
  fantasy: novelProfile('玄幻奇幻', 'Fantasy', ['玄幻', '奇幻', '异世', '高武', '魔法', '魔族', '龙族', '东方神话', 'fantasy', 'magic'],
    '先展示一条异世界规则如何改变角色选择，再展开尺度。', 'Show one world rule changing a character’s choice before widening the scope.', 2400),
  urban: novelProfile('都市职场', 'Urban and workplace', ['都市', '职场', '商战', '律师', '医生', '创业', '媒体', '公司', 'workplace', 'urban'],
    '用专业障碍、人情与利益冲突推进，避免把人物写成职业标签。', 'Use professional obstacles and conflicting interests with people who have lives outside work.', 2100),
  history: novelProfile('历史架空', 'Historical and alternate history', ['历史', '架空', '穿越', '王朝', '古代', '朝堂', '史实', '民国', 'historical', 'dynasty'],
    '制度、物价和身份阻力落实到动作与生活细节。对史实与架空设定划界。', 'Make institutions and status visible in ordinary choices. Track historical and invented facts.', 2400),
  romance: novelProfile('现代情感', 'Contemporary romance', ['现言', '现代言情', '都市情缘', '爱情', '恋爱', '前任', '感情', '破镜重圆', 'romance', 'relationship'],
    '相处方式与难以启齿的需求推动关系变化。关键转折由双方选择。', 'Let conflicting needs and reciprocal choices change the relationship.', 2000),
  period: novelProfile('古代言情', 'Period romance', ['古言', '古代言情', '宅斗', '宫廷', '赐婚', '权谋', '嫡女', '世子', 'period romance'],
    '让关系面对门第、制度和自身利益的约束，并给角色可见的选择权。', 'Let social position and personal interests constrain the relationship while preserving agency.', 2200),
  'period-life': novelProfile('古风世情', 'Period life and society', ['古风世情', '古代生活', '古风日常', '古代市井', '古代风俗', 'period life'],
    '用礼俗、街巷和生计写人情变化，让日常选择推动长期关系。', 'Use customs, streets and livelihoods to make everyday choices change lasting relationships.', 2100),
  youth: novelProfile('青春校园', 'Coming of age', ['校园', '青春', '毕业', '同学', '高考', '成长', 'coming of age', 'school'],
    '把成长落在同伴关系、家庭期待和具体选择上，保留年轻人的分寸感。', 'Ground growth in friendships, family expectations and particular choices.', 1800, 'first'),
  scifi: novelProfile('科幻未来', 'Science fiction', ['科幻', '星际', '宇航', '机器人', '外星', '未来技术', '太空', 'sci-fi', 'science fiction', 'space'],
    '选一条可解释的技术或社会约束，沿着它写清后果和伦理抉择。', 'Trace the consequences and ethical choices arising from a legible scientific or social constraint.', 2300),
  speculative: novelProfile('脑洞幻想', 'High-concept fiction', ['脑洞', '系统', '末世', '规则怪谈', '异能', '诡异', '交换', '重复一天', 'high concept', 'loop'],
    '用一个动作演示核心设定，随后逐层测试限制、代价和改变规则的后果。', 'Demonstrate the hook in action, then test its limits, costs and consequences.', 1900),
  adventure: novelProfile('游戏冒险', 'Adventure and games', ['游戏', '网游', '电竞', '冒险', '探险', '副本', '无限流', 'adventure', 'game', 'quest'],
    '让阶段目标、团队分歧和资源消耗构成可变的任务链。', 'Vary objectives through team friction, setbacks and tangible resource costs.', 2100),
  realism: novelProfile('现实生活', 'Realist fiction', ['现实', '家庭', '乡村', '市井', '社会', '小镇', '父亲', '母亲', '社区', 'family', 'realism'],
    '让人物的善意、算计和难处同时成立，用日常行动承载冲突。', 'Let generosity, self-interest and constraint coexist in concrete everyday actions.', 2000),
  slice: novelProfile('年代经营', 'Period and livelihood', ['年代', '经营', '种田', '摆摊', '致富', '小店', '重生', '赶集', 'livelihood', 'small business'],
    '保留时代的物价、手续、手艺与人情，用失败与选择让经营线成长。', 'Build a livelihood through material detail, relationships and setbacks.', 2100),
};

const novelPlatform = (label, english, preferred, target, chapters, chineseGuide, englishGuide) => ({
  label, english, preferred, target, chapters, chineseGuide, englishGuide,
});
export const NOVEL_PLATFORMS = {
  independent: novelPlatform('自由创作', 'Independent', [], 0, 8,
    '按作品自身的节奏和读者承诺安排篇幅。', 'Set pace and length according to the story and the reader promise.'),
  fanqie: novelPlatform('番茄小说', 'Fanqie Novel', ['speculative', 'urban', 'fantasy', 'romance', 'slice', 'mystery', 'period-life'], 1900, 8,
    '面向移动端连载。开篇尽早展示核心设定或冲突，章节交付清楚的进展。', 'For mobile serialization, show the premise or conflict early and make chapter progress legible.'),
  qidian: novelPlatform('起点中文网', 'Qidian', ['xianxia', 'fantasy', 'history', 'scifi', 'adventure', 'mystery'], 2500, 10,
    '适合持续成长、世界规则或多线递进。开篇给出人物目标，中长期安排升级与代价。', 'Build toward durable progression, world rules and intersecting arcs, with meaningful costs.'),
  jinjiang: novelPlatform('晋江文学城', 'JJWXC', ['romance', 'period', 'youth', 'fantasy', 'mystery', 'realism'], 2400, 8,
    '突出关系变化或人物抉择。让双方的语言、执念和利益差异推动情节。', 'Build from relationship shifts and character choices, with distinctive dialogue and conflicting needs.'),
  qimao: novelPlatform('七猫中文网', 'Qimao', ['urban', 'fantasy', 'history', 'period', 'slice', 'romance'], 2000, 8,
    '连载开篇明确人物困局。尽早建立情绪回报，场景结果引出下一次选择。', 'Establish the character’s predicament early, then earn emotional beats through consequential scenes.'),
};

export const NOVEL_READER_RESEARCH = {
  url: 'https://www.csm.com.cn/Content/2026/08-10/20260810-01.html', date: '2026-08-10',
  label: 'CSM 中国网络文学用户年度调查', english: 'CSM China web-fiction readership survey',
  genres: ['mystery', 'history', 'urban', 'xianxia', 'realism'],
};

export const NOVEL_SHORT_SCALES = {
  quick: { chapterCount: 2, target: 2000, enTarget: 1200 },
  single: { chapterCount: 1, target: 6000, enTarget: 3500 },
  standard: { chapterCount: 4, target: 2000, enTarget: 1200 },
  long: { chapterCount: 5, target: 2000, enTarget: 1200 },
};

export const NOVEL_SHORT_TOTAL_PRESETS = {
  zh: [3000, 5000, 8000, 12000, 15000, 20000, 30000],
  en: [2000, 3500, 5000, 8000, 10000, 15000],
};

export function novelPlanShortLength(totalUnits, language = 'zh', preferredSections = null) {
  const total = Math.max(500, Math.min(240000, Math.round(Number(totalUnits) || (language === 'en' ? 4800 : 8000))));
  if (Number.isFinite(Number(preferredSections)) && Number(preferredSections) > 0) {
    const chapterCount = Math.max(1, Math.min(24, Math.round(Number(preferredSections))));
    const target = Math.max(500, Math.min(10000, Math.round(total / chapterCount)));
    return { chapterCount, target, total: chapterCount * target };
  }
  const singleThreshold = language === 'en' ? 2200 : 3500;
  const idealDivisor = language === 'en' ? 1600 : 2600;
  if (total <= singleThreshold) {
    const target = Math.max(500, Math.min(10000, total));
    return { chapterCount: 1, target, total: target };
  }
  const chapterCount = Math.max(2, Math.min(24, Math.ceil(total / idealDivisor)));
  const target = Math.max(500, Math.min(10000, Math.round(total / chapterCount)));
  return { chapterCount, target, total: chapterCount * target };
}

export const NOVEL_SHORT_PLATFORMS = {
  fanqie: novelPlatform('番茄短故事', 'Fanqie Short Stories', ['speculative', 'romance', 'mystery', 'urban', 'period', 'realism'], 2000, 4,
    '面向番茄短故事一口气读完体验：开篇前300字直入异常、危机或强冲突；高情绪密度推进，中段埋设信息差反转，结尾给出干脆有力的爽点或余韵闭环。',
    'For single-sitting Fanqie short fiction: hook inside the first 300 words with a sharp anomaly or conflict, sustain high emotional density, pivot on an information-gap twist, and land a decisive payoff.'),
  qimao: novelPlatform('七猫短故事', 'Qimao Short Stories', ['romance', 'period', 'urban', 'realism', 'mystery', 'speculative'], 2000, 4,
    '面向七猫短故事强代入体验：优先第一人称视角，开篇即抛出现实困局、背叛或秘密；冲突密集递进，情绪张力拉满，反转打脸与情感宣泄干净利落。',
    'For immersive Qimao short stories: prefer first-person POV, open directly inside a betrayal, secret, or crisis, escalate emotional tension rapidly, and deliver a clean reversal and cathartic ending.'),
  independent: novelPlatform('自由短篇', 'Independent Short', [], 2000, 4,
    '围绕单一核心困境或反转完整收束，精炼开篇、克制铺垫、留住结尾余味。',
    'Focus tightly on one central dilemma or twist with a lean opening and a resonant complete ending.'),
};

export function novelShortPlatformGuide(platformId, language) {
  const preset = NOVEL_SHORT_PLATFORMS[platformId] || NOVEL_PLATFORMS[platformId] || NOVEL_SHORT_PLATFORMS.independent;
  return novelPresetGuide(preset, language);
}

export function novelPresetLabel(preset, language) {
  if (!preset) return '';
  return language === 'en' ? preset.english : preset.label;
}

export function novelPresetGuide(preset, language) {
  if (!preset) return '';
  return language === 'en' ? preset.englishGuide : preset.chineseGuide;
}

export function novelPresetDefaults({ platformId, genreId, language, format = 'serial', shortScale = 'standard', customChapterCount, customTarget }) {
  const genre = NOVEL_GENRES[genreId];
  const validChapterCount = Number.isFinite(Number(customChapterCount)) && Number(customChapterCount) >= 1
    ? Math.max(1, Math.min(24, Math.round(Number(customChapterCount))))
    : null;
  const validTarget = Number.isFinite(Number(customTarget)) && Number(customTarget) >= 500
    ? Math.max(500, Math.min(10000, Math.round(Number(customTarget))))
    : null;
  if (format === 'short') {
    const scale = NOVEL_SHORT_SCALES[shortScale] || NOVEL_SHORT_SCALES.standard;
    return {
      format: 'short',
      ...(genre ? { genre: novelPresetLabel(genre, language) } : {}),
      pov: 'first',
      target: validTarget ?? (language === 'en' ? scale.enTarget : scale.target),
      chapterCount: validChapterCount ?? scale.chapterCount,
      voice: [genre ? novelPresetGuide(genre, language) : '', novelShortPlatformGuide(platformId, language)].filter(Boolean).join(' '),
    };
  }
  const platform = NOVEL_PLATFORMS[platformId];
  const count = platform?.target || genre?.target || 1800;
  return {
    ...(genre ? { genre: novelPresetLabel(genre, language), pov: genre.pov } : {}),
    target: validTarget ?? (language === 'en' ? Math.max(700, Math.round(count * .6 / 100) * 100) : count),
    chapterCount: validChapterCount ?? (platform?.chapters ?? 8),
    voice: [genre, platform].filter(Boolean).map(preset => novelPresetGuide(preset, language)).join(' '),
  };
}

function novelPresetMatch(genre, idea) {
  const text = String(idea || '').normalize('NFKC').toLowerCase();
  let positive = 0;
  let excluded = false;
  for (const tag of genre.tags) {
    const value = tag.toLowerCase();
    for (let at = text.indexOf(value); at >= 0; at = text.indexOf(value, at + value.length)) {
      const prefix = text.slice(Math.max(0, at - 18), at);
      if (/(?:不想写|不考虑|不涉及|不走|不写|不加|不要|避免|排除|没有|无|no|avoid|without|excluding)\s*(?:任何|过多)?$/u.test(prefix)) excluded = true;
      else { positive++; break; }
    }
  }
  return positive ? 7 * Math.min(4, positive) : excluded ? -14 : 0;
}

export function rankNovelGenres({ platformId = 'auto', idea = '', sources = [], useResearch = true } = {}) {
  const preferred = NOVEL_PLATFORMS[platformId]?.preferred ?? [];
  const observations = sources.filter(source => (platformId === 'auto' || source.platformId === platformId) &&
    (source.status === 'live' || source.status === 'cached' || source.status === 'stale'));
  return Object.keys(NOVEL_GENRES).map(id => {
    const platform = preferred.indexOf(id);
    const prominence = observations.reduce((best, source) => {
      const seen = source.categories.find(entry => entry.genreId === id);
      if (!seen) return best;
      const recency = source.status === 'stale' ? .35 : 1;
      const weight = source.kind === 'rank' && !source.withinCategory ? 7 * seen.count / (source.sampleSize || 1) : .75;
      return Math.max(best, recency * weight);
    }, 0);
    const research = Number(useResearch && NOVEL_READER_RESEARCH.genres.includes(id)) * .45;
    return { id, score: novelPresetMatch(NOVEL_GENRES[id], idea) +
      (platform < 0 ? 0 : 3 - platform / 4) + prominence + research };
  }).sort((a, b) => b.score - a.score).map(item => item.id);
}

export function rankNovelPlatforms(genreId, sources = []) {
  return Object.keys(NOVEL_PLATFORMS).filter(id => id !== 'independent').map(id => {
    const index = NOVEL_PLATFORMS[id].preferred.indexOf(genreId);
    const base = index < 0 ? 0 : 3 - index / 4;
    const rank = sources.filter(source => source.platformId === id && source.kind === 'rank' && !source.withinCategory && source.status !== 'unavailable');
    const support = rank.reduce((best, source) => {
      const count = source.categories.find(entry => entry.genreId === genreId)?.count ?? 0;
      return Math.max(best, (source.status === 'stale' ? .35 : 1) * 5 * count / (source.sampleSize || 1));
    }, 0);
    return { id, score: base + support };
  }).sort((a, b) => b.score - a.score).map(item => item.id);
}

export const NOVEL_SHORT_VARIANT_MODES = ['same', 'first-pov', 'third-pov', 'darker-twist', 'switch-platform', 'tight-fast'];

export function analyzeShortStoryHook(fullBody, language = 'zh') {
  const isEn = language === 'en';
  const raw = String(fullBody || '').trim();
  const countUnits = text => {
    const s = String(text || '');
    if (!s) return 0;
    if (!isEn) return [...s].filter(ch => /[\p{L}\p{N}]/u.test(ch)).length;
    return s.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length || 0;
  };
  const paragraphs = raw ? raw.split(/\n+/).map(p => p.trim()).filter(Boolean) : [];
  const totalUnits = countUnits(raw);
  const paragraphCount = paragraphs.length;
  const avgParagraphUnits = paragraphCount ? Math.round(totalUnits / paragraphCount) : 0;
  const longParaThreshold = isEn ? 95 : 140;
  const longParagraphCount = paragraphs.filter(p => countUnits(p) > longParaThreshold).length;

  const hookLimit = isEn ? 180 : 300;
  let openingExcerpt = '';
  if (raw) {
    if (!isEn) {
      let seen = 0;
      let endIdx = raw.length;
      for (let i = 0; i < raw.length; i++) {
        if (/[\p{L}\p{N}]/u.test(raw[i])) {
          seen++;
          if (seen >= hookLimit) {
            endIdx = i + 1;
            while (endIdx < raw.length && /[，。！？；：、”」』"'\s]/.test(raw[endIdx]) && raw[endIdx] !== '\n') {
              endIdx++;
              if (/[。！？\n]/.test(raw[endIdx - 1])) break;
            }
            break;
          }
        }
      }
      openingExcerpt = raw.slice(0, endIdx).trim();
    } else {
      const tokenRe = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;
      let seen = 0;
      let endIdx = raw.length;
      let m;
      while ((m = tokenRe.exec(raw)) !== null) {
        seen++;
        if (seen >= hookLimit) {
          endIdx = m.index + m[0].length;
          while (endIdx < raw.length && /[.,!?;:"'\s]/.test(raw[endIdx]) && raw[endIdx] !== '\n') {
            endIdx++;
            if (/[.!?\n]/.test(raw[endIdx - 1])) break;
          }
          break;
        }
      }
      openingExcerpt = raw.slice(0, endIdx).trim();
    }
  }

  const openingUnits = countUnits(openingExcerpt);
  const hasDialogueInHook = /[“”「」"『』]/.test(openingExcerpt);
  const hasTensionPunctuation = /[？！?!]/.test(openingExcerpt);
  const openingReady = openingUnits >= (isEn ? 150 : 260);
  const hookScore = openingReady && (hasDialogueInHook || hasTensionPunctuation)
    ? 'strong'
    : (openingReady || hasDialogueInHook || hasTensionPunctuation)
      ? 'moderate'
      : 'weak';
  const pacingGrade = totalUnits === 0
    ? 'sparse'
    : (avgParagraphUnits > (isEn ? 85 : 120) || longParagraphCount >= Math.max(2, Math.ceil(paragraphCount * 0.35)))
      ? 'dense'
      : 'crisp';
  const readingMinutes = totalUnits > 0 ? Math.max(1, Math.round(totalUnits / (isEn ? 220 : 450))) : 0;

  return {
    totalUnits,
    readingMinutes,
    paragraphCount,
    avgParagraphUnits,
    longParagraphCount,
    openingExcerpt,
    openingUnits,
    openingReady,
    hasDialogueInHook,
    hasTensionPunctuation,
    hookScore,
    pacingGrade,
  };
}

export function buildShortVariantBrief(sourceBrief, mode = 'same', nextTitle = '') {
  const src = sourceBrief || {};
  const isEn = src.language === 'en';
  const next = {
    ...src,
    format: 'short',
    title: String(nextTitle || src.title || '').trim().slice(0, 160),
    voice: String(src.voice || ''),
    canon: String(src.canon || ''),
    chapterCount: Math.max(1, Math.min(24, Math.round(Number(src.chapterCount) || 4))),
    target: Math.max(500, Math.min(10000, Math.round(Number(src.target) || (isEn ? 1200 : 2000)))),
  };
  const appendVoice = note => {
    next.voice = [next.voice.trim(), note].filter(Boolean).join(' ').slice(0, 2400);
  };
  if (mode === 'first-pov') {
    next.pov = 'first';
    appendVoice(isEn
      ? 'First-person trial variant: lean hard into visceral immediacy, inner sting, and unfiltered subjective bias.'
      : '【试错变体：第一人称强代入】强化“我”的感官现场感、情绪刺痛与主观视角压迫。');
  } else if (mode === 'third-pov') {
    next.pov = 'third-limited';
    appendVoice(isEn
      ? 'Third-person limited trial variant: sharpen dramatic irony and let outside reactions expose hidden motives.'
      : '【试错变体：第三人称冷峻旁观】利用视角差与信息差制造反讽，放大对手微表情与破绽。');
  } else if (mode === 'darker-twist') {
    appendVoice(isEn
      ? 'Darker-twist trial variant: raise betrayal stakes, conceal one extra motive until the finale, and deliver a ruthless counterattack.'
      : '【试错变体：反转加倍版】抬高背叛代价，结尾再加一层底牌反杀，绝不圣母原谅。');
    next.canon = [next.canon.trim(), isEn ? 'Variant rule: final payoff must invert the apparent victim/culprit dynamic.' : '【变体约束】结局必须再掀一层底牌，彻底反转局势与主动权。']
      .filter(Boolean).join('\n').slice(0, 12000);
  } else if (mode === 'switch-platform') {
    const currentPlat = src.launch?.platformId || src.preset?.platformId || 'fanqie';
    const targetPlat = currentPlat === 'fanqie' ? 'qimao' : 'fanqie';
    const guide = novelShortPlatformGuide(targetPlat, isEn ? 'en' : 'zh');
    next.preset = { ...(src.preset || {}), platformId: targetPlat };
    if (src.launch) next.launch = { ...src.launch, platformId: targetPlat };
    next.voice = [guide, next.voice.trim()].filter(Boolean).join(' ').slice(0, 2400);
  } else if (mode === 'tight-fast') {
    const curTotal = next.chapterCount * next.target;
    const compressedTotal = Math.max(1000, Math.round(curTotal * 0.65));
    const plan = novelPlanShortLength(compressedTotal, isEn ? 'en' : 'zh');
    next.chapterCount = plan.chapterCount;
    next.target = plan.target;
    appendVoice(isEn
      ? 'Fast-pace compressed variant: cut all transitional filler, start mid-crisis, and hit every turn 30% faster.'
      : '【试错变体：精炼提速版】砍掉所有缓冲过渡，节奏提速30%，句句推进冲突与反转。');
  }
  return next;
}

export const NOVEL_SHORT_CANON_MARKER = '【短故事模式】';

export function novelHasShortCanonMarker(canon) {
  return String(canon || '').includes(NOVEL_SHORT_CANON_MARKER);
}

export function novelStripShortCanonMarker(canon) {
  return String(canon || '')
    .split(/\r?\n/)
    .filter(line => !line.trim().startsWith(NOVEL_SHORT_CANON_MARKER))
    .join('\n')
    .trim();
}

export function novelInjectShortCanonMarker(canon, brief) {
  const existing = String(canon || '').trim();
  if (novelHasShortCanonMarker(existing)) return existing;
  const sec = Math.max(1, Math.min(24, Math.round(Number(brief?.chapterCount) || 4)));
  const per = Math.max(500, Math.min(10000, Math.round(Number(brief?.target) || (brief?.language === 'en' ? 1200 : 2000))));
  const total = sec * per;
  const line = brief?.language === 'en'
    ? `${NOVEL_SHORT_CANON_MARKER} Complete single-sitting short story (${sec} section(s), ~${per} words/section, ~${total} words total). Hook within first 300 words; resolve all threads with a sharp twist in the final section; NO serial cliffhangers.`
    : `${NOVEL_SHORT_CANON_MARKER} 单篇完整闭环（共 ${sec} 节，每节约 ${per} 字，总计约 ${total} 字），第1节前300字直入冲突钩子，末节完成核心反转与全部伏笔回收，禁止留长篇续集悬念。`;
  return [line, existing].filter(Boolean).join('\n\n').slice(0, 12000);
}
