// Shared WeChat Official Account formatting, readiness audit, ops kit & cross-platform converters.
// Pure functions — bundled into both Host (ZIP export) and Client (live preview & clipboard copy).
import { nativeLayout, parseChartSeries, parseDonutSeries, parseTimelineItems, parseFlowSteps, parseMultiStats, parseQuoteCard } from './visual.js';
import { contentFingerprint } from './content-fingerprint.js';

export const WECHAT_DEFAULT_THEME = 'obsidian-editorial';
export const LEGACY_WECHAT_THEME = 'obsidiana-editorial';
export const WECHAT_DEFAULT_LAYOUT = 'magazine';
export const WECHAT_LAYOUTS = ['magazine', 'minimal', 'report', 'letter', 'handbook', 'newspaper', 'dialogue', 'apple-note', 'guofeng', 'spotlight'];
export const WECHAT_FONT_PRESETS = ['auto', 'sans', 'serif', 'editorial', 'rounded'];
export const WECHAT_COLOR_TONES = ['theme', 'duotone', 'warm-ink', 'cool-slate', 'vibrant', 'mono'];
export const WECHAT_EMPHASIS_STYLES = ['accent', 'marker', 'underline', 'pill', 'ink'];
export const WECHAT_PARAGRAPH_STYLES = ['auto', 'standard', 'indent', 'airy', 'dropcap', 'rhythm'];

export const WECHAT_INLINE_COLORS = [
  { id: 'accent', swatch: 'theme' },
  { id: 'alt', swatch: 'alt' },
  { id: 'red', color: '#B9382C', soft: '#FDEEEB', border: '#F0BDB7' },
  { id: 'blue', color: '#1D56B8', soft: '#EEF4FF', border: '#BDD3FA' },
  { id: 'green', color: '#256F54', soft: '#ECF7F2', border: '#B2DEC9' },
  { id: 'amber', color: '#B86A11', soft: '#FEF5E6', border: '#F2D09B' },
  { id: 'purple', color: '#6644CC', soft: '#F3EEFF', border: '#D1C0FA' },
  { id: 'muted', swatch: 'muted' },
];

export const WECHAT_STYLE_RECIPES = [
  { layout: 'guofeng', theme: 'tingfeng-vermilion', font: 'serif', colorTone: 'warm-ink', emphasis: 'underline', paragraph: 'indent' },
  { layout: 'apple-note', theme: 'apple-slate', font: 'sans', colorTone: 'cool-slate', emphasis: 'pill', paragraph: 'airy' },
  { layout: 'newspaper', theme: 'ft-newsprint', font: 'editorial', colorTone: 'duotone', emphasis: 'ink', paragraph: 'dropcap' },
  { layout: 'spotlight', theme: 'violet-studio', font: 'sans', colorTone: 'vibrant', emphasis: 'marker', paragraph: 'rhythm' },
  { layout: 'report', theme: 'cobalt-tech', font: 'sans', colorTone: 'duotone', emphasis: 'accent', paragraph: 'standard' },
  { layout: 'dialogue', theme: 'matcha-calm', font: 'rounded', colorTone: 'duotone', emphasis: 'marker', paragraph: 'rhythm' },
  { layout: 'letter', theme: 'kinfolk-serif', font: 'serif', colorTone: 'warm-ink', emphasis: 'underline', paragraph: 'indent' },
  { layout: 'handbook', theme: 'amber-warmth', font: 'sans', colorTone: 'vibrant', emphasis: 'pill', paragraph: 'standard' },
  { layout: 'minimal', theme: 'kyoto-indigo', font: 'editorial', colorTone: 'mono', emphasis: 'ink', paragraph: 'airy' },
  { layout: 'magazine', theme: 'obsidian-editorial', font: 'editorial', colorTone: 'duotone', emphasis: 'accent', paragraph: 'dropcap' },
];

export function resolveWeChatLayout(id) {
  const normalized = String(id || '').trim();
  return WECHAT_LAYOUTS.includes(normalized) ? normalized : WECHAT_DEFAULT_LAYOUT;
}

export function resolveWeChatFont(id) {
  const normalized = String(id || '').trim();
  return WECHAT_FONT_PRESETS.includes(normalized) ? normalized : 'auto';
}

export function resolveWeChatColorTone(id) {
  const normalized = String(id || '').trim();
  return WECHAT_COLOR_TONES.includes(normalized) ? normalized : 'theme';
}

export function resolveWeChatEmphasis(id) {
  const normalized = String(id || '').trim();
  return WECHAT_EMPHASIS_STYLES.includes(normalized) ? normalized : 'accent';
}

export function resolveWeChatParagraphStyle(id) {
  const normalized = String(id || '').trim();
  return WECHAT_PARAGRAPH_STYLES.includes(normalized) ? normalized : 'auto';
}

export const WECHAT_THEMES = [
  {
    id: 'tingfeng-vermilion',
    bg: '#FFFFFF',
    text: '#2B2825',
    muted: '#6E6862',
    heading: '#1F1C19',
    accent: '#A83B2D',
    accentSoft: '#FBF4F2',
    accentBorder: '#DFC5BF',
    accentAlt: '#3A5A6B',
    accentAltSoft: '#EFF4F7',
    accentAltBorder: '#BFD0DA',
    highlightBg: '#FBF0DF',
    quoteBg: '#FAF7F2',
    codeBg: '#23201E',
    codeInk: '#F5EFE9',
    badgeBg: '#A83B2D',
    badgeInk: '#FFFFFF',
    bodyFontSize: '16px',
    bodyLineHeight: '1.88',
    restrained: true,
    swatches: ['#FAF7F2', '#A83B2D', '#2B2825'],
  },
  {
    id: 'obsidian-editorial',
    bg: '#FFFFFF',
    text: '#262626',
    muted: '#6B6B6B',
    heading: '#141414',
    accent: '#C87A2B',
    accentSoft: '#FFF6EB',
    accentBorder: '#E9C598',
    accentAlt: '#2A6F7F',
    accentAltSoft: '#EDF6F8',
    accentAltBorder: '#B7D7DF',
    highlightBg: '#FEF1D6',
    quoteBg: '#FAF8F5',
    codeBg: '#18181B',
    codeInk: '#F4F4F5',
    badgeBg: '#1A1A1A',
    badgeInk: '#F6C27D',
    swatches: ['#141414', '#C87A2B', '#FAF8F5'],
  },
  {
    id: 'kinfolk-serif',
    bg: '#FFFFFF',
    text: '#2E2925',
    muted: '#7A6F66',
    heading: '#1F1A17',
    accent: '#C85A32',
    accentSoft: '#FDF2EC',
    accentBorder: '#E8B8A2',
    accentAlt: '#5E6B4C',
    accentAltSoft: '#F2F5EE',
    accentAltBorder: '#C7D3BA',
    highlightBg: '#FCEFD9',
    quoteBg: '#FAF6F0',
    codeBg: '#2B2520',
    codeInk: '#F7EFE6',
    badgeBg: '#C85A32',
    badgeInk: '#FFFFFF',
    swatches: ['#F6F1E7', '#C85A32', '#1F1A17'],
  },
  {
    id: 'celadon-classic',
    bg: '#FFFFFF',
    text: '#22312C',
    muted: '#5D726A',
    heading: '#15241F',
    accent: '#2D6A57',
    accentSoft: '#EEF6F2',
    accentBorder: '#A9CEC0',
    accentAlt: '#B84A39',
    accentAltSoft: '#FDF2F0',
    accentAltBorder: '#E5BFB8',
    highlightBg: '#F6EED9',
    quoteBg: '#F4F8F6',
    codeBg: '#192622',
    codeInk: '#E8F2EE',
    badgeBg: '#2D6A57',
    badgeInk: '#FFFFFF',
    swatches: ['#ECF2EE', '#2D6A57', '#B84A39'],
  },
  {
    id: 'swiss-clean',
    bg: '#FFFFFF',
    text: '#1F2329',
    muted: '#646A73',
    heading: '#111317',
    accent: '#D9303E',
    accentSoft: '#FEF1F2',
    accentBorder: '#F2B8BD',
    accentAlt: '#1D4ED8',
    accentAltSoft: '#EFF5FF',
    accentAltBorder: '#BFD7FE',
    highlightBg: '#FEF3C7',
    quoteBg: '#F6F7F9',
    codeBg: '#111317',
    codeInk: '#F3F5F8',
    badgeBg: '#111317',
    badgeInk: '#FFFFFF',
    swatches: ['#111317', '#D9303E', '#F6F7F9'],
  },
  {
    id: 'cobalt-tech',
    bg: '#FFFFFF',
    text: '#1E293B',
    muted: '#64748B',
    heading: '#0F172A',
    accent: '#1D4ED8',
    accentSoft: '#EFF6FF',
    accentBorder: '#BFDBFE',
    accentAlt: '#0F766E',
    accentAltSoft: '#EDFBF8',
    accentAltBorder: '#A7DFD7',
    highlightBg: '#FEF3C7',
    quoteBg: '#F5F8FF',
    codeBg: '#0F172A',
    codeInk: '#E2E8F0',
    badgeBg: '#1D4ED8',
    badgeInk: '#FFFFFF',
    swatches: ['#0F172A', '#1D4ED8', '#EFF6FF'],
  },
  {
    id: 'ft-newsprint',
    bg: '#FCF5EC',
    text: '#241B17',
    muted: '#6D5B50',
    heading: '#1B1310',
    accent: '#9E2A2B',
    accentSoft: '#F8E7DD',
    accentBorder: '#DEC4B4',
    accentAlt: '#1F5C6E',
    accentAltSoft: '#EDF4F6',
    accentAltBorder: '#B8CED5',
    highlightBg: '#F7E7C6',
    quoteBg: '#F6EAE0',
    codeBg: '#231A16',
    codeInk: '#FAF0E6',
    badgeBg: '#9E2A2B',
    badgeInk: '#FFFFFF',
    bodyFontSize: '16px',
    bodyLineHeight: '1.88',
    restrained: true,
    swatches: ['#FCF5EC', '#9E2A2B', '#1B1310'],
  },
  {
    id: 'monocle-pine',
    bg: '#FFFFFF',
    text: '#222E28',
    muted: '#5D6E65',
    heading: '#13211B',
    accent: '#2B5443',
    accentSoft: '#EEF4F0',
    accentBorder: '#C1D4CA',
    accentAlt: '#B68635',
    accentAltSoft: '#FAF4E6',
    accentAltBorder: '#DFCCA3',
    highlightBg: '#FBF0D9',
    quoteBg: '#F5F8F6',
    codeBg: '#141D18',
    codeInk: '#F3EDE0',
    badgeBg: '#1B362B',
    badgeInk: '#E8C984',
    bodyFontSize: '15.5px',
    bodyLineHeight: '1.88',
    swatches: ['#141D18', '#2B5443', '#D8AE5E'],
  },
  {
    id: 'kyoto-indigo',
    bg: '#FFFFFF',
    text: '#23262B',
    muted: '#666E78',
    heading: '#161A20',
    accent: '#2D4A63',
    accentSoft: '#EFF4F8',
    accentBorder: '#C5D3DF',
    accentAlt: '#A64B3C',
    accentAltSoft: '#FBF2F0',
    accentAltBorder: '#E1C0B9',
    highlightBg: '#F6EEDB',
    quoteBg: '#F6F4EF',
    codeBg: '#1C242C',
    codeInk: '#F2F5F8',
    badgeBg: '#2D4A63',
    badgeInk: '#FFFFFF',
    bodyFontSize: '16px',
    bodyLineHeight: '1.9',
    restrained: true,
    swatches: ['#F5EFE4', '#2D4A63', '#23262B'],
  },
  {
    id: 'champagne-luxe',
    bg: '#FFFFFF',
    text: '#2B241E',
    muted: '#786D61',
    heading: '#1D1814',
    accent: '#A67C42',
    accentSoft: '#FAF5EC',
    accentBorder: '#E0D1B8',
    accentAlt: '#4A5D52',
    accentAltSoft: '#F0F4F2',
    accentAltBorder: '#C4D2CA',
    highlightBg: '#F9EEDB',
    quoteBg: '#FBF8F3',
    codeBg: '#241E19',
    codeInk: '#FAF7F1',
    badgeBg: '#A67C42',
    badgeInk: '#FFFFFF',
    bodyFontSize: '15.5px',
    bodyLineHeight: '1.88',
    swatches: ['#FAF7F1', '#A67C42', '#2B241E'],
  },
  {
    id: 'apple-slate',
    bg: '#FFFFFF',
    text: '#1D1D1F',
    muted: '#6E6E73',
    heading: '#1D1D1F',
    accent: '#0071E3',
    accentSoft: '#EBF4FF',
    accentBorder: '#C7DDF8',
    accentAlt: '#0F766E',
    accentAltSoft: '#EDFAF7',
    accentAltBorder: '#AEE0D6',
    highlightBg: '#FEF3C7',
    quoteBg: '#F5F5F7',
    codeBg: '#1D1D1F',
    codeInk: '#F5F5F7',
    badgeBg: '#0071E3',
    badgeInk: '#FFFFFF',
    bodyFontSize: '15.5px',
    bodyLineHeight: '1.88',
    restrained: true,
    swatches: ['#F5F5F7', '#0071E3', '#1D1D1F'],
  },
  {
    id: 'matcha-calm',
    bg: '#FFFFFF',
    text: '#243026',
    muted: '#5E6E61',
    heading: '#162118',
    accent: '#4A7C59',
    accentSoft: '#ECF5EE',
    accentBorder: '#C2D9C8',
    accentAlt: '#B46936',
    accentAltSoft: '#FCF4EC',
    accentAltBorder: '#E4C6AC',
    highlightBg: '#F9F0D7',
    quoteBg: '#F3F7F4',
    codeBg: '#18241B',
    codeInk: '#EDF5EF',
    badgeBg: '#4A7C59',
    badgeInk: '#FFFFFF',
    bodyFontSize: '15.5px',
    bodyLineHeight: '1.9',
    restrained: true,
    swatches: ['#F3F7F4', '#4A7C59', '#162118'],
  },
  {
    id: 'amber-warmth',
    bg: '#FFFDF9',
    text: '#2B2118',
    muted: '#786552',
    heading: '#1E1610',
    accent: '#D97706',
    accentSoft: '#FEF3C7',
    accentBorder: '#EAD3A8',
    accentAlt: '#2B6CB0',
    accentAltSoft: '#EEF5FC',
    accentAltBorder: '#BED6EE',
    highlightBg: '#FDE9B7',
    quoteBg: '#FDF6E9',
    codeBg: '#231A12',
    codeInk: '#FDF8F0',
    badgeBg: '#D97706',
    badgeInk: '#FFFFFF',
    bodyFontSize: '15.5px',
    bodyLineHeight: '1.86',
    swatches: ['#FFFDF9', '#D97706', '#2B2118'],
  },
  {
    id: 'violet-studio',
    bg: '#FFFFFF',
    text: '#1F1D2B',
    muted: '#69657E',
    heading: '#141220',
    accent: '#6D4AFF',
    accentSoft: '#F1EDFF',
    accentBorder: '#D4C7FF',
    accentAlt: '#D9468F',
    accentAltSoft: '#FDF0F6',
    accentAltBorder: '#F2C0D9',
    highlightBg: '#FDEFB2',
    quoteBg: '#F7F5FF',
    codeBg: '#161424',
    codeInk: '#F3F0FF',
    badgeBg: '#6D4AFF',
    badgeInk: '#FFFFFF',
    bodyFontSize: '15.5px',
    bodyLineHeight: '1.85',
    swatches: ['#F7F5FF', '#6D4AFF', '#141220'],
  },
];

export function canonicalWeChatThemeId(id) {
  return id === LEGACY_WECHAT_THEME ? WECHAT_DEFAULT_THEME : id;
}

export function resolveWeChatTheme(themeId) {
  return WECHAT_THEMES.find(item => item.id === canonicalWeChatThemeId(themeId)) || WECHAT_THEMES.find(item => item.id === WECHAT_DEFAULT_THEME) || WECHAT_THEMES[0];
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeWeChatUrl(raw) {
  const val = String(raw ?? '').replace(/[\u0000-\u0020\u007f]+/g, '').trim();
  if (!val) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(val)) return /^https?:/i.test(val);
  return !val.startsWith('//');
}

function resolveEffectivePalette(theme, colorTone = 'theme') {
  const tone = resolveWeChatColorTone(colorTone);
  const accentAlt = theme.accentAlt || theme.accent;
  const accentAltSoft = theme.accentAltSoft || theme.accentSoft;
  const accentAltBorder = theme.accentAltBorder || theme.accentBorder;
  const highlightBg = theme.highlightBg || theme.accentSoft;
  const base = {
    ...theme,
    accentAlt,
    accentAltSoft,
    accentAltBorder,
    highlightBg,
    boldColor: theme.accent,
    hlBg: theme.accentSoft,
    hlInk: theme.heading,
    hlBorder: theme.accentBorder,
    quoteAccent: theme.accent,
  };
  if (tone === 'duotone') {
    return {
      ...base,
      hlBg: accentAltSoft,
      hlBorder: accentAltBorder,
      quoteAccent: accentAlt,
    };
  }
  if (tone === 'warm-ink') {
    return {
      ...base,
      text: '#382E28',
      heading: '#1E1713',
      muted: '#78695F',
      highlightBg: '#FBEFD9',
      hlBg: '#FBEFD9',
    };
  }
  if (tone === 'cool-slate') {
    return {
      ...base,
      text: '#25303D',
      heading: '#101926',
      muted: '#627182',
      highlightBg: '#EAF2FE',
      hlBg: accentAltSoft,
      hlBorder: accentAltBorder,
      quoteAccent: accentAlt,
    };
  }
  if (tone === 'vibrant') {
    return {
      ...base,
      hlBg: highlightBg,
      hlBorder: theme.accent,
      quoteAccent: accentAlt,
    };
  }
  if (tone === 'mono') {
    return {
      ...base,
      heading: '#111111',
      text: '#2B2B2B',
      muted: '#6E6E6E',
      boldColor: '#111111',
      hlBg: '#F1F1EF',
      hlInk: '#111111',
      hlBorder: '#BFBFB8',
      quoteBg: '#F7F7F5',
      quoteAccent: '#2B2B2B',
      accentSoft: '#F3F3F1',
      accentBorder: '#D4D4CE',
      accentAlt: '#4A4A48',
      accentAltSoft: '#F3F3F1',
      accentAltBorder: '#D4D4CE',
      badgeBg: '#1F1F1F',
      badgeInk: '#FFFFFF',
    };
  }
  return base;
}

function wcResolveInlineColorSpec(token, palette) {
  const key = String(token || '').toLowerCase();
  if (key === 'accent') return { color: palette.accent, soft: palette.accentSoft, border: palette.accentBorder, weight: '600' };
  if (key === 'alt') return { color: palette.accentAlt || palette.accent, soft: palette.accentAltSoft || palette.accentSoft, border: palette.accentAltBorder || palette.accentBorder, weight: '600' };
  if (key === 'muted') return { color: palette.muted, soft: palette.quoteBg, border: palette.accentBorder, weight: '400' };
  const preset = WECHAT_INLINE_COLORS.find(c => c.id === key);
  if (preset && preset.color) return { color: preset.color, soft: preset.soft, border: preset.border, weight: '600' };
  return { color: palette.accent, soft: palette.accentSoft, border: palette.accentBorder, weight: '600' };
}

