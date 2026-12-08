export const NOVEL_COVER_STYLES = [
  {
    id: 'ink-xianxia',
    bgTop: '#F7F2E8',
    bgBottom: '#E4E8DF',
    ink: '#1B2B26',
    muted: '#5A6D64',
    accent: '#B93B2C',
    bandBg: '#1B2B26',
    bandInk: '#F7F2E8',
    dark: false,
    ornament: 'mountains',
    font: 'serif',
  },
  {
    id: 'obsidian-noir',
    bgTop: '#1C1D24',
    bgBottom: '#0E0F14',
    ink: '#F6EEDC',
    muted: '#B2A898',
    accent: '#E4A853',
    bandBg: '#252019',
    bandInk: '#F6EEDC',
    dark: true,
    ornament: 'orbital',
    font: 'serif',
  },
  {
    id: 'crimson-palace',
    bgTop: '#5C161B',
    bgBottom: '#2D0A0E',
    ink: '#FBF3E4',
    muted: '#DEC1B4',
    accent: '#E2B66D',
    bandBg: '#26090C',
    bandInk: '#FBF3E4',
    dark: true,
    ornament: 'fretwork',
    font: 'serif',
  },
  {
    id: 'cyber-scifi',
    bgTop: '#101E38',
    bgBottom: '#070D19',
    ink: '#EFF6FF',
    muted: '#93B0D0',
    accent: '#38BDF8',
    bandBg: '#0C172C',
    bandInk: '#EFF6FF',
    dark: true,
    ornament: 'grid',
    font: 'sans',
  },
  {
    id: 'linen-literary',
    bgTop: '#FAF6EE',
    bgBottom: '#EAE0D0',
    ink: '#1F1D1A',
    muted: '#6E655A',
    accent: '#C05A3C',
    bandBg: '#24201C',
    bandInk: '#FAF6EE',
    dark: false,
    ornament: 'frame',
    font: 'serif',
  },
  {
    id: 'neon-thriller',
    bgTop: '#1B1C22',
    bgBottom: '#0D0E12',
    ink: '#F8FAFC',
    muted: '#94A3B8',
    accent: '#E63946',
    bandBg: '#17181D',
    bandInk: '#F8FAFC',
    dark: true,
    ornament: 'slash',
    font: 'sans',
  },
  {
    id: 'rose-romance',
    bgTop: '#FCF3F4',
    bgBottom: '#EEDAE0',
    ink: '#2B1B22',
    muted: '#7D5D68',
    accent: '#C45C72',
    bandBg: '#38202A',
    bandInk: '#FCF3F4',
    dark: false,
    ornament: 'arc',
    font: 'serif',
  },
  {
    id: 'emerald-chronicle',
    bgTop: '#1C3A33',
    bgBottom: '#0E201C',
    ink: '#F3ECD8',
    muted: '#A3B8B0',
    accent: '#D4A759',
    bandBg: '#10241F',
    bandInk: '#F3ECD8',
    dark: true,
    ornament: 'chronicle',
    font: 'serif',
  },
];

export const NOVEL_COVER_STYLE_IDS = NOVEL_COVER_STYLES.map(s => s.id);
export const NOVEL_COVER_LAYOUT_IDS = ['classic-center', 'vertical-calligraphy', 'editorial-band', 'bottom-poster'];

export const NOVEL_COVER_RATIOS = {
  '3:4': { id: '3:4', width: 900, height: 1200, imageSize: '1024x1536', aspectHint: '3:4' },
  '2:3': { id: '2:3', width: 900, height: 1350, imageSize: '1024x1536', aspectHint: '2:3' },
  '16:9': { id: '16:9', width: 1280, height: 720, imageSize: '1536x1024', aspectHint: '16:9' },
};
export const NOVEL_COVER_RATIO_IDS = Object.keys(NOVEL_COVER_RATIOS);

export function resolveNovelCoverStyle(styleId) {
  return NOVEL_COVER_STYLES.find(item => item.id === styleId) || NOVEL_COVER_STYLES[0];
}

export function resolveNovelCoverRatio(ratio) {
  return NOVEL_COVER_RATIOS[ratio] || NOVEL_COVER_RATIOS['3:4'];
}

