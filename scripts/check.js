import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const transactionOwner = 'src/db/transaction.js';
function files(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith('.js') ? [join(dir, entry.name)] : []); }
for (const path of [...files('src'), ...files('public'), ...files('scripts'), ...files('tests'), ...files('deploy'), 'playwright.config.js']) {
  const result = spawnSync(process.execPath, ['--check', path], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status || 1);
}
const directTransactions = files('src')
  .filter(path => path !== transactionOwner && /\bBEGIN IMMEDIATE\b|\bROLLBACK\b|\bCOMMIT\b/.test(readFileSync(path, 'utf8')));
if (directTransactions.length) {
  console.error(`Direct transaction SQL is only allowed in ${transactionOwner}; use withTransaction(db, fn):\n${directTransactions.map(path => `  ${path}`).join('\n')}`);
  process.exit(1);
}
const publicContent = files('public').filter(path => /\.(?:html|js|css)$/.test(path));
const hardcodedCopy = publicContent.filter(path => /[\u4e00-\u9fff]/.test(readFileSync(path, 'utf8')));
if (hardcodedCopy.length) {
  console.error(`Hardcoded Chinese copy is not allowed in public pages/scripts/styles; move it into event config copy:\n${hardcodedCopy.map(path => `  ${path}`).join('\n')}`);
  process.exit(1);
}
const hardcodedCssColors = readFileSync('public/styles.css', 'utf8').match(/#[0-9a-f]{3,8}\b/gi);
if (hardcodedCssColors?.length) {
  console.error(`Hardcoded colors are not allowed in public/styles.css; use theme CSS variables: ${[...new Set(hardcodedCssColors)].join(', ')}`);
  process.exit(1);
}
console.log('JavaScript syntax checks passed.');
