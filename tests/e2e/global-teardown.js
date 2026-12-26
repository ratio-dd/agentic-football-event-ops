import { removeDatabase } from './database.js';

export default async function globalTeardown() {
  removeDatabase();
}
