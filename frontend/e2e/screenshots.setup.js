// Fills an empty stack with made-up farmers, farms, listings and orders for the
// screenshots. It refuses a stack that already has users, so it can never write
// into real data. Passwords are random and kept only in e2e/.auth (git-ignored).
// SHOT_PHOTOS may name a folder with <crop>.jpg files (tomato, onion, carrot,
// beetroot, maize, okra, chilli, capsicum, farm); without it there are no photos.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { AUTH_DIR, BASE_URL, apiOk } from './helpers.js';

export const SHOTS_FILE = path.join(AUTH_DIR, 'shots.json');

const DAY = 86_400_000;
const isoDay = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

function photo(name) {
  const dir = process.env.SHOT_PHOTOS;
  const file = dir && path.join(dir, `${name}.jpg`);
  if (!file || !existsSync(file)) return undefined;
  return `data:image/jpeg;base64,${readFileSync(file).toString('base64')}`;
}

async function signIn(email, password) {
  const data = await apiOk('POST', '/auth/login', { body: { email, password } });
  return { email, password, access_token: data.access_token, user: data.user };
}

async function person(fullName, roles, phone) {
  const email = `demo.${fullName.split(' ')[0].toLowerCase()}@example.com`;
  const password = `Demo-${randomBytes(12).toString('base64url')}`;
  await apiOk('POST', '/auth/register', {
    body: { full_name: fullName, email, password, roles },
  });
  const account = await signIn(email, password);
  account.user = await apiOk('PUT', '/auth/me', {
    token: account.access_token,
    body: { phone_number: phone },
  });
  return account;
}