export function inferNovelCoverDefaults(book = {}) {
  const brief = book?.brief || {};
  const genreId = brief.launch?.genreId || brief.preset?.genreId || '';
  const genreText = `${genreId} ${brief.genre || ''} ${brief.premise || ''} ${brief.title || ''}`.toLowerCase();
  const isShort = brief.format === 'short';

  let styleId = 'linen-literary';
  let layout = isShort ? 'bottom-poster' : 'classic-center';

  if (/xianxia|仙侠|修仙|修真|剑修|渡劫|武侠|wuxia/.test(genreText)) {
    styleId = 'ink-xianxia';
    layout = 'vertical-calligraphy';
  } else if (/period|palace|古言|宫廷|宅斗|权谋|历史|history|dynasty|民国|王朝|古代/.test(genreText)) {
    styleId = 'crimson-palace';
    layout = 'vertical-calligraphy';
  } else if (/scifi|科幻|星际|太空|赛博|未来|cyber|space/.test(genreText)) {
    styleId = 'cyber-scifi';
    layout = 'bottom-poster';
  } else if (/mystery|thriller|悬疑|推理|刑侦|诡异|末世|规则|脑洞|speculative/.test(genreText)) {
    styleId = 'neon-thriller';
    layout = 'bottom-poster';
  } else if (/romance|言情|恋爱|情感|青春|校园|youth/.test(genreText)) {
    styleId = 'rose-romance';
    layout = 'classic-center';
  } else if (/fantasy|玄幻|奇幻|高武|魔法|冒险|adventure|game|游戏/.test(genreText)) {
    styleId = 'obsidian-noir';
    layout = 'classic-center';
  } else if (/slice|年代|经营|种田|世情|period-life/.test(genreText)) {
    styleId = 'emerald-chronicle';
    layout = 'editorial-band';
  } else if (/realism|都市|职场|urban|literary/.test(genreText)) {
    styleId = 'linen-literary';
    layout = 'editorial-band';
  }

  return {
    styleId,
    layout,
    ratio: '3:4',
  };
}

export function buildNovelCoverArtPrompt(cover = {}, book = {}) {
  const brief = book?.brief || {};
  const style = resolveNovelCoverStyle(cover.styleId);
  const ratio = resolveNovelCoverRatio(cover.ratio);
  const layout = NOVEL_COVER_LAYOUT_IDS.includes(cover.layout) ? cover.layout : 'classic-center';
  const moodMap = {
    'ink-xianxia': 'East Asian ink-wash mountain peaks in mist, restrained celadon paper texture, solitary atmospheric silhouette, fine brush strokes',
    'obsidian-noir': 'Deep obsidian night atmosphere, dramatic warm amber rim light, subtle celestial astrolabe geometry, moody cinematic depth',
    'crimson-palace': 'Imperial lacquer crimson and aged antique gold atmosphere, delicate architectural silhouette, lantern glow in evening mist',
    'cyber-scifi': 'Deep indigo orbital horizon, crisp cyan rim light, sleek futuristic megastructure silhouette, atmospheric sci-fi illustration',
    'linen-literary': 'Warm archival book-cloth and sunlit paper still life, quiet poetic shadows, refined literary book-jacket art',
    'neon-thriller': 'Noir rain-slicked shadow contrast, sharp crimson highlight, high-tension minimalist mystery atmosphere',
    'rose-romance': 'Soft dusty-rose and warm ivory twilight, delicate botanical shadow play, intimate editorial book illustration',
    'emerald-chronicle': 'Deep forest emerald and burnished brass atmosphere, vintage cartography mood, rich textured chiaroscuro',
  };
  const safeZoneMap = {
    'classic-center': 'Keep the center area calm and uncluttered as negative space for centered typography.',
    'vertical-calligraphy': 'Keep the upper-right third calm and airy as negative space for vertical title calligraphy.',
    'editorial-band': 'Place the main focal visual in the upper 60% of the frame with clean atmospheric breathing room.',
    'bottom-poster': 'Keep the lower third darker and simpler so bold foreground title typography stays legible.',
  };
  const subject = String(cover.artPrompt || '').trim()
    || [brief.genre, brief.premise].filter(Boolean).join(' — ').slice(0, 320)
    || String(cover.title || brief.title || 'Atmospheric literary scene');

  return [
    `Create ONE 100% TEXT-FREE book cover illustration (${ratio.aspectHint} aspect ratio).`,
    'Render ZERO text, no letters, no numbers, no Chinese characters, no watermark, no book title anywhere.',
    `Visual style: ${moodMap[style.id] || moodMap['linen-literary']}.`,
    `Composition: ${safeZoneMap[layout] || safeZoneMap['classic-center']}`,
    `Story atmosphere & subject: ${subject}`,
  ].join('\n');
}

