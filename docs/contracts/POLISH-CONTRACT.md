# Writing polish 3.1.0

Preserve the existing package/sidebar identity and all notes/accounts/image authority/model settings. Main owns writing-system.js and its quality tests, manifest/build/docs/integration/install. Backend owns ai.js/store.js and backend/runtime tests. UI owns client.js/model.js/locales.js/style.css and UI state tests. Do not overwrite another owner's files or install independently.

## Diagnostics
Main will extend issue.severity from block|warn to block|warn|info. block prevents adoption; warn or editorial human/revise still means needs human review. info is context, not a failed rule and does not by itself force human-review. Source-occurrence-only becomes info and its message says quotations occur in input but external facts were not verified. Warnings must not claim definitive fact verification. Local counts exclude info. All six editorial dimensions/evidence validation remain required. Historical saved reports are displayed as historical, never silently re-scored.

Backend must accept severity info in writingIssueSchema and retain bounded report shapes. Because new records include a new severity and optional revision, bump domainSpec version to 3 with compatibleVersions [1,2]; old records stay valid and no notes are rewritten. Update relevant runtime fixture labels/coverage accordingly. Do not change public Tool definitions, Agent model policy, budgets, paid images or transport.

## Durable revision comparison
Add optional writing.revision:
{before:{title:string,titles:string[],body:string,topics:string[],pages:[{id,heading,copy}]}, beforeReport:writingReportSchema, applied:boolean, afterHash?:string}
Before content repair starts, snapshot the existing candidate's text fields and current report, set applied false, and await durable save via existing onProgress before the next model call. After a repair patch passes existing schema/coverage checks and is applied, set applied true and afterHash=contentHash(candidate), before persisting. Keep the exact initial snapshot through any format correction. If repair fails, preserve before+beforeReport with applied false; never present unchanged initial candidate as successful repaired output. Review-only has no repair snapshot.

Full run.read contains revision; run summaries must omit it and all bodies/reports as before. Source text inputs/settings are not included in revision. Existing writing versions without snapshots remain readable. Add titles to the independent-review candidate context so alternative titles are actually reviewable.

## UI
Show local diagnostics separately as blocking / review warning / context; info does not label candidate as needing review. Use report decision plus actionable severities, not nonempty issues array. Keep block guards and dirty/revision safety. Add a concise counts/explanation so user knows why adoption is blocked or draft-only.

Under existing revision section, offer collapsed comparison of changed title, alternative titles, body, topics and each stable page ID's heading/copy. Use plain text before/after with preserved newlines, host theme tokens and bilingual labels. Do not add a character-level diff dependency, mock DOM or previews. Compare only when writing.revision.applied is true and the candidate matches afterHash's intended snapshot; if failed, show explicitly not-applied and initial findings. If a historical repair has no snapshot, say comparison is unavailable instead of fabricating it from bodyDraft.

Prefer pure helpers in model.js for diagnostics grouping and changed-field extraction, tested without React/DOM. Display only changed fields and before/after diagnostic counts; keep long body comparison collapsed. Agent-generated editorial judgement remains separate and fallible. Do not label all issues resolved when info remains, or derive a quality /100 score.

## Release
Main will build 3.1.0 in fresh physical Host dir dist/v310; Loader patch must keep the canonical bare package name (subpath-only entries are ignored by Client discovery). Writing guide/report version 1.1.0. Main runs full tests/native fixtures and installs once stable. Avoid real-provider generation unless it resolves a concrete uncertainty; deterministic regressions and actual DSH fixture are sufficient for these known defects. Never adopt/restore user content during acceptance.