export default async function screenshotsSetup() {
  const host = new URL(BASE_URL).hostname;
  if (!['localhost', '127.0.0.1'].includes(host)) {
    throw new Error(`Screenshots are taken on this computer only, not on ${host}`);
  }
  const { E2E_ADMIN_EMAIL: adminEmail, E2E_ADMIN_PASSWORD: adminPassword } = process.env;
  if (!adminEmail || !adminPassword) throw new Error('Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD');

  const admin = await signIn(adminEmail, adminPassword);
  const users = await apiOk('GET', '/api/admin/users', { token: admin.access_token });
  const list = Array.isArray(users) ? users : (users.items ?? users.users);
  if (list.length !== 1) {
    throw new Error(`The stack must be empty: it has ${list.length} users. Use a fresh one.`);
  }

  const owner = await person('Nimal Perera', ['Land Owner'], '071 000 0001');
  const grower = await person('Sunil Jayawardena', ['Land Owner'], '071 000 0002');
  const trader = await person('Kumari Silva', ['Trader'], '071 000 0003');
  const dual = await person('Arun Selvam', ['Land Owner', 'Trader'], '071 000 0004');

  const farmOf = (who, farm_name, district, farm_size, soil_type, irrigation_type, extra) =>
    apiOk('POST', '/api/farms', {
      token: who.access_token,
      body: {
        farm_name,
        district,
        location: extra,
        farm_size,
        size_unit: 'acres',
        soil_type,
        irrigation_type,
        season: 'Maha',
        image_data: photo('farm'),
      },
    });
  const farm = await farmOf(
    owner,
    'Green Valley Farm',
    'Kandy',
    2.5,
    'Alluvial',
    'Rainfed',
    'Peradeniya',
  );
  const farm2 = await farmOf(
    owner,
    'Hill Terrace Plot',
    'Badulla',
    1.2,
    'Alluvial',
    'Rainfed',
    'Welimada',
  );
  const farm3 = await farmOf(
    grower,
    'Sunrise Fields',
    'Anuradhapura',
    4,
    'Alluvial',
    'Rainfed',
    'Medawachchiya',
  );

  const cropOf = (who, farmRow, crop_name, planted, days) =>
    apiOk('POST', '/api/crops', {
      token: who.access_token,
      body: {
        farm_id: farmRow.id,
        crop_name,
        crop_type: 'Vegetable',
        category: 'Vegetable',
        growth_stage: 'Vegetative',
        planting_date: isoDay(-planted),
        expected_harvest_date: isoDay(days - planted),
        status: 'Active',
        season: 'Maha',
      },
    });
  const tomato = await cropOf(owner, farm, 'Tomato', 35, 100);
  const carrot = await cropOf(owner, farm2, 'Carrot', 20, 90);
  const chilli = await cropOf(owner, farm, 'Chilli', 10, 120);
  const maize = await cropOf(grower, farm3, 'Maize', 50, 110);

  // Cultivation tracking, with the first tasks already done.
  async function track(who, crop, farmRow, planted) {
    const session = await apiOk('POST', '/cultivation', {
      token: who.access_token,
      body: {
        user_id: String(who.user.id),
        crop: crop.crop_name,
        planting_date: isoDay(-planted),
        district: farmRow.district,
        crop_id: crop.id,
        farm_id: farmRow.id,
      },
    });
    const done = Object.values(session.tasks)
      .filter((t) => t.scheduled_date < isoDay(-3))
      .slice(0, 8);
    for (const task of done) {
      await apiOk(
        'PUT',
        `/cultivation/${who.user.id}/${session.id}/task/${encodeURIComponent(task.id)}`,
        { token: who.access_token, body: { status: 'done' } },
      );
    }
  }
  await track(owner, tomato, farm, 35);
  await track(owner, carrot, farm2, 20);
  await track(grower, maize, farm3, 50);

  const list_ = (who, crop_name, quantity, price_per_unit, location, extra = {}) =>
    apiOk('POST', '/api/marketplace/listings', {
      token: who.access_token,
      body: {
        crop_name,
        crop_type: 'Vegetable',
        quantity,
        unit: 'kg',
        price_per_unit,
        location,
        description: 'Freshly harvested, sorted and ready for collection.',
        image: photo(crop_name.split(' ').pop().toLowerCase()),
        ...extra,
      },
    });
  const tomatoes = await list_(owner, 'Tomato', 400, 220, 'Kandy');
  const carrots = await list_(owner, 'Carrot', 250, 180, 'Badulla');
  const chillies = await list_(owner, 'Green Chilli', 120, 450, 'Kandy');
  const onions = await list_(grower, 'Big Onion', 800, 260, 'Anuradhapura');
  const corn = await list_(grower, 'Maize', 1000, 140, 'Anuradhapura');
  await list_(grower, 'Okra', 150, 190, 'Anuradhapura');
  await list_(dual, 'Beetroot', 200, 170, 'Nuwara Eliya');
  await list_(dual, 'Capsicum', 90, 520, 'Nuwara Eliya');
  await list_(trader, 'Organic NPK Fertiliser', 60, 950, 'Colombo', {
    listing_type: 'product',
    crop_type: 'Fertilizer',
    unit: 'pack',
    image: undefined,
  });

  // Orders in every state.
  const order = (listing, requested_quantity, proposed_price, buyer_note, buyer = trader) =>
    apiOk('POST', '/api/marketplace/orders', {
      token: buyer.access_token,
      body: { listing_id: listing.id, requested_quantity, proposed_price, buyer_note },
    });
  const status = (who, o, body) =>
    apiOk('PUT', `/api/marketplace/orders/${o.id}/status`, { token: who.access_token, body });
  const note = (who, o, message, proposed_price) =>
    apiOk('POST', `/api/marketplace/orders/${o.id}/negotiation`, {
      token: who.access_token,
      body: { message, proposed_price },
    });
  const pay = (o) =>
    apiOk('POST', `/api/marketplace/orders/${o.id}/payment/simulate`, {
      token: trader.access_token,
    });

  async function completed(seller, listing, quantity, price, score, comment) {
    const o = await order(listing, quantity, price, 'Weekly supply for our shop.');
    await status(seller, o, { status: 'Confirmed' });
    await pay(o);
    await status(seller, o, { status: 'Delivered' });
    await status(trader, o, { status: 'Completed' });
    await apiOk('POST', `/api/ratings/orders/${o.id}`, {
      token: trader.access_token,
      body: { score, comment },
    });
  }
  await completed(owner, carrots, 40, 180, 5, 'Very fresh, delivered on time.');
  await completed(grower, onions, 100, 255, 4, 'Good quality.');
  await completed(owner, tomatoes, 60, 215, 5, 'Excellent tomatoes.');

  const paid = await order(chillies, 20, 440, 'Collecting on Friday.');
  await status(owner, paid, { status: 'Confirmed' });
  await pay(paid);

  const confirmed = await order(corn, 150, 135, 'Please keep these dry.');
  await status(grower, confirmed, { status: 'Confirmed' });

  const talking = await order(tomatoes, 100, 200, 'Can you do Rs. 200 for 100 kg?');
  await note(owner, talking, 'I can do Rs. 210 if you collect this week.', 210);
  await note(trader, talking, 'Friday morning works. Is that fine?');
  await note(owner, talking, 'Yes, Friday is fine.');

  await order(carrots, 30, 175, 'Need them before the weekend.');

  const feedback = (who, subject, message, type = 'feedback') =>
    apiOk('POST', '/api/contact/submit-feedback', {
      token: who.access_token,
      body: { type, subject, message },
    });
  await feedback(owner, 'Planting dates', 'When is the best time to plant paddy in Kandy?');
  await feedback(trader, 'Delivery note', 'It would help to see the pickup address.', 'complaint');

  // A few admin actions, so the activity log has something in it.
  const asAdmin = (method, url, body) => apiOk(method, url, { token: admin.access_token, body });
  await asAdmin('PATCH', `/api/admin/users/${grower.user.id}`, { is_suspended: true });
  await asAdmin('PATCH', `/api/admin/users/${grower.user.id}`, { is_suspended: false });
  const open = await asAdmin('GET', '/api/admin/feedback');
  const question = (Array.isArray(open) ? open : open.items).find(
    (f) => f.subject === 'Planting dates',
  );
  await asAdmin('POST', `/api/admin/feedback/${question.id}/reply`, {
    reply: 'Sow at the start of the Maha rains, from late September.',
  });
  await feedback(grower, 'Weather page', 'The 7-day forecast helps me plan spraying.');

  mkdirSync(AUTH_DIR, { recursive: true });
  writeFileSync(
    SHOTS_FILE,
    JSON.stringify({
      admin,
      owner,
      trader,
      dual,
      farmId: farm.id,
      cropId: chilli.id,
    }),
  );
}
