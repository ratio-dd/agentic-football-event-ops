import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, copyFileSync, existsSync, createReadStream } from 'node:fs';
import { resolve, join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';

function files(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]); }
const runtimeFiles = ['package.json', 'package-lock.json', '.dockerignore', ...files('src'), ...files('public').filter(path => !path.endsWith('demo-destination.html')), 'deploy/Dockerfile', 'deploy/backup-db.js'].sort();
const hash = createHash('sha256');
for (const file of runtimeFiles) { hash.update(file); hash.update('\0'); hash.update(readFileSync(file)); }
const sourceDigest = hash.digest('hex'), tag = `afc-workbench-mvp:${sourceDigest.slice(0, 12)}`;
const inspect = JSON.parse(execFileSync('docker', ['image', 'inspect', 'afc-workbench-mvp:release-candidate'], { encoding: 'utf8' }))[0];
const verification = JSON.parse(readFileSync('output/release-verification/container.json', 'utf8'));
if (inspect.Id !== verification.imageId || inspect.Architecture !== 'amd64') throw new Error('镜像未通过当前 amd64 容器验证');
const copiedFiles = runtimeFiles.filter(file => !['.dockerignore', 'deploy/Dockerfile'].includes(file));
const expected = Object.fromEntries(copiedFiles.map(file => [file, createHash('sha256').update(readFileSync(file)).digest('hex')]));
const verifySource = 'const fs=require("node:fs"),crypto=require("node:crypto");for(const [file,want] of Object.entries(JSON.parse(process.argv[1]))){const actual=crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");if(actual!==want)throw new Error("源码与已验证镜像不一致: "+file);}';
execFileSync('docker', ['run', '--rm', '--platform', 'linux/amd64', '--entrypoint', 'node', inspect.Id, '-e', verifySource, JSON.stringify(expected)]);
const root = resolve('output/releases', `afc-minimal-${sourceDigest.slice(0, 12)}`);
if (existsSync(root)) throw new Error('发布目录已存在，请先检查已有产物，不覆盖');
mkdirSync(join(root, 'deploy'), { recursive: true }); mkdirSync(join(root, 'verification'));
for (const file of files('deploy')) copyFileSync(file, join(root, file));
copyFileSync('public/resource-template.csv', join(root, 'resource-template.csv'));
for (const file of ['container.json', 'browser.json', 'migration.json']) copyFileSync(join('output/release-verification', file), join(root, 'verification', file));
const manifest = { createdAt: new Date().toISOString(), image: tag, imageId: inspect.Id, platform: 'linux/amd64', sourceDigest, authMode: 'email', basePath: '/2026-autumn-events', schemaVersion: 3, resourceModel: 'two-column-workshop-url-team-code', configurableTutorial: true, eventName: '深圳Community Day workshop', plannedEventDate: '2026-10-17 Asia/Shanghai afternoon', domain: 'afc.awscommunity.cn', productionChanged: false, automatedChecks: { node: 52, browser: 9, syntax: 'passed' }, pending: ['production-cutover', 'workshop-settings', 'real-team-code-csv', 'tutorial-url-optional'], ses: { caseId: '179196145500545', approved: false, requiredForEmailMode: false } };
writeFileSync(join(root, 'release-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
execFileSync('docker', ['tag', inspect.Id, tag]);
execFileSync('docker', ['save', '-o', join(root, 'image.tar'), tag]);
const checksums = [];
for (const file of files(root).sort()) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(file)) digest.update(chunk);
  checksums.push(`${digest.digest('hex')}  ${relative(root, file)}`);
}
writeFileSync(join(root, 'SHA256SUMS'), checksums.join('\n') + '\n');
const archive = root + '.tar.gz';
execFileSync('tar', ['-czf', archive, '-C', root, '.'], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
const digest = createHash('sha256'); for await (const chunk of createReadStream(archive)) digest.update(chunk);
writeFileSync(archive + '.sha256', digest.digest('hex') + '\n');
console.log(JSON.stringify({ directory: root, archive, image: tag, imageId: inspect.Id }));