export function defaultNovelCover(book = {}, language = 'zh') {
  const brief = book?.brief || {};
  const lang = brief.language || language || 'zh';
  const inferred = inferNovelCoverDefaults(book);
  const isZh = lang !== 'en';
  const title = String(brief.title || (isZh ? '未命名作品' : 'Untitled Novel')).trim().slice(0, 160);
  const rawPremise = String(brief.premise || '').replace(/\s+/g, ' ').trim();
  const subtitle = rawPremise
    ? Array.from(rawPremise).slice(0, isZh ? 28 : 54).join('') + (Array.from(rawPremise).length > (isZh ? 28 : 54) ? '…' : '')
    : (isZh ? '一段等待展开的故事' : 'A story waiting to unfold');
  const badge = String(brief.genre || (brief.format === 'short' ? (isZh ? '短篇故事' : 'Short Fiction') : (isZh ? '长篇连载' : 'Original Serial'))).trim().slice(0, 40);
  const author = isZh ? '文枢工坊 · 出品' : 'QuillAxis Edition';
  const base = {
    title,
    subtitle,
    author,
    badge,
    styleId: inferred.styleId,
    layout: inferred.layout,
    ratio: inferred.ratio,
    overlayOpacity: 42,
    titleScale: 'normal',
    showFrame: true,
    artPrompt: '',
    conceptNote: '',
    artSource: 'none',
  };
  base.artPrompt = buildNovelCoverArtPrompt(base, book).split('\n').pop().replace(/^Story atmosphere & subject:\s*/i, '');
  return base;
}

export function normalizeNovelCoverDraft(raw, book = {}, language = 'zh') {
  const seed = defaultNovelCover(book, language);
  const src = raw && typeof raw === 'object' ? raw : {};
  const styleId = NOVEL_COVER_STYLE_IDS.includes(src.styleId) ? src.styleId : seed.styleId;
  const layout = NOVEL_COVER_LAYOUT_IDS.includes(src.layout) ? src.layout : seed.layout;
  const ratio = NOVEL_COVER_RATIO_IDS.includes(src.ratio) ? src.ratio : seed.ratio;
  const titleScale = ['compact', 'normal', 'large'].includes(src.titleScale) ? src.titleScale : 'normal';
  const overlayNum = Number(src.overlayOpacity);
  const overlayOpacity = Number.isFinite(overlayNum) ? Math.max(0, Math.min(85, Math.round(overlayNum))) : seed.overlayOpacity;
  const artSource = ['none', 'upload', 'ai'].includes(src.artSource) ? src.artSource : (src.artAssetId ? 'upload' : 'none');

  return {
    title: typeof src.title === 'string' && src.title.trim() ? src.title.trim().slice(0, 160) : seed.title,
    subtitle: typeof src.subtitle === 'string' ? src.subtitle.slice(0, 200) : seed.subtitle,
    author: typeof src.author === 'string' ? src.author.slice(0, 80) : seed.author,
    badge: typeof src.badge === 'string' ? src.badge.slice(0, 40) : seed.badge,
    styleId,
    layout,
    ratio,
    overlayOpacity,
    titleScale,
    showFrame: src.showFrame !== false,
    artPrompt: typeof src.artPrompt === 'string' ? src.artPrompt.slice(0, 1000) : seed.artPrompt,
    conceptNote: typeof src.conceptNote === 'string' ? src.conceptNote.slice(0, 600) : '',
    artSource,
    ...(typeof src.artAssetId === 'string' && src.artAssetId ? { artAssetId: src.artAssetId } : {}),
    ...(typeof src.assetId === 'string' && src.assetId ? { assetId: src.assetId } : {}),
    ...(typeof src.updatedAt === 'string' && src.updatedAt ? { updatedAt: src.updatedAt } : {}),
  };
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafePreviewArtUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return trimmed.startsWith('/api/') || trimmed.startsWith('data:image/') || trimmed.startsWith('blob:');
}

