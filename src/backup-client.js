const filingPrefix = 'cs-ddb4-organizer-v1:',
  planningPrefix = 'cs-ddb4-plan-v1:';
function readFiling(name, store) {
  const value = JSON.parse(store.getItem(filingPrefix + name) ?? '{}');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid local data');
  return value;
}
export async function appendExtras(data, notes, scope, request, store = localStorage) {
  const extras = (data.extras = { version: 1, manuscripts: [], plans: [], filing: [], memories: [] });
  if (scope.filing) {
    const index = readFiling('index', store);
    notes.forEach(({ id }, post) => {
      const item = index[id];
      if (item?.folder || item?.tags?.length || item?.star)
        extras.filing.push({ post, folder: item.folder || '', tags: item.tags || [], star: !!item.star });
    });
  }
  if (scope.memories) {
    const all = readFiling('memory', store);
    for (const platform of ['wechat', 'xiaohongshu'])
      for (const ref of ['', ...data.accounts.map((a) => a.ref)]) {
        const record = all[platform + ':' + (ref || '_')];
        if (record) extras.memories.push({ platform, ref, text: record.text, enabled: record.enabled });
      }
  }
  if (scope.manuscripts) {
    for (const { id } of await request({ action: 'books.list' })) {
      const { updatedAt, count, ...book } = await request({ action: 'books.open', id });
      extras.manuscripts.push(book);
    }
  }
  if (scope.plans) {
    const refs = new Set(extras.manuscripts.map((b) => b.id));
    for (const name of Object.keys(store)) {
      if (!name.startsWith(planningPrefix)) continue;
      const suffix = name.slice(planningPrefix.length);
      const ref = suffix.startsWith('book-') ? suffix.slice(5) : '';
      if (!suffix.startsWith('new-') && !refs.has(ref)) continue;
      const { key, ...draft } = JSON.parse(store.getItem(name));
      extras.plans.push({ ref, draft });
    }
  }
  await validateExtras(data, request);
}
export async function validateExtras(data, request) {
  const x = data.extras;
  if (x === undefined) return;
  const check = (ok) => {
    if (!ok) throw Error('Invalid workspace extension');
  };
  check(x?.version === 1 && [x.manuscripts, x.plans, x.filing, x.memories].every(Array.isArray));
  const books = new Set(),
    linked = new Set();
  for (const book of x.manuscripts) {
    check(book?.id && !books.has(book.id));
    books.add(book.id);
    await request({ action: 'books.validate', book });
  }
  for (const { ref, draft } of x.plans) {
    check(draft && (ref === '' || (books.has(ref) && !linked.has(ref))));
    linked.add(ref);
    await request({ action: 'books.validate', draft });
  }
  const refs = new Set(data.accounts.map((a) => a.ref));
  for (const { platform, ref, text, enabled } of x.memories)
    check(
      ['wechat', 'xiaohongshu'].includes(platform) &&
        (ref === '' || (typeof ref === 'string' && refs.has(ref))) &&
        typeof text === 'string' &&
        typeof enabled === 'boolean',
    );
  for (const { post, folder, tags, star } of x.filing)
    check(
      Number.isInteger(post) &&
        post >= 0 &&
        post < data.notes.length &&
        typeof folder === 'string' &&
        Array.isArray(tags) &&
        tags.every((t) => typeof t === 'string') &&
        typeof star === 'boolean',
    );
}
export async function restoreExtras(x, accounts, posts, result, request, store = localStorage) {
  const ids = new Map();
  Object.assign(result, { manuscripts: 0, plans: 0, filing: 0, memories: 0, kept: 0 });
  for (const book of x.manuscripts) {
    try {
      const id = crypto.randomUUID();
      await request({ action: 'books.save', book: { ...book, id, revision: 0 } });
      ids.set(book.id, id);
      result.manuscripts++;
    } catch {
      result.failures.push(book.title || 'Book');
    }
  }
  for (const { ref, draft } of x.plans) {
    try {
      if (ref && !ids.has(ref)) throw Error();
      const key = ref ? 'book-' + ids.get(ref) : 'new-' + crypto.randomUUID();
      store.setItem(planningPrefix + key, JSON.stringify({ ...draft, key }));
      result.plans++;
    } catch {
      result.failures.push('Plan · ' + draft.idea.slice(0, 40));
    }
  }
  for (const [name, field] of [
    ['index', 'filing'],
    ['memory', 'memories'],
  ]) {
    if (!x[field].length) continue;
    try {
      const all = readFiling(name, store);
      let count = 0;
      for (const { post, star, tags, folder, platform, ref, enabled, text } of x[field]) {
        const id =
          name === 'index'
            ? posts.get(post)
            : ref && !accounts.has(ref)
              ? null
              : platform + ':' + (accounts.get(ref) || '_');
        if (!id) {
          result.failures.push(field);
          continue;
        }
        if (Object.hasOwn(all, id)) {
          result.kept++;
          continue;
        }
        all[id] = name === 'index' ? { star, tags, folder } : { text, enabled };
        count++;
      }
      if (count) store.setItem(filingPrefix + name, JSON.stringify(all));
      result[field] = count;
    } catch {
      result.failures.push(field + ' × ' + x[field].length);
    }
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('cs-ddb4-restored'));
}

// Only load full snapshot payloads on demand. Prune in the same transaction as insertion.
export function localSnapshots(action = 'list', value) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('cs-ddb4-snapshots', 1);
    open.onupgradeneeded = () => {
      open.result.createObjectStore('history', { autoIncrement: true });
      open.result.createObjectStore('payloads');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(
        ['history', 'payloads'],
        action === 'list' || action === 'read' ? 'readonly' : 'readwrite',
      );
      const table = tx.objectStore('history');
      let result;
      const payloads = tx.objectStore('payloads');
      if (action === 'read')
        payloads.get(value).onsuccess = (e) => {
          result = e.target.result;
        };
      else {
        if (action === 'save')
          table.add({ time: Date.now(), summary: value.summary }).onsuccess = (e) =>
            payloads.put(value.data, e.target.result);
        const remove = (id) => {
          table.delete(id);
          payloads.delete(id);
        };
        if (action === 'remove') remove(value);
        table.getAllKeys().onsuccess = (e) => {
          const keys = e.target.result.reverse();
          if (action === 'save') for (const id of keys.slice(5)) remove(id);
          result = keys.slice(0, 5).map((id) => {
            const row = { id };
            table.get(id).onsuccess = (event) => {
              const { time, summary } = event.target.result;
              Object.assign(row, { time, summary });
            };
            return row;
          });
        };
      }
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
