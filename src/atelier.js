// Local, account-scoped references. Never transmit a reference until the author attaches it.
export const atelierKey = (id) => 'cs-ddb4-shelf-v1:' + (id || 'default');
export function shelfItems(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item) =>
        item &&
        typeof item.title === 'string' &&
        typeof item.text === 'string' &&
        item.text.trim() &&
        item.text.length <= 60000 &&
        item.title.length <= 200,
    )
    .map(({ title, text, prompt }) => ({ title, text, prompt: prompt === true }));
}

export function findClippings(items, query) {
  const words = query.toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\d]+/gu) || [];
  const terms = [
    ...new Set(
      words.flatMap((w) =>
        /^[\p{Script=Han}]{3,}$/u.test(w) ? Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2)) : [w],
      ),
    ),
  ].slice(0, 32);
  return items
    .map((item) => {
      const title = item.title.toLowerCase(),
        text = item.text.toLowerCase();
      let score = 0,
        first = Infinity;
      for (const term of terms) {
        if (title.includes(term)) score += 3;
        const offset = text.indexOf(term);
        if (offset >= 0) {
          score++;
          first = Math.min(offset, first);
        }
      }
      const start = Number.isFinite(first) ? Math.max(0, first - 40) : 0;
      return { item, score, start, excerpt: item.text.slice(start, start + 1200) };
    })
    .filter((x) => !terms.length || x.score)
    .sort((a, b) => b.score - a.score);
}

export function proseSignals(body) {
  const issues = [],
    seen = new Set();
  const sentences = body.match(/[^。！？!?\n]+[。！？!?]?/gu) || [];
  for (const raw of sentences) {
    const text = raw.trim();
    if (!text) continue;
    let reason = '';
    if (seen.has(text) && text.length >= 10) reason = 'repeat';
    else if (
      /在这个.{0,16}时代|随着.{1,15}不断发展|众所周知|毋庸置疑|综上所述|总而言之|值得一提的是|让我们一起|In today.s fast-paced|In conclusion/i.test(
        text,
      )
    )
      reason = 'filler';
    else if (/颠覆认知|重新定义|降维打击|底层逻辑|赋能|game.changer|revolutioni[sz]e/i.test(text))
      reason = 'abstract';
    else if (/百分之百|一定能|绝对不会|所有人都|100%|guaranteed/i.test(text)) reason = 'claim';
    else if (text.length > 85 && /[，,].*[，,].*[，,]/.test(text)) reason = 'long';
    if (reason) issues.push({ text, reason });
    seen.add(text);
  }
  return {
    issues,
    count: sentences.length,
    average: Math.round(sentences.reduce((s, v) => s + v.trim().length, 0) / (sentences.length || 1)),
  };
}

export function publicationTotals(notes) {
  const rows = notes
    .filter((n) => Number.isFinite(n.metrics?.views))
    .sort((a, b) => b.metrics.views - a.metrics.views);
  const sum = (key) => rows.reduce((s, n) => s + (n.metrics[key] ?? 0), 0);
  return { rows, views: sum('views'), likes: sum('likes'), saves: sum('saves'), shares: sum('shares') };
}

// Each contour follows the same ridge with small irregularities, like an engraved print.
export function inkLandscape(h, cls) {
  const path = (d, props) => h('path', { d, fill: 'none', stroke: 'currentColor', ...props });
  const range = (left, width, height, base, seed, opacity) => {
    const contours = [];
    for (let row = 0; row < 26; row++) {
      const points = [];
      for (let n = 0; n <= 152; n++) {
        const x = n / 152,
          phase = x * 13 + seed + row * 0.021;
        const y =
          Math.sin(Math.PI * x) ** 1.4 *
          (0.68 +
            0.22 * Math.sin(phase) +
            0.08 * Math.cos(phase * 2.4) +
            0.038 * Math.cos(phase * 7) +
            0.015 * Math.sin(phase * 22 + row * 0.3));
        points.push((left + x * width).toFixed(1) + ',' + (base - height * y * (1 - row / 26)).toFixed(1));
      }
      contours.push(path('M' + points.join(' '), { key: row, strokeWidth: 0.72, opacity: 0.9 - row * 0.022 }));
    }
    return h('g', { opacity }, ...contours);
  };
  return h(
    'svg',
    { viewBox: '0 0 360 132', className: cls, 'aria-hidden': true },
    h('circle', { cx: 226, cy: 43, r: 26, fill: 'var(--qa-red)' }),
    range(62, 258, 69, 93, 2, 0.31),
    range(118, 268, 87, 104, 7, 0.62),
    range(-8, 232, 44, 112, 1, 0.69),
    path('M88 47q5 -1 8 3q2 -6 10 -7 M114 36q4 0 6 2q2 -4 6 -5 M74 38q3 0 5 2q2 -3 5 -4', { strokeWidth: 1.3 }),
    path('M112 117h64m9 0h34m-81 5h59m34 -13h83m-70 5h35m-63 6h27', { opacity: 0.36 }),
    path('M217 104q10 3 22 -1l-4 4h-14Z M228 102v-13l-7 12Z', { fill: 'currentColor', strokeWidth: 0.4 }),
  );
}
