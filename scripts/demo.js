import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDatabase } from '../src/db/sqlite.js';
import { DEFAULT_EVENT_ID } from '../src/db/seed.js';
import { updateEventResources } from '../src/domain/event.js';
import { importResourcesCsv } from '../src/domain/resource.js';
import { createDemoOtp } from '../src/auth/otp.js';
import { createSessionStore } from '../src/auth/session.js';
import { createApp } from '../src/server.js';

if (process.env.NODE_ENV === 'production') throw new Error('本地演示不能以 production 模式启动');
const port = Number(process.env.DEMO_PORT || 4380);
const base = `http://localhost:${port}`;
const filename = resolve('.local-data/minimal-demo-v2.db');
const firstRun = !existsSync(filename);
const db = openDatabase(filename, { name: 'Agentic Football', tutorialUrl: `${base}/demo/tutorial` });
if (firstRun) {
  updateEventResources(db, DEFAULT_EVENT_ID, { workshops: [{ id: `${DEFAULT_EVENT_ID}:workshop-1`, workshopUrl: `${base}/demo/workshop`, workshopCode: 'EVENT-DEMO' }], gamePortalUrl: `${base}/demo/player-portal` });
  importResourcesCsv(db, DEFAULT_EVENT_ID, `workshop_url,team_code\n${base}/demo/workshop,TEAM-DEMO-01\n${base}/demo/workshop,TEAM-DEMO-02`);
}
const server = createApp({ db, otp: createDemoOtp(), sessions: createSessionStore(), adminPassword: 'demo-staff' });
server.listen(port, '127.0.0.1', () => {
  console.log(`参与者：${base}/\n工作人员：${base}/staff\n本地后台密码：demo-staff\n测试验证码显示在页面，不发送邮件。数据库：${filename}`);
});
function shutdown() { server.close(() => { db.close(); process.exit(0); }); server.closeIdleConnections(); }
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
