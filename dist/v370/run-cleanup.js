export function hasUnadoptedRunOutput(run) {
  if (!run || typeof run !== 'object') return false;
  return !!(!run.adopted && (run.result || run.writing?.bodyDraft || run.writing?.bodySegment1));
}

export function canCleanRun(run) {
  if (!run || typeof run !== 'object') return false;
  return !['queued', 'running', 'awaiting-confirm'].includes(run.status) && !protectRunOutput(run);
}

export function protectRunOutput(run) {
  if (!run || typeof run !== 'object') return false;
  if (run.adopted) return false;
  if (typeof run.hasUnadoptedOutput === 'boolean') return run.hasUnadoptedOutput;
  // Older hosts omit the output from summaries and may retain images from a failed run.
  return hasUnadoptedRunOutput(run) || run.status === 'completed'
    || (['images', 'compose'].includes(run.stage) && !Object.hasOwn(run, 'result'));
}
