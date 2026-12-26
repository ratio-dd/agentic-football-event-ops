import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { staticViolations } from '../../scripts/check.js';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'afc-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'src/domain'), { recursive: true });
  mkdirSync(join(root, 'src/db'), { recursive: true });
  mkdirSync(join(root, 'public'), { recursive: true });
  writeFileSync(join(root, 'src/db/transaction.js'), "export function withTransaction() { db.exec('BEGIN IMMEDIATE'); db.exec('COMMIT'); }\n");
  writeFileSync(join(root, 'public/styles.css'), '.x{color:var(--event-primary)}\n');
  writeFileSync(join(root, 'public/app.js'), "export const value = labels.workshop;\n");
  return root;
}

test('check script accepts a clean public tree and flags each forbidden pattern', t => {
  const root = fixture(t);
  assert.deepEqual(staticViolations(root), []);
  writeFileSync(join(root, 'src/domain/bad.js'), "db.exec('BEGIN IMMEDIATE');\n");
  writeFileSync(join(root, 'public/bad.js'), "export const text = '资源';\n");
  writeFileSync(join(root, 'public/bad.css'), '.x{color:#fff}\n');
  writeFileSync(join(root, 'public/bad.html'), '<p>Workshop</p><script>const x = "Team Code";</script>\n');
  const violations = staticViolations(root);
  assert.ok(violations.some(message => message.includes('Direct transaction SQL') && message.includes('src/domain/bad.js')));
  assert.ok(violations.some(message => message.includes('Hardcoded Chinese copy') && message.includes('public/bad.js')));
  assert.ok(violations.some(message => message.includes('Hardcoded colors') && message.includes('public/bad.css')));
  assert.ok(violations.some(message => message.includes('Hardcoded brand label') && message.includes('public/bad.html')));
});
