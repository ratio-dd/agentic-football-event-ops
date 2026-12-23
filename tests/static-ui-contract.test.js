import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
test('V10 two minimal pages expose no legacy workflow and keep distinct code labels', () => {
  const participant = readFileSync('public/index.html', 'utf8'), staff = readFileSync('public/admin.html', 'utf8');
  for (const html of [participant, staff]) assert.doesNotMatch(html, /\/display|competition|merge-form|assign-form|报名比赛/);
  assert.doesNotMatch(participant, /name="password"|name="nickname"/);
  assert.match(staff, /type="file"/); assert.match(staff, /type="search"/);
  for (const file of ['src/domain/team.js', 'src/domain/competition.js', 'src/routes/display.js', 'public/display.html']) assert.equal(existsSync(file), false);
  const shared = readFileSync('public/shared.js', 'utf8'); assert.match(shared, /Event Code/); assert.match(shared, /Team Code/);
});
