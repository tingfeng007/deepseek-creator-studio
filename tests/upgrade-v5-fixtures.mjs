import { readFile, writeFile } from 'node:fs/promises';
for (const file of ['tests/backend-v2.test.mjs','tests/backend-connections-v4.test.mjs','tests/backend-writing-v3.test.mjs','tests/backend-agent-runtime.mjs','tests/platform-runtime-v2.mjs']) {
 let text = await readFile(file, 'utf8');
 text = text.replaceAll('domainSpec.version, 4', 'domainSpec.version, 5').replaceAll('domainSpec.compatibleVersions, [1, 2, 3]', 'domainSpec.compatibleVersions, [1, 2, 3, 4]').replaceAll('dist/v321/', 'dist/v330/');
 await writeFile(file, text);
}
