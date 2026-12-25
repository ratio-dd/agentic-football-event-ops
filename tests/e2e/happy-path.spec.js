import { test, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { openDatabase } from '../../src/db/sqlite.js';

const header = 'workshop_url,team_code';
function csv(base, count = 2, longCode = false) {
  return [header, ...Array.from({ length: count }, (_, i) => `${base}/2026-autumn-events/demo/workshop,${longCode ? 'TEAM-' + 'ABCDEFG123456789'.repeat(6) : `TEAM-0${i + 1}`}`)].join('\n');
}
test.beforeEach(() => {
  // Only the dedicated E2E database is reset. No application reset endpoint exists.
  const db = openDatabase('.local-data/minimal-e2e-v3.db');
  db.exec("BEGIN IMMEDIATE; DELETE FROM audit_log; DELETE FROM matches; DELETE FROM tournament_group_teams; DELETE FROM tournament_groups; DELETE FROM tournaments; DELETE FROM competition_teams; DELETE FROM competitions; DELETE FROM resources; DELETE FROM participants; DELETE FROM teams; DELETE FROM workshops WHERE position > 1; UPDATE workshops SET url = '', code = ''; UPDATE events SET game_portal_url = '', tutorial_url = '', config_json = '{}', name = 'Agentic Football', next_team_seq = 1; COMMIT"); db.close();
});
async function staffLogin(page) {
  await page.goto('/admin'); await page.getByLabel('密码', { exact: true }).fill('admin-password');
  await page.getByRole('button', { name: '进入后台', exact: true }).click();
  await expect(page.locator('#admin-workbench')).toBeVisible();
  await expect(page.locator('#list-message')).not.toHaveText('正在加载名单…');
}
async function configureEvent(page, base, embedded = false) {
  base += '/2026-autumn-events';
  if (!(await page.locator('#settings-panel').isVisible())) await page.locator('#toggle-settings').click();
  await page.getByLabel('Workshop URL', { exact: true }).fill(base + '/demo/workshop' + (embedded ? '?eventCode=EVENT-02' : ''));
  await page.getByLabel('Event Code（可选）', { exact: true }).fill(embedded ? '' : 'EVENT-01');
  await page.getByLabel('Player Portal URL', { exact: true }).fill(base + '/demo/player-portal');
  await page.getByLabel('补充教程 URL（可选）', { exact: true }).fill(base + '/demo/tutorial');
  await page.getByRole('button', { name: '保存配置', exact: true }).click();
  await expect(page.locator('#settings-message')).toContainText('已保存');
  await expect(page.locator('#refresh')).toBeEnabled();
  await page.locator('#toggle-settings').click();
}
async function importCsv(page, content) {
  if (!(await page.locator('#import-panel').isVisible())) await page.locator('#toggle-import').click();
  await page.locator('#resource-file').setInputFiles({ name: 'resources.csv', mimeType: 'text/csv', buffer: Buffer.from(content) });
  await page.locator('#import-submit').click(); await expect(page.locator('#import-message')).toContainText('导入成功');
}
async function participantLogin(page, email) {
  await page.goto('/'); await page.getByLabel('邮箱', { exact: true }).fill(email);
  await page.getByRole('button', { name: '发送验证码', exact: true }).click();
  await expect(page.locator('#demo-code')).not.toBeEmpty();
  await expect(page.locator('#verify-otp')).toBeEnabled();
  const code = await page.locator('#demo-code').textContent();
  await page.getByLabel('邮件验证码', { exact: true }).fill(code);
  await page.getByRole('button', { name: '登录并领取资源', exact: true }).click();
  await expect(page.locator('#participant-panel')).toBeVisible();
  return page.evaluate(async () => (await fetch(document.querySelector('meta[name=app-base-path]').content + '/api/me')).json());
}
async function setup(browser, baseURL, count = 2, longCode = false) {
  const adminContext = await browser.newContext({ baseURL }); const admin = await adminContext.newPage();
  await staffLogin(admin); await configureEvent(admin, baseURL); await importCsv(admin, csv(baseURL, count, longCode));
  const userContext = await browser.newContext({ baseURL, permissions: ['clipboard-read', 'clipboard-write'] });
  const user = await userContext.newPage();
  return { admin, adminContext, user, userContext, close: () => Promise.all([adminContext.close(), userContext.close()]) };
}
async function evidence(page, testInfo, name, role) {
  const requested = page.viewportSize();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const runtime = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, devicePixelRatio, href: location.href, scrollWidth: document.documentElement.scrollWidth }));
  expect(runtime.width).toBe(requested.width); expect(runtime.height).toBe(requested.height); expect(runtime.scrollWidth).toBeLessThanOrEqual(runtime.width);
  const metadata = testInfo.outputPath(`${name}.json`), screenshot = testInfo.outputPath(`${name}.png`);
  await writeFile(metadata, JSON.stringify({ requested, runtime, role, backend: 'Node + SQLite', otp: 'demo', evidence: 'browserE2E and visualEvidence; human acceptance pending' }, null, 2));
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach(name, { path: screenshot, contentType: 'image/png' });
}

