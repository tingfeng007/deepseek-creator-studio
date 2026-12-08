import { createHash } from 'node:crypto';
import { z } from 'zod';

const line = max => z.string().trim().min(1).max(max);
const subjects = z.array(line(60)).max(5);
const evidence = line(220).min(5);
export const plantedThreadSchema = z.object({ action: z.literal('plant'), title: line(180), subjects, evidence }).strict();
export const continuityFactKinds = ['event', 'state', 'relationship', 'knowledge', 'world', 'object'];
export const continuitySchema = z.object({
  facts: z.array(z.object({
    kind: z.enum(continuityFactKinds),
    subjects, field: line(80), statement: line(320), storyTime: z.string().trim().max(90), evidence,
    timeline: z.enum(['current', 'earlier', 'hypothetical']).optional(),
  }).strict()).max(12),
  threads: z.array(z.discriminatedUnion('action', [
    plantedThreadSchema,
    z.object({ action: z.literal('resolve'), threadId: z.string().regex(/^[a-f0-9]{24}$/), evidence }).strict(),
  ])).max(8),
}).strict();

function normalized(value) {
  return String(value || '').normalize('NFKC').toLowerCase().trim();
}

function threadId(chapterId, title) {
  return createHash('sha256').update(chapterId + '\n' + normalized(title)).digest('hex').slice(0, 24);
}

export function verifiedContinuity(candidate, body, activeThreadIds) {
  if (!candidate) return undefined;
  const seen = new Set();
  const facts = candidate.facts.filter(fact => body.includes(fact.evidence));
  const threads = candidate.threads.filter(thread => {
    const id = thread.action === 'resolve' ? thread.threadId : normalized(thread.title);
    if (seen.has(id) || !body.includes(thread.evidence)) return false;
    if (thread.action === 'resolve' && !activeThreadIds.has(id)) return false;
    seen.add(id);
    return true;
  });
  return { facts, threads };
}

export function retainedContinuity(previous, current, body, activeThreadIds, { preferSurviving = false } = {}) {
  const surviving = verifiedContinuity(previous, body, activeThreadIds);
  if (!surviving) return current;
  const factKey = fact => [fact.kind, ...fact.subjects.map(normalized).sort(), normalized(fact.field), fact.timeline ?? '', fact.storyTime].join('\n');
  const threadKey = thread => thread.action === 'resolve' ? thread.threadId : normalized(thread.title);
  const facts = new Map(surviving.facts.map(fact => [factKey(fact), fact]));
  for (const fact of current.facts) facts.set(factKey(fact), fact);
  const threads = new Map(surviving.threads.map(thread => [threadKey(thread), thread]));
  for (const thread of current.threads) threads.set(threadKey(thread), thread);
  if (preferSurviving) return { facts: [...facts.values()].slice(0, 12), threads: [...threads.values()].slice(0, 8) };
  const prioritized = [...threads.values()].sort((a, b) => Number(b.action === 'resolve') - Number(a.action === 'resolve'));
  return { facts: [...facts.values()].slice(-12), threads: prioritized.slice(0, 8) };
}

export function lostPayoffs(previous, current) {
  const retained = new Set(current?.threads.filter(thread => thread.action === 'resolve').map(thread => thread.threadId));
  return previous?.threads.some(thread => thread.action === 'resolve' && !retained.has(thread.threadId)) ?? false;
}

export function splitEditedContinuity(continuity, pending, oldBody, newBody) {
  if (!continuity) return { pending };
  const paragraphs = oldBody.split(/\r?\n[ \t]*\r?\n/);
  const currentParagraphs = new Set(newBody.split(/\r?\n[ \t]*\r?\n/));
  const stillSupported = ({ evidence }) => {
    const oldStart = oldBody.indexOf(evidence);
    const newStart = newBody.indexOf(evidence);
    const paragraph = paragraphs.find(part => part.includes(evidence));
    return oldStart !== -1 && oldBody.indexOf(evidence, oldStart + 1) === -1 &&
      newStart !== -1 && newBody.indexOf(evidence, newStart + 1) === -1 && currentParagraphs.has(paragraph);
  };
  return {
    continuity: {
      facts: continuity.facts.filter(stillSupported),
      threads: continuity.threads.filter(stillSupported),
    },
    pending: {
      facts: [...pending?.facts ?? [], ...continuity.facts.filter(item => !stillSupported(item))],
      threads: [...pending?.threads ?? [], ...continuity.threads.filter(item => !stillSupported(item))],
    },
  };
}

export function retiredThreadPlants(previous, current) {
  const planted = new Set(current?.threads.filter(item => item.action === 'plant').map(item => normalized(item.title)));
  const retired = new Map();
  for (const item of [...previous?.retiredThreads ?? [], ...previous?.pending?.threads ?? [], ...previous?.continuity?.threads ?? []]) {
    const title = normalized(item.title);
    if (item.action === 'plant' && !planted.has(title)) retired.set(title, item);
  }
  return [...retired.values()].slice(-32);
}

