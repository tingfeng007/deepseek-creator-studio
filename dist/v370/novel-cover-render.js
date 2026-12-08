import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { NOVEL_COVER_LAYOUT_IDS, resolveNovelCoverRatio, resolveNovelCoverStyle, splitVerticalTitleColumns } from './novel-cover.js';

function pickNovelCoverFont(prefer = 'serif') {
  let families = GlobalFonts.families;
  if (typeof families === 'string') {
    try { families = JSON.parse(families); } catch { families = []; }
  }
  const names = (families ?? []).map(item => item.family);
  const candidates = prefer === 'serif'
    ? ['Noto Serif CJK SC', 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', 'FangSong', 'KaiTi', 'Microsoft YaHei', 'Noto Sans CJK SC', 'PingFang SC', 'SimHei']
    : ['Microsoft YaHei', 'Microsoft YaHei UI', 'Noto Sans CJK SC', 'Noto Sans SC', 'PingFang SC', 'SimHei', 'SimSun'];
  const found = candidates.find(name => names.includes(name));
  return found ? `"${found}", ${prefer === 'serif' ? 'serif' : 'sans-serif'}` : (prefer === 'serif' ? 'serif' : 'sans-serif');
}

function wrapLinesByWidth(ctx, text, maxWidth, maxLines = 4) {
  const lines = [];
  for (const para of String(text || '').replace(/\r\n/g, '\n').split('\n')) {
    const clean = para.trim();
    if (!clean) continue;
    let cur = '';
    for (const ch of Array.from(clean)) {
      if (ctx.measureText(cur + ch).width > maxWidth && cur) {
        lines.push(cur.trimEnd());
        cur = ch.trimStart();
        if (lines.length >= maxLines) break;
      } else {
        cur += ch;
      }
    }
    if (lines.length < maxLines && cur) lines.push(cur);
    if (lines.length >= maxLines) break;
  }
  return lines.slice(0, maxLines);
}

function fitCoverLines(ctx, text, { maxWidth, maxLines, maxSize, minSize, font, weight = '700' }) {
  let size = maxSize;
  let lines = [];
  for (; size >= minSize; size -= 2) {
    ctx.font = `${weight} ${size}px ${font}`;
    lines = wrapLinesByWidth(ctx, text, maxWidth, maxLines + 1);
    if (lines.length <= maxLines) break;
  }
  if (size < minSize) {
    size = minSize;
    ctx.font = `${weight} ${size}px ${font}`;
    lines = wrapLinesByWidth(ctx, text, maxWidth, maxLines);
  }
  return { size, lines: lines.slice(0, maxLines) };
}

function cropDrawImage(ctx, img, x, y, w, h) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

function drawOrnament(ctx, style, w, h) {
  ctx.save();
  switch (style.ornament) {
    case 'mountains': {
      ctx.fillStyle = style.muted;
      ctx.globalAlpha = 0.14;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.78);
      ctx.quadraticCurveTo(w * 0.26, h * 0.62, w * 0.54, h * 0.72);
      ctx.quadraticCurveTo(w * 0.78, h * 0.80, w, h * 0.66);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = style.ink;
      ctx.globalAlpha = 0.09;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.86);
      ctx.quadraticCurveTo(w * 0.35, h * 0.73, w * 0.68, h * 0.82);
      ctx.quadraticCurveTo(w * 0.86, h * 0.86, w, h * 0.79);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = style.accent;
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.2, Math.min(w, h) * 0.055, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'orbital': {
      ctx.strokeStyle = style.accent;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.26;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.44, Math.min(w, h) * 0.28, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = style.muted;
      ctx.setLineDash([7, 7]);
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.44, Math.min(w, h) * 0.19, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'fretwork': {
      ctx.strokeStyle = style.accent;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.24;
      ctx.strokeRect(w * 0.09, h * 0.07, w * 0.82, h * 0.86);
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.22, Math.min(w, h) * 0.09, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'grid': {
      ctx.strokeStyle = style.accent;
      ctx.lineWidth = 1.2;
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.28);
      ctx.lineTo(w, h * 0.28);
      ctx.moveTo(0, h * 0.72);
      ctx.lineTo(w, h * 0.72);
      ctx.stroke();
      ctx.globalAlpha = 0.26;
      ctx.beginPath();
      ctx.arc(w * 0.82, h * 0.18, Math.min(w, h) * 0.11, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'slash': {
      ctx.fillStyle = style.accent;
      ctx.globalAlpha = 0.12;
      ctx.beginPath();
      ctx.moveTo(w * 0.64, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w * 0.42, h);
      ctx.lineTo(w * 0.28, h);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'arc': {
      ctx.fillStyle = style.accent;
      ctx.globalAlpha = 0.12;
      ctx.beginPath();
      ctx.arc(w * 0.84, h * 0.24, Math.min(w, h) * 0.22, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = style.accent;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.arc(w * 0.16, h * 0.78, Math.min(w, h) * 0.16, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'chronicle': {
      ctx.strokeStyle = style.accent;
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      ctx.moveTo(w * 0.14, 0);
      ctx.lineTo(w * 0.14, h);
      ctx.stroke();
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.26, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    default: {
      ctx.strokeStyle = style.accent;
      ctx.lineWidth = 1.2;
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.36, Math.min(w, h) * 0.16, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export async function renderNovelCoverPng(cover = {}, { artBytes = null } = {}) {
  const ratio = resolveNovelCoverRatio(cover.ratio);
  const style = resolveNovelCoverStyle(cover.styleId);
  const layout = NOVEL_COVER_LAYOUT_IDS.includes(cover.layout) ? cover.layout : 'classic-center';
  const w = ratio.width;
  const h = ratio.height;
  const isWide = w > h;
  const scaleMul = cover.titleScale === 'large' ? 1.14 : cover.titleScale === 'compact' ? 0.86 : 1;
  const font = pickNovelCoverFont(style.font);

  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, w * 0.2, h);
  bgGrad.addColorStop(0, style.bgTop);
  bgGrad.addColorStop(1, style.bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const overlayOpacity = Number.isFinite(Number(cover.overlayOpacity))
    ? Math.max(0, Math.min(85, Number(cover.overlayOpacity))) / 100
    : 0.42;

  let artImg = null;
  if (artBytes && Buffer.isBuffer(artBytes) && artBytes.length) {
    artImg = await loadImage(artBytes);
    const scrimColor = style.dark ? '#08090C' : style.bgTop;
    if (layout === 'editorial-band') {
      const bandY = Math.round(h * 0.62);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, bandY);
      ctx.clip();
      cropDrawImage(ctx, artImg, 0, 0, w, bandY);
      ctx.fillStyle = scrimColor;
      ctx.globalAlpha = overlayOpacity * 0.65;
      ctx.fillRect(0, 0, w, bandY);
      ctx.restore();
    } else {
      cropDrawImage(ctx, artImg, 0, 0, w, h);
      ctx.save();
      ctx.fillStyle = scrimColor;
      ctx.globalAlpha = overlayOpacity;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  } else {
    drawOrnament(ctx, style, w, h);
  }

  // Optional hairline editorial border
  if (cover.showFrame !== false) {
    const pad = Math.round(Math.min(w, h) * 0.045);
    ctx.save();
    ctx.strokeStyle = style.accent;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
    ctx.restore();
  }

  const title = String(cover.title || '未命名作品').trim();
  const subtitle = String(cover.subtitle || '').trim();
  const author = String(cover.author || '').trim();
  const badge = String(cover.badge || '').trim();

  if (layout === 'vertical-calligraphy') {
    const cols = splitVerticalTitleColumns(title, isWide ? 6 : 9, isWide ? 4 : 3);
    const maxLen = Math.max(1, ...cols.map(col => col.length));
    const maxHSize = Math.floor((h * 0.72) / Math.max(1, maxLen * 1.12));
    const maxWSize = Math.floor((w * 0.56) / Math.max(1, cols.length * 1.25));
    const baseSize = Math.min(isWide ? 60 : 78, maxHSize, maxWSize);
    const titleSize = Math.max(30, Math.min(82, Math.round(baseSize * scaleMul)));
    const startX = w - Math.round(w * 0.14);
    const startY = Math.round(h * 0.13);
    const colGap = Math.round(titleSize * 1.24);
    const charStep = Math.round(titleSize * 1.12);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${titleSize}px ${font}`;
    ctx.fillStyle = style.ink;
    cols.forEach((col, cIdx) => {
      const x = startX - cIdx * colGap;
      col.forEach((ch, rIdx) => {
        ctx.fillText(ch, x, startY + rIdx * charStep);
      });
    });

    if (subtitle) {
      const subCols = splitVerticalTitleColumns(subtitle, isWide ? 10 : 16, 2);
      const subSize = Math.max(16, Math.min(24, Math.round(titleSize * 0.36)));
      const subGap = Math.round(subSize * 1.45);
      const subStep = Math.round(subSize * 1.24);
      const firstSubX = startX - cols.length * colGap - Math.round(w * 0.035);
      ctx.font = `500 ${subSize}px ${font}`;
      ctx.fillStyle = style.muted;
      subCols.forEach((col, cIdx) => {
        const x = firstSubX - cIdx * subGap;
        if (x < Math.round(w * 0.25)) return;
        col.forEach((ch, rIdx) => {
          ctx.fillText(ch, x, startY + 4 + rIdx * subStep);
        });
      });
    }

    const sealX = Math.round(w * 0.12);
    const sealY = Math.round(h * 0.72);
    const sealSize = Math.round(Math.min(w, h) * 0.07);
    ctx.fillStyle = style.accent;
    ctx.beginPath();
    ctx.roundRect(sealX, sealY, sealSize, sealSize, 5);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(sealSize * 0.44)}px ${font}`;
    ctx.fillText(Array.from(badge || '书').slice(0, 2).join(''), sealX + sealSize / 2, sealY + sealSize / 2);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (badge) {
      ctx.fillStyle = style.accent;
      ctx.font = `600 ${Math.round(Math.min(w, h) * 0.024)}px ${font}`;
      ctx.fillText(badge.toUpperCase(), sealX, Math.round(h * 0.14));
    }
    if (author) {
      ctx.fillStyle = style.ink;
      ctx.font = `600 ${Math.round(Math.min(w, h) * 0.03)}px ${font}`;
      ctx.fillText(author, sealX, Math.round(h * 0.87));
    }
    ctx.restore();
  } else if (layout === 'editorial-band') {
    const bandY = Math.round(h * 0.62);
    const bandH = h - bandY;
    const padX = Math.round(w * 0.09);
    const maxW = w - padX * 2;

    if (badge) {
      ctx.save();
      ctx.font = `600 19px ${font}`;
      const bw = Math.max(110, Math.round(ctx.measureText(badge).width + 36));
      ctx.fillStyle = style.bandBg;
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.roundRect(padX, Math.round(h * 0.08), bw, 38, 6);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = style.bandInk;
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, padX + 18, Math.round(h * 0.08) + 19);
      ctx.restore();
    }

    ctx.fillStyle = style.bandBg;
    ctx.fillRect(0, bandY, w, bandH);
    ctx.fillStyle = style.accent;
    ctx.fillRect(padX, bandY + Math.round(bandH * 0.1), 72, 5);

    const fittedTitle = fitCoverLines(ctx, title, {
      maxWidth: maxW,
      maxLines: 2,
      maxSize: Math.round((isWide ? 48 : 66) * scaleMul),
      minSize: 32,
      font,
      weight: '700',
    });
    const lineH = Math.round(fittedTitle.size * 1.18);
    ctx.fillStyle = style.bandInk;
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 ${fittedTitle.size}px ${font}`;
    const titleStartY = bandY + Math.round(bandH * 0.27);
    fittedTitle.lines.forEach((ln, idx) => {
      ctx.fillText(ln, padX, titleStartY + idx * lineH);
    });

    if (subtitle) {
      const subFit = fitCoverLines(ctx, subtitle, {
        maxWidth: maxW,
        maxLines: 2,
        maxSize: Math.round(fittedTitle.size * 0.36),
        minSize: 18,
        font,
        weight: '400',
      });
      const subY = titleStartY + fittedTitle.lines.length * lineH + 14;
      ctx.save();
      ctx.fillStyle = style.bandInk;
      ctx.globalAlpha = 0.8;
      ctx.font = `400 ${subFit.size}px ${font}`;
      subFit.lines.forEach((ln, idx) => {
        ctx.fillText(ln, padX, subY + idx * Math.round(subFit.size * 1.4));
      });
      ctx.restore();
    }
    if (author) {
      ctx.fillStyle = style.accent;
      ctx.font = `600 22px ${font}`;
      ctx.fillText(author, padX, h - Math.round(bandH * 0.12));
    }
  } else if (layout === 'bottom-poster') {
    const padX = Math.round(w * 0.09);
    const maxW = w - padX * 2;
    const fadeGrad = ctx.createLinearGradient(0, Math.round(h * 0.35), 0, h);
    fadeGrad.addColorStop(0, style.bgBottom + '0D');
    fadeGrad.addColorStop(0.55, style.bgBottom + 'A6');
    fadeGrad.addColorStop(1, style.bgBottom + 'F2');
    ctx.fillStyle = fadeGrad;
    ctx.fillRect(0, Math.round(h * 0.35), w, Math.round(h * 0.65));

    ctx.textBaseline = 'alphabetic';
    if (badge) {
      ctx.fillStyle = style.accent;
      ctx.font = `700 22px ${font}`;
      ctx.fillText(badge.toUpperCase(), padX, Math.round(h * 0.11));
    }

    const fittedTitle = fitCoverLines(ctx, title, {
      maxWidth: maxW,
      maxLines: 3,
      maxSize: Math.round((isWide ? 58 : 76) * scaleMul),
      minSize: 38,
      font,
      weight: '800',
    });
    const blockStartY = Math.round(h * (isWide ? 0.44 : 0.56));
    const lineH = Math.round(fittedTitle.size * 1.16);
    ctx.fillStyle = style.ink;
    ctx.font = `800 ${fittedTitle.size}px ${font}`;
    fittedTitle.lines.forEach((ln, idx) => {
      ctx.fillText(ln, padX, blockStartY + idx * lineH);
    });

    if (subtitle) {
      const subFit = fitCoverLines(ctx, subtitle, {
        maxWidth: maxW,
        maxLines: 2,
        maxSize: Math.round(fittedTitle.size * 0.34),
        minSize: 20,
        font,
        weight: '400',
      });
      const subY = blockStartY + fittedTitle.lines.length * lineH + 16;
      ctx.fillStyle = style.muted;
      ctx.font = `400 ${subFit.size}px ${font}`;
      subFit.lines.forEach((ln, idx) => {
        ctx.fillText(ln, padX, subY + idx * Math.round(subFit.size * 1.4));
      });
    }
    if (author) {
      ctx.fillStyle = style.accent;
      ctx.fillRect(padX, h - Math.round(h * 0.11) - 2, 44, 3);
      ctx.fillStyle = style.ink;
      ctx.font = `600 24px ${font}`;
      ctx.fillText(author, padX + 58, h - Math.round(h * 0.1));
    }
  } else {
    // classic-center
    const cx = Math.round(w / 2);
    const maxW = Math.round(w * 0.8);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    if (badge) {
      ctx.fillStyle = style.accent;
      ctx.font = `600 22px ${font}`;
      ctx.fillText(badge.toUpperCase(), cx, Math.round(h * 0.13));
    }

    const fittedTitle = fitCoverLines(ctx, title, {
      maxWidth: maxW,
      maxLines: 3,
      maxSize: Math.round((isWide ? 60 : 78) * scaleMul),
      minSize: 38,
      font,
      weight: '700',
    });
    const startY = Math.round(h * 0.36);
    const lineH = Math.round(fittedTitle.size * 1.18);
    ctx.fillStyle = style.ink;
    ctx.font = `700 ${fittedTitle.size}px ${font}`;
    fittedTitle.lines.forEach((ln, idx) => {
      ctx.fillText(ln, cx, startY + idx * lineH);
    });

    const ruleY = startY + fittedTitle.lines.length * lineH + 10;
    ctx.fillStyle = style.accent;
    ctx.fillRect(cx - 48, ruleY, 96, 3);

    if (subtitle) {
      const subFit = fitCoverLines(ctx, subtitle, {
        maxWidth: maxW,
        maxLines: 2,
        maxSize: Math.round(fittedTitle.size * 0.34),
        minSize: 20,
        font,
        weight: '400',
      });
      ctx.fillStyle = style.muted;
      ctx.font = `400 ${subFit.size}px ${font}`;
      subFit.lines.forEach((ln, idx) => {
        ctx.fillText(ln, cx, ruleY + 46 + idx * Math.round(subFit.size * 1.42));
      });
    }
    if (author) {
      ctx.fillStyle = style.ink;
      ctx.font = `600 24px ${font}`;
      ctx.fillText(author, cx, h - Math.round(h * 0.09));
    }
    ctx.textAlign = 'left';
  }

  return {
    bytes: Buffer.from(await canvas.encode('png')),
    width: w,
    height: h,
    mime: 'image/png',
  };
}