test('V02/V03/V05/V07 full participant and staff flow, both Workshop forms and refill', async ({ browser, baseURL }, testInfo) => {
  const s = await setup(browser, baseURL); const extras = [];
  try {
    const a = await participantLogin(s.user, 'lin@example.test');
    await expect(s.user.locator('.demo-banner')).toContainText('未发送邮件');
    await expect(s.user.getByRole('button', { name: '复制 Event Code', exact: true })).toBeVisible();
    await s.user.getByRole('button', { name: '复制 Team Code', exact: true }).click();
    await expect(s.user.getByRole('button', { name: '复制 Team Code', exact: true })).toHaveText('已复制');
    expect(await s.user.evaluate(() => navigator.clipboard.readText())).toBe('TEAM-01');
    for (const [label, path] of [['进入 Workshop', '/2026-autumn-events/demo/workshop'], ['打开 Player Portal', '/2026-autumn-events/demo/player-portal'], ['查看补充教程', '/2026-autumn-events/demo/tutorial']]) {
      const popupPromise = s.user.waitForEvent('popup'); await s.user.getByRole('link', { name: new RegExp(label.replace('？', '\\？')) }).click();
      const popup = await popupPromise; await popup.waitForLoadState(); expect(new URL(popup.url()).pathname).toBe(path); await popup.close();
      await expect(s.user.locator('#participant-panel')).toBeVisible();
    }
    await s.user.reload(); await expect(s.user.locator('#resources')).toContainText('TEAM-01');
    expect((await s.user.evaluate(async () => (await fetch(document.querySelector('meta[name=app-base-path]').content + '/api/me')).json())).team.id).toBe(a.team.id);
    const workshop = await s.user.locator('#resources .resource-card').nth(0).boundingBox();
    const portal = await s.user.locator('#resources .resource-card').nth(1).boundingBox();
    expect(Math.abs(workshop.y - portal.y)).toBeLessThan(1);
    expect(portal.x).toBeGreaterThanOrEqual(workshop.x + workshop.width);
    const tutorial = await s.user.locator('.tutorial-card').boundingBox();
    expect(tutorial.x).toBeGreaterThanOrEqual(workshop.x + workshop.width); expect(portal.x).toBeGreaterThanOrEqual(tutorial.x + tutorial.width);
    await expect(s.admin.locator('#inventory')).toContainText('资源共 2 份');
    await evidence(s.user, testInfo, 'participant-desktop', 'participant lin');
    await s.admin.locator('#toggle-import').click(); await s.admin.locator('#refresh').click();
    await s.admin.locator('#email-search').fill('LIN@');
    await expect(s.admin.locator('.participant-row')).toHaveCount(1);
    const checkbox = s.admin.getByRole('checkbox', { name: '确认 lin@example.test 完成', exact: true });
    await checkbox.focus(); await checkbox.press('Space');
    await expect(checkbox).toBeChecked(); await expect(s.admin.locator('.row-message')).toHaveText('已保存'); await expect(checkbox).toBeFocused();
    await s.admin.locator('#refresh').click(); await expect(s.admin.locator('#email-search')).toHaveValue('LIN@'); await expect(checkbox).toBeChecked();
    await s.admin.getByRole('button', { name: '查看', exact: true }).click();
    await expect(s.admin.locator('.resource-detail')).toContainText('EVENT-01');
    await evidence(s.admin, testInfo, 'staff-desktop', 'staff');
    await checkbox.uncheck(); await expect(s.admin.locator('.row-message')).toHaveText('已保存');
    await s.admin.reload(); await expect(s.admin.getByRole('checkbox', { name: '确认 lin@example.test 完成', exact: true })).not.toBeChecked();
    await configureEvent(s.admin, baseURL, true);
    await s.user.reload(); await expect(s.user.getByRole('button', { name: '复制 Event Code', exact: true })).toHaveCount(0);
    await expect(s.user.locator('#resources')).toContainText('TEAM-01');
    const bContext = await browser.newContext({ baseURL }); extras.push(bContext); const b = await bContext.newPage();
    await participantLogin(b, 'chen@example.test');
    await expect(b.getByRole('button', { name: '复制 Event Code', exact: true })).toHaveCount(0);
    await expect(b.getByRole('button', { name: '复制 Team Code', exact: true })).toBeVisible();
    expect(await b.getByRole('link', { name: /进入 Workshop/ }).getAttribute('href')).toContain('?eventCode=EVENT-02');
    const cContext = await browser.newContext({ baseURL }); extras.push(cContext); const c = await cContext.newPage();
    const before = await participantLogin(c, 'zhou@example.test'); await expect(c.locator('#resources')).toContainText('资源暂时已领完');
    await s.admin.locator('#refresh').click(); await expect(s.admin.getByRole('checkbox', { name: '确认 zhou@example.test 完成', exact: true })).toBeDisabled();
    await importCsv(s.admin, header + `\n${baseURL}/2026-autumn-events/demo/workshop?eventCode=EVENT-02,TEAM-03`);
    await c.getByRole('button', { name: '刷新资源', exact: true }).click(); await expect(c.locator('#resources')).toContainText('TEAM-03');
    expect((await c.evaluate(async () => (await fetch(document.querySelector('meta[name=app-base-path]').content + '/api/me')).json())).team.id).toBe(before.team.id);
    await s.user.locator('#logout').click(); const again = await participantLogin(s.user, 'lin@example.test'); expect(again.resource.id).toBe(a.resource.id);
  } finally { await s.close(); await Promise.all(extras.map(c => c.close())); }
});

