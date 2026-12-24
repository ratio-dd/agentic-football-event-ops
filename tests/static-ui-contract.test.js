import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
test('V10 minimal pages add team management and competition without reintroducing display', () => {
  const participant = readFileSync('public/index.html', 'utf8'), staff = readFileSync('public/admin.html', 'utf8');
  for (const html of [participant, staff]) assert.doesNotMatch(html, /\/display|报名比赛/);
  assert.doesNotMatch(participant, /name="password"|name="nickname"/);
  assert.match(participant, /team-panel/); assert.match(participant, /team-members/); assert.match(participant, /schedule-panel/);
  assert.match(staff, /type="file"/); assert.match(staff, /type="search"/); assert.match(staff, /team-panel/); assert.match(staff, /team-list/); assert.match(staff, /competition-panel/);
  assert.equal(existsSync('src/domain/team.js'), true); assert.equal(existsSync('src/domain/competition.js'), true);
  for (const file of ['src/routes/display.js', 'public/display.html']) assert.equal(existsSync(file), false);
  const shared = readFileSync('public/shared.js', 'utf8'); assert.match(shared, /Event Code/); assert.match(shared, /Team Code/);
});
