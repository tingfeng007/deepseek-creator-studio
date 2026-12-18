// Immutable sections are replaced on every edit. Never cache by id alone.
const passageCache = new WeakMap();
function bookTerms(value) {
  const terms = new Set();
  for (const word of value.toLowerCase().match(/[\p{Script=Han}]+|[\p{L}\d]+/gu) || []) {
    if (/^\p{Script=Han}/u.test(word)) {
      for (let i = 1; i < word.length; i++) terms.add(word.slice(i - 1, i + 1));
    } else if (word.length > 1) terms.add(word);
  }
  return terms;
}
function bookPassages(section) {
  if (passageCache.has(section)) return passageCache.get(section);
  const passages = [];
  const body = section.body;
  for (let offset = 0; offset < body.length; offset += 560) {
    const text = body.slice(offset, offset + 640).trim();
    if (text) passages.push({ text, offset, terms: bookTerms(text) });
    if (offset + 640 >= body.length) break;
  }
  passageCache.set(section, passages);
  return passages;
}
export function recallBook(book, index, task, instruction, selection = '', pin = '') {
  if (book.memory?.enabled === false) return [];
  const current = book.sections[index];
  const all = ['review', 'ask', 'outline', 'check'].includes(task);
  const explicit = bookTerms(instruction.slice(0, 500));
  const hints = bookTerms(
    [current.title, current.memo, current.guide?.goal, selection.slice(0, 240) || current.body.slice(-400)].join(' '),
  );
  function rank(terms) {
    let score = 0;
    for (const token of explicit) if (terms.has(token)) score += 10;
    for (const token of hints) if (terms.has(token)) score++;
    return score;
  }
  const namedChapters = new Set(
    Array.from(instruction.matchAll(/(?:第\s*(\d+)\s*章|chapter\s+(\d+)\b)/gi), (match) =>
      Number(match[1] || match[2]),
    ),
  );
  const candidates = [];
  let last = -1;
  book.sections.forEach((s, i) => {
    if (i === index || (!all && i > index)) return;
    if (!s.body.trim() && !s.memo?.trim()) return;
    if (i < index) last = candidates.length;
    const meta = rank(bookTerms(s.title + ' ' + (s.memo || '')));
    let score = -1,
      best;
    for (const p of bookPassages(s)) {
      const value = rank(p.terms);
      if (value > score) {
        score = value;
        best = p;
      }
    }
    const named = namedChapters.has(i + 1);
    const priority = s.id === pin ? 4 : named ? 3 : 0;
    candidates.push({
      priority,
      score: Math.max(0, score) + meta * 2 + (s.memo?.trim() ? 2 : 0),
      chapter: i + 1,
      title: s.title,
      memo: s.memo?.trim() || '',
      excerpt: best?.text || '',
      offset: best?.offset || 0,
    });
  });
  if (last >= 0) {
    const prev = candidates[last];
    prev.priority = Math.max(2, prev.priority);
    const body = book.sections[prev.chapter - 1].body;
    if (body.length > 640 && !all && prev.priority === 2) {
      prev.offset = body.length - 640;
      prev.excerpt = body.slice(-640);
    }
  }
  return candidates
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        b.score - a.score ||
        Math.abs(a.chapter - index - 1) - Math.abs(b.chapter - index - 1),
    )
    .slice(0, 6)
    .map(({ priority, score, ...ref }) => ref);
}
