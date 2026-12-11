// Makes the throwaway accounts for one run: a land owner, a trader, a
// dual-role user and a spare trader, each registered and signed in through the API, plus a farm
// and a crop so the detail pages have something to show. The admin comes from
// the environment (E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD), never from the code.
// global-teardown.js deletes everything made here.
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { API_URL, AUTH_DIR, RUN_FILE, api, apiOk } from './helpers.js';

const today = () => new Date().toISOString().slice(0, 10);
const inDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function waitForApi() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`${API_URL}/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`The API at ${API_URL} did not answer /health within 2 minutes`);
}

// Login and register are rate-limited per address; a second run within the
// same minute waits once instead of failing.
async function withRateLimit(call) {
  let res = await call();
  if (res.status === 429) {
    console.log('  rate limit reached, waiting 61 s ...');
    await new Promise((r) => setTimeout(r, 61_000));
    res = await call();
  }
  return res;
}

async function login(email, password) {
  const { status, data } = await withRateLimit(() =>
    api('POST', '/auth/login', { body: { email, password } }),
  );
  if (status !== 200)
    throw new Error(`login for ${email} returned ${status}: ${JSON.stringify(data)}`);
  return {
    email,
    password,
    id: data.user.id,
    access_token: data.access_token,
    user: data.user,
  };
}

async function register(runId, key, fullName, roles) {
  const email = `e2e-${runId}-${key}@example.com`;
  const password = `E2e-${randomBytes(12).toString('base64url')}`;
  const { status, data } = await withRateLimit(() =>
    api('POST', '/auth/register', { body: { full_name: fullName, email, password, roles } }),
  );
  if (status !== 201)
    throw new Error(`register ${email} returned ${status}: ${JSON.stringify(data)}`);
  return login(email, password);
}

// Imported accounts must change their shared password at first login. The
// import returns no ids, so each is looked up for teardown.
async function importUser(runId, key, fullName, admin) {
  const email = `e2e-${runId}-${key}@example.com`;
  const password = `E2e-${randomBytes(12).toString('base64url')}`;
  await apiOk('POST', '/api/admin/users/bulk', {
    token: admin.access_token,
    body: {
      users: [{ full_name: fullName, email }],
      default_password: password,
      role: 'Land Owner',
    },
  });
  const found = await apiOk('GET', `/api/admin/users?search=${encodeURIComponent(email)}`, {
    token: admin.access_token,
  });
  const list = Array.isArray(found) ? found : (found.items ?? found.users);
  return { email, password, id: list[0].id };
}

export default async function globalSetup() {
  const adminEmail = process.env.E2E_ADMIN_EMAIL;
  const adminPassword = process.env.E2E_ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) {
    throw new Error(
      'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD (locally in frontend/e2e/.env.e2e). ' +
        'Use a throwaway admin on a copy of the data, never the real one.',
    );
  }

  await waitForApi();
  const runId = Date.now().toString(36);
  console.log(`e2e run ${runId} against ${API_URL}`);

  const admin = await login(adminEmail, adminPassword);
  if (admin.user.role !== 'Admin') throw new Error(`${adminEmail} is not an admin`);

  // Saved after every account, so teardown can delete what was made even if
  // setup stops part way. Passwords stay in this git-ignored file for the
  // length of the run only.
  mkdirSync(AUTH_DIR, { recursive: true });
  const run = { runId, admin };
  const save = () => writeFileSync(RUN_FILE, JSON.stringify(run, null, 2));
  save();

  run.owner = await register(runId, 'owner', 'E2E Land Owner', ['Land Owner']);
  save();
  run.trader = await register(runId, 'trader', 'E2E Trader', ['Trader']);
  save();
  run.dual = await register(runId, 'dual', 'E2E Dual Role', ['Land Owner', 'Trader']);
  save();
  // The farm-to-cultivation journey adds to this account, which nothing else reads.
  run.grower = await register(runId, 'grower', 'E2E Grower', ['Land Owner']);
  // Only the admin journey touches this one (suspend and restore), so it can
  // run alongside the others.
  run.spare = await register(runId, 'spare', 'E2E Spare', ['Trader']);
  // Asks to be deleted and takes it back, so no other test may share it.
  run.leaving = await register(runId, 'leaving', 'E2E Leaving', ['Trader']);
  // Changes its saved language, which every other signed-in test also writes.
  run.speaker = await register(runId, 'speaker', 'E2E Speaker', ['Trader']);
  // The live-update journey watches these two screens, so nothing else may change them.
  run.liveSeller = await register(runId, 'liveseller', 'E2E Live Seller', ['Land Owner']);
  run.liveBuyer = await register(runId, 'livebuyer', 'E2E Live Buyer', ['Trader']);
  save();
  // `flagged` stays on its shared password for the sweep; the imported journey
  // signs in as `imported` through the form and changes that one.
  const flagged = await importUser(runId, 'flagged', 'E2E Flagged', admin);
  run.flagged = flagged;
  save();
  run.flagged = await login(flagged.email, flagged.password);
  save();
  run.imported = await importUser(runId, 'imported', 'E2E Imported', admin);
  save();
  const { owner } = run;

  const farm = await apiOk('POST', '/api/farms', {
    token: owner.access_token,
    body: {
      farm_name: `E2E Farm ${runId}`,
      location: 'Peradeniya',
      district: 'Kandy',
      farm_size: 2,
      size_unit: 'acres',
      soil_type: 'Alluvial',
      irrigation_type: 'Rainfed',
      season: 'Maha',
    },
  });
  const crop = await apiOk('POST', '/api/crops', {
    token: owner.access_token,
    body: {
      farm_id: farm.id,
      crop_name: 'Tomato',
      crop_type: 'Vegetable',
      category: 'Vegetable',
      growth_stage: 'Vegetative',
      planting_date: today(),
      expected_harvest_date: inDays(90),
      status: 'Active',
      season: 'Maha',
    },
  });

  run.farmId = farm.id;
  run.cropId = crop.id;
  save();
}
