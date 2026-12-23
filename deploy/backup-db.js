import { DatabaseSync, backup } from 'node:sqlite';
import { existsSync, chmodSync } from 'node:fs';
import { resolve } from 'node:path';

const source = process.env.DATABASE_PATH || '/data/minimal.db';
const destination = process.argv[2];
if (!destination || resolve(destination) === resolve(source) || existsSync(destination)) throw new Error('请提供不存在的新备份文件路径');
const db = new DatabaseSync(source, { readOnly: true });
try {
  await backup(db, destination);
  chmodSync(destination, 0o600);
  const check = new DatabaseSync(destination, { readOnly: true });
  try {
    if (check.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('备份完整性检查失败');
  } finally { check.close(); }
  console.log('SQLite 备份与完整性检查通过');
} finally { db.close(); }
