// Audit phase 5 (M10b): wording that read as generated, made-up numbers shown as if
// they were live, one name per thing, and help for features that no longer exist.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => readFileSync(join(SRC, file), 'utf8');
const sources = readdirSync(SRC, { recursive: true })
  .map(String)
  .filter((f) => /\.(jsx?|tsx?)$/.test(f) && !/\.test\./.test(f) && !/\.d\.ts$/.test(f));

describe('home hero', () => {
  const home = read('pages/HomePage.jsx');
  it('has no floating cards with made-up numbers', () => {
    expect(home).not.toMatch(/home-float-card|cardSoil|cardWeather|cardCrop|soilScore/);
  });
  it('has no hype line', () => {
    expect(home).not.toMatch(/AI-POWERED AGRICULTURE|Empowering Farmers|Enriching /);
  });
});

describe('login page', () => {
  const login = read('pages/LoginPage.jsx');
  it('reads plainly', () => {
    expect(login).not.toMatch(/Welcome Back!|journey towards|Email Address|Login →/);
  });
  it('uses no emoji as a field icon', () => {
    expect(login).not.toContain('📧');
  });
});

describe('one name per thing (en)', () => {
  it('says "Log in" and "Log out", never Login/Logout/Log In/Log Out as a label', () => {
    const bad = sources.filter((f) => /:\s*['"](Login|Logout|Log In|Log Out)['"]/.test(read(f)));
    expect(bad).toEqual([]);
  });
  it('calls the marketplace "Marketplace", not AgriMarket', () => {
    expect(read('pages/MarketplacePage.jsx')).not.toContain('AgriMarket');
    expect(read('pages/marketplace/messages.js')).not.toContain('AgriMarket');
    expect(read('data/translations.js')).not.toContain('AgriMarket');
  });
  it('calls the crop guidance page "Crop Guidance" in the sidebar, not Advisories', () => {
    expect(read('components/LandOwnerLayout.jsx')).not.toMatch(/advisories/i);
    expect(read('data/translations.js')).not.toContain('Use the Advisories section');
  });
});

describe('help matches what the app can do', () => {
  it('does not mention accounts an administrator creates from a list', () => {
    expect(read('pages/PublicHelpPage.jsx')).not.toMatch(
      /administrator create|password you were given/,
    );
  });
  it('the admin tour no longer says "Add a user"', () => {
    expect(read('pages/admin/AdminDashboard.jsx')).not.toContain('Add a user');
  });
});

describe('every admin label is in title case or a single word', () => {
  it('Scheduled Jobs, like Activity Log and All Farms', () => {
    expect(read('components/AdminLayout.jsx')).not.toContain("'Scheduled jobs'");
  });
});