export function stripWeChatMarkup(raw = '') {
  return String(raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/^:::\s*[a-zA-Z0-9_-]+(?:[ \t]+[^\n]*)?$/gm, '')
    .replace(/^:::\s*$/gm, '')
    .replace(/^>\s*\[!(?:TIP|WARN|WARNING|KEY|INFO|NOTE|STORY)\][ \t]*/gmi, '> ')
    .replace(/^>>\s?/gm, '> ')
    .replace(/\{(?:bg:|c:)?(?:accent|alt|red|blue|green|amber|purple|muted)\|([^}\n]+?)\}/gi, '$1')
    .replace(/\{(?:tag|badge)[:|]([^}\n]+?)\}/gi, '[$1]')
    .replace(/\{big\|([^}\n]+?)\}/gi, '$1')
    .replace(/\+\+([^+\n]+?)\+\+/g, '$1')
    .replace(/~~([^~\n]+?)~~/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function formatWeChatInline(raw, theme, footnotes = null, styleCtx = null) {
  const placeholders = [];
  const stash = html => {
    const idx = placeholders.length;
    placeholders.push(html);
    return `\u0000WCTOK${idx}\u0000`;
  };
  const emphasis = resolveWeChatEmphasis(styleCtx?.emphasis);
  const boldColor = theme.boldColor || theme.accent;
  const hlBg = theme.hlBg || theme.accentSoft;
  const hlInk = theme.hlInk || theme.heading;
  const hlBorder = theme.hlBorder || theme.accentBorder;
  const accentAlt = theme.accentAlt || theme.accent;
  const accentAltSoft = theme.accentAltSoft || theme.accentSoft;
  const accentAltBorder = theme.accentAltBorder || theme.accentBorder;
  const highlightBg = theme.highlightBg || theme.accentSoft;

  let working = String(raw ?? '').replace(/\u0000WCTOK\d+\u0000/g, '');
  // 1. Protect inline code spans first so ** / == / * inside code never corrupt tags
  working = working.replace(/`([^`\n]+?)`/g, (_, code) =>
    stash(`<code style="font-family:Menlo,Consolas,monospace;font-size:13px;padding:2px 6px;border-radius:4px;background:${theme.accentSoft};color:${theme.accent};">${escapeHtml(code)}</code>`));
  // 2. Links (supporting balanced parentheses inside URLs like Wikipedia)
  working = working.replace(/\[([^\]]+?)\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)\)/g, (_m, label, url) => {
    const cleanUrl = url.trim();
    if (footnotes) {
      let idx = footnotes.findIndex(f => f.url === cleanUrl);
      if (idx < 0) {
        footnotes.push({ label: label.trim() || cleanUrl, url: cleanUrl });
        idx = footnotes.length - 1;
      }
      return stash(`<span style="color:${theme.heading};border-bottom:1px dashed ${theme.accentBorder};">${escapeHtml(label.trim())}</span><sup style="color:${theme.accent};font-weight:700;font-size:11px;margin-left:2px;">[${idx + 1}]</sup>`);
    }
    return stash(`<a href="${escapeHtml(cleanUrl)}" style="color:${theme.accent};text-decoration:underline;">${escapeHtml(label.trim())}</a>`);
  });
  // 3. Semantic inline colors, highlight backgrounds, pill badges, and enlarged numbers
  working = working
    .replace(/\{bg:(accent|alt|red|blue|green|amber|purple|muted)\|([^}\n]+?)\}/gi, (_, tok, txt) => {
      const spec = wcResolveInlineColorSpec(tok, theme);
      return stash(`<span style="background:${spec.soft};color:${theme.heading};padding:1px 6px;border-radius:4px;border-bottom:1.5px solid ${spec.border};font-weight:600;">${escapeHtml(txt)}</span>`);
    })
    .replace(/\{(?:c:)?(accent|alt|red|blue|green|amber|purple|muted)\|([^}\n]+?)\}/gi, (_, tok, txt) => {
      const spec = wcResolveInlineColorSpec(tok, theme);
      return stash(`<span style="color:${spec.color};font-weight:${spec.weight};">${escapeHtml(txt)}</span>`);
    })
    .replace(/\{(?:tag|badge)[:|]([^}\n]+?)\}/gi, (_, txt) =>
      stash(`<span style="display:inline-block;padding:1px 7px;border-radius:999px;font-size:12px;font-weight:700;background:${accentAltSoft};color:${accentAlt};border:1px solid ${accentAltBorder};vertical-align:baseline;margin:0 2px;">${escapeHtml(txt.trim())}</span>`))
    .replace(/\{big\|([^}\n]+?)\}/gi, (_, txt) =>
      stash(`<span style="font-size:1.22em;font-weight:700;color:${theme.accent};letter-spacing:0.2px;">${escapeHtml(txt)}</span>`));

  let html = escapeHtml(working)
    .replace(/==([^=\n]+?)==/g, (_, hl) => {
      if (emphasis === 'marker') {
        return `<span style="background:${highlightBg};color:${theme.heading};font-weight:700;padding:1px 6px;border-radius:3px;">${hl}</span>`;
      }
      if (emphasis === 'underline') {
        return `<span style="color:${theme.accent};font-weight:700;border-bottom:1.5px dashed ${accentAlt};padding-bottom:1px;">${hl}</span>`;
      }
      if (emphasis === 'pill') {
        return `<span style="background:${theme.accent};color:#FFFFFF;font-weight:700;padding:1px 8px;border-radius:999px;font-size:0.94em;">${hl}</span>`;
      }
      if (emphasis === 'ink') {
        return `<span style="color:${theme.heading};font-weight:600;background:${theme.quoteBg};padding:1px 5px;border-bottom:1px solid ${theme.accentBorder};">${hl}</span>`;
      }
      return `<span style="background:${hlBg};color:${hlInk};font-weight:700;padding:1px 6px;border-radius:4px;border-bottom:2px solid ${hlBorder};">${hl}</span>`;
    })
    .replace(/\+\+([^+\n]+?)\+\+/g, (_, ul) =>
      `<span style="color:${theme.heading};border-bottom:2px solid ${accentAlt};padding-bottom:1px;">${ul}</span>`)
    .replace(/~~([^~\n]+?)~~/g, (_, del) =>
      `<span style="text-decoration:line-through;color:${theme.muted};">${del}</span>`)
    .replace(/\*\*([^*\n]+?)\*\*/g, (_, bold) => {
      if (emphasis === 'marker') {
        return `<strong style="background:linear-gradient(transparent 58%, ${highlightBg} 58%);color:${theme.heading};font-weight:700;padding:0 2px;">${bold}</strong>`;
      }
      if (emphasis === 'underline') {
        return `<strong style="color:${theme.heading};font-weight:700;border-bottom:2px solid ${theme.accent};padding-bottom:1px;">${bold}</strong>`;
      }
      if (emphasis === 'pill') {
        return `<strong style="color:${accentAlt};font-weight:700;">${bold}</strong>`;
      }
      if (emphasis === 'ink') {
        return `<strong style="color:${theme.heading};font-weight:700;">${bold}</strong>`;
      }
      return `<strong style="color:${boldColor};font-weight:700;">${bold}</strong>`;
    })
    .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, (_, pre, em) =>
      `${pre}<em style="font-style:italic;color:${theme.muted};">${em}</em>`);
  html = html.replace(/\u0000WCTOK(\d+)\u0000/g, (_m, idx) => placeholders[Number(idx)] ?? '');
  return html;
}

function isMarkdownTableSeparator(line) {
  const t = String(line || '').trim();
  if (!t.includes('-')) return false;
  const cells = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  return cells.length >= 2 && cells.every(c => /^:?-{2,}:?$/.test(c));
}

function splitMarkdownTableRow(line) {
  return String(line || '').trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
}

function renderMarkdownTable(headerCells, bodyRows, theme, footnotes, styleCtx = null) {
  const colCount = Math.max(headerCells.length, ...bodyRows.map(r => r.length));
  const norm = row => Array.from({ length: colCount }, (_, idx) => row[idx] || '');
  const ths = norm(headerCells).map(cell =>
    `<th style="padding:9px 11px;text-align:left;font-size:13.5px;font-weight:700;color:${theme.heading};background:${theme.accentSoft};border:1px solid ${theme.accentBorder};white-space:nowrap;">${formatWeChatInline(cell, theme, footnotes, styleCtx)}</th>`).join('');
  const trs = bodyRows.map((row, rIdx) => {
    const rowBg = rIdx % 2 === 1 ? theme.quoteBg : theme.bg;
    const tds = norm(row).map(cell =>
      `<td style="padding:8px 11px;font-size:13.5px;line-height:1.6;color:${theme.text};background:${rowBg};border:1px solid ${theme.accentBorder};vertical-align:top;">${formatWeChatInline(cell, theme, footnotes, styleCtx)}</td>`).join('');
    return `<tr>${tds}</tr>`;
  }).join('');
  return `<section style="margin:20px 0;overflow-x:auto;"><table style="width:100%;border-collapse:collapse;border-spacing:0;table-layout:auto;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></section>`;
}

const FIGURE_LAYOUT_LABELS = {
  bar: '数据条形图',
  trend: '趋势折线图',
  donut: '占比环形图',
  flow: '因果流程图',
  timeline: '演进时间线',
  comparison: '双栏对照',
  table: '结构对比表',
  stat: '核心 KPI 看板',
  quote: '证言金句卡',
  cards: '核心框架图',
  steps: '关键步骤图',
  editorial: '深度图解',
  atmosphere: '纯氛围无字插图',
};

function renderFigureBlock(fig, theme, indexLabel, articleLayout = 'magazine') {
  const caption = escapeHtml(fig.caption || fig.heading || `图 ${indexLabel}`);
  if (fig.src && isSafeWeChatUrl(fig.src)) {
    const imgStyle = articleLayout === 'apple-note'
      ? 'display:block;width:100%;max-width:100%;height:auto;border-radius:14px;'
      : articleLayout === 'minimal'
        ? 'display:block;width:100%;max-width:100%;height:auto;border-radius:4px;'
        : articleLayout === 'newspaper' || articleLayout === 'guofeng'
          ? `display:block;width:100%;max-width:100%;height:auto;border-radius:2px;padding:4px;background:${theme.bg};border:1px solid ${theme.accentBorder};box-sizing:border-box;`
          : `display:block;width:100%;max-width:100%;height:auto;border-radius:10px;border:1px solid ${theme.accentBorder};`;
    const capHtml = caption
      ? articleLayout === 'spotlight'
        ? `<p style="margin:8px auto 0;display:inline-block;padding:3px 10px;border-radius:999px;background:${theme.accentSoft};font-size:12px;line-height:1.5;color:${theme.accent};font-weight:600;">▲ ${caption}</p>`
        : `<p style="margin:8px 0 0;font-size:12.5px;line-height:1.5;color:${theme.muted};text-align:center;">▲ ${caption}</p>`
      : '';
    return `<section style="margin:24px 0;text-align:center;">
  <img src="${escapeHtml(fig.src)}" alt="${caption}" style="${imgStyle}" />
  ${capHtml}
</section>`;
  }
  if (fig.role === 'atmosphere' || String(fig.template || '').toLowerCase() === 'atmosphere') {
    const sceneHint = escapeHtml(String(fig.imagePrompt || fig.caption || fig.heading || '自然光纪实摄影 / 独立刊物氛围插画').slice(0, 90));
    return `<section style="margin:22px 0;padding:15px 17px;border-radius:10px;background:${theme.quoteBg};border:1px solid ${theme.accentBorder};text-align:center;">
  <p style="margin:0;font-size:11.5px;font-weight:700;letter-spacing:0.8px;color:${theme.accent};">文内配图槽位 ${indexLabel} · ${FIGURE_LAYOUT_LABELS.atmosphere}</p>
  <p style="margin:7px 0 0;font-size:13.5px;line-height:1.6;color:${theme.heading};">${sceneHint}</p>
  <p style="margin:8px 0 0;font-size:11.5px;color:${theme.muted};">▲ ${caption}（0 字纯画面 · 生成配图后直接嵌图）</p>
</section>`;
  }
  const layout = nativeLayout({ pages: [{ id: '__cover__' }, { id: fig.id || 'fig' }] }, { id: fig.id || 'fig', template: fig.template, heading: fig.heading, copy: fig.copy });
  const kindLabel = FIGURE_LAYOUT_LABELS[layout] || '内容信息图';
  const rawCopy = String(fig.copy || '').trim();
  let bodyHtml = '';

  if (layout === 'bar' || layout === 'trend' || layout === 'donut') {
    const parsed = layout === 'donut' ? parseDonutSeries(rawCopy) : parseChartSeries(rawCopy);
    if (parsed?.items?.length) {
      const maxAbs = Math.max(...parsed.items.map(it => Math.abs(it.value)), 1e-6);
      const rows = parsed.items.slice(0, 5).map((it, idx) => {
        const pct = Math.max(8, Math.round((layout === 'donut' ? it.share : Math.abs(it.value) / maxAbs) * 100));
        const valText = layout === 'donut' && !parsed.allPct ? `${it.rawValue} (${it.pctLabel})` : it.rawValue;
        const barColor = idx === 0 ? theme.accent : theme.accentBorder;
        return `<tr>
          <td style="padding:5px 8px 5px 0;font-size:12.5px;color:${theme.text};white-space:nowrap;width:30%;">${escapeHtml(it.label)}</td>
          <td style="padding:5px 8px;width:50%;"><section style="background:${theme.bg};border-radius:4px;overflow:hidden;border:1px solid ${theme.accentBorder};"><section style="width:${pct}%;height:9px;background:${barColor};border-radius:3px;"></section></section></td>
          <td style="padding:5px 0 5px 6px;font-size:12.5px;font-weight:700;color:${idx === 0 ? theme.accent : theme.heading};text-align:right;white-space:nowrap;">${escapeHtml(valText)}</td>
        </tr>`;
      }).join('');
      bodyHtml = `<table style="width:100%;border-collapse:collapse;margin-top:10px;"><tbody>${rows}</tbody></table>`;
    }
  } else if (layout === 'stat') {
    const stats = parseMultiStats(rawCopy);
    if (stats?.length) {
      const cells = stats.slice(0, 3).map(st => `<td style="padding:10px 8px;text-align:center;background:${theme.bg};border:1px solid ${theme.accentBorder};border-radius:6px;">
        <p style="margin:0;font-size:18px;font-weight:700;color:${theme.accent};">${escapeHtml(st.value)}</p>
        <p style="margin:4px 0 0;font-size:12px;color:${theme.text};line-height:1.4;">${escapeHtml(st.label)}</p>
      </td>`).join('');
      bodyHtml = `<table style="width:100%;border-collapse:separate;border-spacing:6px 0;margin-top:10px;"><tbody><tr>${cells}</tr></tbody></table>`;
    }
  } else if (layout === 'timeline' || layout === 'flow') {
    const nodes = layout === 'flow'
      ? (parseFlowSteps(rawCopy)?.nodes || []).map(n => ({ marker: n.tag, title: n.title, detail: n.detail }))
      : (parseTimelineItems(rawCopy) || []);
    if (nodes.length) {
      bodyHtml = `<section style="margin-top:10px;text-align:left;">${nodes.slice(0, 4).map((nd, idx) => `<p style="margin:0 0 6px;font-size:12.5px;line-height:1.55;color:${theme.text};"><strong style="display:inline-block;padding:1px 6px;border-radius:4px;background:${idx === 0 ? theme.accent : theme.accentSoft};color:${idx === 0 ? theme.badgeInk : theme.accent};font-size:11.5px;margin-right:6px;">${escapeHtml(nd.marker)}</strong><strong style="color:${theme.heading};">${escapeHtml(nd.title)}</strong>${nd.detail ? `<span style="color:${theme.muted};"> · ${escapeHtml(nd.detail)}</span>` : ''}</p>`).join('')}</section>`;
    }
  } else if (layout === 'quote') {
    const q = parseQuoteCard(rawCopy, fig.heading);
    if (q) {
      bodyHtml = `<section style="margin-top:10px;padding:10px 12px;border-left:3px solid ${theme.accent};background:${theme.bg};text-align:left;border-radius:6px;">
        <p style="margin:0;font-size:14px;line-height:1.7;font-weight:700;color:${theme.heading};">“${escapeHtml(q.quote)}”</p>
        ${q.attribution ? `<p style="margin:6px 0 0;font-size:12px;color:${theme.accent};text-align:right;">—— ${escapeHtml(q.attribution)}</p>` : ''}
      </section>`;
    }
  }

  if (!bodyHtml) {
    const previewLines = rawCopy.split(/\r?\n/).map(s => s.replace(/^[-*•\s]+/, '').trim()).filter(Boolean).slice(0, 4);
    if (previewLines.length) {
      bodyHtml = `<section style="margin-top:9px;text-align:left;">${previewLines.map(ln => `<p style="margin:0 0 5px;font-size:12.5px;line-height:1.55;color:${theme.muted};">▪ ${escapeHtml(ln.slice(0, 72))}</p>`).join('')}</section>`;
    }
  }

  return `<section style="margin:22px 0;padding:15px 17px;border-radius:10px;background:${theme.quoteBg};border:1px solid ${theme.accentBorder};">
  <p style="margin:0;font-size:11.5px;font-weight:700;letter-spacing:0.8px;color:${theme.accent};">文内配图槽位 ${indexLabel} · ${kindLabel}</p>
  <p style="margin:5px 0 0;font-size:14.5px;font-weight:700;color:${theme.heading};line-height:1.45;">${caption}</p>
  ${bodyHtml}
  <p style="margin:10px 0 0;font-size:11px;color:${theme.muted};text-align:right;">16:9 高清信息图预览 · 生成或推送公众号时自动渲染成图</p>
</section>`;
}

function lexicalBigrams(raw) {
  const clean = String(raw || '').toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ').trim();
  const grams = new Set();
  for (const tok of clean.split(/\s+/)) {
    if (!tok) continue;
    if (/^[a-z0-9]+$/.test(tok)) {
      if (tok.length >= 2) grams.add(tok);
    } else {
      const chars = Array.from(tok);
      for (let i = 0; i < chars.length - 1; i++) grams.add(chars[i] + chars[i + 1]);
    }
  }
  return grams;
}

const WECHAT_NON_VIEWPOINT_RE = /^(?:写在前面|前言|引言|导语|写在最后|结语|尾声|总结|总结与展望|后记|参考资料|参考文献|资料来源|延伸阅读|今日互动|互动话题|声明|免责声明)$/u;

