// Deletes the run's throwaway accounts and everything they made (farms,
// listings, orders, ratings) through the admin API. E2E_KEEP=1 keeps them for
// looking at after a failure.
import { existsSync, rmSync } from 'node:fs';
import { RUN_FILE, api, readRun } from './helpers.js';

export default async function globalTeardown() {
  if (!existsSync(RUN_FILE)) return;
  const run = readRun();
  if (process.env.E2E_KEEP === '1') {
    console.log(`E2E_KEEP=1: kept the accounts of run ${run.runId}`);
    return;
  }
  const problems = [];
  for (const key of [
    'owner',
    'trader',
    'dual',
    'grower',
    'spare',
    'leaving',
    'speaker',
    'liveSeller',
    'liveBuyer',
    'flagged',
    'imported',
  ]) {
    const account = run[key];
    if (!account) continue;
    const { status } = await api('DELETE', `/api/admin/users/${account.id}`, {
      token: run.admin.access_token,
    });
    if (status !== 204 && status !== 404) problems.push(`${account.email}: ${status}`);
  }
  rmSync(RUN_FILE);
  if (problems.length)
    throw new Error(`Could not delete every e2e account: ${problems.join(', ')}`);
  console.log(`deleted the accounts of run ${run.runId}`);
}