test('Mixed two-column CSV discovers reusable Workshops and rejects conflicting bindings atomically', async ({ browser, baseURL }, testInfo) => {
  const adminContext = await browser.newContext({ baseURL }); const admin = await adminContext.newPage(); const users = [];
  try {
    await staffLogin(admin); await admin.locator('#toggle-settings').click();
    await admin.getByLabel('Player Portal URL', {exact:true}).fill(baseURL + '/2026-autumn-events/demo/player-portal');
    await admin.getByLabel('补充教程 URL（可选）', {exact:true}).fill(baseURL + '/2026-autumn-events/demo/tutorial');
    const urls = ['?entry=A','?entry=B&code=B','?entry=A','?entry=C&code=C'].map(q => baseURL + '/2026-autumn-events/demo/workshop' + q);
    const content = [header,...urls.map((url,i) => `${url},MIX-${i}`)].join('\n');
    await importCsv(admin,content);
    await expect(admin.locator('.workshop-setting')).toHaveCount(3);
    await expect(admin.locator('#portal-url')).toHaveValue(baseURL + '/2026-autumn-events/demo/player-portal');
    await expect(admin.locator('#tutorial-url')).toHaveValue(baseURL + '/2026-autumn-events/demo/tutorial');
    await expect(admin.locator('#workshop-url')).toHaveValue(urls[0]);
    await admin.locator('#workshop-code').fill('EVENT-A'); await admin.locator('#settings-save').click();
    await expect(admin.locator('#settings-message')).toContainText('已保存');
    await admin.route('**/api/admin/resources/import', async route => { await route.fetch(); await route.abort('failed'); });
    await admin.locator('#import-submit').click(); await expect(admin.locator('#import-message')).toContainText('重新导入');
    await admin.unroute('**/api/admin/resources/import'); await importCsv(admin,content);
    await expect(admin.locator('#import-message')).toContainText('新增 0 份，跳过 4 份');
    await admin.locator('#resource-file').setInputFiles({name:'wrong.csv',mimeType:'text/csv',buffer:Buffer.from(header + `\n${baseURL}/new,ROLL-BACK\n${urls[1]},MIX-0`)});
    await admin.locator('#import-submit').click(); await expect(admin.locator('#import-message')).toContainText('已绑定其他 Workshop');
    await admin.locator('#refresh').click(); await expect(admin.locator('#inventory')).toContainText('资源共 4 份');
    await expect(admin.locator('.workshop-setting')).toHaveCount(3);
    for (let i = 0; i < 4; i++) {
      const context = await browser.newContext({baseURL}); users.push(context); const page = await context.newPage();
      const person = await participantLogin(page, `binding-${i}@example.test`);
      expect(person.resource.gamePortalCode).toBe(`MIX-${i}`);
      await expect(page.getByRole('link',{name:/进入 Workshop/})).toHaveAttribute('href',urls[i]);
      await expect(page.getByRole('button',{name:'复制 Event Code',exact:true})).toHaveCount(i === 0 || i === 2 ? 1 : 0);
      await page.reload(); await expect(page.locator('#resources')).toContainText(person.resource.gamePortalCode);
    }
    await admin.locator('#refresh').click(); await expect(admin.locator('#inventory')).toHaveText('资源共 4 份 · 已领取 4 份 · 剩余 0 份');
    await expect(admin.locator('.resource-workshop')).toHaveCount(4);
    await evidence(admin,testInfo,'workshop-binding-desktop','staff');
    await admin.setViewportSize({width:390,height:844}); await evidence(admin,testInfo,'workshop-binding-mobile','staff');
  } finally { await adminContext.close(); await Promise.all(users.map(c=>c.close())); }
});

