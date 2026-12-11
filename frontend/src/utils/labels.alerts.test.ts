// The bell text for the messages the server sends on its own (backend/app/services/alerts.py).
import { describe, expect, it } from 'vitest';

import { alertIcon, notificationBody, notificationTitle } from './labels';

const TITLES = [
  'Heavy rain tomorrow — Kandy',
  'Very hot weather — Kandy',
  'Dry spell — Kandy',
  'Blight risk — Kandy',
  'Heavy rain within hours — Kandy',
  'Order expiring soon — Chilli',
  'New listings this week',
];

const BODIES = [
  'About 45 mm of rain is forecast. Do not apply fertiliser today.',
  'Up to 36°C is forecast. Water early in the morning or in the evening.',
  'Less than 5 mm of rain in the last 14 days. Check that your crops have enough water.',
  'Very humid days. Check leaves for spots and keep them dry.',
  'About 24 mm in 3 hours is forecast. Check your drains.',
  'It will be cancelled within a day unless you respond.',
  '3 new listings match what you buy: Chilli, Okra',
  '1 new listing matches what you buy: Chilli',
];

const IN_SCRIPT = { si: /[඀-෿]/, ta: /[஀-௿]/ };

describe.each(['si', 'ta'] as const)('alert text in %s', (lang) => {
  it.each(TITLES)('translates the title %s', (title) => {
    expect(notificationTitle(title, lang)).toMatch(IN_SCRIPT[lang]);
  });

  it.each(BODIES)('translates the body %s', (body) => {
    expect(notificationBody(body, lang)).toMatch(IN_SCRIPT[lang]);
  });

  it('names the district in that language and keeps the figures', () => {
    expect(notificationTitle('Dry spell — Kandy', lang)).not.toContain('Kandy');
    expect(notificationBody(BODIES[2]!, lang)).toContain('14');
    expect(notificationBody(BODIES[6]!, lang)).toContain('Chilli, Okra');
  });
});

it('gives every kind of alert its own icon', () => {
  const types = [
    'weather_rain',
    'weather_heat',
    'weather_dry',
    'weather_blight',
    'weather_storm_danger',
    'order_expiring',
    'trader_digest',
  ];
  expect(new Set(types.map(alertIcon)).size).toBe(types.length);
  expect(types.map(alertIcon)).not.toContain('🔔');
});
