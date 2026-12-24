import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
test('V10 minimal pages add team management without reintroducing competition or display', () => {
  const participant = readFileSync('public/index.html', 'utf8'), staff = readFileSync('public/admin.html', 'utf8');
  for (const html of [participant, staff]) assert.doesNotMatch(html, /\/display|competition|报名比赛/);
  assert.doesNotMatch(participant, /name="password"|name="nickname"/);
  assert.match(participant, /team-panel/); assert.match(participant, /team-members/);
  assert.match(staff, /type="file"/); assert.match(staff, /type="search"/); assert.match(staff, /team-panel/); assert.match(staff, /team-list/);
  assert.equal(existsSync('src/domain/team.js'), true);
  for (const file of ['src/domain/competition.js', 'src/routes/display.js', 'public/display.html']) assert.equal(existsSync(file), false);
  const shared = readFileSync('public/shared.js', 'utf8'); assert.match(shared, /Event Code/); assert.match(shared, /Team Code/);
});
