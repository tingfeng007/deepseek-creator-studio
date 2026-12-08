import { isEditorialDesign, selectRenderPages } from './visual.js';

const activeStatuses = new Set(['queued', 'running']);
const clone = value => structuredClone(value);
const errorInfo = error => ({ code: String(error?.code ?? 'task-failed').slice(0, 300), message: String(error?.message ?? error ?? 'Task failed').slice(0, 10000) });

/** Host-owned jobs continue without a panel and settle before the domain closes. */
export class StudioRunner {
  constructor(service, { ai, media } = {}) { this.service = service; this.ai = ai; this.media = media; this.jobs = new Map(); this.closed = false; }
  start(id) {
    if (this.closed || this.jobs.has(id)) return;
    const controller = new AbortController();
    const job = { controller, promise: undefined };
    this.jobs.set(id, job);
    job.promise = Promise.resolve().then(() => this.execute(id, controller.signal)).finally(() => this.jobs.delete(id));
    // execute contains task errors; preserve unexpected persistence failures for close/wait.
    job.promise.catch(() => {});
  }
  cancel(id) { this.jobs.get(id)?.controller.abort({ kind: 'user' }); }
  async wait(id) { await this.jobs.get(id)?.promise; }
  async mutate(id, fn) {
    return this.service.serial(async () => {
      const current = this.service.require('runs', id);
      return this.service.putRun(await fn(current));
    });
  }
  async progress(id, patch) {
    return this.mutate(id, current => {
      if (activeStatuses.has(current.status)) {
        const { status: _ignored, ...safePatch } = patch || {};
        return { ...current, ...safePatch };
      }
      if (current.status === 'cancelled' && patch && typeof patch === 'object' && 'writing' in patch && Object.keys(patch).every(k => k === 'writing')) {
        return { ...current, writing: patch.writing };
      }
      return current;
    });
  }
  async execute(id, signal) {
    let run;
    try {
      run = await this.mutate(id, current => activeStatuses.has(current.status) && !signal.aborted ? { ...current, status: 'running', progress: 1, message: 'Running' } : current);
      if (run.status !== 'running' || signal.aborted) return;
      if (['images', 'compose'].includes(run.stage)) await this.images(run, signal);
      else {
        if (!this.ai) throw Object.assign(new Error('DSH text model service is unavailable.'), { code: 'not-configured' });
        const candidate = await this.ai.generate({
          run: clone(run), signal,
          onSession: (sessionId, selection) => this.progress(id, { sessionId, ...(selection ? { modelSelection: { provider: selection.provider, model: selection.model } } : {}) }),
          // The producer awaits this durable boundary before any following model call.
          onProgress: patch => this.progress(id, clone(patch)),
        });
        const { validateCandidate } = await import('./ai.js');
        const result = validateCandidate(run.stage, candidate, run);
        signal.throwIfAborted();
        await this.mutate(id, current => activeStatuses.has(current.status) ? { ...current, status: 'completed', progress: 100, message: current.writing?.report?.decision && current.writing.report.decision !== 'pass' ? 'Draft needs human review. Inspect writing checks before adopting as a draft.' : 'Candidate complete. Review and adopt explicitly before preparing images.', result } : current);
      }
    } catch (error) {
      await this.mutate(id, current => {
        const ambiguous = error?.code === 'image-outcome-unknown';
        // A paid ambiguous outcome remains visible even if cancellation raced its response.
        if (ambiguous) return { ...current, status: 'unknown', error: errorInfo(error), message: 'The image provider outcome is unknown. Saved pages are retained. Do not resubmit blindly; check the provider before requesting this page again.' };
        if (!activeStatuses.has(current.status)) return current;
        if (signal.aborted) return { ...current, status: this.closed ? 'interrupted' : 'cancelled', message: this.closed ? 'Host task interrupted. Saved results are retained; no paid request will be replayed.' : 'Cancelled. Saved results are retained.' };
        return { ...current, status: 'failed', error: errorInfo(error), message: error?.code === 'image-download-failed' ? 'The provider generated an image but download failed. Do not pay again blindly; inspect the provider response. Saved pages are retained.' : errorInfo(error).message };
      });
    }
  }
  async images(run, signal) {
    if (!this.media) throw Object.assign(new Error('Image service is unavailable.'), { code: 'not-configured' });
    if (run.stage === 'images' && !run.confirmedAt) throw Object.assign(new Error('Images require explicit user confirmation.'), { code: 'user-action-required' });
    const note = clone(run.snapshot.note);
    const selected = selectRenderPages(note, run.stage, run.input);
    if (!selected.length) throw Object.assign(new Error('This note has no selected pages.'), { code: 'missing-pages' });
    const pages = [];
    for (let index = 0; index < selected.length; index++) {
      signal.throwIfAborted();
      const source = selected[index];
      let page = clone(source);
      if (run.stage === 'images') {
        delete page.rawAssetId; delete page.assetId;
        // Commit dispatch intent before paid I/O; restart never replays it.
        await this.progress(run.id, { currentPageId: page.id, message: `Generating page ${index + 1}/${selected.length}: ${page.heading}`, progress: Math.max(1, Math.floor(index / selected.length * 100)) });
        signal.throwIfAborted();
        const described = { pageId: page.id, ...this.media.describePage({ note: clone(note), page: clone(page), settings: clone(run.snapshot.settings.image) }) };
        const approved = run.input.snapshot?.requests.find(request => request.pageId === page.id);
        if (!approved || JSON.stringify(described) !== JSON.stringify(approved)) throw Object.assign(new Error('The image request changed after confirmation. Prepare and review a new task.'), { code: 'snapshot-mismatch' });
        const raw = await this.media.generatePage({ note: clone(note), page: clone(page), settings: clone(run.snapshot.settings.image), signal, requestId: `${run.id}:${page.id}` });
        if (!raw?.id || raw.kind !== 'raw') throw Object.assign(new Error('The image service did not return a saved raw asset.'), { code: 'invalid-media-result' });
        page.rawAssetId = raw.id;
        pages.push(page);
        // Save raw success before composition or a cancellation check.
        await this.progress(run.id, { result: { pages: clone(pages) }, progress: Math.floor((index + 0.5) / selected.length * 100), message: `Raw image saved for page ${index + 1}/${selected.length}; composing text.` });
        signal.throwIfAborted();
      } else {
        delete page.assetId;
        if (isEditorialDesign(note)) delete page.rawAssetId;
        pages.push(page);
      }
      await this.progress(run.id, { currentPageId: page.id, message: `Composing page ${index + 1}/${selected.length}: ${page.heading}` });
      signal.throwIfAborted();
      const composed = await this.media.composePage({ note: clone(note), page: clone(page), rawAssetId: page.rawAssetId, account: run.snapshot.account ? clone(run.snapshot.account) : undefined, signal });
      if (!composed?.id || composed.kind !== 'composed') throw Object.assign(new Error('The compositor did not return a saved composed asset.'), { code: 'invalid-media-result' });
      page.assetId = composed.id;
      pages[index] = page;
      await this.progress(run.id, { currentPageId: undefined, result: { pages: clone(pages) }, progress: Math.floor((index + 1) / selected.length * 100), message: `Saved page ${index + 1}/${selected.length}` });
      signal.throwIfAborted();
    }
    await this.mutate(run.id, current => activeStatuses.has(current.status) ? { ...current, status: 'completed', progress: 100, message: 'Images complete. Adopt the saved page candidate to update the note.', result: { pages } } : current);
  }
  async close() {
    this.closed = true;
    for (const job of this.jobs.values()) job.controller.abort({ kind: 'disposed' });
    const results = await Promise.allSettled([...this.jobs.values()].map(job => job.promise));
    const failed = results.find(result => result.status === 'rejected');
    if (failed) throw failed.reason;
  }
}
