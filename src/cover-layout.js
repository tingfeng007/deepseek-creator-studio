// Local typography previews and exports use the same canvas and line breaks.
export function coverDimensions(wide) {
  return wide ? [1880, 800] : [1242, 1656];
}

export function fitCoverText(ctx, value, box, size, family, weight) {
  const text = value.trim().replace(/\s+/gu, ' ');
  const units =
    typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (part) => part.segment)
      : Array.from(text);
  let fallback;
  for (let px = size; px >= 8; px -= 2) {
    ctx.font = weight + ' ' + px + 'px ' + family;
    const lines = [];
    let line = '';
    for (const unit of units) {
      if (line && ctx.measureText(line + unit).width > box.w) {
        const cut = /[a-z0-9]$/i.test(line) && /^[a-z0-9]/i.test(unit) ? line.lastIndexOf(' ') : -1;
        if (cut > 0) {
          lines.push(line.slice(0, cut));
          line = line.slice(cut + 1);
        } else {
          lines.push(line.trimEnd());
          line = '';
        }
      }
      if (line || unit !== ' ') line += unit;
    }
    if (line) lines.push(line);
    const step = px * 1.27;
    if (lines.length * step > box.h || !lines.every((s) => ctx.measureText(s).width <= box.w)) continue;
    // Avoid stranded punctuation when a slightly smaller size can keep it attached.
    const stranded = lines.some(
      (s, i) =>
        (i && /^[，。！？、；：）》】」』…,.!?;:)]/u.test(s)) || (i < lines.length - 1 && /[（《【「『(]$/u.test(s)),
    );
    fallback ??= { lines, step, px };
    if (px < fallback.px * 0.78) return fallback;
    if (!stranded) return { lines, step, px };
  }
  if (fallback) return fallback;
  throw Error('Text does not fit');
}

export const coverPalettes = [
  ['#f5efdf', '#342b24', '#b74532'],
  ['#162c30', '#fcf5e3', '#e4b77a'],
  ['#edf0e8', '#173833', '#48796c'],
];

export function drawCoverLayout(canvas, wide, layout, heading, copy, options = {}) {
  const [w, h] = coverDimensions(wide);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const [base, textColor, highlight] = coverPalettes[layout];
  const paper = options.paper || base;
  const ink = options.ink || textColor;
  const accent = options.accent || highlight;
  const x = wide ? w * 0.79 : w * 0.68,
    y = wide ? h * 0.46 : h * 0.74,
    unit = Math.min(w, h);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  function disc(cx, cy, r, color) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.save();
  if (!options.photo && wide && options.align === 'right') {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  if (options.photo) {
    const photo = options.photo;
    const scale = Math.max(w / photo.width, h / photo.height);
    const dw = photo.width * scale,
      dh = photo.height * scale;
    ctx.drawImage(photo, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.globalAlpha = (options.tint ?? 45) / 100;
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);
  } else if (layout === 0) {
    disc(x, y, unit * 0.112, accent);
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      for (let u = 0; u <= w + 4; u += 4) {
        const v = u / w;
        const ridge =
          (0.5 + 0.5 * Math.sin(v * 11 + i * 2.4)) * 0.105 +
          0.023 * Math.sin(v * 29 + i) +
          0.008 * Math.sin(v * 95 + i) +
          0.002 * Math.sin(v * 370);
        const depth = wide ? Math.pow(v, 3) * 1.7 : 1;
        ctx.lineTo(u, h * (wide ? 1 - (0.41 - i * 0.07 + ridge) * depth : 0.775 + i * 0.046 - ridge));
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.globalAlpha = 0.14 + i * 0.093;
      ctx.fillStyle = ink;
      ctx.fill();
    }
  } else if (layout === 1) {
    const cx = wide ? x : w * 0.55,
      cy = wide ? h * 0.54 : h * 0.94;
    ctx.strokeStyle = accent;
    for (let i = 0; i < 32; i++) {
      ctx.beginPath();
      ctx.ellipse(
        cx + i * unit * 0.004,
        cy,
        unit * (0.12 + i * 0.013),
        unit * (0.24 + i * 0.01),
        i * 0.036,
        0,
        Math.PI * 2,
      );
      ctx.lineWidth = 1.8;
      ctx.globalAlpha = 0.18 + i * 0.019;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    disc(cx, cy - unit * 0.17, unit * 0.056, accent);
  } else {
    for (let i = 0; i < 54; i++) {
      ctx.beginPath();
      if (wide) {
        ctx.moveTo(w * (0.56 + i * 0.005), h);
        ctx.bezierCurveTo(
          w * 0.88,
          h * (0.52 + i * 0.016),
          w * (0.6 + i * 0.009),
          h * 0.32,
          w * (0.82 + i * 0.006),
          0,
        );
      } else {
        ctx.moveTo(0, h * (0.67 + i * 0.006));
        ctx.bezierCurveTo(
          w * 0.38,
          h * (0.96 - i * 0.004),
          w * 0.76,
          h * (0.49 + i * 0.012),
          w,
          h * (0.73 + i * 0.004),
        );
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.68;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    disc(wide ? w * 0.86 : w * 0.24, wide ? h * 0.68 : h * 0.71, unit * 0.066, ink);
  }
  ctx.restore();
  if (!options.photo && wide && options.align === 'center') {
    ctx.fillStyle = paper;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
  }
  const align = options.align || 'left';
  const inset = Math.round(w * (wide ? 0.064 : 0.085));
  const left = align === 'center' ? w / 2 : align === 'right' ? w - inset : inset;
  ctx.textAlign = align;
  const width = Math.round(w * (wide ? 0.52 : 0.83));
  const sans = '"Microsoft YaHei","PingFang SC",sans-serif';
  const serif = '"Songti SC","SimSun",serif';
  const face =
    options.font === 'kai'
      ? '"KaiTi","STKaiti",cursive'
      : options.font === 'serif' || (!options.font && layout === 0)
        ? serif
        : sans;
  const title = fitCoverText(ctx, heading, { w: width, h: h * (wide ? 0.43 : 0.3) }, wide ? 128 : 156, face, 700);
  const sub = fitCoverText(ctx, copy, { w: width, h: h * (wide ? 0.21 : 0.14) }, wide ? 46 : 58, sans, 400);
  const gap = unit * 0.04;
  const height = title.step * title.lines.length + (sub.lines.length ? gap : 0) + sub.step * sub.lines.length;
  const center = (options.y ?? (wide ? 50 : 33)) / 100;
  let top = Math.max(unit * 0.085, Math.min(h - height - unit * 0.04, h * center - height / 2));
  ctx.fillStyle = accent;
  ctx.fillRect(
    left - (align === 'center' ? unit * 0.041 : align === 'right' ? unit * 0.082 : 0),
    top - unit * 0.052,
    unit * 0.082,
    unit * 0.009,
  );
  ctx.textBaseline = 'middle';
  for (const block of [title, sub]) {
    ctx.font = (block === title ? '700 ' : '400 ') + block.px + 'px ' + (block === title ? face : sans);
    ctx.fillStyle = ink;
    ctx.globalAlpha = block === title ? 1 : 0.85;
    for (const line of block.lines) {
      ctx.fillText(line, left, top + block.step / 2);
      top += block.step;
    }
    top += gap;
  }
  ctx.globalAlpha = 1;
}