export function continuityLedger(entries) {
  const facts = [];
  const latest = new Map();
  const threads = new Map();
  const review = [];
  const missingSeeds = new Map();
  for (const { id, title, volumeId, number, hasBody, continuity, pending, retiredThreads } of entries) {
    const source = { chapterId: id, chapter: title, volumeId, number };
    for (const fact of pending?.facts ?? []) {
      if (fact.timeline !== 'hypothetical') review.push({ ...fact, source, reason: 'changed' });
    }
    for (const plant of retiredThreads ?? []) {
      missingSeeds.set(threadId(id, plant.title), { title: plant.title, source, evidence: plant.evidence });
    }
    for (const thread of pending?.threads ?? []) {
      if (thread.action === 'plant') {
        const entry = { ...thread, source, reason: 'changed' };
        missingSeeds.set(threadId(id, thread.title), hasBody === false ? { ...entry, reason: undefined } : entry);
        review.push(entry);
      } else {
        const seed = threads.get(thread.threadId) ?? missingSeeds.get(thread.threadId);
        review.push({
          ...thread, title: seed?.title, subjects: [], source, related: seed?.source, relatedEvidence: seed?.evidence, reason: 'changed',
        });
      }
    }
    for (const fact of continuity?.facts ?? []) {
      if (fact.timeline === 'hypothetical') continue;
      const item = { ...fact, source };
      facts.push(item);
      if (fact.kind !== 'event' && fact.timeline !== 'earlier') {
        const key = [fact.kind, ...fact.subjects.map(normalized).sort(), normalized(fact.field)].join('\n');
        latest.set(key, item);
      }
    }
    for (const thread of continuity?.threads ?? []) {
      if (thread.action === 'plant') {
        const id = threadId(source.chapterId, thread.title);
        threads.set(id, { id, title: thread.title, subjects: thread.subjects, evidence: thread.evidence, source });
      } else {
        const planted = threads.get(thread.threadId);
        if (planted) {
          if (!planted.resolution) planted.resolution = { evidence: thread.evidence, source };
        } else {
          const seed = missingSeeds.get(thread.threadId);
          review.push({
            ...thread, title: seed?.title, subjects: [], source, related: seed?.source, relatedEvidence: seed?.evidence,
            reason: seed?.reason === 'changed' ? 'seed-pending' : 'seed-missing',
          });
        }
      }
    }
  }
  return { facts, latest: [...latest.values()], threads: [...threads.values()], review };
}

function terms(value) {
  const text = normalized(value);
  const tokens = new Set(text.match(/[a-z0-9]{3,}/g) || []);
  for (const chunk of text.match(/[\p{Script=Han}]{2,}/gu) || []) {
    const chars = [...chunk];
    for (let i = 1; i < chars.length; i++) tokens.add(chars[i - 1] + chars[i]);
  }
  return tokens;
}

function relevance(value, query, tokens) {
  const text = normalized(value);
  let score = 0;
  for (const token of terms(text)) if (tokens.has(token)) score++;
  if (text.length >= 2 && query.includes(text)) score += 12;
  return score;
}

function takeRanked(items, query, limit, field) {
  const text = normalized(query);
  const tokens = terms(text);
  return items.map(item => ({ item, score: relevance(field(item), text, tokens) +
    item.subjects.reduce((score, subject) => score + 4 * relevance(subject, text, tokens), 0) }))
    .sort((a, b) => b.score - a.score || b.item.source.number - a.item.source.number)
    .slice(0, limit).map(({ item }) => item);
}

function selectWithAnchors(items, query, limit, field, anchors) {
  const selected = new Set([...anchors, ...takeRanked(items, query, limit, field)]);
  return [...selected].slice(0, limit);
}

export function continuityForChapter(ledger, query) {
  const latest = new Set(ledger.latest);
  const factual = ledger.facts.filter(item => item.kind === 'event' || item.timeline === 'earlier' || latest.has(item));
  const open = ledger.threads.filter(item => !item.resolution);
  const closed = ledger.threads.filter(item => item.resolution);
  return {
    facts: selectWithAnchors(factual, query, 24, item => [item.field, item.statement, item.storyTime].join(' '), factual.slice(-5)),
    openThreads: selectWithAnchors(open, query, 16, item => item.title, open.slice(0, 3)),
    resolvedThreads: takeRanked(closed, query, 6, item => item.title),
    openThreadCount: open.length,
  };
}

export function searchContinuity(ledger, kind, query, offset, limit) {
  const all = kind === 'review' ? ledger.review
    : kind === 'facts' ? ledger.facts
      : continuityFactKinds.includes(kind) ? ledger.facts.filter(item => item.kind === kind)
        : ledger.threads.filter(item => kind !== 'open' || !item.resolution);
  const needle = normalized(query);
  const filtered = all.filter(item => !needle || normalized([
    item.title ?? item.statement, item.field, item.storyTime, item.source.chapter, ...item.subjects, item.evidence, item.related?.chapter, item.relatedEvidence,
  ].filter(Boolean).join(' ')).includes(needle));
  return { total: filtered.length, items: filtered.slice().reverse().slice(offset, offset + limit) };
}