test('V01/V05/V09 wrong OTP, changed email, copy denial, loading, fetch failure and expired session', async ({ browser, baseURL }) => {
  const s = await setup(browser, baseURL, 1);
  try {
    await s.user.goto('/'); await s.user.getByLabel('邮箱', { exact: true }).fill('old@example.test'); await s.user.locator('#send-otp').click();
    await expect(s.user.locator('#resend-otp')).toBeDisabled();
    await s.user.getByLabel('邮件验证码', { exact: true }).fill('000000'); await s.user.locator('#verify-otp').click();
    await expect(s.user.locator('#auth-message')).toContainText('验证码不正确');
    await s.user.locator('#change-email').click(); await s.user.getByLabel('邮箱', { exact: true }).fill('new@example.test'); await s.user.locator('#send-otp').click();
    await expect(s.user.locator('#challenge-email')).toHaveText('new@example.test');
    await expect(s.user.locator('#resend-otp')).toBeEnabled(); await s.user.locator('#resend-otp').click();
    await expect(s.user.locator('#resend-otp')).toBeDisabled();
    await expect(s.user.locator('#verify-otp')).toBeEnabled();
    await s.user.getByLabel('邮件验证码', { exact: true }).fill(await s.user.locator('#demo-code').textContent()); await s.user.locator('#verify-otp').click();
    await expect(s.user.locator('#participant-email')).toHaveText('new@example.test');
    await s.user.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('permission denied'); }; });
    await s.user.getByRole('button', { name: '复制 Team Code', exact: true }).click(); await expect(s.user.locator('#resources')).toContainText('未能复制，请选中后手动复制');
    let release; const gate = new Promise(resolve => { release = resolve; });
    await s.user.route('**/api/me/resource', async route => { await gate; await route.fulfill({ status: 503, json: { error: { message: 'failure' } } }); });
    await s.user.reload(); await expect(s.user.locator('#resources')).toHaveText('正在准备你的资源…'); release();
    await expect(s.user.locator('#resources')).toContainText('暂时无法获取资源'); await expect(s.user.locator('#resources')).not.toContainText('已领完');
    await s.user.unroute('**/api/me/resource'); await s.user.getByRole('button', { name: '重试', exact: true }).click(); await expect(s.user.locator('#resources')).toContainText('TEAM-01');
    await s.user.route('**/api/me/resource', route => route.fulfill({ status: 401, json: { error: { message: 'expired' } } }));
    await s.user.reload(); await expect(s.user.locator('#auth-message')).toContainText('原资源会保留'); await expect(s.user.locator('#resources')).toBeEmpty();
  } finally { await s.close(); }
});

test('V07 save failure rolls back, other rows work, lost response reconciles persisted state', async ({ browser, baseURL }) => {
  const s = await setup(browser, baseURL, 2); const secondContext = await browser.newContext({ baseURL });
  try {
    await participantLogin(s.user, 'first@example.test'); await participantLogin(await secondContext.newPage(), 'second@example.test');
    await s.admin.locator('#toggle-import').click(); await s.admin.locator('#refresh').click();
    const first = s.admin.getByRole('checkbox', { name: '确认 first@example.test 完成', exact: true });
    const second = s.admin.getByRole('checkbox', { name: '确认 second@example.test 完成', exact: true });
    let release; const gate = new Promise(resolve => { release = resolve; });
    await s.admin.route('**/completion', async route => { await gate; await route.fulfill({ status: 500, json: { error: { message: 'injected' } } }); });
    await first.check(); await expect(first).toBeDisabled(); await expect(second).toBeEnabled(); release();
    await expect(first).not.toBeChecked(); await expect(s.admin.getByText('未能保存，请重试', { exact: true })).toBeVisible();
    await s.admin.unroute('**/completion');
    await s.admin.route('**/completion', async route => { await route.fetch(); await route.abort('failed'); });
    await first.check(); await expect(s.admin.getByText('已核实保存结果', { exact: true })).toBeVisible(); await expect(first).toBeChecked();
    await s.admin.unroute('**/completion'); await s.admin.reload(); await expect(first).toBeChecked();
    await first.uncheck(); await expect(s.admin.getByText('已保存', { exact: true })).toBeVisible();
  } finally { await s.close(); await secondContext.close(); }
});

test('V06/V09 import errors and empty, no-match and failed-list states stay distinct', async ({ page, baseURL }) => {
  await staffLogin(page); await expect(page.locator('#list-message')).toHaveText('还没有参与者登录');
  await page.locator('#toggle-import').click();
  await page.locator('#resource-file').setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from(header + '\nTEAM-01,extra') });
  await page.locator('#import-submit').click(); await expect(page.locator('#import-message')).toContainText('第 2 行'); await expect(page.locator('#import-message')).toContainText('未导入任何资源');
  await importCsv(page, csv(baseURL, 1)); await importCsv(page, csv(baseURL, 1)); await expect(page.locator('#import-message')).toContainText('跳过 1 份');
  await page.route('**/api/admin/state', route => route.abort('failed')); await page.locator('#refresh').click();
  await expect(page.locator('#list-message')).toHaveText('暂时无法读取名单，请重试');
  await page.locator('#email-search').fill('nobody');
  await expect(page.locator('#list-message')).toHaveText('暂时无法读取名单，请重试');
  await page.unroute('**/api/admin/state'); await page.locator('#list-retry').click(); await expect(page.locator('#list-message')).toHaveText('还没有参与者登录');
});