function cleanWeChatViewpointHeading(raw) {
  return String(raw || '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/^\*{1,2}(.+?)\*{1,2}$/, '$1')
    .replace(/^第?\s*[一二三四五六七八九十百]+\s*[、.．:：\s]+/, '')
    .replace(/^(?:观点|要点|部分|节)\s*[一二三四五六七八九十\d]+\s*[、.．:：\s]*/, '')
    .replace(/^0?\d{1,2}\s*[、.．]\s*/, '')
    .replace(/^[（(]\s*[一二三四五六七八九十\d]+\s*[）)]\s*/, '')
    .replace(/^[①-⑮]\s*/, '')
    .trim();
}

/**
 * Extract structured viewpoints / sections from a WeChat article body.
 * Recognizes `##` headings first, then `###`, then standalone numbered / Chinese-ordinal viewpoint lines.
 */
export function extractWeChatViewpoints(body, { max = 15 } = {}) {
  const source = String(body || '').replace(/\r\n?/g, '\n');
  if (!source.trim()) return [];
  const lines = source.split('\n');
  const fencedLine = new Array(lines.length).fill(false);
  let fenceCh = '';
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!fenceCh && (t.startsWith('```') || t.startsWith(':::'))) {
      fenceCh = t.startsWith('```') ? '```' : ':::';
      fencedLine[i] = true;
      continue;
    }
    if (fenceCh) {
      fencedLine[i] = true;
      if ((fenceCh === '```' && t.startsWith('```')) || (fenceCh === ':::' && t === ':::')) fenceCh = '';
    }
  }

  const scanTier = matcher => {
    const found = [];
    for (let i = 0; i < lines.length; i++) {
      if (fencedLine[i]) continue;
      const raw = matcher(lines[i].trim());
      if (raw) found.push({ lineIdx: i, heading: raw, cleanHeading: cleanWeChatViewpointHeading(raw) || raw });
    }
    return found;
  };

  const h2Hits = scanTier(t => /^##\s+(.+)$/.exec(t)?.[1]?.trim() || '');
  const h3Hits = h2Hits.length >= 2 ? [] : scanTier(t => /^###\s+(.+)$/.exec(t)?.[1]?.trim() || '');
  const numberedHits = (h2Hits.length >= 2 || h3Hits.length >= 2) ? [] : scanTier(t => {
    if (!t || t.startsWith('>') || t.startsWith('![')) return '';
    const unwrapped = t.replace(/^\*{2}(.+?)\*{2}$/, '$1').trim();
    const len = Array.from(unwrapped).length;
    if (len < 2 || len > 44 || /[：:]$/.test(unwrapped)) return '';
    const isNumbered = /^(?:(?:[一二三四五六七八九十]+|十[一二三四五]?)[、.．]\s*\S|第[一二三四五六七八九十]+\s*[、.．:：\s]\S|(?:观点|要点)\s*[一二三四五六七八九十\d]+[、.．:：\s]\S|[（(](?:[一二三四五六七八九十]+|\d{1,2})[）)]\s*\S|[①-⑮]\s*\S|0?\d{1,2}[、.]\s*\S)/u.test(unwrapped);
    return isNumbered ? unwrapped : '';
  });

  let picked = h2Hits.length >= 2 ? h2Hits
    : h3Hits.length >= 2 ? h3Hits
    : numberedHits.length >= 2 ? numberedHits
    : h2Hits;

  if (picked.length >= 3) {
    const filtered = picked.filter(item => !WECHAT_NON_VIEWPOINT_RE.test(item.cleanHeading));
    if (filtered.length >= 2) picked = filtered;
  }

  return picked.slice(0, Math.max(1, max)).map((item, idx, arr) => {
    const endLine = idx + 1 < arr.length ? arr[idx + 1].lineIdx - 1 : lines.length - 1;
    const textLines = lines.slice(item.lineIdx + 1, endLine + 1)
      .filter(l => !/^\s*!\[[^\]]*\]\(slide:\d+\)\s*$/.test(l));
    const excerpt = textLines
      .map(l => l.replace(/^[-*•>\s#]+/, '').trim())
      .filter(l => l && !l.startsWith(':::') && !l.startsWith('```'))
      .join(' ')
      .replace(/\s+/g, ' ')
      .slice(0, 140);
    return {
      index: idx + 1,
      heading: item.heading,
      cleanHeading: item.cleanHeading,
      startLine: item.lineIdx,
      endLine,
      textLines,
      excerpt,
    };
  });
}

/**
 * Recommend total WeChat pageCount (`1 cover + N viewpoint figures`) from body viewpoints.
 */
export function recommendedWeChatPageCount(body, fallback = 4) {
  const viewpoints = extractWeChatViewpoints(body, { max: 19 });
  if (viewpoints.length >= 2) return Math.min(20, 1 + viewpoints.length);
  return Math.min(20, Math.max(3, Number(fallback) || 4));
}

/**
 * Automatically bind WeChat inline figures (pages[1..N]) into the best-matching viewpoints / chapters
 * via `![caption](slide:N)` anchors. Idempotent by default; pass `{ replaceExisting: true }` to re-anchor cleanly.
 */
export function autoPlaceWeChatFigures(body, pages = [], { replaceExisting = false } = {}) {
  let source = String(body || '').replace(/\r\n?/g, '\n');
  if (!source.trim() || !Array.isArray(pages) || pages.length < 2) return source;
  if (replaceExisting) {
    source = source.replace(/^\s*!\[[^\]]*\]\(slide:\d+\)\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  }

  const existing = new Set();
  for (const m of source.matchAll(/!\[[^\]]*\]\(slide:(\d+)\)/g)) existing.add(Number(m[1]));

  const unplaced = [];
  for (let i = 1; i < pages.length; i++) {
    const slideNum = i + 1;
    if (!existing.has(slideNum)) {
      unplaced.push({ slideNum, figIndex: i - 1, page: pages[i] });
    }
  }
  if (!unplaced.length) return source;

  const lines = source.split('\n');
  const rawH2 = [];
  lines.forEach((line, idx) => {
    if (/^##\s+/.test(line.trim())) {
      if (rawH2.length) rawH2[rawH2.length - 1].endLine = idx - 1;
      rawH2.push({ heading: line.trim().replace(/^##\s+/, ''), startLine: idx, endLine: lines.length - 1, textLines: [] });
    } else if (rawH2.length) {
      rawH2[rawH2.length - 1].textLines.push(line);
    }
  });
  const viewpoints = extractWeChatViewpoints(source, { max: 20 });
  const chapters = (rawH2.length === pages.length - 1 && viewpoints.length !== pages.length - 1)
    ? rawH2
    : viewpoints;

  if (!chapters.length) {
    // No structured viewpoints/headings: distribute figures cleanly between paragraphs
    const paras = source.split(/\n{2,}/).filter(p => p.trim());
    if (paras.length < 2) return source;
    const step = Math.max(1, Math.floor(paras.length / (unplaced.length + 1)));
    const insertAfter = new Map();
    unplaced.forEach((item, idx) => {
      const pos = Math.min(paras.length - 1, (idx + 1) * step - 1);
      const list = insertAfter.get(pos) || [];
      list.push(item);
      insertAfter.set(pos, list);
    });
    const out = [];
    paras.forEach((para, idx) => {
      out.push(para);
      for (const item of (insertAfter.get(idx) || [])) {
        const cap = String(item.page?.heading || `图 ${item.figIndex + 1}`).replace(/[\[\]\r\n]+/g, '').trim();
        out.push(`![${cap}](slide:${item.slideNum})`);
      }
    });
    return out.join('\n\n');
  }

  const chapterMeta = chapters.map(ch => ({
    headingGrams: lexicalBigrams(ch.cleanHeading || ch.heading),
    bodyGrams: lexicalBigrams((ch.textLines || []).join(' ')),
  }));
  const usedChapters = new Set();
  const assignments = new Map(); // chapterIdx -> unplaced[]

  for (const item of unplaced) {
    const figGrams = lexicalBigrams(`${item.page?.heading || ''} ${item.page?.copy || ''}`);
    let bestIdx = -1;
    let bestScore = -Infinity;
    chapters.forEach((_, cIdx) => {
      let overlap = 0;
      for (const g of figGrams) {
        if (chapterMeta[cIdx].headingGrams.has(g)) overlap += 2;
        else if (chapterMeta[cIdx].bodyGrams.has(g)) overlap += 1;
      }
      // Strongly prefer unused chapters so N viewpoints + N inline figures align 1-to-1
      const spreadBonus = usedChapters.has(cIdx)
        ? (usedChapters.size < chapters.length ? -100 : 0)
        : 2.5;
      const orderAffinity = Math.max(0, 1.2 - Math.abs(cIdx - Math.min(chapters.length - 1, item.figIndex)) * 0.35);
      const score = overlap + spreadBonus + orderAffinity;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = cIdx;
      }
    });
    if (bestIdx < 0) bestIdx = Math.min(chapters.length - 1, item.figIndex);
    usedChapters.add(bestIdx);
    const list = assignments.get(bestIdx) || [];
    list.push(item);
    assignments.set(bestIdx, list);
  }

  // Insert markers right at the last non-empty line of each assigned chapter (bottom-up so line indices stay stable)
  const outLines = [...lines];
  for (let cIdx = chapters.length - 1; cIdx >= 0; cIdx--) {
    const items = assignments.get(cIdx);
    if (!items?.length) continue;
    let insertAt = chapters[cIdx].endLine;
    while (insertAt > chapters[cIdx].startLine && !outLines[insertAt].trim()) insertAt--;
    const markers = items.map(item => {
      const cap = String(item.page?.heading || `图 ${item.figIndex + 1}`).replace(/[\[\]\r\n]+/g, '').trim();
      return `\n![${cap}](slide:${item.slideNum})`;
    });
    outLines.splice(insertAt + 1, 0, ...markers);
  }
  return outLines.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * Deterministic lightweight fingerprint of the content pushed to a WeChat Official Account draft.
 * Runs identically in both Node (Host) and Browser (Client) so UI detects unsynced local edits.
 */
export function wechatDraftContentHash(note) {
  if (!note || typeof note !== 'object') return '';
  const payload = JSON.stringify({
    title: String(note.title || '').trim(),
    digest: String(note.digest || '').trim(),
    author: String(note.author || '').trim(),
    sourceUrl: String(note.sourceUrl || '').trim(),
    body: String(note.body || '').replace(/\r\n?/g, '\n').trim(),
    wechatTheme: String(note.design?.wechatTheme || ''),
    textLayout: String(note.design?.textLayout || ''),
    ...(note.design?.wechatFont ? { wechatFont: String(note.design.wechatFont) } : {}),
    ...(note.design?.wechatColorTone ? { wechatColorTone: String(note.design.wechatColorTone) } : {}),
    ...(note.design?.wechatEmphasis ? { wechatEmphasis: String(note.design.wechatEmphasis) } : {}),
    ...(note.design?.wechatParagraph ? { wechatParagraph: String(note.design.wechatParagraph) } : {}),
    ...(note.design?.fontScale ? { fontScale: String(note.design.fontScale) } : {}),
    ...(note.design?.align ? { align: String(note.design.align) } : {}),
    pages: (Array.isArray(note.pages) ? note.pages : []).map(p => [
      p.id || '',
      String(p.heading || '').trim(),
      String(p.copy || '').replace(/\r\n?/g, '\n').trim(),
      p.template || '',
      p.assetId || '',
      p.mediaAssetId || '',
      ...(p.role ? [p.role] : []),
      ...(p.caption ? [String(p.caption).trim()] : []),
    ]),
  });
  return contentFingerprint(payload, 'wc1');
}

export function isWeChatDraftOutOfSync(note) {
  if (!note || note.platform !== 'wechat') return false;
  const pushedHash = note.wechatDraft?.contentHash;
  if (!note.wechatDraft?.mediaId || !pushedHash) return false;
  return wechatDraftContentHash(note) !== pushedHash;
}

const WC_CALLOUT_PRESETS = {
  tip: { label: '实操贴士', icon: '✦', color: '#256F54', bg: '#EFF8F4', border: '#A7D7C2' },
  warn: { label: '避坑提醒', icon: '▲', color: '#B9382C', bg: '#FDF2F0', border: '#ECC0BA' },
  warning: { label: '避坑提醒', icon: '▲', color: '#B9382C', bg: '#FDF2F0', border: '#ECC0BA' },
  info: { label: '背景补充', icon: '◈', color: '#1D56B8', bg: '#F0F5FF', border: '#BDD3FA' },
  note: { label: '补充说明', icon: '◈', color: '#1D56B8', bg: '#F0F5FF', border: '#BDD3FA' },
};

function wcRenderCalloutCard(kind, title, bodyLines, palette, footnotes, styleCtx, fontCss = '') {
  const k = String(kind || 'key').toLowerCase();
  const preset = WC_CALLOUT_PRESETS[k];
  const color = preset ? preset.color : (k === 'story' ? palette.accentAlt : palette.accent);
  const bg = preset ? preset.bg : (k === 'story' ? palette.accentAltSoft : palette.accentSoft);
  const border = preset ? preset.border : (k === 'story' ? palette.accentAltBorder : palette.accentBorder);
  const defaultTitle = preset ? preset.label : (k === 'story' ? '现场细节' : '核心结论');
  const icon = preset ? preset.icon : (k === 'story' ? '❖' : '★');
  const headText = title ? title.trim() : defaultTitle;
  const inner = bodyLines.length
    ? bodyLines.map((ln, idx) =>
        `<p style="margin:${idx === bodyLines.length - 1 ? '0' : '0 0 7px'};font-size:14.5px;line-height:1.8;color:${palette.heading};${fontCss}">${formatWeChatInline(ln, palette, footnotes, styleCtx)}</p>`).join('')
    : '';
  return `<section style="margin:22px 0;padding:14px 16px;border-radius:10px;background:${bg};border:1px solid ${border};border-left:4px solid ${color};">
  <p style="margin:0${inner ? ' 0 6px' : ''};font-size:12px;font-weight:700;letter-spacing:0.6px;color:${color};">${icon} ${escapeHtml(headText)}</p>
  ${inner}
</section>`;
}

function wcRenderPullQuote(lines, palette, footnotes, styleCtx, serifStack) {
  const clean = lines.map(l => l.trim()).filter(Boolean);
  if (!clean.length) return '';
  let attr = '';
  const body = [...clean];
  if (body.length > 1 && /^(?:——|--|—)\s*\S+/.test(body[body.length - 1])) {
    attr = body.pop().replace(/^(?:——|--|—)\s*/, '').trim();
  }
  const inner = body.map((ln, idx) =>
    `<p style="margin:${idx === body.length - 1 ? '0' : '0 0 8px'};font-family:${serifStack};font-size:16.5px;line-height:1.85;font-weight:600;color:${palette.heading};text-align:center;">${formatWeChatInline(ln, palette, footnotes, styleCtx)}</p>`).join('');
  return `<section style="margin:26px 8px;padding:18px 16px;border-top:1.5px solid ${palette.accent};border-bottom:1.5px solid ${palette.accentBorder};background:${palette.quoteBg};">
  <p style="margin:0 0 6px;font-size:20px;line-height:1;color:${palette.accent};text-align:center;">“</p>
  ${inner}
  ${attr ? `<p style="margin:10px 0 0;font-size:12.5px;color:${palette.muted};text-align:center;letter-spacing:0.6px;">—— ${formatWeChatInline(attr, palette, footnotes, styleCtx)}</p>` : ''}
</section>`;
}

function wcRenderFencedBlock(kind, title, blockLines, palette, footnotes, styleCtx, { serifStack, bodyFontCss }) {
  const k = String(kind || '').toLowerCase();
  const nonEmpty = blockLines.map(l => l.trim()).filter(Boolean);
  if (k === 'quote' || k === 'pullquote') {
    return wcRenderPullQuote(nonEmpty, palette, footnotes, styleCtx, serifStack);
  }
  if (k === 'tip' || k === 'warn' || k === 'warning' || k === 'key' || k === 'info' || k === 'note' || k === 'story' || k === 'card') {
    return wcRenderCalloutCard(k, title, nonEmpty, palette, footnotes, styleCtx, bodyFontCss);
  }
  if (k === 'center') {
    if (!nonEmpty.length) return '';
    const inner = nonEmpty.map((ln, idx) =>
      `<p style="margin:${idx === nonEmpty.length - 1 ? '0' : '0 0 8px'};font-size:15.5px;line-height:2.0;color:${palette.heading};text-align:center;${bodyFontCss}">${formatWeChatInline(ln, palette, footnotes, styleCtx)}</p>`).join('');
    return `<section style="margin:26px 12px;padding:6px 0;">${inner}</section>`;
  }
  if (k === 'aside') {
    if (!nonEmpty.length) return '';
    const inner = nonEmpty.map((ln, idx) =>
      `<p style="margin:${idx === nonEmpty.length - 1 ? '0' : '0 0 5px'};font-size:13px;line-height:1.75;color:${palette.muted};${bodyFontCss}">${formatWeChatInline(ln, palette, footnotes, styleCtx)}</p>`).join('');
    return `<section style="margin:18px 0;padding:8px 14px;border-left:2px solid ${palette.accentBorder};">${inner}</section>`;
  }
  if (k === 'stats') {
    const items = nonEmpty.map(ln => {
      const pipe = ln.split('|').map(s => s.trim()).filter(Boolean);
      if (pipe.length >= 2) return { value: pipe[0], label: pipe.slice(1).join(' · ') };
      const colon = /^([^：:]+)[：:]\s*(.+)$/.exec(ln);
      if (colon) return { label: colon[1].trim(), value: colon[2].trim() };
      return { value: ln, label: '' };
    }).slice(0, 4);
    if (!items.length) return '';
    const cells = items.map((st, idx) => {
      const valColor = idx % 2 === 0 ? palette.accent : palette.accentAlt;
      return `<td style="padding:12px 8px;text-align:center;background:${palette.quoteBg};border:1px solid ${palette.accentBorder};border-radius:8px;vertical-align:middle;">
        <p style="margin:0;font-size:20px;font-weight:700;color:${valColor};line-height:1.25;">${formatWeChatInline(st.value, palette, footnotes, styleCtx)}</p>
        ${st.label ? `<p style="margin:5px 0 0;font-size:12px;color:${palette.muted};line-height:1.45;">${formatWeChatInline(st.label, palette, footnotes, styleCtx)}</p>` : ''}
      </td>`;
    }).join('');
    return `<section style="margin:22px 0;">${title ? `<p style="margin:0 0 8px;font-size:12px;font-weight:700;color:${palette.accent};letter-spacing:0.6px;">${escapeHtml(title)}</p>` : ''}<table style="width:100%;border-collapse:separate;border-spacing:6px 0;"><tbody><tr>${cells}</tr></tbody></table></section>`;
  }
  if (k === 'compare') {
    const rows = nonEmpty.map(ln => ln.split('|').map(s => s.trim()));
    let headLeft = '常见误区';
    let headRight = '高阶做法';
    let dataRows = [];
    if (rows.length >= 2 && rows[0].length >= 2 && !/^误区[:：]/.test(rows[0][0])) {
      headLeft = rows[0][0] || headLeft;
      headRight = rows[0][1] || headRight;
      dataRows = rows.slice(1).filter(r => r.length >= 2);
    } else {
      dataRows = rows.filter(r => r.length >= 2);
    }
    if (!dataRows.length) return '';
    const trs = dataRows.map((r, idx) => {
      const bg = idx % 2 === 1 ? palette.quoteBg : palette.bg;
      return `<tr>
        <td style="width:50%;padding:9px 11px;font-size:13.5px;line-height:1.65;color:${palette.muted};background:${bg};border:1px solid ${palette.accentBorder};vertical-align:top;">${formatWeChatInline(r[0], palette, footnotes, styleCtx)}</td>
        <td style="width:50%;padding:9px 11px;font-size:13.5px;line-height:1.65;color:${palette.heading};background:${bg};border:1px solid ${palette.accentBorder};vertical-align:top;">${formatWeChatInline(r[1], palette, footnotes, styleCtx)}</td>
      </tr>`;
    }).join('');
    return `<section style="margin:22px 0;overflow-x:auto;">${title ? `<p style="margin:0 0 8px;font-size:12.5px;font-weight:700;color:${palette.heading};">${escapeHtml(title)}</p>` : ''}<table style="width:100%;border-collapse:collapse;border-spacing:0;"><thead><tr>
      <th style="width:50%;padding:9px 11px;text-align:left;font-size:13px;font-weight:700;color:#8B3A32;background:#FDF2F0;border:1px solid ${palette.accentBorder};">${formatWeChatInline(headLeft, palette, footnotes, styleCtx)}</th>
      <th style="width:50%;padding:9px 11px;text-align:left;font-size:13px;font-weight:700;color:#256F54;background:#EFF8F4;border:1px solid ${palette.accentBorder};">${formatWeChatInline(headRight, palette, footnotes, styleCtx)}</th>
    </tr></thead><tbody>${trs}</tbody></table></section>`;
  }
  if (k === 'qa') {
    if (!nonEmpty.length) return '';
    const items = nonEmpty.map(ln => {
      if (/^(?:Q|问)\s*[:：]/i.test(ln)) {
        const qText = ln.replace(/^(?:Q|问)\s*[:：]\s*/i, '').trim();
        return `<p style="margin:12px 0 6px;font-size:15px;line-height:1.65;font-weight:700;color:${palette.heading};${bodyFontCss}"><span style="display:inline-block;padding:1px 7px;border-radius:4px;background:${palette.badgeBg};color:${palette.badgeInk};font-size:11.5px;margin-right:8px;vertical-align:middle;">Q</span><span style="vertical-align:middle;">${formatWeChatInline(qText, palette, footnotes, styleCtx)}</span></p>`;
      }
      if (/^(?:A|答)\s*[:：]/i.test(ln)) {
        const aText = ln.replace(/^(?:A|答)\s*[:：]\s*/i, '').trim();
        return `<section style="margin:0 0 12px;padding:10px 14px;border-radius:8px;background:${palette.quoteBg};border-left:3px solid ${palette.accentAlt};"><p style="margin:0;font-size:14.5px;line-height:1.8;color:${palette.text};${bodyFontCss}"><strong style="color:${palette.accentAlt};margin-right:6px;">A:</strong>${formatWeChatInline(aText, palette, footnotes, styleCtx)}</p></section>`;
      }
      return `<p style="margin:0 0 8px;font-size:14.5px;line-height:1.8;color:${palette.text};${bodyFontCss}">${formatWeChatInline(ln, palette, footnotes, styleCtx)}</p>`;
    }).join('');
    return `<section style="margin:20px 0;">${title ? `<p style="margin:0 0 6px;font-size:12px;font-weight:700;color:${palette.accent};">${escapeHtml(title)}</p>` : ''}${items}</section>`;
  }
  if (k === 'steps') {
    if (!nonEmpty.length) return '';
    const items = nonEmpty.map((ln, idx) => {
      const clean = ln.replace(/^(?:\d+[.)、]\s*|0?\d+\s+)/, '').trim();
      const num = String(idx + 1).padStart(2, '0');
      return `<p style="margin:0 0 9px;font-size:14.5px;line-height:1.75;color:${palette.text};${bodyFontCss}"><span style="display:inline-block;padding:1px 7px;border-radius:4px;background:${idx === 0 ? palette.accent : palette.accentSoft};color:${idx === 0 ? '#FFFFFF' : palette.accent};font-size:11.5px;font-weight:700;margin-right:8px;">${num}</span>${formatWeChatInline(clean, palette, footnotes, styleCtx)}</p>`;
    }).join('');
    return `<section style="margin:20px 0;padding:14px 16px;border-radius:10px;background:${palette.quoteBg};border:1px solid ${palette.accentBorder};">${title ? `<p style="margin:0 0 10px;font-size:12.5px;font-weight:700;color:${palette.heading};">${escapeHtml(title)}</p>` : ''}${items}</section>`;
  }
  return wcRenderCalloutCard('key', title, nonEmpty, palette, footnotes, styleCtx, bodyFontCss);
}

/**
 * Render a WeChat Official Account article into strictly inline-styled HTML
 * compatible with mp.weixin.qq.com rich-text paste (no <style>, no CSS vars, no grid).
 */
export function renderWeChatArticleHtml(note, options = {}) {
  const baseTheme = resolveWeChatTheme(options.themeId || note?.design?.wechatTheme);
  const layout = resolveWeChatLayout(options.layoutId || note?.design?.textLayout);
  const wechatFont = resolveWeChatFont(options.fontId || note?.design?.wechatFont);
  const colorTone = resolveWeChatColorTone(options.colorTone || note?.design?.wechatColorTone);
  const emphasis = resolveWeChatEmphasis(options.emphasis || note?.design?.wechatEmphasis);
  const paragraphStyle = resolveWeChatParagraphStyle(options.paragraphStyle || note?.design?.wechatParagraph);
  const fontScale = options.fontScale || note?.design?.fontScale || 'normal';
  const alignPref = options.align || note?.design?.align || '';
  const theme = resolveEffectivePalette(baseTheme, colorTone);
  const styleCtx = { emphasis, font: wechatFont, colorTone, paragraphStyle };

  const body = String(note?.body || '').replace(/\r\n?/g, '\n').trim();
  const lines = body ? body.split('\n') : [];
  const inlineFigures = (Array.isArray(note?.pages) ? note.pages.slice(1) : []).map((p, idx) => ({
    index: idx + 2,
    id: p.id,
    role: p.role || '',
    template: p.template || '',
    heading: p.heading || '',
    copy: p.copy || '',
    imagePrompt: p.imagePrompt || '',
    caption: p.caption || p.heading || `配图 ${idx + 1}`,
    src: options.imageUrls?.[p.id] || options.imageUrls?.[idx + 1] || '',
  }));
  const usedFigures = new Set();
  const footnotes = options.convertLinksToFootnotes === false ? null : [];

  const parts = [];
  const guofengNums = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾'];
  const sansStack = `-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif`;
  const serifStack = `'Songti SC','Noto Serif SC','Source Han Serif SC','STSong','SimSun',Georgia,serif`;
  const roundedStack = `'PingFang SC','Hiragino Maru Gothic ProN','Yuanti SC','Microsoft YaHei',sans-serif`;
  const rootFontStack = wechatFont === 'serif' ? serifStack : wechatFont === 'rounded' ? roundedStack : sansStack;
  const headingFontCss = wechatFont === 'serif' || wechatFont === 'editorial'
    ? `font-family:${serifStack};`
    : wechatFont === 'sans'
      ? `font-family:${sansStack};`
      : wechatFont === 'rounded'
        ? `font-family:${roundedStack};`
        : '';
  const bodyFontCss = wechatFont === 'serif'
    ? `font-family:${serifStack};`
    : wechatFont === 'sans'
      ? `font-family:${sansStack};`
      : wechatFont === 'rounded'
        ? `font-family:${roundedStack};`
        : '';
  const scaleDelta = fontScale === 'compact' ? -1 : fontScale === 'large' ? 1.5 : 0;
  const scalePx = pxStr => {
    const n = parseFloat(pxStr);
    return Number.isFinite(n) ? `${n + scaleDelta}px` : pxStr;
  };
  if (options.includeTitleHeader && note?.title) {
    const author = options.author || note?.author || options.account?.signature || options.account?.name || '';
    if (layout === 'newspaper') {
      parts.push(`<section style="margin:0 0 24px;padding:12px 0 16px;border-top:3px solid ${theme.heading};border-bottom:1px solid ${theme.accentBorder};">
  <p style="margin:0 0 6px;font-size:10.5px;font-weight:700;letter-spacing:2px;color:${theme.accent};">ISSUE · 深度特稿</p>
  <h1 style="margin:0 0 8px;font-family:${serifStack};${headingFontCss}font-size:23px;line-height:1.38;font-weight:700;color:${theme.heading};letter-spacing:0.3px;">${escapeHtml(note.title)}</h1>
  ${author ? `<p style="margin:0;font-size:12.5px;color:${theme.muted};">文 / ${escapeHtml(author)}</p>` : ''}
</section>`);
    } else if (layout === 'guofeng') {
      parts.push(`<section style="margin:0 0 26px;padding:16px 12px 18px;border-bottom:1px solid ${theme.accentBorder};text-align:center;">
  <h1 style="margin:0 0 10px;font-family:${serifStack};${headingFontCss}font-size:22px;line-height:1.45;font-weight:700;color:${theme.heading};letter-spacing:1.2px;">${escapeHtml(note.title)}</h1>
  ${author ? `<p style="margin:0;font-size:12.5px;letter-spacing:1px;color:${theme.muted};">〔 ${escapeHtml(author)} 〕</p>` : ''}
</section>`);
    } else if (layout === 'apple-note') {
      parts.push(`<section style="margin:0 0 24px;padding-bottom:16px;border-bottom:1px solid ${theme.accentBorder};">
  <section style="width:28px;height:3px;border-radius:3px;background:${theme.accent};margin:0 0 10px;"></section>
  <h1 style="margin:0 0 8px;${headingFontCss}font-size:22px;line-height:1.35;font-weight:700;color:${theme.heading};letter-spacing:-0.25px;">${escapeHtml(note.title)}</h1>
  ${author ? `<p style="margin:0;font-size:12.5px;color:${theme.muted};">${escapeHtml(author)}</p>` : ''}
</section>`);
    } else if (layout === 'spotlight') {
      parts.push(`<section style="margin:0 0 24px;padding:16px 18px;border-radius:10px;background:${theme.accentSoft};border-left:4px solid ${theme.accent};">
  <h1 style="margin:0 0 8px;${headingFontCss}font-size:21px;line-height:1.4;font-weight:700;color:${theme.heading};">${escapeHtml(note.title)}</h1>
  ${author ? `<p style="margin:0;font-size:12.5px;font-weight:600;color:${theme.accent};">${escapeHtml(author)}</p>` : ''}
</section>`);
    } else {
      parts.push(`<section style="margin:0 0 22px;padding-bottom:16px;border-bottom:1px solid ${theme.accentBorder};">
  <h1 style="margin:0 0 10px;${headingFontCss}font-size:22px;line-height:1.4;font-weight:700;color:${theme.heading};letter-spacing:0.4px;">${escapeHtml(note.title)}</h1>
  ${author ? `<p style="margin:0;font-size:13px;color:${theme.muted};">${escapeHtml(author)}</p>` : ''}
</section>`);
    }
  }

  const headerNote = String(options.headerNote ?? options.account?.wechatHeaderNote ?? '').trim();
  if (headerNote && body) {
    parts.push(`<section style="margin:0 0 20px;padding:11px 14px;border-radius:8px;background:${theme.accentSoft};border:1px solid ${theme.accentBorder};">
  <p style="margin:0;font-size:13px;line-height:1.7;color:${theme.heading};${bodyFontCss}">${formatWeChatInline(headerNote, theme, footnotes, styleCtx)}</p>
</section>`);
  }

  if (options.includeDigestBox && note?.digest?.trim()) {
    const digestText = formatWeChatInline(note.digest.trim(), theme, footnotes, styleCtx);
    if (layout === 'minimal') {
      parts.push(`<section style="margin:0 0 28px;padding:12px 2px;border-top:1px solid ${theme.accentBorder};border-bottom:1px solid ${theme.accentBorder};">
  <p style="margin:0;font-size:14px;line-height:1.85;color:${theme.muted};">${digestText}</p>
</section>`);
    } else if (layout === 'report') {
      parts.push(`<section style="margin:0 0 24px;padding:14px 16px;background:${theme.quoteBg};border:1px solid ${theme.accentBorder};border-top:3px solid ${theme.accent};">
  <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:1.5px;color:${theme.accent};">KEY TAKEAWAYS</p>
  <p style="margin:0;font-size:13.5px;line-height:1.75;color:${theme.text};">${digestText}</p>
</section>`);
    } else if (layout === 'letter') {
      parts.push(`<section style="margin:0 0 26px;padding:14px 18px;border-top:1px dashed ${theme.accentBorder};border-bottom:1px dashed ${theme.accentBorder};">
  <p style="margin:0;font-size:14px;line-height:1.9;color:${theme.muted};text-align:center;">${digestText}</p>
</section>`);
    } else if (layout === 'handbook') {
      parts.push(`<section style="margin:0 0 24px;padding:13px 16px;border-radius:10px;background:${theme.accentSoft};border:1px solid ${theme.accentBorder};">
  <p style="margin:0 0 5px;font-size:11.5px;font-weight:700;letter-spacing:0.8px;color:${theme.accent};">核心速览</p>
  <p style="margin:0;font-size:14px;line-height:1.75;color:${theme.heading};">${digestText}</p>
</section>`);
    } else if (layout === 'newspaper') {
      parts.push(`<section style="margin:0 0 26px;padding:12px 16px;border-top:1px solid ${theme.heading};border-bottom:1px solid ${theme.heading};background:${theme.quoteBg};">
  <p style="margin:0 0 4px;font-size:10.5px;font-weight:700;letter-spacing:1.8px;color:${theme.accent};">编者按 · EDITOR'S NOTE</p>
  <p style="margin:0;font-family:${serifStack};font-size:14px;line-height:1.8;color:${theme.text};">${digestText}</p>
</section>`);
    } else if (layout === 'dialogue') {
      parts.push(`<section style="margin:0 0 24px;padding:14px 16px;border-radius:12px;background:${theme.quoteBg};border:1px solid ${theme.accentBorder};">
  <p style="margin:0 0 5px;font-size:11.5px;font-weight:700;color:${theme.accent};">💬 对话导读</p>
  <p style="margin:0;font-size:14px;line-height:1.8;color:${theme.text};">${digestText}</p>
</section>`);
    } else if (layout === 'apple-note') {
      parts.push(`<section style="margin:0 0 26px;padding:15px 18px;border-radius:14px;background:${theme.quoteBg};border:1px solid ${theme.accentBorder};">
  <p style="margin:0 0 4px;font-size:11px;font-weight:700;letter-spacing:0.8px;color:${theme.accent};">OVERVIEW</p>
  <p style="margin:0;font-size:14px;line-height:1.78;color:${theme.heading};">${digestText}</p>
</section>`);
    } else if (layout === 'guofeng') {
      parts.push(`<section style="margin:0 0 28px;padding:14px 18px;border-top:1px solid ${theme.accentBorder};border-bottom:1px solid ${theme.accentBorder};background:${theme.quoteBg};">
  <p style="margin:0;font-family:${serifStack};font-size:14px;line-height:1.95;color:${theme.muted};text-align:center;">${digestText}</p>
</section>`);
    } else if (layout === 'spotlight') {
      parts.push(`<section style="margin:0 0 24px;padding:14px 16px;border-radius:8px;background:${theme.accentSoft};border:1px solid ${theme.accentBorder};">
  <p style="margin:0 0 4px;font-size:11.5px;font-weight:700;color:${theme.accent};">★ 30 秒看懂核心结论</p>
  <p style="margin:0;font-size:14px;line-height:1.75;color:${theme.heading};">${digestText}</p>
</section>`);
    } else {
      parts.push(`<section style="margin:0 0 24px;padding:14px 16px;border-radius:8px;background:${theme.quoteBg};border-left:3px solid ${theme.accent};">
  <p style="margin:0;font-size:14px;line-height:1.75;color:${theme.muted};">${digestText}</p>
</section>`);
    }
  }

  // Track H2 indices so remaining inline figures can be auto-woven after major sections
  const blockNodes = [];
  let h2Counter = 0;
  let bodyParaCount = 0;
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) { i++; continue; }

    // Code fence
    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blockNodes.push({
        type: 'code',
        html: `<pre style="margin:18px 0;padding:14px 16px;border-radius:8px;background:${theme.codeBg};color:${theme.codeInk};font-family:Menlo,Consolas,monospace;font-size:13px;line-height:1.65;overflow-x:auto;white-space:pre-wrap;word-break:break-all;"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`,
      });
      continue;
    }

    // Fenced Rich Editorial Block (:::kind [optional title] ... :::)
    const fenceMatch = /^:::\s*([a-zA-Z0-9_-]+)(?:[ \t]+(.+))?$/.exec(trimmed);
    if (fenceMatch) {
      const kind = fenceMatch[1];
      const title = (fenceMatch[2] || '').trim();
      const blockLines = [];
      i++;
      while (i < lines.length && !/^:::\s*$/.test(lines[i].trim())) {
        blockLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const richHtml = wcRenderFencedBlock(kind, title, blockLines, theme, footnotes, styleCtx, { serifStack, bodyFontCss });
      if (richHtml) blockNodes.push({ type: 'rich', html: richHtml });
      continue;
    }

    // Explicit slide marker ![caption](slide:2)
    const slideMatch = /^!\[([^\]]*)\]\(slide:(\d+)\)$/.exec(trimmed);
    if (slideMatch) {
      const slideNum = Number(slideMatch[2]);
      const found = inlineFigures.find(f => f.index === slideNum);
      if (found) {
        usedFigures.add(found.index);
        blockNodes.push({
          type: 'figure', figure: { ...found, caption: slideMatch[1] || found.caption },
        });
      }
      i++;
      continue;
    }

    // Standard Markdown image ![alt](https://...)
    const imgMatch = /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/.exec(trimmed);
    if (imgMatch && isSafeWeChatUrl(imgMatch[2])) {
      const alt = escapeHtml(imgMatch[1].trim());
      blockNodes.push({
        type: 'image',
        html: `<section style="margin:22px 0;text-align:center;"><img src="${escapeHtml(imgMatch[2].trim())}" alt="${alt}" style="display:block;width:100%;max-width:100%;height:auto;border-radius:10px;border:1px solid ${theme.accentBorder};" />${alt ? `<p style="margin:8px 0 0;font-size:12.5px;line-height:1.5;color:${theme.muted};text-align:center;">▲ ${alt}</p>` : ''}</section>`,
      });
      i++;
      continue;
    }

    // Divider
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      let hrHtml = `<section style="margin:26px auto;text-align:center;"><span style="display:inline-block;width:64px;height:2px;background:${theme.accentBorder};border-radius:2px;"></span></section>`;
      if (layout === 'minimal') {
        hrHtml = `<section style="margin:30px auto;text-align:center;"><span style="font-size:13px;letter-spacing:8px;color:${theme.accentBorder};">• • •</span></section>`;
      } else if (layout === 'report') {
        hrHtml = `<section style="margin:24px 0;"><section style="height:1px;background:${theme.accentBorder};"></section></section>`;
      } else if (layout === 'letter') {
        hrHtml = `<section style="margin:28px auto;text-align:center;"><span style="font-size:12px;letter-spacing:4px;color:${theme.muted};">— ◇ —</span></section>`;
      } else if (layout === 'handbook') {
        hrHtml = `<section style="margin:24px auto;text-align:center;"><span style="display:inline-block;width:88px;height:2px;background:${theme.accent};border-radius:2px;opacity:0.45;"></span></section>`;
      } else if (layout === 'newspaper') {
        hrHtml = `<section style="margin:26px 0;"><section style="height:2px;border-top:1px solid ${theme.heading};border-bottom:1px solid ${theme.accentBorder};"></section></section>`;
      } else if (layout === 'dialogue') {
        hrHtml = `<section style="margin:26px auto;text-align:center;"><span style="font-size:12px;letter-spacing:6px;color:${theme.accent};">○ ○ ○</span></section>`;
      } else if (layout === 'apple-note') {
        hrHtml = `<section style="margin:28px auto;text-align:center;"><span style="display:inline-block;width:36px;height:3px;border-radius:3px;background:${theme.accentBorder};"></span></section>`;
      } else if (layout === 'guofeng') {
        hrHtml = `<section style="margin:28px auto;text-align:center;"><span style="font-size:13px;letter-spacing:6px;color:${theme.accent};">❖</span></section>`;
      } else if (layout === 'spotlight') {
        hrHtml = `<section style="margin:24px 0;"><section style="height:2px;background:${theme.accentSoft};border-top:1px dashed ${theme.accentBorder};"></section></section>`;
      }
      blockNodes.push({
        type: 'hr',
        html: hrHtml,
      });
      i++;
      continue;
    }

    // H1 Heading (# ...)
    if (/^#\s+/.test(trimmed)) {
      const h1Text = trimmed.replace(/^#\s+/, '').trim();
      blockNodes.push({
        type: 'h1',
        html: `<h1 style="margin:28px 0 16px;${headingFontCss}font-size:20px;line-height:1.45;font-weight:700;color:${theme.heading};letter-spacing:0.35px;">${formatWeChatInline(h1Text, theme, footnotes, styleCtx)}</h1>`,
      });
      i++;
      continue;
    }

    // H2 Heading (## ...)
    if (/^##\s+/.test(trimmed)) {
      h2Counter++;
      const rawTitleText = trimmed.replace(/^##\s+/, '').trim();
      const titleText = rawTitleText.replace(/^(?:0?\d+[、.．·:\s-]+|第[一二三四五六七八九十\d]+[章节部分]\s*[:：·\s]*)/u, '').trim() || rawTitleText;
      const numLabel = String(h2Counter).padStart(2, '0');
      let h2Html;
      if (layout === 'minimal') {
        h2Html = `<section style="margin:38px 0 18px;padding-bottom:8px;border-bottom:1px solid ${theme.accentBorder};">
  <h2 style="margin:0;${headingFontCss}font-size:18px;line-height:1.5;font-weight:600;color:${theme.heading};letter-spacing:0.6px;">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else if (layout === 'report') {
        h2Html = `<section style="margin:30px 0 14px;padding:9px 0 8px;border-top:2px solid ${theme.accent};border-bottom:1px solid ${theme.accentBorder};">
  <p style="margin:0 0 3px;font-size:10.5px;font-weight:700;letter-spacing:1.6px;color:${theme.accent};">PART ${numLabel}</p>
  <h2 style="margin:0;${headingFontCss}font-size:17.5px;line-height:1.45;font-weight:700;color:${theme.heading};">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else if (layout === 'letter') {
        h2Html = `<section style="margin:34px 0 18px;text-align:center;">
  <p style="margin:0 0 4px;font-size:11px;letter-spacing:2px;color:${theme.muted};">— ${numLabel} —</p>
  <h2 style="margin:0;${headingFontCss}font-size:17.5px;line-height:1.55;font-weight:600;color:${theme.heading};letter-spacing:0.8px;">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else if (layout === 'handbook') {
        h2Html = `<section style="margin:28px 0 14px;">
  <span style="display:inline-block;padding:2px 8px;border-radius:4px;background:${theme.badgeBg};color:${theme.badgeInk};font-size:11px;font-weight:700;letter-spacing:0.8px;margin-right:8px;vertical-align:middle;">STEP ${numLabel}</span><h2 style="display:inline;margin:0;${headingFontCss}font-size:17.5px;line-height:1.5;font-weight:700;color:${theme.heading};vertical-align:middle;">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else if (layout === 'newspaper') {
        h2Html = `<section style="margin:34px 0 16px;padding:10px 0 8px;border-top:2px solid ${theme.heading};border-bottom:1px solid ${theme.accentBorder};">
  <p style="margin:0 0 3px;font-size:10.5px;font-weight:700;letter-spacing:1.8px;color:${theme.accent};">CHAPTER ${numLabel}</p>
  <h2 style="margin:0;font-family:${serifStack};${headingFontCss}font-size:19px;line-height:1.4;font-weight:700;color:${theme.heading};">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else if (layout === 'dialogue') {
        h2Html = `<section style="margin:30px 0 16px;">
  <span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${theme.accentSoft};border:1px solid ${theme.accentBorder};color:${theme.accent};font-size:11.5px;font-weight:700;margin-bottom:8px;">${numLabel} · 话题</span>
  <h2 style="margin:0;${headingFontCss}font-size:18px;line-height:1.48;font-weight:700;color:${theme.heading};">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else if (layout === 'apple-note') {
        h2Html = `<section style="margin:34px 0 14px;">
  <section style="width:26px;height:3px;border-radius:3px;background:${theme.accent};margin:0 0 8px;"></section>
  <h2 style="margin:0;${headingFontCss}font-size:18.5px;line-height:1.4;font-weight:700;color:${theme.heading};letter-spacing:-0.2px;">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else if (layout === 'guofeng') {
        const cnNum = guofengNums[h2Counter - 1] || numLabel;
        h2Html = `<section style="margin:34px 0 18px;text-align:center;">
  <span style="display:inline-block;padding:2px 10px;border:1px solid ${theme.accent};border-radius:3px;color:${theme.accent};font-family:${serifStack};font-size:11.5px;font-weight:700;letter-spacing:2px;margin-bottom:8px;">${cnNum}</span>
  <h2 style="margin:0;font-family:${serifStack};${headingFontCss}font-size:18.5px;line-height:1.5;font-weight:700;color:${theme.heading};letter-spacing:1px;">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
  <section style="width:48px;height:1px;background:${theme.accentBorder};margin:10px auto 0;"></section>
</section>`;
      } else if (layout === 'spotlight') {
        h2Html = `<section style="margin:30px 0 16px;padding:10px 14px;border-radius:0 8px 8px 0;background:${theme.accentSoft};border-left:4px solid ${theme.accent};">
  <h2 style="margin:0;${headingFontCss}font-size:17.5px;line-height:1.45;font-weight:700;color:${theme.heading};"><span style="display:inline-block;padding:1px 7px;border-radius:4px;background:${theme.badgeBg};color:${theme.badgeInk};font-size:11.5px;margin-right:8px;vertical-align:middle;">${numLabel}</span><span style="vertical-align:middle;">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</span></h2>
</section>`;
      } else if (theme.id === 'tingfeng-vermilion') {
        h2Html = `<section style="margin:32px 0 16px;padding:2px 0 2px 12px;border-left:3px solid ${theme.accent};">
  <h2 style="margin:0;${headingFontCss}font-size:18.5px;line-height:1.45;font-weight:700;color:${theme.heading};letter-spacing:0.3px;">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else if (theme.id === 'ft-newsprint') {
        h2Html = `<section style="margin:32px 0 16px;padding-top:10px;border-top:2px solid ${theme.accent};border-bottom:1px solid ${theme.accentBorder};padding-bottom:8px;">
  <p style="margin:0 0 3px;font-size:11px;font-weight:700;letter-spacing:1.6px;color:${theme.accent};">SECTION ${numLabel}</p>
  <h2 style="margin:0;${headingFontCss}font-size:18.5px;line-height:1.45;font-weight:700;color:${theme.heading};">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else if (theme.id === 'kyoto-indigo') {
        h2Html = `<section style="margin:32px 0 16px;padding-bottom:9px;border-bottom:1px solid ${theme.accentBorder};">
  <h2 style="margin:0;${headingFontCss}font-size:18px;line-height:1.45;font-weight:700;color:${theme.heading};letter-spacing:0.5px;"><span style="color:${theme.accent};margin-right:8px;font-weight:700;">${numLabel}</span>${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else if (theme.id === 'champagne-luxe') {
        h2Html = `<section style="margin:32px 0 18px;text-align:center;">
  <p style="margin:0 0 5px;font-size:11px;font-weight:700;letter-spacing:2px;color:${theme.accent};">— ${numLabel} —</p>
  <h2 style="margin:0;${headingFontCss}font-size:18px;line-height:1.45;font-weight:700;color:${theme.heading};letter-spacing:0.5px;">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
  <section style="width:42px;height:1.5px;background:${theme.accent};margin:9px auto 0;"></section>
</section>`;
      } else if (theme.id === 'swiss-clean' || theme.id === 'monocle-pine') {
        h2Html = `<section style="margin:30px 0 16px;padding:2px 0 2px 12px;border-left:4px solid ${theme.accent};">
  <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:1.4px;color:${theme.accent};">${numLabel}</p>
  <h2 style="margin:2px 0 0;${headingFontCss}font-size:18px;line-height:1.4;font-weight:700;color:${theme.heading};">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      } else {
        h2Html = `<section style="margin:30px 0 16px;">
  <section style="display:inline-block;padding:2px 9px;border-radius:4px;background:${theme.badgeBg};color:${theme.badgeInk};font-size:12px;font-weight:700;letter-spacing:1px;margin-bottom:6px;">${numLabel}</section>
  <h2 style="margin:0;${headingFontCss}font-size:18px;line-height:1.45;font-weight:700;color:${theme.heading};padding-bottom:8px;border-bottom:1px solid ${theme.accentBorder};">${formatWeChatInline(titleText, theme, footnotes, styleCtx)}</h2>
</section>`;
      }
      blockNodes.push({ type: 'h2', h2Index: h2Counter, html: h2Html });
      i++;
      continue;
    }

    // H3 Heading (### ...)
    if (/^###\s+/.test(trimmed)) {
      const subText = trimmed.replace(/^###\s+/, '').trim();
      const h3MarkerColor = colorTone === 'duotone' || colorTone === 'vibrant' ? theme.accentAlt : theme.accent;
      let h3Html = `<h3 style="margin:22px 0 10px;${headingFontCss}font-size:16px;line-height:1.5;font-weight:700;color:${theme.heading};"><span style="color:${h3MarkerColor};margin-right:6px;">▪</span>${formatWeChatInline(subText, theme, footnotes, styleCtx)}</h3>`;
      if (layout === 'guofeng') {
        h3Html = `<h3 style="margin:24px 0 12px;font-family:${serifStack};${headingFontCss}font-size:16px;line-height:1.55;font-weight:700;color:${theme.heading};">〔 ${formatWeChatInline(subText, theme, footnotes, styleCtx)} 〕</h3>`;
      } else if (layout === 'apple-note') {
        h3Html = `<h3 style="margin:22px 0 10px;${headingFontCss}font-size:16px;line-height:1.45;font-weight:700;color:${theme.heading};letter-spacing:-0.15px;">${formatWeChatInline(subText, theme, footnotes, styleCtx)}</h3>`;
      } else if (layout === 'spotlight') {
        h3Html = `<h3 style="margin:22px 0 10px;padding-left:9px;border-left:2.5px solid ${h3MarkerColor};${headingFontCss}font-size:15.5px;line-height:1.5;font-weight:700;color:${theme.heading};">${formatWeChatInline(subText, theme, footnotes, styleCtx)}</h3>`;
      }
      blockNodes.push({ type: 'h3', html: h3Html });
      i++;
      continue;
    }

    // H4 Heading (#### ...)
    if (/^####\s+/.test(trimmed)) {
      const sub4Text = trimmed.replace(/^####\s+/, '').trim();
      blockNodes.push({
        type: 'h4',
        html: `<h4 style="margin:18px 0 8px;${headingFontCss}font-size:15px;line-height:1.5;font-weight:700;color:${theme.heading};">${formatWeChatInline(sub4Text, theme, footnotes, styleCtx)}</h4>`,
      });
      i++;
      continue;
    }

    // Markdown Table (header | ... + separator |---|---|)
    if (trimmed.includes('|') && i + 1 < lines.length && isMarkdownTableSeparator(lines[i + 1])) {
      const headerCells = splitMarkdownTableRow(trimmed);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        bodyRows.push(splitMarkdownTableRow(lines[i]));
        i++;
      }
      blockNodes.push({ type: 'table', html: renderMarkdownTable(headerCells, bodyRows, theme, footnotes, styleCtx) });
      continue;
    }

    // Centered Pull-Quote (>> ...)
    if (/^>>\s?/.test(trimmed)) {
      const pqLines = [];
      while (i < lines.length && /^>>\s?/.test(lines[i].trim())) {
        pqLines.push(lines[i].trim().replace(/^>>\s?/, ''));
        i++;
      }
      blockNodes.push({
        type: 'quote',
        html: wcRenderPullQuote(pqLines, theme, footnotes, styleCtx, serifStack),
      });
      continue;
    }

    // Blockquote (> ... or > [!TIP|WARN|KEY|INFO|NOTE|STORY] ...)
    if (/^>\s?/.test(trimmed)) {
      const qLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const calloutMatch = /^\[!(TIP|WARN|WARNING|KEY|INFO|NOTE|STORY)\](?:\s+(.*))?$/i.exec(qLines[0] || '');
      if (calloutMatch) {
        const calloutKind = calloutMatch[1].toLowerCase();
        const calloutTitle = (calloutMatch[2] || '').trim();
        const calloutBody = qLines.slice(1).filter(Boolean);
        blockNodes.push({
          type: 'callout',
          html: wcRenderCalloutCard(calloutKind, calloutTitle, calloutBody, theme, footnotes, styleCtx, bodyFontCss),
        });
        continue;
      }
      const quoteAccent = theme.quoteAccent || theme.accent;
      const quoteInner = qLines.map((l, idx) =>
        `<p style="margin:${idx === qLines.length - 1 ? '0' : '0 0 6px'};">${formatWeChatInline(l, theme, footnotes, styleCtx)}</p>`).join('');
      let quoteHtml = `<blockquote style="margin:20px 0;padding:14px 16px;border-radius:8px;background:${theme.quoteBg};border-left:3.5px solid ${quoteAccent};color:${theme.text};font-size:14.5px;line-height:1.8;${bodyFontCss}">${quoteInner}</blockquote>`;
      if (layout === 'minimal') {
        quoteHtml = `<blockquote style="margin:24px 0;padding:4px 0 4px 14px;border-left:2px solid ${theme.accentBorder};color:${theme.muted};font-size:14.5px;line-height:1.9;${bodyFontCss}">${quoteInner}</blockquote>`;
      } else if (layout === 'report') {
        quoteHtml = `<blockquote style="margin:18px 0;padding:12px 15px;background:${theme.quoteBg};border:1px solid ${theme.accentBorder};border-left:4px solid ${quoteAccent};color:${theme.heading};font-size:14px;line-height:1.75;${bodyFontCss}">${quoteInner}</blockquote>`;
      } else if (layout === 'letter') {
        quoteHtml = `<blockquote style="margin:22px 10px;padding:12px 16px;background:${theme.accentSoft};border-radius:6px;color:${theme.muted};font-size:14.5px;line-height:1.9;${bodyFontCss}">${quoteInner}</blockquote>`;
      } else if (layout === 'handbook') {
        quoteHtml = `<blockquote style="margin:18px 0;padding:12px 15px;border-radius:8px;background:${theme.accentSoft};border-left:3px solid ${quoteAccent};color:${theme.heading};font-size:14px;line-height:1.75;${bodyFontCss}"><p style="margin:0 0 4px;font-size:11.5px;font-weight:700;color:${quoteAccent};">▸ 要点提示</p>${quoteInner}</blockquote>`;
      } else if (layout === 'newspaper') {
        quoteHtml = `<blockquote style="margin:22px 0;padding:14px 16px;border-top:1px solid ${theme.accentBorder};border-bottom:1px solid ${theme.accentBorder};background:${theme.quoteBg};font-family:${serifStack};color:${theme.heading};font-size:15px;line-height:1.85;"><p style="margin:0 0 4px;font-size:18px;line-height:1;color:${quoteAccent};">“</p>${quoteInner}</blockquote>`;
      } else if (layout === 'dialogue') {
        quoteHtml = `<blockquote style="margin:20px 0;padding:13px 16px;border-radius:12px;background:${theme.quoteBg};border:1px solid ${theme.accentBorder};color:${theme.heading};font-size:14.5px;line-height:1.82;${bodyFontCss}"><p style="margin:0 0 5px;font-size:11.5px;font-weight:700;color:${quoteAccent};">💬 访谈摘录</p>${quoteInner}</blockquote>`;
      } else if (layout === 'apple-note') {
        quoteHtml = `<blockquote style="margin:20px 0;padding:14px 18px;border-radius:14px;background:${theme.quoteBg};border:1px solid ${theme.accentBorder};color:${theme.heading};font-size:14.5px;line-height:1.8;${bodyFontCss}">${quoteInner}</blockquote>`;
      } else if (layout === 'guofeng') {
        quoteHtml = `<blockquote style="margin:22px 6px;padding:12px 16px;border-left:2.5px solid ${quoteAccent};background:${theme.quoteBg};font-family:${serifStack};color:${theme.text};font-size:14.5px;line-height:1.95;">${quoteInner}</blockquote>`;
      } else if (layout === 'spotlight') {
        quoteHtml = `<blockquote style="margin:20px 0;padding:13px 16px;border-radius:8px;background:${theme.accentSoft};border:1px solid ${theme.accentBorder};border-left:4px solid ${quoteAccent};color:${theme.heading};font-size:14.5px;line-height:1.78;${bodyFontCss}"><p style="margin:0 0 4px;font-size:11.5px;font-weight:700;color:${quoteAccent};">★ 核心结论</p>${quoteInner}</blockquote>`;
      }
      blockNodes.push({
        type: 'quote',
        html: quoteHtml,
      });
      continue;
    }

    // Unordered or Ordered List
    if (/^(?:[-*•]\s+|\d+[.)、]\s+)/.test(trimmed)) {
      const ordered = /^\d+[.)、]\s+/.test(trimmed);
      const items = [];
      while (i < lines.length && (ordered ? /^\d+[.)、]\s+/.test(lines[i].trim()) : /^[-*•]\s+/.test(lines[i].trim()))) {
        const cleanItem = lines[i].trim().replace(ordered ? /^\d+[.)、]\s+/ : /^[-*•]\s+/, '').trim();
        items.push(cleanItem);
        i++;
      }
      const listHtml = items.map((item, idx) => {
        if (layout === 'apple-note') {
          const badge = ordered ? `${idx + 1}` : '•';
          return `<p style="margin:0 0 9px;font-size:${scalePx('15px')};line-height:1.8;color:${theme.text};${bodyFontCss}"><span style="display:inline-block;min-width:20px;height:20px;line-height:20px;text-align:center;border-radius:999px;background:${theme.accentSoft};color:${theme.accent};font-size:11.5px;font-weight:700;margin-right:8px;">${badge}</span>${formatWeChatInline(item, theme, footnotes, styleCtx)}</p>`;
        }
        if (layout === 'spotlight') {
          const badge = ordered ? String(idx + 1).padStart(2, '0') : '▸';
          return `<p style="margin:0 0 9px;font-size:${scalePx('15px')};line-height:1.78;color:${theme.text};${bodyFontCss}"><span style="display:inline-block;padding:0 6px;border-radius:4px;background:${theme.badgeBg};color:${theme.badgeInk};font-size:11.5px;font-weight:700;margin-right:8px;">${badge}</span>${formatWeChatInline(item, theme, footnotes, styleCtx)}</p>`;
        }
        if (layout === 'guofeng') {
          const marker = ordered
            ? `<span style="display:inline-block;min-width:22px;font-family:${serifStack};font-weight:700;color:${theme.accent};">${guofengNums[idx] || idx + 1}、</span>`
            : `<span style="display:inline-block;width:16px;color:${theme.accent};">◇</span>`;
          return `<p style="margin:0 0 10px;font-family:${serifStack};font-size:${scalePx('15.5px')};line-height:1.9;color:${theme.text};padding-left:4px;">${marker}${formatWeChatInline(item, theme, footnotes, styleCtx)}</p>`;
        }
        if (layout === 'handbook') {
          const badge = ordered ? `${idx + 1}` : '✓';
          return `<p style="margin:0 0 8px;font-size:${scalePx('14.5px')};line-height:1.75;color:${theme.text};${bodyFontCss}"><span style="display:inline-block;min-width:18px;height:18px;line-height:18px;text-align:center;border-radius:4px;background:${theme.accentSoft};color:${theme.accent};font-size:11.5px;font-weight:700;margin-right:8px;">${badge}</span>${formatWeChatInline(item, theme, footnotes, styleCtx)}</p>`;
        }
        if (layout === 'report') {
          const marker = ordered
            ? `<span style="display:inline-block;min-width:22px;font-weight:700;color:${theme.accent};">${String(idx + 1).padStart(2, '0')}.</span>`
            : `<span style="display:inline-block;width:14px;font-weight:700;color:${theme.accent};">▪</span>`;
          return `<p style="margin:0 0 7px;font-size:${scalePx('14.5px')};line-height:1.72;color:${theme.text};padding-left:2px;${bodyFontCss}">${marker}${formatWeChatInline(item, theme, footnotes, styleCtx)}</p>`;
        }
        if (layout === 'minimal') {
          const marker = ordered
            ? `<span style="display:inline-block;min-width:20px;font-weight:600;color:${theme.muted};">${idx + 1}.</span>`
            : `<span style="display:inline-block;width:14px;color:${theme.muted};">–</span>`;
          return `<p style="margin:0 0 11px;font-size:${scalePx('15px')};line-height:1.95;color:${theme.text};padding-left:4px;${bodyFontCss}">${marker}${formatWeChatInline(item, theme, footnotes, styleCtx)}</p>`;
        }
        const marker = ordered
          ? `<span style="display:inline-block;min-width:20px;font-weight:700;color:${theme.accent};">${idx + 1}.</span>`
          : `<span style="display:inline-block;width:14px;font-weight:700;color:${theme.accent};">•</span>`;
        return `<p style="margin:0 0 9px;font-size:${scalePx('15px')};line-height:1.8;color:${theme.text};padding-left:4px;${bodyFontCss}">${marker}${formatWeChatInline(item, theme, footnotes, styleCtx)}</p>`;
      }).join('');
      const listWrapStyle = layout === 'handbook'
        ? `margin:14px 0 18px;padding:12px 14px;border-radius:8px;background:${theme.quoteBg};border:1px solid ${theme.accentBorder};`
        : layout === 'report'
          ? `margin:12px 0 16px;padding:10px 14px;background:${theme.quoteBg};border-left:2px solid ${theme.accentBorder};`
          : 'margin:14px 0 18px;';
      blockNodes.push({ type: 'list', html: `<section style="${listWrapStyle}">${listHtml}</section>` });
      continue;
    }

    // Standard Paragraph (collect consecutive plain lines)
    const pLines = [];
    while (
      i < lines.length
      && lines[i].trim()
      && !/^(?:```|:::|#{1,4}\s+|>{1,2}\s?|[-*•]\s+|\d+[.)、]\s+|---+|\*\*\*+|___+|!\[[^\]]*\]\((?:slide:\d+|https?:\/\/[^\s)]+)\))/.test(lines[i].trim())
      && !(lines[i].includes('|') && i + 1 < lines.length && isMarkdownTableSeparator(lines[i + 1]))
    ) {
      pLines.push(lines[i].trim());
      i++;
    }
    bodyParaCount++;
    const rawParaText = pLines.join('\n').trim();

    // Auto-style Q/A lines in dialogue layout
    if (layout === 'dialogue' && pLines.length === 1 && /^(?:Q|问|A|答)\s*[:：]/i.test(rawParaText)) {
      if (/^(?:Q|问)\s*[:：]/i.test(rawParaText)) {
        const qText = rawParaText.replace(/^(?:Q|问)\s*[:：]\s*/i, '').trim();
        blockNodes.push({
          type: 'p',
          html: `<p style="margin:20px 0 8px;font-size:${scalePx('15.5px')};line-height:1.68;font-weight:700;color:${theme.heading};${bodyFontCss}"><span style="display:inline-block;padding:1px 7px;border-radius:4px;background:${theme.badgeBg};color:${theme.badgeInk};font-size:11.5px;margin-right:8px;vertical-align:middle;">Q</span><span style="vertical-align:middle;">${formatWeChatInline(qText, theme, footnotes, styleCtx)}</span></p>`,
        });
        continue;
      }
      const aText = rawParaText.replace(/^(?:A|答)\s*[:：]\s*/i, '').trim();
      blockNodes.push({
        type: 'p',
        html: `<section style="margin:0 0 18px;padding:11px 14px;border-radius:10px;background:${theme.quoteBg};border-left:3px solid ${theme.accentAlt};"><p style="margin:0;font-size:${scalePx('15px')};line-height:1.85;color:${theme.text};${bodyFontCss}"><strong style="color:${theme.accentAlt};margin-right:6px;">A:</strong>${formatWeChatInline(aText, theme, footnotes, styleCtx)}</p></section>`,
      });
      continue;
    }

    let bodySize = theme.bodyFontSize || '15.5px';
    let bodyLH = theme.bodyLineHeight || '1.85';
    let pMargin = '0 0 18px';
    let pExtra = 'text-align:justify;';
    if (layout === 'minimal') {
      bodyLH = '2.0';
      pMargin = '0 0 22px';
      pExtra = 'text-align:left;';
    } else if (layout === 'report') {
      bodySize = '14.5px';
      bodyLH = '1.75';
      pMargin = '0 0 15px';
    } else if (layout === 'letter') {
      bodyLH = '1.95';
      pMargin = '0 0 18px';
      pExtra = 'text-indent:2em;text-align:justify;';
    } else if (layout === 'handbook') {
      bodySize = '15px';
      bodyLH = '1.78';
      pMargin = '0 0 16px';
      pExtra = 'text-align:left;';
    } else if (layout === 'newspaper') {
      bodySize = '15.5px';
      bodyLH = '1.88';
      pMargin = '0 0 18px';
      pExtra = `font-family:${serifStack};text-align:justify;`;
    } else if (layout === 'dialogue') {
      bodySize = '15.5px';
      bodyLH = '1.9';
      pMargin = '0 0 19px';
      pExtra = 'text-align:left;';
    } else if (layout === 'apple-note') {
      bodySize = '15.5px';
      bodyLH = '1.88';
      pMargin = '0 0 19px';
      pExtra = 'text-align:left;';
    } else if (layout === 'guofeng') {
      bodySize = '16px';
      bodyLH = '1.95';
      pMargin = '0 0 20px';
      pExtra = `font-family:${serifStack};text-indent:2em;text-align:justify;`;
    } else if (layout === 'spotlight') {
      bodySize = '15.5px';
      bodyLH = '1.82';
      pMargin = '0 0 16px';
      pExtra = 'text-align:left;';
    }

    if (wechatFont !== 'auto' && bodyFontCss) {
      pExtra = pExtra.replace(/font-family:[^;]+;/g, '') + bodyFontCss;
    }
    if (paragraphStyle === 'standard') {
      pExtra = pExtra.replace(/text-indent:[^;]+;/g, '').replace(/text-align:[^;]+;/g, '') + 'text-align:justify;';
    } else if (paragraphStyle === 'indent') {
      pExtra = pExtra.replace(/text-indent:[^;]+;/g, '').replace(/text-align:[^;]+;/g, '') + 'text-indent:2em;text-align:justify;';
    } else if (paragraphStyle === 'airy') {
      bodyLH = '2.05';
      pMargin = '0 0 24px';
      pExtra = pExtra.replace(/text-indent:[^;]+;/g, '').replace(/text-align:[^;]+;/g, '') + 'text-align:left;';
    }
    if (alignPref === 'center') {
      pExtra = pExtra.replace(/text-indent:[^;]+;/g, '').replace(/text-align:[^;]+;/g, '') + 'text-align:center;';
    } else if (alignPref === 'left') {
      pExtra = pExtra.replace(/text-align:[^;]+;/g, '') + 'text-align:left;';
    }

    const scaledSize = scalePx(bodySize);
    const letterSpacing = wechatFont === 'rounded' ? '0.6px' : '0.45px';

    // Rhythm mode: short standalone punchy transition line becomes a centered breathing beat
    const plainCharLen = Array.from(rawParaText).length;
    if (
      paragraphStyle === 'rhythm'
      && bodyParaCount > 1
      && pLines.length === 1
      && plainCharLen >= 6
      && plainCharLen <= 28
      && !/^https?:/i.test(rawParaText)
    ) {
      blockNodes.push({
        type: 'p',
        html: `<p style="margin:24px 10px;padding:10px 4px;border-top:1px solid ${theme.accentBorder};border-bottom:1px solid ${theme.accentBorder};font-size:${scaledSize};line-height:1.75;font-weight:600;letter-spacing:0.6px;color:${theme.heading};text-align:center;${bodyFontCss}">${formatWeChatInline(rawParaText, theme, footnotes, styleCtx)}</p>`,
      });
      continue;
    }

    // Dropcap mode: first body paragraph receives an inline-block enlarged lead character (no float!)
    let pInner = pLines.map(ln => formatWeChatInline(ln, theme, footnotes, styleCtx)).join('<br/>');
    if (paragraphStyle === 'dropcap' && bodyParaCount === 1 && pLines.length > 0) {
      const firstLine = pLines[0];
      const chars = Array.from(firstLine);
      if (chars.length >= 8 && !/^[\[*`{!>]/.test(chars[0])) {
        const leadChar = escapeHtml(chars[0]);
        const restFirst = formatWeChatInline(chars.slice(1).join(''), theme, footnotes, styleCtx);
        const restLines = pLines.slice(1).map(ln => formatWeChatInline(ln, theme, footnotes, styleCtx));
        pInner = `<span style="display:inline-block;font-size:24px;line-height:1;font-weight:700;color:${theme.accent};margin-right:4px;vertical-align:baseline;">${leadChar}</span>${restFirst}${restLines.length ? '<br/>' + restLines.join('<br/>') : ''}`;
        pExtra = pExtra.replace(/text-indent:[^;]+;/g, '');
      }
    }

    blockNodes.push({
      type: 'p',
      html: `<p style="margin:${pMargin};font-size:${scaledSize};line-height:${bodyLH};letter-spacing:${letterSpacing};color:${theme.text};${pExtra}word-break:break-word;">${pInner}</p>`,
    });
  }

  // Auto-weave unused inline figures smoothly right before H2 #2, #3, ... or near end
  const remainingFigures = options.includeInlineFigures === false ? [] : inlineFigures.filter(f => !usedFigures.has(f.index));
  const h2Positions = [];
  blockNodes.forEach((node, idx) => { if (node.type === 'h2') h2Positions.push(idx); });
  const insertBeforeMap = new Map();
  const trailingFigures = [];

  if (remainingFigures.length) {
    if (h2Positions.length >= 2) {
      remainingFigures.forEach((fig, fIdx) => {
        const targetPos = h2Positions[fIdx + 1];
        if (targetPos !== undefined) {
          const list = insertBeforeMap.get(targetPos) || [];
          list.push(fig);
          insertBeforeMap.set(targetPos, list);
        } else {
          trailingFigures.push(fig);
        }
      });
    } else if (blockNodes.length >= 2) {
      const step = Math.max(1, Math.floor(blockNodes.length / (remainingFigures.length + 1)));
      remainingFigures.forEach((fig, fIdx) => {
        const targetPos = Math.min(blockNodes.length - 1, (fIdx + 1) * step);
        const list = insertBeforeMap.get(targetPos) || [];
        list.push(fig);
        insertBeforeMap.set(targetPos, list);
      });
    } else {
      trailingFigures.push(...remainingFigures);
    }
  }

  const addFigure = fig => {
    options.onFigure?.(fig);
    parts.push(renderFigureBlock(fig, theme, fig.index - 1, layout));
  };
  blockNodes.forEach((node, idx) => {
    const beforeFigs = insertBeforeMap.get(idx);
    if (beforeFigs) {
      for (const fig of beforeFigs) addFigure(fig);
    }
    if (node.figure) addFigure(node.figure);
    else parts.push(node.html);
  });
  for (const fig of trailingFigures) addFigure(fig);

  if (footnotes && footnotes.length > 0) {
    const rows = footnotes.map((fn, idx) =>
      `<p style="margin:0 0 6px;font-size:12px;line-height:1.65;color:${theme.muted};word-break:break-all;"><span style="color:${theme.accent};font-weight:700;margin-right:4px;">[${idx + 1}]</span>${escapeHtml(fn.label)}：${escapeHtml(fn.url)}</p>`).join('');
    parts.push(`<section style="margin:26px 0 12px;padding:12px 15px;border-radius:8px;background:${theme.quoteBg};border-left:3px solid ${theme.accentBorder};">
  <p style="margin:0 0 8px;font-size:12.5px;font-weight:700;letter-spacing:0.6px;color:${theme.heading};">参考来源与延伸阅读</p>
  ${rows}
</section>`);
  }

  if (options.includeFooterCta !== false && body) {
    const brandName = options.account?.name || note?.author || '';
    const customFooter = String(options.footerNote ?? options.account?.wechatFooterNote ?? '').trim();
    if (customFooter) {
      parts.push(`<section style="margin:28px 0 8px;padding:14px 16px;border-radius:8px;background:${theme.quoteBg};border-top:2px solid ${theme.accent};text-align:center;">
  <p style="margin:0;font-size:13px;line-height:1.7;color:${theme.muted};">${escapeHtml(customFooter)}</p>
</section>`);
    } else if (theme.restrained) {
      // Tingfeng restrained closing: no promotional QR / like-begging copy unless explicitly configured by the author.
      parts.push(`<section style="margin:30px 0 8px;padding:12px 0 4px;border-top:1px solid ${theme.accentBorder};text-align:center;">
  <p style="margin:0;font-size:12.5px;letter-spacing:1.2px;color:${theme.muted};">${brandName ? `${escapeHtml(brandName)} · 完` : '— 完 —'}</p>
</section>`);
    } else {
      const ctaText = brandName
        ? `如果这篇深度拆解对你有启发，欢迎点个「赞」与「在看」，或关注「${brandName}」获取同系列后续更新。`
        : '如果这篇内容对你有启发，欢迎点个「赞」与「在看」，也欢迎转发给正在关心这个问题的朋友。';
      parts.push(`<section style="margin:28px 0 8px;padding:14px 16px;border-radius:8px;background:${theme.quoteBg};border-top:2px solid ${theme.accent};text-align:center;">
  <p style="margin:0;font-size:13px;line-height:1.7;color:${theme.muted};">${escapeHtml(ctaText)}</p>
</section>`);
    }
  }

  const inner = parts.length
    ? parts.join('\n')
    : `<p style="margin:0;font-size:14px;color:${theme.muted};">开始撰写你的公众号深度长文，右侧将实时渲染微信公众平台富文本排版效果。</p>`;

  const outerPad = layout === 'minimal' ? '16px 12px' : '12px 6px';
  return `<section data-wechat-theme="${theme.id}" data-wechat-layout="${layout}" data-wechat-font="${wechatFont}" data-wechat-tone="${colorTone}" data-wechat-emphasis="${emphasis}" data-wechat-paragraph="${paragraphStyle}" style="font-family:${rootFontStack};background:${theme.bg};color:${theme.text};padding:${outerPad};box-sizing:border-box;">\n${inner}\n</section>`;
}

const WECHAT_ALLOWED_TAGS = new Set([
  'section', 'div', 'p', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'span',
  'strong', 'b', 'em', 'i', 'br', 'img', 'ul', 'ol', 'li', 'hr', 'a',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'pre', 'code', 'sup', 'sub',
]);
const WECHAT_FORBIDDEN_TAGS = new Set([
  'html', 'head', 'body', 'style', 'script', 'iframe', 'form', 'input',
  'button', 'video', 'audio', 'canvas', 'svg', 'object', 'embed',
  'meta', 'base', 'link', 'noscript', 'template',
]);
const WECHAT_FORBIDDEN_CSS_RE = /(?:position\s*:\s*(?:fixed|absolute)|display\s*:\s*(?:flex|grid)|(?:animation|transition|filter|transform|float|z-index|@font-face)\s*:|url\s*\(\s*['"]?\s*(?:javascript:|vbscript:)|expression\s*\(|@import)/i;

function decodeHtmlAttrRefs(raw) {
  return String(raw || '').replace(/&#(x[0-9a-fA-F]+|\d+);?/gi, (m, code) => {
    const n = code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : parseInt(code, 10);
    return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
  });
}

/**
 * Tingfeng公众号 Paste-Safety Validator (JS port of tingfeng-gzh/scripts/validate_gzh_html.py).
 * Verifies a WeChat Official Account HTML fragment for structural and editor compatibility hazards.
 */
export function validateWeChatHtmlFragment(html) {
  const source = String(html || '');
  const errors = [];
  const warnings = [];
  const tags = [];
  let imageCount = 0;

  if (!source.trim()) errors.push('HTML 片段为空');
  if (/<\s*!doctype\b/i.test(source)) errors.push('公众号片段不能包含 <!doctype> 声明');

  const tagRe = /<\s*([a-zA-Z][a-zA-Z0-9-]*)\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let match;
  while ((match = tagRe.exec(source)) !== null) {
    const tag = match[1].toLowerCase();
    const attrRaw = match[2] || '';
    tags.push(tag);
    if (WECHAT_FORBIDDEN_TAGS.has(tag)) {
      errors.push(`不允许使用 <${tag}> 标签（微信编辑器会拦截或剔除）`);
    } else if (!WECHAT_ALLOWED_TAGS.has(tag)) {
      warnings.push(`标签 <${tag}> 可能被微信公众号编辑器过滤`);
    }

    const attrs = {};
    const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    let am;
    while ((am = attrRe.exec(attrRaw)) !== null) {
      const name = am[1].toLowerCase();
      const val = am[2] ?? am[3] ?? am[4] ?? '';
      attrs[name] = val;
      if (name.startsWith('on')) errors.push(`禁止事件属性 ${name}（不可粘贴）`);
      if (name === 'id' || name === 'class') warnings.push(`属性 ${name} 在微信编辑器中易失效，请改用内联 style`);
      if (name === 'style' && WECHAT_FORBIDDEN_CSS_RE.test(decodeHtmlAttrRefs(val))) {
        errors.push(`<${tag}> 的 style 包含微信不支持的布局或动效（fixed/absolute/flex/grid/transform 等）`);
      }
    }

    if (tag === 'img') {
      imageCount++;
      const src = decodeHtmlAttrRefs(String(attrs.src || '')).replace(/[\u0000-\u0020\u007f]+/g, '').trim();
      if (!src) errors.push('<img> 缺少 src 地址');
      else if (/^(?:data:|javascript:|vbscript:)/i.test(src)) errors.push('<img> 禁止使用 data: Base64、javascript: 或 vbscript: 地址');
      else if (/^[a-z][a-z0-9+.-]*:/i.test(src) && !/^https?:/i.test(src)) errors.push('<img> 必须使用相对路径或 HTTP/HTTPS 地址');
      const compactStyle = String(attrs.style || '').toLowerCase().replace(/\s+/g, '');
      if (!compactStyle.includes('max-width:100%') || !compactStyle.includes('height:auto')) {
        warnings.push('<img> 建议包含 max-width:100% 与 height:auto 以适配手机端');
      }
    }

    if (tag === 'a') {
      const href = decodeHtmlAttrRefs(String(attrs.href || '')).replace(/[\u0000-\u0020\u007f]+/g, '').trim().toLowerCase();
      if (/^(?:javascript:|data:|vbscript:)/.test(href)) errors.push('<a> 禁止使用 javascript:、vbscript: 或 data: 链接');
    }
  }

  if (source.trim() && !tags.some(t => ['p', 'h1', 'h2', 'h3', 'h4', 'blockquote'].includes(t))) {
    errors.push('片段中未检测到可读正文段落或标题');
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    tagCount: tags.length,
    imageCount,
  };
}

/**
 * Tingfeng公众号 430px Mobile-First Desktop Preview Wrapper (ported from tingfeng-gzh/scripts/wrap_preview.py).
 */
export function wrapWeChatMobilePreview(fragment, title = '公众号预览') {
  const safeTitle = escapeHtml(title || '公众号预览');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
<title>${safeTitle} — 听风公众号手机预览</title>
<style>
body { margin: 0; background: #f3efe9; color: #2b2b2b; font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif; }
.toolbar { position: sticky; top: 0; z-index: 10; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 18px; background: #262422; color: #f5f2ed; font-size: 13px; }
.toolbar button { padding: 6px 14px; border: 0; border-radius: 999px; background: #a83b2d; color: #fff; font-size: 12.5px; font-weight: 600; cursor: pointer; }
.phone { max-width: 430px; min-height: 100vh; margin: 18px auto 36px; padding: 22px 18px 32px; background: #fff; border-radius: 14px; box-shadow: 0 4px 28px rgba(0,0,0,.09); box-sizing: border-box; }
</style>
</head>
<body>
<div class="toolbar">
  <span>${safeTitle} · 430px 手机端预览（听风排版规范）</span>
  <button id="copy-wechat-btn" type="button">一键复制富文本（粘贴到公众号）</button>
</div>
<main id="wechat-article-root" class="phone">
${fragment}
</main>
<script>
document.getElementById('copy-wechat-btn').onclick = async function () {
  var el = document.getElementById('wechat-article-root');
  try {
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([el.innerHTML], { type: 'text/html' }), 'text/plain': new Blob([el.innerText], { type: 'text/plain' }) })]);
      this.textContent = '已复制！去公众号后台 Ctrl+V';
      return;
    }
  } catch (e) {}
  var range = document.createRange(); range.selectNodeContents(el);
  var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
  document.execCommand('copy'); sel.removeAllRanges();
  this.textContent = '已复制！去公众号后台 Ctrl+V';
};
</script>
</body>
</html>`;
}

export function renderWeChatStandaloneDoc(note, options = {}) {
  const fragment = renderWeChatArticleHtml(note, { ...options, includeTitleHeader: true, includeDigestBox: true });
  return wrapWeChatMobilePreview(fragment, note?.title || '微信公众号图文排版');
}

export function extractWeChatDigest(body = '', title = '') {
  const clean = stripWeChatMarkup(body)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^#{1,6}\s+.*$/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/gm, '')
    .replace(/^(?:---+|\*\*\*+|___+)\s*$/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^[-*•]\s+/gm, '')
    .replace(/(?:==|\*\*|\*|`)/g, '')
    .split(/\r?\n\s*\r?\n|\r?\n/)
    .map(s => s.trim())
    .filter(s => s.length >= 16);
  const candidate = clean[0] || String(title || '').trim();
  const chars = Array.from(candidate);
  if (chars.length <= 108) return candidate;
  return chars.slice(0, 105).join('').replace(/[，,、；;：:\s]+$/, '') + '…';
}

/**
 * Deterministic, idempotent enhancer that enriches plain-Markdown WeChat articles with
 * varied text components (callout cards, pull-quotes, Q&A, KPI stats) and restrained semantic color accents.
 */
export function enrichWeChatBodyDiversity(body = '') {
  const source = String(body || '').replace(/\r\n?/g, '\n').trim();
  if (!source) return '';
  const lines = source.split('\n');
  const out = [];
  let inCode = false;
  let inRichFence = false;
  let promotedPullQuote = false;
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (trimmed.startsWith('```')) {
      inCode = !inCode;
      out.push(raw);
      i++;
      continue;
    }
    if (inCode) {
      out.push(raw);
      i++;
      continue;
    }

    if (/^:::\s*[a-zA-Z0-9_-]+/.test(trimmed) && !inRichFence) {
      inRichFence = true;
      out.push(raw);
      i++;
      continue;
    }
    if (/^:::\s*$/.test(trimmed) && inRichFence) {
      inRichFence = false;
      out.push(raw);
      i++;
      continue;
    }
    if (inRichFence) {
      out.push(raw);
      i++;
      continue;
    }

    // 1. Upgrade plain blockquotes (> ...) into semantic callout cards or a centered pull-quote
    if (/^>\s?/.test(trimmed) && !/^>>\s?/.test(trimmed)) {
      const qLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const first = qLines[0] || '';
      if (/^\[!(?:TIP|WARN|WARNING|KEY|INFO|NOTE|STORY)\]/i.test(first)) {
        for (const ql of qLines) out.push(`> ${ql}`);
        continue;
      }
      const joined = qLines.join(' ').trim();
      const charLen = Array.from(joined).length;
      if (/^(?:注意|避坑|提醒|警惕|切记|别踩)/.test(first)) {
        out.push('> [!WARN]');
        for (const ql of qLines) out.push(`> ${ql}`);
      } else if (/^(?:建议|技巧|小贴士|实操|做法|可以这样)/.test(first)) {
        out.push('> [!TIP]');
        for (const ql of qLines) out.push(`> ${ql}`);
      } else if (/^(?:核心|关键|结论|本质|总结|记住)/.test(first)) {
        out.push('> [!KEY]');
        for (const ql of qLines) out.push(`> ${ql}`);
      } else if (!promotedPullQuote && qLines.length <= 2 && charLen >= 12 && charLen <= 68) {
        promotedPullQuote = true;
        out.push(':::quote');
        for (const ql of qLines) out.push(ql);
        out.push(':::');
      } else {
        for (const ql of qLines) out.push(`> ${ql}`);
      }
      continue;
    }

    // 2. Group consecutive Q:/A: lines into a :::qa block
    if (/^(?:Q|问)\s*[:：]\s*\S+/i.test(trimmed)) {
      const qaBlock = [];
      let j = i;
      while (j < lines.length) {
        const t = lines[j].trim();
        if (!t) {
          if (j + 1 < lines.length && /^(?:Q|问|A|答)\s*[:：]\s*\S+/i.test(lines[j + 1].trim())) {
            j++;
            continue;
          }
          break;
        }
        if (/^(?:Q|问|A|答)\s*[:：]\s*\S+/i.test(t)) {
          qaBlock.push(t);
          j++;
        } else {
          break;
        }
      }
      if (qaBlock.length >= 2 && qaBlock.some(l => /^(?:A|答)\s*[:：]/i.test(l))) {
        out.push(':::qa');
        for (const ql of qaBlock) out.push(ql);
        out.push(':::');
        i = j;
        continue;
      }
    }

    // 3. Group 2-4 consecutive compact metric lines into a :::stats block
    const isMetricLine = s => /^[^：:\n]{2,14}[：:]\s*[+-]?\d+(?:\.\d+)?\s*(?:%|％|倍|万|亿|元|美元|天|小时|分钟|年|个|次)$/u.test(s);
    if (isMetricLine(trimmed)) {
      const statLines = [];
      let j = i;
      while (j < lines.length && isMetricLine(lines[j].trim()) && statLines.length < 4) {
        statLines.push(lines[j].trim());
        j++;
      }
      if (statLines.length >= 2) {
        out.push(':::stats');
        for (const sl of statLines) out.push(sl);
        out.push(':::');
        i = j;
        continue;
      }
    }

    out.push(raw);
    i++;
  }

  // 4. Restrained semantic coloring: at most 1 key metric per ## chapter (max 5 total),
  //    skipping chapters that already have ==highlights== or {color|} tags, and skipping code/fences/headings/images/links.
  const enrichedLines = out.join('\n').split('\n');
  let totalColored = 0;
  let chapterHasColor = false;
  let inFence2 = false;
  let inCode2 = false;
  const maxColors = 5;
  const numMetricRe = /(^|[\s，,（(：:])(\d+(?:\.\d+)?(?:%|％|倍|万|亿))(?=$|[\s，,。！？；;）)])/;

  for (let idx = 0; idx < enrichedLines.length; idx++) {
    const ln = enrichedLines[idx];
    const t = ln.trim();
    if (t.startsWith('```')) { inCode2 = !inCode2; continue; }
    if (inCode2) continue;
    if (/^:::\s*[a-zA-Z0-9_-]+/.test(t) && !inFence2) { inFence2 = true; continue; }
    if (/^:::\s*$/.test(t) && inFence2) { inFence2 = false; continue; }
    if (inFence2) continue;
    if (/^##\s+/.test(t)) { chapterHasColor = false; continue; }
    if (!t || /^(?:#|>|!\[|\||[-*•]\s|\d+[.)、]\s)/.test(t)) continue;
    if (/==[^=]+==|\{(?:bg:|c:)?(?:accent|alt|red|blue|green|amber|purple|muted)\|/.test(t)) {
      chapterHasColor = true;
      continue;
    }
    if (chapterHasColor || totalColored >= maxColors) continue;
    // Skip lines containing markdown links or inline code to avoid touching URLs/code
    if (/\]\(https?:\/\/|`[^`]+`/.test(ln)) continue;

    const m = numMetricRe.exec(ln);
    if (m) {
      const colorTok = totalColored % 2 === 0 ? 'accent' : 'amber';
      const start = m.index + m[1].length;
      const end = start + m[2].length;
      enrichedLines[idx] = ln.slice(0, start) + `{${colorTok}|${m[2]}}` + ln.slice(end);
      chapterHasColor = true;
      totalColored++;
    }
  }

  return enrichedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const WECHAT_EXTRA_RISK_RULES = [
  { id: 'induce-share', category: 'traffic', pattern: /转发抽奖|转发送|不转不是|点在看送|留言送资料|分享到朋友圈领|集赞领|诱导关注|点击阅读原文领/giu, tip: '微信公众号严禁诱导转发/诱导点赞/集赞领资料，建议改为自然价值总结与读者自愿分享。' },
  { id: 'absolute-claim', category: 'extreme', pattern: /全网最|绝对有效|100%有效|彻底根治|稳赚不赔|包过|国家级/giu, tip: '夸大绝对化用语易触发公众号内容合规审核，建议改为客观边界表述。' },
];

export function analyzeWeChatReadiness(note, customTerms = []) {
  const title = String(note?.title || '').trim();
  const digest = String(note?.digest || '').trim();
  const body = String(note?.body || '').trim();
  const pages = Array.isArray(note?.pages) ? note.pages : [];
  const titleLen = Array.from(title).length;
  const digestLen = Array.from(digest).length;
  const bodyLen = Array.from(body).length;
  const h2Count = (body.match(/^##\s+.+/gm) || []).length;
  const paragraphs = body.split(/\r?\n\s*\r?\n|\r?\n/).map(s => s.trim()).filter(s => s && !/^#{1,6}\s+/.test(s) && !/^```/.test(s));
  const longWalls = paragraphs.filter(p => Array.from(p).length > 220).length;
  const coverReady = !!(pages[0]?.assetId);
  const figureCount = Math.max(0, pages.length - 1);
  const readyFigures = pages.slice(1).filter(p => p.assetId).length;

  const hits = [];
  const scanSources = [
    { label: '标题', text: title },
    { label: '摘要', text: digest },
    { label: '正文', text: body },
  ];
  for (const src of scanSources) {
    for (const rule of WECHAT_EXTRA_RISK_RULES) {
      for (const m of src.text.matchAll(rule.pattern)) {
        hits.push({ term: m[0], category: rule.category, locationLabel: src.label, tip: rule.tip });
      }
    }
    for (const custom of (customTerms || [])) {
      const term = String(custom || '').trim();
      if (term.length >= 2 && src.text.includes(term)) {
        hits.push({ term, category: 'custom', locationLabel: src.label, tip: '命中自定义违禁词库，发布前请确认是否替换。' });
      }
    }
  }

  const items = [
    { id: 'wcTitle', ok: titleLen >= 8 && titleLen <= 32, step: 'text', meta: `${titleLen}/32 字` },
    { id: 'wcDigest', ok: digestLen >= 18 && digestLen <= 120, step: 'text', meta: digestLen ? `${digestLen}/120 字` : '未填摘要' },
    { id: 'wcDepth', ok: bodyLen >= 1000 && h2Count >= 2, step: 'text', meta: `${bodyLen} 字 · ${h2Count} 章节` },
    { id: 'wcPacing', ok: paragraphs.length >= 4 && longWalls === 0, step: 'text', meta: longWalls ? `${longWalls} 段过长` : '段落舒适' },
    { id: 'wcVisuals', ok: coverReady && (figureCount === 0 || readyFigures === figureCount), step: 'images', meta: `${pages.filter(p => p.assetId).length}/${pages.length || 1} 图` },
    { id: 'wcSafe', ok: hits.length === 0, step: 'review', meta: hits.length ? `${hits.length} 处风险` : '零风险' },
  ];

  return {
    items,
    passed: items.filter(it => it.ok).length,
    total: items.length,
    h2Count,
    longWalls,
    risks: { hits: hits.slice(0, 20) },
  };
}

export function buildWeChatOpsKit(note, account = null) {
  const title = String(note?.title || '这篇公众号文章').trim();
  const digest = String(note?.digest || '').trim() || extractWeChatDigest(note?.body || '', title);
  const brand = account?.name || note?.author || '';

  const moments = [
    {
      id: 'question',
      labelKey: 'wechatMoment_question',
      text: `花了不少时间把「${title}」背后真正容易被忽略的细节拆了一遍。\n\n${digest}\n\n如果你最近也遇到类似卡点，建议花 3 分钟翻一下👇`,
    },
    {
      id: 'excerpt',
      labelKey: 'wechatMoment_excerpt',
      text: `今天新更一篇长文：《${title}》。\n\n没有空话，直接按步骤把框架、工具取舍与适用边界都整理好了，方便随时收藏回看。`,
    },
    {
      id: 'casual',
      labelKey: 'wechatMoment_casual',
      text: `最近被问得最多的问题，干脆写成一篇完整的实操指南了——《${title}》。欢迎看完在留言区交流你的做法。`,
    },
  ];

  const endings = [
    {
      id: 'value',
      labelKey: 'wechatEnding_value',
      text: `---\n\n以上就是今天关于「${title}」的完整拆解。如果这篇整理帮你省下了一点试错时间，欢迎顺手点个**赞**或**在看**，也可以转发给同在折腾这件事的朋友。`,
    },
    {
      id: 'follow',
      labelKey: 'wechatEnding_follow',
      text: `---\n\n${brand ? `这里是「${brand}」，持续记录可落地的深度实操与复盘。` : '持续分享可落地的深度实操与复盘。'}欢迎把这篇先收藏起来，实操过程中遇到任何卡点，直接在下方留言区告诉我。`,
    },
  ];

  const comments = [
    {
      id: 'discuss',
      labelKey: 'wechatComment_discuss',
      text: `欢迎在留言区聊聊：文章里提到的几个环节中，你目前卡得最久的是哪一步？我会挑高频问题单独写一篇补充拆解。`,
    },
    {
      id: 'next',
      labelKey: 'wechatComment_next',
      text: `下一期大家更想看「具体工具横评对比」还是「真实场景工作流模板」？直接留言告诉我～`,
    },
  ];

  return { moments, endings, comments };
}

export function buildWeChatFromXiaohongshuBrief(note) {
  const title = String(note?.title || '未命名主题').trim();
  const body = String(note?.body || '').trim();
  const included = new Set([body]);
  const pagePoints = [];
  for (const page of (note?.pages || []).slice(1)) {
    const copy = page.copy?.trim();
    if (!copy || body.includes(copy) || included.has(copy)) continue;
    included.add(copy);
    pagePoints.push([page.heading && '## ' + page.heading, copy].filter(Boolean).join('\n\n'));
  }
  const starterBody = [body, ...pagePoints].filter(Boolean).join('\n\n');
  const aiBrief = [
    `请基于我的小红书笔记《${title}》，将其深度重构并扩写为一篇 2000 字左右的微信公众号深度图文：`,
    note?.idea ? `核心思路：${note.idea}` : '',
    body ? `原笔记精华：\n${body.slice(0, 1200)}` : '',
    '要求：使用清晰的 ## 章节小标题与 > 金句提炼，补充背景机制、真实操作细节与选型边界，给出 ≤100 字转发摘要（digest），并规划 1 张 2.35:1 头条封面 + 2 张 16:9 文内信息图。',
  ].filter(Boolean).join('\n\n');
  return {
    title,
    digest: extractWeChatDigest(body || note?.idea || '', title),
    idea: note?.idea || `基于《${title}》扩写的公众号深度长文`,
    body: starterBody,
    topics: [...(note?.topics || [])].slice(0, 5),
    pages: [
      { id: 'cover', heading: title, copy: extractWeChatDigest(body || note?.idea || '', title).slice(0, 60), template: 'cover' },
      ...((note?.pages || []).slice(1, 3).map((p, i) => ({
        id: 'fig-' + (i + 1),
        heading: p.heading || `核心图解 ${i + 1}`,
        copy: p.copy || '',
        template: p.template && p.template !== 'cover' ? p.template : 'cards',
      }))),
    ],
    aiBrief,
  };
}

export const CONTENT_HOOK_LENSES = [
  { id: 'auto', labelKey: 'hookLens_auto', prompt: '' },
  {
    id: 'counterintuitive',
    labelKey: 'hookLens_counterintuitive',
    prompt: '【内容吸引力引擎 · 反常识破局】开篇第一句直接戳破大多数人习以为常的错误直觉，用鲜明反差、真实数据或生活反例完成认知反转，全文层层拆透“为什么直觉是错的、高手到底怎么做”。',
  },
  {
    id: 'story-tension',
    labelKey: 'hookLens_story',
    prompt: '【内容吸引力引擎 · 故事张力与现场感】用具体人物处境、关键转折点、真实两难或商业算盘开局，把读者拉进故事现场；每章/每几镜末尾留自然悬念牵引往下读，拒绝干巴巴的条款罗列。',
  },
  {
    id: 'sharp-teardown',
    labelKey: 'hookLens_teardown',
    prompt: '【内容吸引力引擎 · 硬核拆解与实操反差】少讲虚概念，多用“外行做法 vs 高手做法”具体对照、看得见的动作细节、量化成本账和避坑清单，让读者觉得每一句都干货扎实、忍不住收藏照做。',
  },
  {
    id: 'warm-human',
    labelKey: 'hookLens_human',
    prompt: '【内容吸引力引擎 · 真诚老友高共鸣】像懂行、坦诚、有分寸的朋友面对面聊天，有克制锋芒和真实情绪温度，彻底洗掉说教腔和官话，结尾自然抛一个让人想在评论区聊两句的真实小问题。',
  },
];

export const WECHAT_LENGTH_TIERS = [
  { id: 'wc1500', chars: 1500, labelKey: 'wechatLen1500', recommendedPages: 3, hint: '请写一篇约 1500 字的精深公众号图文（3 个清晰 ## 章节，高信息密度、节奏利落）。' },
  { id: 'wc2500', chars: 2500, labelKey: 'wechatLen2500', recommendedPages: 3, hint: '请写一篇约 2500 字的微信公众号深度图文（3–4 个 ## 章节、真实案例与边界分析）。' },
  { id: 'wc3500', chars: 3500, labelKey: 'wechatLen3500', recommendedPages: 4, hint: '请写一篇约 3500 字的深度长文（4–5 个 ## 章节、含对比框架、实操步骤与反例分析）。' },
  { id: 'wc5000', chars: 5000, labelKey: 'wechatLen5000', recommendedPages: 5, hint: '请写一篇约 5000 字的深度专栏长文（5 个 ## 大章并结合 ### 小节展开，包含结构拆解、多场景案例对比与完整清单）。' },
  { id: 'wc6500', chars: 6500, labelKey: 'wechatLen6500', recommendedPages: 6, hint: '请写一篇约 6500 字的系统研究长文（5–6 个 ## 章节 + ### 子论点，层层递进讲清底层机制、正反案例、工具取舍与落地边界）。' },
  { id: 'wc8000', chars: 8000, labelKey: 'wechatLen8000', recommendedPages: 7, hint: '请写一篇约 8000 字的旗舰深度专题（6–7 个 ## 章节 + ### 细分小节，覆盖背景脉络、底层逻辑、全流程 SOP、真实取舍矩阵与长线复盘）。' },
  { id: 'wc10000', chars: 10000, labelKey: 'wechatLen10000', recommendedPages: 8, hint: '请写一篇约 10000 字的万字深度长文（7–8 个 ## 完整章节，每章用 ### 小节扎实展开机制、多维案例、反例边界、可执行手册与结构化总结，严禁空话凑字数）。' },
];

export const WECHAT_REFERENCE_ANGLES = [
  { id: 'breakdown', labelKey: 'refAngle_breakdown', prompt: '深度解读与延展：提炼参考文章的核心观点与底层逻辑，结合更具体的落地场景、补充工具与反例边界，写成结构全新的原创深度文章。' },
  { id: 'critique', labelKey: 'refAngle_critique', prompt: '批判性对话与反方视角：客观回应参考文章的主张，指出其前提条件、盲区或容易被忽略的代价，提出更有辨识度的独立判断与替代路径。' },
  { id: 'playbook', labelKey: 'refAngle_playbook', prompt: '实操方法拆解：把参考文章中的观点转化为普通读者今天就能照做的分步清单、检查标准与避坑指南。' },
  { id: 'synthesis', labelKey: 'refAngle_synthesis', prompt: '多篇交叉综述与趋势提炼：横向对照所选参考文章的共识与分歧，归纳出更高维度的认知框架与行动决策树。' },
];

export function buildWeChatFromReferencesBrief(refs = [], { angle = 'breakdown', targetLength = 'wc2500', customNote = '' } = {}) {
  const list = Array.isArray(refs) ? refs.filter(r => r && (r.title || r.content)) : [];
  const tier = WECHAT_LENGTH_TIERS.find(item => item.id === targetLength) || WECHAT_LENGTH_TIERS[1];
  const angleDef = WECHAT_REFERENCE_ANGLES.find(item => item.id === angle) || WECHAT_REFERENCE_ANGLES[0];
  const primary = list[0] || {};
  const perRefCap = list.length <= 1 ? 14000 : Math.max(3200, Math.floor(17000 / list.length));

  const materialParts = list.map((ref, idx) => {
    const header = [
      `【参考文章 ${idx + 1}】《${ref.title || '未命名文章'}》`,
      ref.author ? `作者/来源：${ref.author}${ref.siteName ? `（${ref.siteName}）` : ''}` : (ref.siteName ? `来源：${ref.siteName}` : ''),
      ref.url ? `原文链接：${ref.url}` : '',
      ref.headings?.length ? `原文提纲：${ref.headings.slice(0, 12).join(' / ')}` : '',
    ].filter(Boolean).join('\n');
    const bodySnippet = String(ref.content || ref.excerpt || '').trim().slice(0, perRefCap);
    return `${header}\n\n${bodySnippet}`;
  });

  const materials = materialParts.join('\n\n---\n\n').slice(0, 19200);
  const titleList = list.map(r => `《${r.title || '参考文章'}》`).join('、');
  const briefLines = [
    list.length === 1
      ? `请参考文章${titleList}（${primary.author ? `作者：${primary.author}` : primary.siteName || '来源见素材'}），创作一篇全新的原创微信公众号文章。`
      : `请综合参考以下 ${list.length} 篇文章：${titleList}，创作一篇全新的原创微信公众号深度文章。`,
    `切入角度：${angleDef.prompt}`,
    `篇幅要求：${tier.hint}`,
    customNote?.trim() ? `我的补充观点与侧重：${customNote.trim()}` : '',
    '原创与引用底线：请以独立视角重构章节结构与案例，引用原文观点时诚实注明出处（文章名/作者），严禁整段照搬洗稿，严禁编造原文中不存在的数据或经历。',
  ].filter(Boolean);

  return {
    brief: briefLines.join('\n\n'),
    materials,
    sourceUrl: primary.url || '',
    suggestedTitle: primary.title ? `读《${primary.title.slice(0, 18)}》有感` : '',
    pageCount: tier.recommendedPages,
    targetChars: tier.chars,
  };
}

export const WECHAT_HOTSPOT_SOURCES = [
  { id: 'all', labelKey: 'hotspotSource_all' },
  { id: 'weibo', labelKey: 'hotspotSource_weibo' },
  { id: 'zhihu', labelKey: 'hotspotSource_zhihu' },
  { id: 'douyin', labelKey: 'hotspotSource_douyin' },
  { id: 'xiaohongshu', labelKey: 'hotspotSource_xiaohongshu' },
  { id: 'x', labelKey: 'hotspotSource_x' },
  { id: 'toutiao', labelKey: 'hotspotSource_toutiao' },
  { id: 'bilibili', labelKey: 'hotspotSource_bilibili' },
];

export const WECHAT_VOICE_STYLES = [
  {
    id: 'narrative',
    labelKey: 'wcVoice_narrative',
    prompt: '【写作风格：深度故事 · 商业人物（特稿节奏）】从具体事件现场或人物关键节点切入，按「发生了什么 → 当事人与时间线细节 → 各方利益算盘与历史对照 → 留白余味」顺畅叙述。像一线商业特稿主笔一样把故事和逻辑揉在一起写透，绝不写成「拿张纸画三栏 / 七项自查清单」的方法论作业，也不要端着架子憋短句格言。',
  },
  {
    id: 'plain_sharp',
    labelKey: 'wcVoice_plain_sharp',
    prompt: '【写作风格：大白话 · 犀利拆解（朋友聊透感）】像一位见多识广、嘴毒心善的懂行朋友坐下来跟你聊天：用接地气的大白话和生活比喻把复杂行业逻辑拆得明明白白，直戳潜规则和各方算盘，读起来痛快上头；严禁满篇学术黑话、咨询套话和装深沉的警句排比。',
  },
  {
    id: 'essay',
    labelKey: 'wcVoice_essay',
    prompt: '【写作风格：温润思辨 · 专栏随笔（杂志专栏感）】克制、平实、有体温的叙述语感：从一件具体的事或生活切面自然展开，娓娓道来把背后的时代情绪与人情世故讲清楚，段落连贯自然，不吼口号、不装酷、不硬塞操作清单，结尾有回味。',
  },
  {
    id: 'playbook',
    labelKey: 'wcVoice_playbook',
    prompt: '【写作风格：硬核干货 · 实操复盘（工具/方法专场）】面向想立刻落地解决问题的读者，直给具体工具名、清晰对比表格、真实踩坑反例与可直接照做的关键动作，少废话、讲清适用前提，不装腔作势。',
  },
];

export const WECHAT_HOTSPOT_ANGLES = [
  { id: 'deep_dive', labelKey: 'hotAngle_deep_dive', prompt: '事件深挖与来龙去脉：直接把这件热点本身聊透——来龙去脉是什么、各方在争什么、背后的行业与人性诱因是什么，用好读的故事与具体对照写深写透，绝不跑题成“怎么辨别热搜真假”。' },
  { id: 'business', labelKey: 'hotAngle_business', prompt: '商业与利益算盘拆解：把事件背后的钱、权、赛道格局与多方博弈摊开讲明白，用普通人一听就懂的算账逻辑和历史对照讲透，少堆咨询黑话。' },
  { id: 'contrarian', labelKey: 'hotAngle_contrarian', prompt: '独立视角与反常识洞察：直面主流舆论最容易忽略的另一面，把被情绪掩盖的真实约束、历史先例和反常识真相讲透，有锋芒但不端架子。' },
  { id: 'takeaway', labelKey: 'hotAngle_takeaway', prompt: '落到普通人的现实影响：讲清这场热点背后正在改变什么规则，对普通人的工作、消费或选择意味着什么真实变化，讲人话、给实在启发，不生硬列“七步作业清单”。' },
];

export function analyzeWeChatReferenceArticle(rawText = '', { title = '', author = '', url = '' } = {}) {
  const cleaned = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  const charCount = Array.from(cleaned).length;
  if (!cleaned) {
    return {
      charCount: 0, paragraphCount: 0, estReadMinutes: 0,
      detectedTitle: title.trim(), hook: '', outline: [], quotes: [], evidencePoints: [], closing: '',
      breakdownSummary: '',
    };
  }
  const paragraphs = cleaned.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  const lines = cleaned.split('\n').map(l => l.trim()).filter(Boolean);

  // Infer title from first heading or short opening line
  const firstLine = lines[0]?.replace(/^#+\s*/, '').trim() || '';
  const detectedTitle = title.trim() || (Array.from(firstLine).length <= 48 ? firstLine : firstLine.slice(0, 36) + '…');

  // Extract headings / structural outline
  const headingLines = [];
  for (const line of lines) {
    if (/^#{1,3}\s+.+/.test(line)) {
      headingLines.push(line.replace(/^#{1,3}\s+/, '').trim());
    } else if (/^(?:第[一二三四五六七八九十\d]+[章节部分]|0?\d+[、.．]\s*|[一二三四五六七八九十]+[、.．]\s*).{2,42}$/u.test(line) && !/[。！？!?]$/.test(line)) {
      headingLines.push(line);
    }
  }
  const outline = (headingLines.length >= 2
    ? headingLines
    : paragraphs.slice(0, 6).map(p => p.replace(/^[-*•>\s]+/, '').split(/[。！？!?\n]/u)[0]?.trim()).filter(s => s && Array.from(s).length >= 8)
  ).slice(0, 8);

  // Opening hook (first substantive paragraph after title)
  const bodyParas = paragraphs.filter((p, idx) => !(idx === 0 && (p.startsWith('#') || p === firstLine) && paragraphs.length > 1));
  const hook = (bodyParas[0] || paragraphs[0] || '').replace(/^>\s*/, '').replace(/\s+/g, ' ').slice(0, 140);
  const closing = bodyParas.length > 1 ? bodyParas.at(-1).replace(/\s+/g, ' ').slice(0, 140) : '';

  // Extract sharp quotes & key insight sentences
  const sentences = cleaned
    .replace(/^#{1,3}\s+.+$/gm, '')
    .split(/(?<=[。！？!?])\s*|\n+/)
    .map(s => s.replace(/^>\s*/, '').trim())
    .filter(s => { const len = Array.from(s).length; return len >= 14 && len <= 90; });
  const quoteLines = lines.filter(l => /^>\s+/.test(l)).map(l => l.replace(/^>\s+/, '').trim());
  const insightSentences = sentences.filter(s => /(?:不是.{1,20}而是|真正(?:的|拉开|决定)|核心在于|本质上|关键在于|决定.*不是|最大的误区|底层逻辑|don't|instead of|the real|key takeaway)/iu.test(s));
  const quotes = [...new Set([...quoteLines, ...insightSentences])].slice(0, 4);

  // Extract concrete data, cases, tools, or numbers
  const evidencePoints = [...new Set(
    sentences.filter(s => /(?:\d+(?:\.\d+)?[%％倍万元亿天年小时分钟个步条]|《[^》]{2,18}》|DeepSeek|Kimi|OpenAI|Claude|Notion|Obsidian|案例|数据|研究|报告|比如|例如)/u.test(s)),
  )].slice(0, 5);

  const breakdownSummary = [
    `【原文拆解报告】《${detectedTitle}》${author ? `（作者：${author}）` : ''} · 约 ${charCount} 字 / ${paragraphs.length} 段`,
    url ? `参考链接：${url}` : '',
    hook ? `1. 开篇切入（钩子）：${hook}` : '',
    outline.length ? `2. 文章骨架（${outline.length} 节）：\n${outline.map((h, i) => `   ${i + 1}. ${h}`).join('\n')}` : '',
    quotes.length ? `3. 核心观点与金句：\n${quotes.map(q => `   - ${q}`).join('\n')}` : '',
    evidencePoints.length ? `4. 关键论据 / 数据 / 工具线索：\n${evidencePoints.map(e => `   - ${e}`).join('\n')}` : '',
    closing ? `5. 原文收口方式：${closing}` : '',
  ].filter(Boolean).join('\n');

  return {
    charCount,
    paragraphCount: paragraphs.length,
    estReadMinutes: Math.max(1, Math.round(charCount / 420)),
    detectedTitle,
    hook,
    outline,
    quotes,
    evidencePoints,
    closing,
    breakdownSummary,
  };
}

export function buildWeChatFromHotspotsBrief(topics = [], { angle = 'deep_dive', targetLength = 'wc2500', customNote = '', contextSnippets = [] } = {}) {
  const list = Array.isArray(topics) ? topics.filter(item => item && item.title) : [];
  const tier = WECHAT_LENGTH_TIERS.find(item => item.id === targetLength) || WECHAT_LENGTH_TIERS[1];
  const angleDef = WECHAT_HOTSPOT_ANGLES.find(item => item.id === angle) || WECHAT_HOTSPOT_ANGLES[0];
  const primary = list[0] || {};

  const materialLines = list.map((item, idx) => [
    `【热点候选 ${idx + 1}】${item.title}`,
    `来源平台：${item.sourceLabel || item.source || '全网热点'}${item.heat ? ` · 热度：${item.heat}` : ''}${item.tag ? ` · 标签：${item.tag}` : ''}`,
    item.summary ? `背景摘要：${item.summary}` : '',
    item.url ? `参考入口：${item.url}` : '',
  ].filter(Boolean).join('\n'));

  const ctxLines = (Array.isArray(contextSnippets) ? contextSnippets : [])
    .filter(s => s && (s.title || s.snippet))
    .slice(0, 8)
    .map((s, idx) => `【关联新闻背景 ${idx + 1}】${s.title || ''}${s.source ? `（${s.source}）` : ''}\n${s.snippet || ''}${s.url ? `\n链接：${s.url}` : ''}`);

  const materials = [
    '以下为实时抓取的平台热点与公开关联报道线索，请紧扣事件本身展开深度写作：',
    ...materialLines,
    ...(ctxLines.length ? ['\n--- 公开新闻检索背景 ---', ...ctxLines] : []),
  ].join('\n\n').slice(0, 19200);

  const topicTitles = list.map(t => `「${t.title}」`).join('、');
  const briefLines = [
    list.length === 1
      ? `请围绕当前热议话题${topicTitles}（来自${primary.sourceLabel || '全网'}），写一篇真正抓人、有故事感、讲人话的深度微信公众号文章。`
      : `请串联以下 ${list.length} 个近期热点话题：${topicTitles}，写一篇真正抓人、讲透背后行业与人性脉络的深度微信公众号文章。`,
    `切入角度：${angleDef.prompt}`,
    `篇幅要求：${tier.hint}`,
    customNote?.trim() ? `我的补充观点与写作侧重：${customNote.trim()}` : '',
    '写作铁律：1）直接紧扣选题事件、人物、行业脉络与真实利害展开，绝对不要跑题写成“如何辨别热搜真假”或“拿A4纸画三栏”的教科书作业；2）严禁装酷格言体、咨询黑话堆砌，严禁在正文中间反复塞“（具体以公司公告为准）”“（此为假设情境）”这类破坏阅读的免责括号；3）严禁凭空编造具体财报数字或采访原话，若某细节尚在发酵，只用一句自然过渡带过即可。',
  ].filter(Boolean);

  return {
    brief: briefLines.join('\n\n'),
    materials,
    sourceUrl: primary.url || '',
    suggestedTitle: primary.title ? primary.title.slice(0, 30) : '',
    pageCount: tier.recommendedPages,
    targetChars: tier.chars,
  };
}

export function extractWeChatChapters(body = '') {
  const raw = String(body || '').replace(/\r\n?/g, '\n');
  if (!raw.trim()) return [];
  const matches = [...raw.matchAll(/^##\s+(.+)$/gm)];
  return matches.map((m, idx) => {
    const start = m.index;
    const end = idx + 1 < matches.length ? matches[idx + 1].index : raw.length;
    const chunk = raw.slice(start, end).trim();
    const heading = m[1].trim();
    const shortTitle = heading.replace(/^(?:0?\d+[、.．·:\s-]+|第[一二三四五六七八九十\d]+[章节部分]\s*[:：·\s]*)/u, '').trim() || heading;
    return {
      index: idx + 1,
      heading,
      shortTitle,
      start,
      end,
      charCount: Array.from(chunk).length,
      text: chunk,
    };
  });
}

export function buildWeChatChapterRevisePrompt(note, chapter, mode = 'expand') {
  const title = chapter?.heading || `第 ${chapter?.index || 1} 章`;
  if (mode === 'rewrite') {
    return `请仅重写《${note?.title || '当前公众号文章'}》中「## ${title}」这一章节：换更清晰锐利的论证切角，补足具体场景与对比，其余所有章节、标题与图页结构保持不变，严禁删减其他章节内容。`;
  }
  return `请仅深度扩写《${note?.title || '当前公众号文章'}》中「## ${title}」这一章节（增加约 400–700 字）：补充真实可落地的步骤、具体案例/反例或对照表格（可用 Markdown 表格），严格保持其余所有章节原样不动，不要压缩整篇其他部分。`;
}

export function buildWeChatOutlineTemplate(brief = '', targetLength = 'wc2500') {
  const tier = WECHAT_LENGTH_TIERS.find(item => item.id === targetLength) || WECHAT_LENGTH_TIERS[1];
  const topic = String(brief || '').trim().replace(/\s+/g, ' ').slice(0, 32) || '当前主题';
  if (tier.chars >= 6500) {
    return [
      `01 破局背景：为什么「${topic}」在这个时间点值得重新拆解`,
      '02 底层结构：拆开现象表层，看清决定胜负的 3 个核心变量',
      '03 对比矩阵：主流做法 / 工具路线的真实分工与取舍边界',
      '04 典型案例与反例：什么情况下奏效，什么前提下会翻车',
      '05 落地 SOP：一套可直接照做的分步执行清单与检查点',
      '06 长期演进与风险边界：未来 12 个月的关键观察指标与停止条件',
    ];
  }
  if (tier.chars >= 3500) {
    return [
      `01 问题切入：「${topic}」背后被多数人忽略的真正卡点`,
      '02 底层拆解：用 3 组结构对比讲透核心逻辑',
      '03 工具与方法分工：不同场景下的取舍矩阵（附边界）',
      '04 可执行闭环：今晚就能落地的 3 个具体动作与检查清单',
      '05 反例与边界提醒：避免机械照搬的适用前提',
    ];
  }
  return [
    `01 切入痛点：围绕「${topic}」讲清核心矛盾`,
    '02 核心方法：拆出 3 个可验证的关键节点或对比框架',
    '03 实操清单：给出具体步骤与适用边界',
  ];
}

export const WECHAT_HOTSPOT_PRESET_FEEDS = [
  { id: '36kr', labelKey: 'hotPreset_36kr', category: 'tech', url: 'https://36kr.com/feed' },
  { id: 'sspai', labelKey: 'hotPreset_sspai', category: 'productivity', url: 'https://sspai.com/feed' },
  { id: 'hn_best', labelKey: 'hotPreset_hn', category: 'ai', url: 'https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=15' },
  { id: 'ruanyf', labelKey: 'hotPreset_techweekly', category: 'dev', url: 'https://www.ruanyifeng.com/blog/atom.xml' },
];

export function scoreHotspotForAccount(item, account = null) {
  if (!item || !account) return { score: 0, matched: [] };
  const rawTerms = [
    ...(Array.isArray(account.pillars) ? account.pillars : []),
    account.field || '',
    account.audience || '',
    account.name || '',
  ]
    .join(' ')
    .split(/[\s、，,。；;：:/|·\-()（）【】]+/u)
    .map(w => w.trim())
    .filter(w => Array.from(w).length >= 2);
  const uniqueTerms = [...new Set(rawTerms)].slice(0, 24);
  if (!uniqueTerms.length) return { score: 0, matched: [] };
  const hay = `${item.title || ''} ${item.summary || ''} ${item.tag || ''}`.toLowerCase();
  const matched = [];
  for (const term of uniqueTerms) {
    const low = term.toLowerCase();
    if (hay.includes(low)) {
      matched.push(term);
      continue;
    }
    // Also match 2-char Chinese core bigrams inside longer pillar phrases (e.g. "AI 工作流" -> "工作流", "科技商业" -> "科技"/"商业")
    if (Array.from(term).length >= 4 && /[\u4e00-\u9fff]/.test(term)) {
      const subA = term.slice(0, 2);
      const subB = term.slice(-2);
      if (hay.includes(subA.toLowerCase())) matched.push(subA);
      else if (hay.includes(subB.toLowerCase())) matched.push(subB);
    }
  }
  const uniqMatched = [...new Set(matched)].slice(0, 3);
  return { score: uniqMatched.length, matched: uniqMatched };
}

export function analyzeWeChatMetrics(raw) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const num = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
  const views = num(m.views);
  const openRate = Math.min(100, num(m.openRate ?? m.ctr));
  const readThroughRate = Math.min(100, num(m.readThroughRate));
  const shares = num(m.shares ?? m.saves);
  const wowCount = num(m.wowCount ?? m.likes);
  const comments = num(m.comments);
  const highlights = num(m.highlights);
  const follows = num(m.follows);
  const hasData = views > 0 || openRate > 0 || readThroughRate > 0 || shares > 0 || wowCount > 0 || comments > 0 || highlights > 0 || follows > 0;
  const shareRate = views > 0 && shares > 0 ? Number(((shares / views) * 100).toFixed(2)) : null;
  const followRate = views > 0 && follows > 0 ? Number(((follows / views) * 100).toFixed(2)) : null;

  const insights = [];
  let nextMove = 'iterate';
  if (hasData) {
    if (openRate > 0 && openRate < 4) {
      insights.push({ id: 'wcLowOpen', tone: 'warn', titleKey: 'wcMetricInsight_lowOpen', detailKey: 'wcMetricInsightSub_lowOpen' });
      nextMove = 'remake';
    } else if (openRate >= 8) {
      insights.push({ id: 'wcStrongOpen', tone: 'ok', titleKey: 'wcMetricInsight_strongOpen', detailKey: 'wcMetricInsightSub_strongOpen' });
    }
    if (readThroughRate > 0 && readThroughRate < 30) {
      insights.push({ id: 'wcLowRead', tone: 'warn', titleKey: 'wcMetricInsight_lowRead', detailKey: 'wcMetricInsightSub_lowRead' });
    } else if (readThroughRate >= 45) {
      insights.push({ id: 'wcStrongRead', tone: 'ok', titleKey: 'wcMetricInsight_strongRead', detailKey: 'wcMetricInsightSub_strongRead' });
      if (nextMove === 'iterate') nextMove = 'sequel';
    }
    if (shareRate !== null && shareRate >= 3) {
      insights.push({ id: 'wcHighShare', tone: 'ok', titleKey: 'wcMetricInsight_highShare', detailKey: 'wcMetricInsightSub_highShare' });
      if (nextMove === 'iterate') nextMove = 'sequel';
    }
    if (highlights >= 10 || (views >= 500 && wowCount >= 15)) {
      insights.push({ id: 'wcHighQuotes', tone: 'ok', titleKey: 'wcMetricInsight_highQuotes', detailKey: 'wcMetricInsightSub_highQuotes' });
    }
  }
  return { hasData, views, openRate, readThroughRate, shares, wowCount, comments, highlights, follows, shareRate, followRate, insights, nextMove };
}

export function buildAiDeepBreakdownPrompt(refs = []) {
  const list = Array.isArray(refs) ? refs.filter(r => r && (r.content || r.title)) : [];
  if (!list.length) return '';
  const body = list.map((r, idx) => `【文章 ${idx + 1}】《${r.title || '未命名原文'}》${r.author ? `（作者：${r.author}）` : ''}\n${String(r.content || '').slice(0, 3200)}`).join('\n\n---\n\n');
  return [
    list.length === 1
      ? '请对以下原文做一次深度编辑拆解（仅在对话中输出拆解报告，不要修改当前草稿）：'
      : `请对以下 ${list.length} 篇文章做一次跨篇深度拆解与观点对照（仅在对话中输出报告，不要修改当前草稿）：`,
    '1. 核心论点树与论证链条（作者是如何一步步说服读者的）；',
    '2. 节奏与钩子拆解（开头、中段转折、金句与结尾收口手法）；',
    '3. 可反驳的漏洞、前提边界或缺失视角；',
    '4. 给出 3 个差异化原创公众号二创切角（含推荐标题、目标读者与章节骨架，拒绝洗稿）。',
    '',
    body,
  ].join('\n');
}

// Convert plain Markdown tables to labelled rows before splitting into posts.
function adaptationTables(body) {
  const lines = body.split('\n'), result = [];
  const cells = line => line.trim().slice(1,-1).split('|').map(s=>s.trim());
  const tableLine = line => line && /^\s*\|.*\|\s*$/.test(line) && !line.includes('\\|');
  for (let i=0;i<lines.length;i++) {
    if (tableLine(lines[i]) && tableLine(lines[i+1]) && tableLine(lines[i+2])) {
      const labels=cells(lines[i]), divider=cells(lines[i+1]);
      if (labels.length===divider.length && divider.every(s=>/^:?-{2,}:?$/.test(s))) {
        let stop=i+2;
        while(tableLine(lines[stop]) && cells(lines[stop]).length===labels.length) stop++;
        if(stop>i+2){
          for(let j=i+2;j<stop;j++)
            result.push('• '+cells(lines[j]).map((s,k)=>labels[k]+'：'+s).join('；'));
          i=stop-1;
          continue;
        }
      }
    }
    result.push(lines[i]);
  }
  return result.join('\n');
}

export function splitWeChatToXiaohongshuSeries(note, { count = 3 } = {}) {
  const title = String(note?.title || '深度长文拆解').trim();
  const requested = Math.min(6, Math.max(1, Math.floor(Number(count) || 3)));
  const source = adaptationTables(String(note?.body || '').replace(/\r\n?/g, '\n').trim());
  const chapters = extractWeChatChapters(source);
  const cleanLine = s => stripWeChatMarkup(s).replace(/^#{1,6}[ \t]+/gm,'').replace(/^>[ \t]?/gm,'')
    .replace(/\*\*([^*\n]+)\*\*/g,'$1').trim();
  const baseTopics = Array.isArray(note?.topics) ? note.topics.slice(0, 10) : [];
  const stylePreset = {
    template: 'black-gold-editorial-v1',
    style: note?.design?.style || '曜石黑金（obsidian-gold）：炭黑微纹理、暖白宋体、橙金数字、琥珀玻璃与精细金属边光。',
    palette: Array.isArray(note?.design?.palette) && note.design.palette.length >= 3 ? [...note.design.palette] : ['#101112', '#F4EEDF', '#FFA348'],
    aspectRatio: '3:4',

  };

  // Keep the introduction and every paragraph. Split on section boundaries first.
  let parts = chapters.length >= requested && chapters.length
    ? chapters.map((ch,i) => source.slice(i ? ch.start : 0, ch.end))
    : source.split(/\n+/);
  parts = parts.map(cleanLine).filter(Boolean);
  if (parts.length < requested)
    parts = parts.flatMap(part => part.split(/(?<=[。！？!?])|(?<=\.)\s+/u)).map(s=>s.trim()).filter(Boolean);
  const total = Math.min(parts.length, requested);
  const groups = [];
  let offset = 0;
  for (let i = 0; i < total; i++) {
    const size = Math.ceil((parts.length - offset) / (total - i));
    groups.push(parts.slice(offset, offset + size));
    offset += size;
  }
  return groups.map((group, idx) => {
    const suffix = total > 1 ? '（' + (idx+1) + '/' + total + '）' : '';
    const leadTitle = chapters.length >= requested && total > 1
      ? chapters[groups.slice(0, idx).reduce((n,g) => n+g.length,0)]?.shortTitle || title : title;
    const limit = 20 - suffix.length;
    const short = Array.from(leadTitle).slice(0,limit).join('');
    const clause = short.match(/^(.{6,}[？?!！])|^(.{6,})[，,：:]/u);
    const noteTitle = (Array.from(leadTitle).length>limit && clause ? clause[1] || clause[2] : short) + suffix;
    const xhsBody = group.join('\n\n');
    const paras = xhsBody.split(/\n+/).filter(Boolean);
    const pages = [
      { id: 'cover', heading: leadTitle.slice(0, 22), copy: (paras[0] || note?.digest || title).slice(0, 56), template: 'cover' },
      ...paras.slice(0, 3).map((p, pIdx) => ({
        id: `p${pIdx + 2}`,
        heading: `核心要点 0${pIdx + 1}`,
        copy: p.slice(0, 120),
        template: pIdx === 0 ? 'steps' : pIdx === 1 ? 'cards' : 'comparison',
      })),
    ];
    return {
      platform: 'xiaohongshu',
      title: noteTitle,
      idea: `由公众号长文《${title}》自动拆解的小红书系列第 ${idx + 1}/${groups.length} 篇`,
      body: xhsBody,
      topics: [...new Set(baseTopics)],
      status: 'writing',
      design: stylePreset,
      pages,
    };
  });
}
