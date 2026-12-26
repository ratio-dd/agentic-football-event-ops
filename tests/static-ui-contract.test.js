import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { defaultEventConfig } from '../src/config/event-config.js';

test('all HTML template placeholders resolve with the default config', () => {
  const config = defaultEventConfig();
  const data = { brand: config.brand, labels: config.labels, theme: config.theme, features: config.features, competition: config.competition, copy: config.copy };
  const resolve = path => path.split('.').reduce((value, part) => value && typeof value === 'object' ? value[part] : undefined, data);
  for (const file of ['public/index.html', 'public/admin.html', 'public/display.html', 'public/demo-destination.html']) {
    const html = readFileSync(file, 'utf8');
    const unresolved = [...html.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map(match => match[1]).filter(path => resolve(path) === undefined);
    assert.deepEqual(unresolved, [], `${file} has unresolved placeholders`);
  }
});

test('renderHtmlTemplate removes every known placeholder from all pages', async () => {
  const { renderHtmlTemplate } = await import('../src/server.js');
  const config = defaultEventConfig();
  for (const file of ['public/index.html', 'public/admin.html', 'public/display.html', 'public/demo-destination.html']) {
    const html = renderHtmlTemplate(readFileSync(file, 'utf8'), config);
    assert.equal(html.includes('{{'), false, `${file} still has a placeholder after render`);
  }
});
test('V10 pages add team management, competition and a read-only public display', () => {
  const participant = readFileSync('public/index.html', 'utf8'), staff = readFileSync('public/admin.html', 'utf8');
  const displayHtml = readFileSync('public/display.html', 'utf8'), displayJs = readFileSync('public/display.js', 'utf8');
  for (const html of [participant, staff, displayHtml]) assert.doesNotMatch(html, /报名比赛/);
  assert.doesNotMatch(participant, /name="password"|name="nickname"/);
  assert.match(participant, /team-panel/); assert.match(participant, /team-members/); assert.match(participant, /schedule-panel/);
  assert.match(staff, /type="file"/); assert.match(staff, /type="search"/); assert.match(staff, /team-panel/); assert.match(staff, /team-list/); assert.match(staff, /competition-panel/);
  assert.equal(existsSync('src/domain/team.js'), true); assert.equal(existsSync('src/domain/competition.js'), true);
  assert.equal(existsSync('src/routes/display.js'), true); assert.equal(existsSync('public/display.html'), true); assert.equal(existsSync('public/display.js'), true);
  assert.doesNotMatch(displayHtml, /staff|admin/i); assert.doesNotMatch(displayJs, /\/api\/admin|Staff|保存赛果|退出/);
  assert.match(displayJs, /\/api\/display/); assert.equal(existsSync('src/routes/display.js'), true);
  const shared = readFileSync('public/shared.js', 'utf8'); assert.match(shared, /labels\.workshop/); assert.match(shared, /labels\.teamCode/); assert.match(shared, /labels\.eventCode/);
  const styles = readFileSync('public/styles.css', 'utf8'); assert.doesNotMatch(styles, /#0f3d2e|#0b4534|#08291f|#c6f36b/i);
  assert.match(participant, /\{\{brand\.name\}\}/); assert.match(displayHtml, /\{\{theme\.primary\}\}/);
  for (const id of ['brand-name', 'brand-label', 'theme-settings', 'labels-json', 'copy-json', 'rule-min-teams', 'rule-max-teams', 'rule-win']) assert.match(staff, new RegExp(`id="${id}"`));
  assert.match(staff, /data-feature="teamGrouping"/); assert.match(staff, /data-feature="competition"/); assert.match(staff, /data-feature="display"/); assert.match(staff, /data-feature="tutorial"/);
});

test('public templates, scripts and styles contain no hardcoded Chinese copy or hex colors', () => {
  const files = readdirSync('public').filter(file => /\.(?:html|js|css)$/.test(file));
  const config = defaultEventConfig();
  for (const file of files) {
    const text = readFileSync(`public/${file}`, 'utf8');
    assert.doesNotMatch(text, /[\u4e00-\u9fff]/, `${file} has hardcoded Chinese copy`);
    for (const match of text.matchAll(/copyText\(['"]([A-Za-z0-9_]+)['"]/g)) assert.ok(Object.hasOwn(config.copy, match[1]), `${file} references missing copy key ${match[1]}`);
    for (const match of text.matchAll(/\{\{copy\.([A-Za-z0-9_]+)\}\}/g)) assert.ok(Object.hasOwn(config.copy, match[1]), `${file} references missing copy key ${match[1]}`);
    assert.doesNotMatch(text, /#[0-9a-f]{3,8}\b/i, `${file} has a hardcoded hex color`);
    if (file.endsWith('.js') || file.endsWith('.html')) assert.doesNotMatch(text, /(['"])(?:Workshop|Player Portal|Team Code|Event Code)\1/, `${file} has a hardcoded brand label`);
  }
});
