import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const transactionOwner = 'src/db/transaction.js';
const brandLiteral = /(['"])(?:Workshop|Player Portal|Team Code|Event Code)\1/;

function walk(root, dir, predicate) {
  const absolute = join(root, dir);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(root, path, predicate) : predicate(path) ? [path] : [];
  });
}

export function staticViolations(root = process.cwd()) {
  const violations = [];
  for (const path of walk(root, 'src', path => path.endsWith('.js'))) {
    if (path !== transactionOwner && /\bBEGIN IMMEDIATE\b|\bROLLBACK\b|\bCOMMIT\b/.test(readFileSync(join(root, path), 'utf8'))) {
      violations.push(`Direct transaction SQL is only allowed in ${transactionOwner}; use withTransaction(db, fn): ${path}`);
    }
  }
  const publicFiles = walk(root, 'public', path => /\.(?:html|js|css)$/.test(path));
  for (const path of publicFiles) {
    const text = readFileSync(join(root, path), 'utf8');
    if (/[\u4e00-\u9fff]/.test(text)) violations.push(`Hardcoded Chinese copy is not allowed in public pages/scripts/styles; move it into event config copy: ${path}`);
    const colors = text.match(/#[0-9a-f]{3,8}\b/gi);
    if (colors) violations.push(`Hardcoded colors are not allowed in public files; use theme CSS variables (${[...new Set(colors)].join(', ')}): ${path}`);
    if ((path.endsWith('.js') || path.endsWith('.html')) && brandLiteral.test(text)) {
      violations.push(`Hardcoded brand label literal is not allowed in public pages/scripts; use labels/copy config: ${path}`);
    }
  }
  return violations;
}

export function syntaxViolations(root = process.cwd()) {
  const failures = [];
  const jsFiles = [
    ...walk(root, 'src', path => path.endsWith('.js')),
    ...walk(root, 'public', path => path.endsWith('.js')),
    ...walk(root, 'scripts', path => path.endsWith('.js')),
    ...walk(root, 'tests', path => path.endsWith('.js')),
    ...walk(root, 'deploy', path => path.endsWith('.js')),
    ...(existsSync(join(root, 'playwright.config.js')) ? ['playwright.config.js'] : []),
  ];
  for (const path of jsFiles) {
    const result = spawnSync(process.execPath, ['--check', join(root, path)], { stdio: 'inherit' });
    if (result.status !== 0) failures.push(`Syntax check failed: ${path}`);
  }
  return failures;
}

export function runCheck(root = process.cwd()) {
  return [...syntaxViolations(root), ...staticViolations(root)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const failures = runCheck(process.cwd());
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exit(1);
  }
  console.log('JavaScript syntax checks passed.');
}