test('V09 390px layouts keep long email and codes readable and preserve search', async ({ browser, baseURL }, testInfo) => {
  const s = await setup(browser, baseURL, 1, true);
  try {
    const email = 'very-long-participant-email-for-mobile-checking@example.test';
    await s.user.setViewportSize({ width: 390, height: 844 }); await participantLogin(s.user, email);
    const workshop = await s.user.locator('#resources .resource-card').nth(0).boundingBox();
    const portal = await s.user.locator('#resources .resource-card').nth(1).boundingBox();
    expect(Math.abs(workshop.x - portal.x)).toBeLessThan(1);
    expect(portal.y).toBeGreaterThanOrEqual(workshop.y + workshop.height);
    const tutorial = await s.user.locator('.tutorial-card').boundingBox();
    expect(tutorial.y).toBeGreaterThanOrEqual(workshop.y + workshop.height); expect(portal.y).toBeGreaterThanOrEqual(tutorial.y + tutorial.height);
    await evidence(s.user, testInfo, 'participant-mobile', 'participant long email');
    await s.admin.setViewportSize({ width: 390, height: 844 }); await s.admin.locator('#toggle-import').click(); await s.admin.locator('#refresh').click();
    await s.admin.locator('#email-search').fill('no-such-person'); await expect(s.admin.locator('#list-message')).toHaveText('没有找到匹配的邮箱');
    await s.admin.locator('#clear-search').click(); await expect(s.admin.locator('.participant-row')).toHaveCount(1);
    await s.admin.getByRole('button', { name: '查看', exact: true }).click();
    await expect(s.admin.locator('.resource-detail')).toBeVisible(); await evidence(s.admin, testInfo, 'staff-mobile', 'staff');
    await s.admin.locator('#email-search').fill('VERY-LONG'); await s.admin.locator('#refresh').click(); await expect(s.admin.locator('#email-search')).toHaveValue('VERY-LONG');
    const checkbox = s.admin.getByRole('checkbox'); await checkbox.check(); await expect(s.admin.getByText('已保存', { exact: true })).toBeVisible();
  } finally { await s.close(); }
});

test('V07 late refresh cannot overwrite completion saved after the snapshot', async ({ browser, baseURL }) => {
  const s = await setup(browser, baseURL, 1);
  try {
    await participantLogin(s.user, 'a@example.test'); await s.admin.locator('#refresh').click();
    const checkbox = s.admin.getByRole('checkbox'); await expect(checkbox).toBeVisible();
    let release, snapshot; const gate = new Promise(resolve => { release = resolve; }); const taken = new Promise(resolve => { snapshot = resolve; });
    await s.admin.route('**/api/admin/state', async route => { const response = await route.fetch(); snapshot(); await gate; await route.fulfill({ response }); });
    await s.admin.locator('#refresh').click(); await taken;
    await checkbox.check(); await expect(s.admin.getByText('已保存', { exact: true })).toBeVisible(); release();
    await expect(s.admin.locator('#refresh')).toBeEnabled(); await expect(checkbox).toBeChecked();
    await s.admin.unroute('**/api/admin/state');
  } finally { await s.close(); }
});

test('V04 a late resource response cannot restore private content after logout', async ({ browser, baseURL }) => {
  const s = await setup(browser, baseURL, 1);
  try {
    await participantLogin(s.user, 'logout@example.test');
    let release, requested; const gate = new Promise(resolve => { release = resolve; }); const started = new Promise(resolve => { requested = resolve; });
    await s.user.route('**/api/me/resource', async route => { const response = await route.fetch(); requested(); await gate; await route.fulfill({ response }); });
    await s.user.reload(); await started; await s.user.locator('#logout').click(); await expect(s.user.locator('#auth-panel')).toBeVisible(); release();
    await expect(s.user.locator('#participant-panel')).toBeHidden(); await expect(s.user.locator('#resources')).toBeEmpty();
  } finally { await s.close(); }
});

