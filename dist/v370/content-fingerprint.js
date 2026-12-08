// Stable in the Host and browser. These fingerprints identify saved content versions.
export function contentFingerprint(payload, version) {
  let first = 0x811c9dc5;
  let second = 0x9e3779b1;
  for (let index = 0; index < payload.length; index++) {
    const unit = payload.charCodeAt(index);
    first = Math.imul(first ^ unit, 0x01000193) >>> 0;
    second = Math.imul(second ^ (unit + (index & 255)), 0x85ebca6b) >>> 0;
  }
  return `${version}-${first.toString(36)}-${second.toString(36)}`;
}

export function reviewContentHash(note) {
  if (!note || typeof note !== 'object') return contentFingerprint('{}', 'review1');
  return contentFingerprint(JSON.stringify({
    title: note.title || '',
    titles: note.titles || [],
    digest: note.digest || '',
    body: note.body || '',
    topics: note.topics || [],
    pages: (Array.isArray(note.pages) ? note.pages : []).map(page => {
      const base = [page?.id || '', page?.heading || '', page?.copy || ''];
      if (page?.narration || page?.svgArt) base.push(page.narration || '', page.svgArt || '');
      return base;
    }),
  }), 'review1');
}

export function noteReviewState(note) {
  if (!note?.review) return 'missing';
  if (!note.review.contentHash) return 'historical';
  return note.review.contentHash === reviewContentHash(note) ? 'current' : 'stale';
}
