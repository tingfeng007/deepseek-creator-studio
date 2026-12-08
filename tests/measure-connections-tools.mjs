import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { toolParameters, legacyToolParameters } from '../src/store.js';
const file = new URL('./artifacts/connections-tool-schema-before.json', import.meta.url);
const source = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
const names = ['creator_studio_ddb4f4db', 'creator_studio_ai_ddb4f4db'];
const current = names.map((name, index) => ({ name, description: source.match(new RegExp("name: '" + name + "',[\\s\\S]*?description: '([^']*)'"))[1], parameters: index ? toolParameters : legacyToolParameters }));
if (process.argv.includes('--capture')) {
  await writeFile(file, JSON.stringify(current, null, 2));
  console.log('Captured current public schemas; no user configuration or credentials read.');
} else {
  const runtime = process.env.DSH_TEST_RUNTIME;
  if (!runtime) throw new Error('Use installed DSH Electron with DSH_TEST_RUNTIME.');
  const { estimateToolsTokens } = await import(pathToFileURL(path.join(runtime, 'node_modules/@deepseek-ai/dsh-token-meter/lib/types/estimate.js')).href);
  const before = JSON.parse(await readFile(file, 'utf8'));
  const rows = [['3.1.0', before], ['3.2.0', current]].map(([version, tools]) => ({ version, schemaCharacters: JSON.stringify(tools).length, estimatedFirstTurnToolTokens: estimateToolsTokens({ tools }) }));
  const report = { estimator: 'Official DSH estimateToolsTokens fixed-density heuristic', scope: 'Same two public tools; detailed catalog loaded only on request', rows, delta: rows[1].estimatedFirstTurnToolTokens - rows[0].estimatedFirstTurnToolTokens, limitations: 'Not provider tokenizer, whole prompt or billing.' };
  await writeFile(new URL('./artifacts/connections-tool-measurement.json', import.meta.url), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