test('Shared settings save/retry, pending edits, one inventory and activity-path template work together', async ({ browser, baseURL }, testInfo) => {
  const adminContext = await browser.newContext({ baseURL }); const admin = await adminContext.newPage();
  const userContext = await browser.newContext({ baseURL }); const user = await userContext.newPage();
  try {
    await staffLogin(admin); expect(new URL(admin.url()).pathname).toBe('/2026-autumn-events/staff');
    await importCsv(admin, [header, ...['ONE','ONE','TWO'].map(code => `${baseURL}/2026-autumn-events/demo/workshop,${code}`)].join('\n'));
    await expect(admin.locator('#import-message')).toContainText('新增 2 份，跳过 1 份');
    await expect(admin.locator('#inventory')).toHaveText('资源共 2 份 · 已领取 0 份 · 剩余 2 份');
    expect(await admin.getByRole('link', { name: '下载 CSV 模板' }).getAttribute('href')).toBe('/2026-autumn-events/resource-template.csv');
    await participantLogin(user, 'waiting@example.test'); await expect(user.locator('#resources')).toContainText('活动入口尚未配置');
    await admin.locator('#toggle-settings').click();
    await admin.getByLabel('Workshop URL', { exact: true }).fill(baseURL + '/2026-autumn-events/demo/workshop');
    await admin.getByLabel('Event Code（可选）', { exact: true }).fill('SHARED');
    await admin.getByLabel('Player Portal URL', { exact: true }).fill(baseURL + '/2026-autumn-events/demo/player-portal');
    await admin.locator('#refresh').click(); await expect(admin.locator('#refresh')).toBeEnabled();
    await expect(admin.getByLabel('Event Code（可选）', { exact: true })).toHaveValue('SHARED');
    await admin.route('**/api/admin/event/settings', route => route.fulfill({ status: 503, json: { error: { message: '未能保存，请重试' } } }));
    await admin.locator('#settings-save').click(); await expect(admin.locator('#settings-message')).toContainText('未能保存');
    await expect(admin.getByLabel('Event Code（可选）', { exact: true })).toHaveValue('SHARED');
    await admin.unroute('**/api/admin/event/settings'); await admin.locator('#settings-save').click();
    await expect(admin.locator('#settings-message')).toContainText('已保存');
    await user.getByRole('button', { name: '刷新资源', exact: true }).click(); await expect(user.locator('#resources')).toContainText('ONE');
    await admin.locator('#refresh').click(); await expect(admin.locator('#inventory')).toHaveText('资源共 2 份 · 已领取 1 份 · 剩余 1 份');
    await admin.reload(); await expect(admin.locator('#inventory')).toContainText('已领取 1 份');
    await admin.locator('#toggle-settings').click(); await expect(admin.getByLabel('Event Code（可选）', { exact: true })).toHaveValue('SHARED');
    await expect(user.locator('#tutorial')).toHaveCount(0);
    const tutorialUrl = baseURL + '/2026-autumn-events/demo/tutorial?source=staff';
    await admin.locator('#tutorial-url').fill(tutorialUrl); await admin.locator('#refresh').click();
    await expect(admin.locator('#refresh')).toBeEnabled(); await expect(admin.locator('#tutorial-url')).toHaveValue(tutorialUrl);
    await admin.locator('#settings-save').click(); await expect(admin.locator('#settings-message')).toContainText('已保存');
    await user.reload(); await expect(user.locator('#tutorial')).toHaveAttribute('href',tutorialUrl);
    await expect(user.locator('#tutorial')).toHaveAttribute('target','_blank');
    await evidence(admin, testInfo, 'settings-desktop', 'staff');
    await admin.setViewportSize({ width: 390, height: 844 }); await evidence(admin, testInfo, 'settings-mobile', 'staff');
    await admin.locator('#tutorial-url').fill(''); await admin.locator('#settings-save').click(); await expect(admin.locator('#settings-message')).toContainText('已保存');
    await user.reload(); await expect(user.locator('#tutorial')).toHaveCount(0);
    await expect(user.locator('#resources .resource-card')).toHaveCount(2);
  } finally { await adminContext.close(); await userContext.close(); }
});

test('staff merges and splits teams while participant sees teammates and shared resource', async ({ browser, baseURL }, testInfo) => {
  const s = await setup(browser, baseURL, 3);
  const secondContext = await browser.newContext({ baseURL }); const second = await secondContext.newPage();
  try {
    await participantLogin(s.user, 'a@example.test');
    await participantLogin(second, 'b@example.test');
    await s.admin.locator('#refresh').click(); await expect(s.admin.locator('#refresh')).toBeEnabled();
    await s.admin.locator('#toggle-teams').click();
    const cards = s.admin.locator('[data-team-card]');
    await expect(cards).toHaveCount(2);
    const cardA = cards.filter({ hasText: 'a@example.test' }), cardB = cards.filter({ hasText: 'b@example.test' });
    const teamAId = await cardA.getAttribute('data-team-card');
    await cardB.locator('[data-team-member]').check();
    await cardB.locator('[data-team-target]').selectOption(teamAId);
    s.admin.once('dialog', dialog => dialog.accept());
    await cardB.locator('[data-team-action="move"]').click();
    await expect(s.admin.locator('#team-message')).toContainText('已移入');
    await expect(s.admin.locator('#team-message')).toContainText('释放回库存');
    await expect(s.admin.locator('[data-team-card]')).toHaveCount(1);
    await expect(s.admin.locator('[data-team-card] header')).toContainText('2 人');
    await expect(s.admin.locator('#team-audit li').first()).toContainText('移动 1 人到');
    await second.reload();
    await expect(second.locator('#team-panel')).toBeVisible();
    await expect(second.locator('#team-summary')).toContainText('2 人');
    await expect(second.locator('#team-members')).toContainText('a@example.test');
    await expect(second.locator('#team-members')).toContainText('b@example.test');
    await expect(second.locator('#resources')).toContainText('TEAM-01');
    const card = s.admin.locator('[data-team-card]');
    await card.locator('[data-team-member]').nth(1).check();
    s.admin.once('dialog', dialog => dialog.accept());
    await card.locator('[data-team-action="split"]').click();
    await expect(s.admin.locator('#team-message')).toContainText('已创建新队伍');
    await expect(s.admin.locator('[data-team-card]')).toHaveCount(2);
    await evidence(s.admin, testInfo, 'team-management-mobile', 'staff');
  } finally { await secondContext.close(); await s.close(); }
});

