import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const runtime = process.env.DSH_TEST_RUNTIME;
assert.ok(runtime, 'Set DSH_TEST_RUNTIME; run with DSH Electron ELECTRON_RUN_AS_NODE=1');
const { estimateToolsTokens } = await import(pathToFileURL(path.join(runtime, 'node_modules/@deepseek-ai/dsh-token-meter/lib/types/estimate.js')).href);
const legacyDescription = 'Collect and edit local Xiaohongshu topic ideas, titles, copy and workflow status. List returns summaries; read retrieves one full note. Writes save locally; published is a manual status only.';
const beforeDescription = 'Manage local Xiaohongshu notes, accounts, versions and durable AI tasks in 自媒体创作台. state/list return summaries; read/run.read retrieve one item or candidate. run.start uses the DSH text model and run.adopt applies candidates with revision checks. Images only prepares a saved confirmation for the user in the UI; tools cannot confirm paid requests or save API keys. published records manual status only; no external publishing.';
const afterDescription = 'Manage local Xiaohongshu notes, accounts, versions and durable AI tasks in 自媒体创作台. state/list return summaries; read/run.read retrieve one item or candidate. writing.guide explains built-in methods and checks. run.start uses bounded DSH text stages and run.adopt applies eligible candidates as drafts with revision checks. Images only prepares a saved confirmation for the user in the UI; tools cannot confirm paid requests or save API keys. published records manual status only; no external publishing.';
const rows = [];
for (const [version, description] of [['before', beforeDescription], ['after', afterDescription]]) {
  const schemas = JSON.parse(await readFile(new URL(`./artifacts/tool-schema-${version}.json`, import.meta.url), 'utf8'));
  const tools = [
    { name: 'creator_studio_ddb4f4db', description: legacyDescription, parameters: schemas.legacyToolParameters },
    { name: 'creator_studio_ai_ddb4f4db', description, parameters: schemas.toolParameters },
  ];
  rows.push({ version, schemaCharacters: JSON.stringify(tools).length, firstTurnToolPortionEstimatedTokens: estimateToolsTokens({ tools }) });
  await writeFile(new URL(`./artifacts/tool-definitions-${version}.json`, import.meta.url), JSON.stringify(tools, null, 2));
}
const result = { estimator: '@deepseek-ai/dsh-token-meter/estimate estimateToolsTokens', scope: 'First-turn schema portion for the same two studio tools; no writing guide loaded in the initial prompt.', limitations: 'DSH fixed-density heuristic, not provider tokenization, complete prompt tokens or billing. schemaCharacters are reported separately and are not tokens.', rows, estimatedTokenDelta: rows[1].firstTurnToolPortionEstimatedTokens - rows[0].firstTurnToolPortionEstimatedTokens };
await writeFile(new URL('./artifacts/tool-schema-measurement.json', import.meta.url), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
