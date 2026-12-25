import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../../src/db/transaction.js';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE items (value TEXT NOT NULL)');
  return db;
}

test('withTransaction commits success and rolls back failure', t => {
  const db = fixture(t);
  assert.equal(withTransaction(db, () => { db.prepare('INSERT INTO items VALUES (?)').run('kept'); return 'result'; }), 'result');
  assert.throws(() => withTransaction(db, () => {
    db.prepare('INSERT INTO items VALUES (?)').run('discarded');
    throw new Error('boom');
  }), /boom/);
  assert.deepEqual(db.prepare('SELECT value FROM items').all().map(row => row.value), ['kept']);
  assert.equal(db.isTransaction, false);
});

test('withTransaction refuses a nested transaction and rolls back the outer one', t => {
  const db = fixture(t);
  assert.throws(() => withTransaction(db, () => {
    db.prepare('INSERT INTO items VALUES (?)').run('outer');
    withTransaction(db, () => db.prepare('INSERT INTO items VALUES (?)').run('inner'));
  }), /transaction is already active/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM items').get().n, 0);
  assert.equal(db.isTransaction, false);
});

test('withTransaction rejects an async callback and rolls back', t => {
  const db = fixture(t);
  assert.throws(() => withTransaction(db, async () => {
    db.prepare('INSERT INTO items VALUES (?)').run('async');
  }), /must be synchronous/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM items').get().n, 0);
  assert.equal(db.isTransaction, false);
});