test('staff runs qualification, group stage, knockout and participant sees schedule', async ({ browser, baseURL }, testInfo) => {
  const s = await setup(browser, baseURL, 8);
  const extraContexts = [], pages = [s.user];
  try {
    for (let index = 1; index < 8; index += 1) {
      const context = await browser.newContext({ baseURL }); extraContexts.push(context); pages.push(await context.newPage());
    }
    for (let index = 0; index < 8; index += 1) await participantLogin(pages[index], `competition${index}@example.test`);
    await s.admin.locator('#refresh').click(); await expect(s.admin.locator('#refresh')).toBeEnabled();
    await s.admin.locator('#toggle-teams').click();
    for (let index = 0; index < 8; index += 1) {
      await s.admin.locator('[data-team-qualification="true"]').first().click();
      await expect(s.admin.locator('#team-message')).toContainText('已确认参赛');
    }
    await s.admin.locator('#toggle-competition').click();
    await expect(s.admin.locator('#competition-panel')).toBeVisible();
    await expect(s.admin.locator('[data-competition-action="freeze"]')).toBeEnabled();
    s.admin.once('dialog', dialog => dialog.accept());
    await s.admin.locator('[data-competition-action="freeze"]').click();
    await expect(s.admin.locator('#competition-message')).toContainText('参赛名单已冻结');
    s.admin.once('dialog', dialog => dialog.accept());
    await s.admin.locator('[data-competition-action="generate"]').click();
    await expect(s.admin.locator('#competition-message')).toContainText('小组赛赛程已生成');
    for (let round = 1; round <= 3; round += 1) {
      await expect(s.admin.locator('.competition-match')).toHaveCount(4);
      const ids = await s.admin.locator('.competition-match').evaluateAll(forms => forms.map(form => form.dataset.matchId));
      for (const id of ids) {
        const form = s.admin.locator(`[data-match-id="${id}"]`);
        await form.locator('input[name="scoreA"]').fill('1');
        await form.locator('input[name="scoreB"]').fill('0');
        await form.locator('button[type="submit"]').click();
        await expect(s.admin.locator('#competition-message')).toContainText('赛果已保存');
      }
      s.admin.once('dialog', dialog => dialog.accept());
      if (round < 3) {
        await s.admin.locator('[data-competition-action="advance-group"]').click();
        await expect(s.admin.locator('#competition-message')).toContainText('已进入小组赛下一轮');
      } else {
        await s.admin.locator('[data-competition-action="knockout"]').click();
        await expect(s.admin.locator('#competition-message')).toContainText('淘汰赛对阵已生成');
      }
    }
    await expect(s.admin.locator('.competition-match')).toHaveCount(2);
    const semiIds = await s.admin.locator('.competition-match').evaluateAll(forms => forms.map(form => form.dataset.matchId));
    for (const id of semiIds) {
      const semi = s.admin.locator(`[data-match-id="${id}"]`);
      await semi.locator('input[name="scoreA"]').fill('1');
      await semi.locator('input[name="scoreB"]').fill('0');
      await semi.locator('button[type="submit"]').click();
      await expect(s.admin.locator('#competition-message')).toContainText('赛果已保存');
    }
    s.admin.once('dialog', dialog => dialog.accept());
    await s.admin.locator('[data-competition-action="advance-knockout"]').click();
    await expect(s.admin.locator('#competition-message')).toContainText('已进入淘汰赛下一轮');
    await expect(s.admin.locator('.competition-match')).toHaveCount(2);
    const finalForm = s.admin.locator('.competition-match').filter({ hasText: '冠亚军决赛' });
    await expect(finalForm).toHaveCount(1);
    const thirdForm = s.admin.locator('.competition-match').filter({ hasText: '三四名决赛' });
    await expect(thirdForm).toHaveCount(1);
    for (const [form, scoreA, scoreB] of [[finalForm, '2', '1'], [thirdForm, '1', '0']]) {
      const id = await form.getAttribute('data-match-id');
      const current = s.admin.locator(`[data-match-id="${id}"]`);
      await current.locator('input[name="scoreA"]').fill(scoreA);
      await current.locator('input[name="scoreB"]').fill(scoreB);
      await current.locator('button[type="submit"]').click();
      await expect(s.admin.locator('#competition-message')).toContainText('赛果已保存');
    }
    await expect(s.admin.locator('.competition-status')).toContainText('全部完成');
    await pages[0].reload();
    await expect(pages[0].locator('#schedule-panel')).toBeVisible();
    await expect(pages[0].locator('#schedule-body')).toContainText('A 组积分');
    await expect(pages[0].locator('#schedule-body')).toContainText('对阵');
    const displayContext = await browser.newContext({ baseURL }); const display = await displayContext.newPage();
    try {
      await display.goto('/2026-autumn-events/display');
      await expect(display.getByRole('heading', { name: '淘汰赛晋级图', exact: true })).toBeVisible();
      await expect(display.locator('.bracket-round')).toHaveCount(2);
      await expect(display.locator('.bracket-round').first()).toContainText('半决赛');
      await expect(display.locator('.bracket-round').last()).toContainText('冠亚军决赛');
      await expect(display.locator('.bracket-round').last()).toContainText('三四名决赛');
      await expect(display.locator('.bracket-champion strong')).not.toHaveText('待定');
      await expect(display.getByRole('button')).toHaveCount(2);
      await evidence(display, testInfo, 'display-bracket', 'display');
      await display.getByRole('button', { name: '现场进程', exact: true }).click();
      await expect(display.locator('.display-grid')).toContainText('A 组积分榜');
      await expect(display.locator('.display-grid')).toContainText('B 组积分榜');
      await expect(display.getByText('工作人员后台')).toHaveCount(0);
      await expect(display.getByText('保存赛果')).toHaveCount(0);
      await evidence(display, testInfo, 'display-overview', 'display');
      await display.setViewportSize({ width: 390, height: 844 });
      await expect(display.locator('.display-grid')).toBeVisible();
      expect(await display.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await display.locator('.display-group td').first().evaluate(cell => getComputedStyle(cell).display)).toBe('table-cell');
      await display.getByRole('button', { name: '淘汰赛对阵图', exact: true }).click();
      await expect(display.locator('.bracket-round')).toHaveCount(2);
      expect(await display.locator('.bracket-round').first().evaluate(card => card.getBoundingClientRect().width <= innerWidth)).toBe(true);
      await evidence(display, testInfo, 'display-mobile', 'display');
    } finally { await displayContext.close(); }
    await s.admin.setViewportSize({ width: 390, height: 844 });
    await s.admin.locator('#refresh').click(); await expect(s.admin.locator('#refresh')).toBeEnabled();
    expect(await s.admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(s.admin.locator('.competition-match')).toHaveCount(2);
    await pages[0].setViewportSize({ width: 390, height: 844 });
    await pages[0].reload();
    await expect(pages[0].locator('#schedule-panel')).toBeVisible();
    expect(await pages[0].evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await pages[0].locator('.standings td').first().evaluate(cell => getComputedStyle(cell).display)).toBe('table-cell');
    await evidence(s.admin, testInfo, 'competition-mobile', 'staff');
  } finally { await Promise.all(extraContexts.map(context => context.close())); await s.close(); }
});

test('staff edits brand, theme, labels, features and competition rules in the unified settings UI', async ({ browser, baseURL }) => {
  const adminContext = await browser.newContext({ baseURL }); const admin = await adminContext.newPage();
  try {
    await staffLogin(admin); await admin.locator('#toggle-settings').click();
    await admin.locator('summary').filter({ hasText: '品牌与功能开关' }).click();
    await admin.locator('#brand-name').fill('Config Lab');
    await admin.locator('#brand-label').fill('Lab Portal');
    await admin.getByLabel('补充教程', { exact: true }).uncheck();
    await admin.locator('summary').filter({ hasText: '主题颜色' }).click();
    await admin.locator('#theme-settings input[data-theme="primary"]').fill('#224466');
    await admin.locator('summary').filter({ hasText: '术语与文案' }).click();
    const labels = JSON.parse(await admin.locator('#labels-json').inputValue());
    labels.workshop = 'Lab';
    await admin.locator('#labels-json').fill(JSON.stringify(labels, null, 2));
    await admin.locator('summary').filter({ hasText: '比赛规则' }).click();
    await admin.locator('#rule-min-teams').fill('2');
    await admin.locator('#rule-max-teams').fill('8');
    await admin.locator('#rule-max-teams-per-group').fill('2');
    await admin.locator('#rule-qualifiers-per-group').fill('1');
    await admin.locator('#rule-win').fill('2');
    await admin.locator('#rule-third-place').uncheck();
    await admin.locator('#portal-url').fill(baseURL + '/2026-autumn-events/demo/player-portal');
    await admin.locator('#settings-save').click();
    await expect(admin.locator('#settings-message')).toContainText('已保存');
    const config = await admin.evaluate(async () => (await fetch(document.querySelector('meta[name=app-base-path]').content + '/api/config')).json());
    expect(config.config.brand.name).toBe('Config Lab');
    expect(config.config.brand.label).toBe('Lab Portal');
    expect(config.config.labels.workshop).toBe('Lab');
    expect(config.config.theme.primary).toBe('#224466');
    expect(config.config.features.tutorial).toBe(false);
    expect(config.config.competition).toMatchObject({ minTeams: 2, maxTeams: 8, maxTeamsPerGroup: 2, qualifiersPerGroup: 1, points: { win: 2, draw: 1, loss: 0 }, thirdPlace: false });
    const css = await admin.evaluate(async () => (await fetch(document.querySelector('meta[name=app-base-path]').content + '/theme.css')).text());
    expect(css).toContain('--event-primary:#224466');
    await admin.reload(); await expect(admin.locator('.event-name')).toHaveText('Config Lab');
    await admin.locator('#toggle-settings').click();
    await expect(admin.locator('#brand-name')).toHaveValue('Config Lab');
    await expect(admin.locator('#rule-win')).toHaveValue('2');
    await expect(admin.getByLabel('补充教程', { exact: true })).not.toBeChecked();
  } finally { await adminContext.close(); }
});
