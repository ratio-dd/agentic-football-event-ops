export function withTransaction(db, run) {
  if (db.isTransaction) throw new Error('withTransaction: a transaction is already active; use a transaction-scoped domain helper instead of opening a nested one');
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    if (result && typeof result.then === 'function') throw new Error('withTransaction callback must be synchronous');
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* keep the original error */ }
    throw error;
  }
}