export function splitVerticalTitleColumns(title, maxCharsPerCol = 9, maxCols = 3) {
  const clean = String(title || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const phrases = clean
    .split(/[，,：:；;！!？?、·—\-\n\s]+/)
    .map(p => p.trim())
    .filter(Boolean);
  const rawUnits = phrases.length ? phrases : [clean];
  const cols = [];
  for (const unit of rawUnits) {
    const chars = Array.from(unit);
    if (chars.length <= maxCharsPerCol) {
      cols.push(chars);
    } else {
      const nCols = Math.ceil(chars.length / maxCharsPerCol);
      const per = Math.ceil(chars.length / nCols);
      for (let i = 0; i < chars.length; i += per) {
        cols.push(chars.slice(i, i + per));
      }
    }
  }
  if (cols.length <= maxCols) return cols;
  const allChars = cols.flat();
  const perCol = Math.max(maxCharsPerCol, Math.ceil(allChars.length / maxCols));
  const balanced = [];
  for (let i = 0; i < allChars.length; i += perCol) {
    balanced.push(allChars.slice(i, i + perCol));
  }
  return balanced.slice(0, maxCols);
}

function wrapCoverLines(text, maxCharsPerLine, maxLines) {
  const clean = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const lines = [];
  for (const para of clean.split('\n')) {
    const chars = Array.from(para.trim());
    if (!chars.length) continue;
    let cur = '';
    let units = 0;
    for (const ch of chars) {
      const w = /[\u0000-\u00ff]/.test(ch) ? 0.56 : 1;
      if (units + w > maxCharsPerLine && cur) {
        lines.push(cur);
        cur = ch;
        units = w;
        if (lines.length >= maxLines) break;
      } else {
        cur += ch;
        units += w;
      }
    }
    if (lines.length < maxLines && cur) lines.push(cur);
    if (lines.length >= maxLines) break;
  }
  return lines.slice(0, maxLines);
}

function svgOrnamentMarkup(style, w, h) {
  const c = style.accent;
  const m = style.muted;
  switch (style.ornament) {
    case 'mountains':
      return `<path d="M0 ${Math.round(h * 0.78)} Q${Math.round(w * 0.25)} ${Math.round(h * 0.62)} ${Math.round(w * 0.52)} ${Math.round(h * 0.72)} T${w} ${Math.round(h * 0.66)} L${w} ${h} L0 ${h} Z" fill="${m}" opacity="0.12"/>
        <path d="M0 ${Math.round(h * 0.86)} Q${Math.round(w * 0.34)} ${Math.round(h * 0.73)} ${Math.round(w * 0.68)} ${Math.round(h * 0.82)} T${w} ${Math.round(h * 0.79)} L${w} ${h} L0 ${h} Z" fill="${style.ink}" opacity="0.08"/>
        <circle cx="${Math.round(w * 0.78)}" cy="${Math.round(h * 0.2)}" r="${Math.round(Math.min(w, h) * 0.055)}" fill="${c}" opacity="0.16"/>`;
    case 'orbital':
      return `<circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.44)}" r="${Math.round(Math.min(w, h) * 0.28)}" fill="none" stroke="${c}" stroke-width="1.5" opacity="0.24"/>
        <circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.44)}" r="${Math.round(Math.min(w, h) * 0.19)}" fill="none" stroke="${m}" stroke-width="1" stroke-dasharray="6 6" opacity="0.28"/>`;
    case 'fretwork':
      return `<rect x="${Math.round(w * 0.09)}" y="${Math.round(h * 0.07)}" width="${Math.round(w * 0.82)}" height="${Math.round(h * 0.86)}" fill="none" stroke="${c}" stroke-width="1.2" opacity="0.22"/>
        <circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.22)}" r="${Math.round(Math.min(w, h) * 0.09)}" fill="none" stroke="${c}" stroke-width="1.4" opacity="0.26"/>`;
    case 'grid':
      return `<line x1="0" y1="${Math.round(h * 0.28)}" x2="${w}" y2="${Math.round(h * 0.28)}" stroke="${c}" stroke-width="1" opacity="0.16"/>
        <line x1="0" y1="${Math.round(h * 0.72)}" x2="${w}" y2="${Math.round(h * 0.72)}" stroke="${c}" stroke-width="1" opacity="0.16"/>
        <circle cx="${Math.round(w * 0.82)}" cy="${Math.round(h * 0.18)}" r="${Math.round(Math.min(w, h) * 0.11)}" fill="none" stroke="${c}" stroke-width="1.5" opacity="0.25"/>`;
    case 'slash':
      return `<polygon points="${Math.round(w * 0.64)},0 ${w},0 ${Math.round(w * 0.42)},${h} ${Math.round(w * 0.28)},${h}" fill="${c}" opacity="0.11"/>`;
    case 'arc':
      return `<circle cx="${Math.round(w * 0.84)}" cy="${Math.round(h * 0.24)}" r="${Math.round(Math.min(w, h) * 0.22)}" fill="${c}" opacity="0.11"/>
        <circle cx="${Math.round(w * 0.16)}" cy="${Math.round(h * 0.78)}" r="${Math.round(Math.min(w, h) * 0.16)}" fill="none" stroke="${c}" stroke-width="1.5" opacity="0.22"/>`;
    case 'chronicle':
      return `<line x1="${Math.round(w * 0.14)}" y1="0" x2="${Math.round(w * 0.14)}" y2="${h}" stroke="${c}" stroke-width="1.2" opacity="0.18"/>
        <circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.5)}" r="${Math.round(Math.min(w, h) * 0.26)}" fill="none" stroke="${c}" stroke-width="1.2" opacity="0.16"/>`;
    default:
      return `<circle cx="${Math.round(w * 0.5)}" cy="${Math.round(h * 0.36)}" r="${Math.round(Math.min(w, h) * 0.16)}" fill="none" stroke="${c}" stroke-width="1" opacity="0.18"/>`;
  }
}

export function renderNovelCoverPreviewSvg(cover = {}, { artUrl = '' } = {}) {
  const ratio = resolveNovelCoverRatio(cover.ratio);
  const style = resolveNovelCoverStyle(cover.styleId);
  const layout = NOVEL_COVER_LAYOUT_IDS.includes(cover.layout) ? cover.layout : 'classic-center';
  const w = ratio.width;
  const h = ratio.height;
  const isWide = w > h;
  const scaleMul = cover.titleScale === 'large' ? 1.14 : cover.titleScale === 'compact' ? 0.86 : 1;
  const fontFamily = style.font === 'serif'
    ? "'Noto Serif SC','Songti SC','STSong','SimSun',Georgia,serif"
    : "'Noto Sans SC','Microsoft YaHei','PingFang SC',system-ui,sans-serif";
  const title = String(cover.title || '未命名作品').trim();
  const subtitle = String(cover.subtitle || '').trim();
  const author = String(cover.author || '').trim();
  const badge = String(cover.badge || '').trim();
  const overlayOpacity = Number.isFinite(Number(cover.overlayOpacity))
    ? Math.max(0, Math.min(85, Number(cover.overlayOpacity))) / 100
    : 0.42;
  const safeArt = isSafePreviewArtUrl(artUrl) ? escapeXml(artUrl.trim()) : '';

  const defs = [
    `<linearGradient id="nc-bg" x1="0" y1="0" x2="0.2" y2="1"><stop offset="0%" stop-color="${style.bgTop}"/><stop offset="100%" stop-color="${style.bgBottom}"/></linearGradient>`,
    `<linearGradient id="nc-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${style.bgBottom}" stop-opacity="0.05"/><stop offset="55%" stop-color="${style.bgBottom}" stop-opacity="0.65"/><stop offset="100%" stop-color="${style.bgBottom}" stop-opacity="0.95"/></linearGradient>`,
    `<clipPath id="nc-band-clip"><rect x="0" y="0" width="${w}" height="${Math.round(h * 0.62)}"/></clipPath>`,
  ].join('');

  const scrimColor = style.dark ? '#08090C' : style.bgTop;
  const artLayer = safeArt
    ? (layout === 'editorial-band'
        ? `<g clip-path="url(#nc-band-clip)"><image href="${safeArt}" x="0" y="0" width="${w}" height="${Math.round(h * 0.62)}" preserveAspectRatio="xMidYMid slice"/><rect x="0" y="0" width="${w}" height="${Math.round(h * 0.62)}" fill="${scrimColor}" opacity="${(overlayOpacity * 0.65).toFixed(2)}"/></g>`
        : `<image href="${safeArt}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/><rect x="0" y="0" width="${w}" height="${h}" fill="${scrimColor}" opacity="${overlayOpacity.toFixed(2)}"/>`)
    : '';

  const ornament = !safeArt ? svgOrnamentMarkup(style, w, h) : '';
  const framePad = Math.round(Math.min(w, h) * 0.045);
  const frameMarkup = cover.showFrame !== false
    ? `<rect x="${framePad}" y="${framePad}" width="${w - framePad * 2}" height="${h - framePad * 2}" fill="none" stroke="${style.accent}" stroke-width="1.5" opacity="0.45"/>`
    : '';

  let bodyMarkup = '';

  if (layout === 'vertical-calligraphy') {
    const cols = splitVerticalTitleColumns(title, isWide ? 6 : 9, isWide ? 4 : 3);
    const maxLen = Math.max(1, ...cols.map(col => col.length));
    const maxHSize = Math.floor((h * 0.72) / Math.max(1, maxLen * 1.12));
    const maxWSize = Math.floor((w * 0.56) / Math.max(1, cols.length * 1.25));
    const baseSize = Math.min(isWide ? 62 : 78, maxHSize, maxWSize);
    const titleSize = Math.max(30, Math.min(82, Math.round(baseSize * scaleMul)));
    const startX = w - Math.round(w * 0.14);
    const startY = Math.round(h * 0.13);
    const colGap = Math.round(titleSize * 1.24);
    const charStep = Math.round(titleSize * 1.12);

    const titleCols = cols.map((col, cIdx) => {
      const x = startX - cIdx * colGap;
      return col.map((ch, rIdx) => {
        const y = startY + rIdx * charStep;
        return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-family="${fontFamily}" font-size="${titleSize}" font-weight="700" fill="${style.ink}">${escapeXml(ch)}</text>`;
      }).join('');
    }).join('');

    const subCols = splitVerticalTitleColumns(subtitle, isWide ? 10 : 16, 2);
    const subSize = Math.max(16, Math.min(24, Math.round(titleSize * 0.36)));
    const subGap = Math.round(subSize * 1.45);
    const subStep = Math.round(subSize * 1.24);
    const firstSubX = startX - cols.length * colGap - Math.round(w * 0.035);
    const subMarkup = subCols.map((col, cIdx) => {
      const x = firstSubX - cIdx * subGap;
      if (x < Math.round(w * 0.25)) return '';
      return col.map((ch, rIdx) =>
        `<text x="${x}" y="${startY + 4 + rIdx * subStep}" text-anchor="middle" dominant-baseline="central" font-family="${fontFamily}" font-size="${subSize}" font-weight="500" fill="${style.muted}">${escapeXml(ch)}</text>`,
      ).join('');
    }).join('');

    const sealX = Math.round(w * 0.12);
    const sealY = Math.round(h * 0.72);
    const sealSize = Math.round(Math.min(w, h) * 0.07);
    const sealMarkup = `<rect x="${sealX}" y="${sealY}" width="${sealSize}" height="${sealSize}" rx="4" fill="${style.accent}" opacity="0.92"/>
      <text x="${sealX + sealSize / 2}" y="${sealY + sealSize / 2}" text-anchor="middle" dominant-baseline="central" font-family="${fontFamily}" font-size="${Math.round(sealSize * 0.44)}" font-weight="700" fill="#FFFFFF">${escapeXml(Array.from(badge || '书').slice(0, 2).join(''))}</text>`;
    const authMarkup = author
      ? `<text x="${sealX}" y="${Math.round(h * 0.87)}" font-family="${fontFamily}" font-size="${Math.round(Math.min(w, h) * 0.03)}" font-weight="600" fill="${style.ink}">${escapeXml(author)}</text>`
      : '';
    const badgeMarkup = badge
      ? `<text x="${sealX}" y="${Math.round(h * 0.14)}" font-family="${fontFamily}" font-size="${Math.round(Math.min(w, h) * 0.024)}" font-weight="600" letter-spacing="3" fill="${style.accent}">${escapeXml(badge.toUpperCase())}</text>`
      : '';

    bodyMarkup = `${badgeMarkup}${titleCols}${subMarkup}${sealMarkup}${authMarkup}`;
  } else if (layout === 'editorial-band') {
    const bandY = Math.round(h * 0.62);
    const bandH = h - bandY;
    const padX = Math.round(w * 0.09);
    const titleChars = Array.from(title).length;
    const fitMul = titleChars > 18 ? 0.74 : titleChars > 12 ? 0.86 : 1;
    const titleSize = Math.round((isWide ? 48 : 66) * scaleMul * fitMul);
    const maxLineChars = Math.max(8, Math.floor((w - padX * 2) / (titleSize * 0.96)));
    const titleLines = wrapCoverLines(title, maxLineChars, 3);
    const subLines = wrapCoverLines(subtitle, isWide ? 34 : 20, 2);
    const lineH = Math.round(titleSize * 1.18);
    const subSize = Math.max(18, Math.round(titleSize * 0.36));

    const badgePill = badge
      ? `<rect x="${padX}" y="${Math.round(h * 0.08)}" width="${Math.max(110, Array.from(badge).length * 22 + 36)}" height="38" rx="6" fill="${style.bandBg}" opacity="0.88"/>
         <text x="${padX + 18}" y="${Math.round(h * 0.08) + 25}" font-family="${fontFamily}" font-size="19" font-weight="600" fill="${style.bandInk}">${escapeXml(badge)}</text>`
      : '';

    const titleSvg = titleLines.map((ln, idx) =>
      `<text x="${padX}" y="${bandY + Math.round(bandH * 0.25) + idx * lineH}" font-family="${fontFamily}" font-size="${titleSize}" font-weight="700" fill="${style.bandInk}">${escapeXml(ln)}</text>`,
    ).join('');
    const subY = bandY + Math.round(bandH * 0.25) + titleLines.length * lineH + 14;
    const subSvg = subLines.map((ln, idx) =>
      `<text x="${padX}" y="${subY + idx * Math.round(subSize * 1.4)}" font-family="${fontFamily}" font-size="${subSize}" font-weight="400" fill="${style.bandInk}" opacity="0.78">${escapeXml(ln)}</text>`,
    ).join('');
    const authSvg = author
      ? `<text x="${padX}" y="${h - Math.round(bandH * 0.13)}" font-family="${fontFamily}" font-size="${Math.round(subSize * 0.92)}" font-weight="600" fill="${style.accent}">${escapeXml(author)}</text>`
      : '';

    bodyMarkup = `${badgePill}
      <rect x="0" y="${bandY}" width="${w}" height="${bandH}" fill="${style.bandBg}"/>
      <rect x="${padX}" y="${bandY + Math.round(bandH * 0.1)}" width="72" height="5" fill="${style.accent}"/>
      ${titleSvg}${subSvg}${authSvg}`;
  } else if (layout === 'bottom-poster') {
    const padX = Math.round(w * 0.09);
    const titleChars = Array.from(title).length;
    const fitMul = titleChars > 18 ? 0.72 : titleChars > 12 ? 0.84 : 1;
    const titleSize = Math.round((isWide ? 58 : 76) * scaleMul * fitMul);
    const maxLineChars = Math.max(8, Math.floor((w - padX * 2) / (titleSize * 0.96)));
    const titleLines = wrapCoverLines(title, maxLineChars, 3);
    const subLines = wrapCoverLines(subtitle, isWide ? 32 : 18, 2);
    const lineH = Math.round(titleSize * 1.16);
    const subSize = Math.max(20, Math.round(titleSize * 0.34));
    const blockStartY = Math.round(h * (isWide ? 0.44 : 0.56));

    const gradOverlay = `<rect x="0" y="${Math.round(h * 0.35)}" width="${w}" height="${Math.round(h * 0.65)}" fill="url(#nc-fade)"/>`;
    const badgeSvg = badge
      ? `<text x="${padX}" y="${Math.round(h * 0.11)}" font-family="${fontFamily}" font-size="22" font-weight="700" letter-spacing="3" fill="${style.accent}">${escapeXml(badge.toUpperCase())}</text>`
      : '';
    const titleSvg = titleLines.map((ln, idx) =>
      `<text x="${padX}" y="${blockStartY + idx * lineH}" font-family="${fontFamily}" font-size="${titleSize}" font-weight="800" fill="${style.ink}">${escapeXml(ln)}</text>`,
    ).join('');
    const subY = blockStartY + titleLines.length * lineH + 16;
    const subSvg = subLines.map((ln, idx) =>
      `<text x="${padX}" y="${subY + idx * Math.round(subSize * 1.4)}" font-family="${fontFamily}" font-size="${subSize}" font-weight="400" fill="${style.muted}">${escapeXml(ln)}</text>`,
    ).join('');
    const authSvg = author
      ? `<line x1="${padX}" y1="${h - Math.round(h * 0.11)}" x2="${padX + 44}" y2="${h - Math.round(h * 0.11)}" stroke="${style.accent}" stroke-width="3"/>
         <text x="${padX + 58}" y="${h - Math.round(h * 0.1)}" font-family="${fontFamily}" font-size="24" font-weight="600" fill="${style.ink}">${escapeXml(author)}</text>`
      : '';

    bodyMarkup = `${gradOverlay}${badgeSvg}${titleSvg}${subSvg}${authSvg}`;
  } else {
    // classic-center
    const cx = Math.round(w / 2);
    const titleChars = Array.from(title).length;
    const fitMul = titleChars > 18 ? 0.72 : titleChars > 12 ? 0.84 : 1;
    const titleSize = Math.round((isWide ? 60 : 78) * scaleMul * fitMul);
    const maxLineChars = Math.max(8, Math.floor((w * 0.82) / (titleSize * 0.96)));
    const titleLines = wrapCoverLines(title, maxLineChars, 3);
    const subLines = wrapCoverLines(subtitle, isWide ? 28 : 18, 2);
    const lineH = Math.round(titleSize * 1.18);
    const subSize = Math.max(20, Math.round(titleSize * 0.34));
    const startY = Math.round(h * 0.36);

    const badgeSvg = badge
      ? `<text x="${cx}" y="${Math.round(h * 0.13)}" text-anchor="middle" font-family="${fontFamily}" font-size="22" font-weight="600" letter-spacing="4" fill="${style.accent}">${escapeXml(badge.toUpperCase())}</text>`
      : '';
    const titleSvg = titleLines.map((ln, idx) =>
      `<text x="${cx}" y="${startY + idx * lineH}" text-anchor="middle" font-family="${fontFamily}" font-size="${titleSize}" font-weight="700" fill="${style.ink}">${escapeXml(ln)}</text>`,
    ).join('');
    const ruleY = startY + titleLines.length * lineH + 10;
    const ruleSvg = `<line x1="${cx - 48}" y1="${ruleY}" x2="${cx + 48}" y2="${ruleY}" stroke="${style.accent}" stroke-width="3"/>`;
    const subSvg = subLines.map((ln, idx) =>
      `<text x="${cx}" y="${ruleY + 46 + idx * Math.round(subSize * 1.42)}" text-anchor="middle" font-family="${fontFamily}" font-size="${subSize}" font-weight="400" fill="${style.muted}">${escapeXml(ln)}</text>`,
    ).join('');
    const authSvg = author
      ? `<text x="${cx}" y="${h - Math.round(h * 0.09)}" text-anchor="middle" font-family="${fontFamily}" font-size="24" font-weight="600" letter-spacing="2" fill="${style.ink}">${escapeXml(author)}</text>`
      : '';

    bodyMarkup = `${badgeSvg}${titleSvg}${ruleSvg}${subSvg}${authSvg}`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" role="img" aria-label="${escapeXml(title)}">
  <defs>${defs}</defs>
  <rect x="0" y="0" width="${w}" height="${h}" fill="url(#nc-bg)"/>
  ${artLayer}
  ${ornament}
  ${frameMarkup}
  ${bodyMarkup}
</svg>`;
}
