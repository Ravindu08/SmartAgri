/**
 * Frontend unit tests — pure logic helpers from api.ts
 * Run with: npm run test (in frontend/)
 *
 * Uses Vitest in Node environment. No DOM or network calls needed.
 * import.meta.env is handled by Vitest's Vite transform; missing VITE_* vars default to ''.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// ── localStorage stub (Node has no localStorage) ─────────────────────────────
// Must be set before any test function runs. api.ts only reads localStorage
// inside function bodies (not at module load), so this timing is safe.
const _store: Record<string, string> = {};
vi.stubGlobal('localStorage', {
  getItem: (k: string) => _store[k] ?? null,
  setItem: (k: string, v: unknown) => {
    _store[k] = String(v);
  },
  removeItem: (k: string) => {
    delete _store[k];
  },
  clear: () => {
    Object.keys(_store).forEach((k) => delete _store[k]);
  },
});

import {
  getAuthSession,
  saveAuthSession,
  clearAuthSession,
  getActiveRole,
  getUserRoles,
  isDualRole,
  errorMessage,
  mustChangeFrom,
  restoreSession,
  logout,
} from './api';

beforeEach(() => {
  localStorage.clear();
  clearAuthSession();
});

// ── getAuthSession ─────────────────────────────────────────────────────────────

describe('getAuthSession', () => {
  it('returns null token and user when storage is empty', () => {
    const { token, user } = getAuthSession();
    expect(token).toBeNull();
    expect(user).toBeNull();
  });

  it('returns the in-memory token and the parsed stored user', () => {
    const u = { id: 1, email: 'lo@test.com', role: 'Land Owner' as const, roles: ['Land Owner'] };
    saveAuthSession({ access_token: 'mytoken', user: u });
    const { token, user } = getAuthSession();
    expect(token).toBe('mytoken');
    expect(user?.email).toBe('lo@test.com');
  });
});

// ── saveAuthSession ───────────────────────────────────────────────────────────

describe('saveAuthSession', () => {
  it('keeps the access token in memory only and the user in localStorage', () => {
    const u = { id: 2, email: 'tr@test.com', role: 'Trader' as const, roles: ['Trader'] };
    saveAuthSession({ access_token: 'acc', user: u });
    expect(getAuthSession().token).toBe('acc');
    expect(JSON.stringify(_store)).not.toContain('acc');
    expect(localStorage.getItem('smartagri_token')).toBeNull();
    expect(localStorage.getItem('smartagri_refresh')).toBeNull();
    expect(JSON.parse(localStorage.getItem('smartagri_user') ?? '{}').email).toBe('tr@test.com');
  });
});

// ── clearAuthSession ──────────────────────────────────────────────────────────

describe('clearAuthSession', () => {
  it('forgets the token, the user and the active role', () => {
    saveAuthSession({ access_token: 't', user: { id: 1 } });
    localStorage.setItem('sa-active-role', 'Trader');
    clearAuthSession();
    expect(getAuthSession().token).toBeNull();
    expect(localStorage.getItem('smartagri_user')).toBeNull();
    expect(localStorage.getItem('sa-active-role')).toBeNull();
  });
});

// ── getActiveRole ─────────────────────────────────────────────────────────────

describe('getActiveRole', () => {
  it('returns the stored active role when set', () => {
    localStorage.setItem('sa-active-role', 'Trader');
    expect(getActiveRole()).toBe('Trader');
  });

  it('falls back to user.role when no active role is stored', () => {
    const u = { id: 1, email: 'lo@test.com', role: 'Land Owner', roles: ['Land Owner'] };
    localStorage.setItem('smartagri_user', JSON.stringify(u));
    expect(getActiveRole()).toBe('Land Owner');
  });

  it('returns null when nothing is stored', () => {
    expect(getActiveRole()).toBeNull();
  });
});

// ── getUserRoles ──────────────────────────────────────────────────────────────

describe('getUserRoles', () => {
  it('returns empty array when not logged in', () => {
    expect(getUserRoles()).toEqual([]);
  });

  it('returns user.roles array for multi-role users', () => {
    const u = { id: 1, role: 'Land Owner', roles: ['Land Owner', 'Trader'] };
    localStorage.setItem('smartagri_user', JSON.stringify(u));
    expect(getUserRoles()).toEqual(['Land Owner', 'Trader']);
  });

  it('falls back to [user.role] when user.roles is empty', () => {
    const u = { id: 2, role: 'Trader', roles: [] };
    localStorage.setItem('smartagri_user', JSON.stringify(u));
    expect(getUserRoles()).toEqual(['Trader']);
  });
});

// ── isDualRole ────────────────────────────────────────────────────────────────

describe('isDualRole', () => {
  it('returns true when user has two roles', () => {
    const u = { id: 1, role: 'Land Owner', roles: ['Land Owner', 'Trader'] };
    localStorage.setItem('smartagri_user', JSON.stringify(u));
    expect(isDualRole()).toBe(true);
  });

  it('returns false for single-role users', () => {
    const u = { id: 2, role: 'Trader', roles: ['Trader'] };
    localStorage.setItem('smartagri_user', JSON.stringify(u));
    expect(isDualRole()).toBe(false);
  });
});

// ── errorMessage ───────────────────────────────────────────────────────────────

describe('errorMessage', () => {
  it('passes a plain string through', () => {
    expect(errorMessage('Email is already registered')).toBe('Email is already registered');
  });

  it('turns a validation error list into readable text', () => {
    const detail = [
      { loc: ['body', 'price_per_unit'], msg: 'Input should be greater than 0' },
      { loc: ['body', 'crop_name'], msg: 'String should have at least 1 character' },
    ];
    expect(errorMessage(detail)).toBe(
      'price per unit: Input should be greater than 0; crop name: String should have at least 1 character',
    );
  });

  it('falls back when there is nothing to show', () => {
    expect(errorMessage(undefined)).toBe('Request failed');
    expect(errorMessage([])).toBe('Request failed');
  });
});

describe('getAuthSession with damaged storage', () => {
  it('returns no user instead of throwing', () => {
    localStorage.setItem('smartagri_user', '{not json');
    expect(getAuthSession().user).toBeNull();
  });
});

describe('mustChangeFrom', () => {
  const flagged = {
    access_token: 't',
    user: { role: 'Trader' as const, must_change_password: true },
  };

  it('sends a flagged account away from the app but not from help or contact', () => {
    saveAuthSession(flagged);
    expect(mustChangeFrom('/trader/dashboard')).toBe(true);
    expect(mustChangeFrom('/')).toBe(true);
    for (const open of ['/change-password', '/help', '/contact/', '/login']) {
      expect(mustChangeFrom(open), open).toBe(false);
    }
  });

  it('leaves everyone else alone', () => {
    expect(mustChangeFrom('/')).toBe(false);
    saveAuthSession({
      access_token: 't',
      user: { role: 'Trader' as const, must_change_password: false },
    });
    expect(mustChangeFrom('/trader/dashboard')).toBe(false);
  });
});

// ── restoreSession and logout (the refresh cookie) ───────────────────────────

describe('restoreSession', () => {
  const user = { id: 1, email: 'a@b.c', role: 'Trader' as const, roles: ['Trader'] };
  const respond = (status: number, body: unknown = {}) =>
    vi.fn().mockResolvedValue({ ok: status < 400, status, json: async () => body });

  it('gets an access token with the cookie and the CSRF header', async () => {
    localStorage.setItem('smartagri_user', JSON.stringify(user));
    const fetchMock = respond(200, { access_token: 'fresh' });
    vi.stubGlobal('fetch', fetchMock);
    await restoreSession();
    expect(getAuthSession().token).toBe('fresh');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toContain('/auth/refresh');
    expect(init.credentials).toBe('include');
    expect(init.headers['X-Requested-With']).toBe('smartagri');
    expect(init.body).toBeUndefined(); // the token travels in the cookie, not the body
  });

  it('removes tokens an older version left in localStorage', async () => {
    localStorage.setItem('smartagri_token', 'old');
    localStorage.setItem('smartagri_refresh', 'old');
    vi.stubGlobal('fetch', respond(200));
    await restoreSession();
    expect(localStorage.getItem('smartagri_token')).toBeNull();
    expect(localStorage.getItem('smartagri_refresh')).toBeNull();
  });

  it('does nothing when nobody was signed in', async () => {
    const fetchMock = respond(200);
    vi.stubGlobal('fetch', fetchMock);
    await restoreSession();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forgets the user when the server refuses', async () => {
    localStorage.setItem('smartagri_user', JSON.stringify(user));
    vi.stubGlobal('fetch', respond(401));
    await restoreSession();
    expect(localStorage.getItem('smartagri_user')).toBeNull();
    expect(getAuthSession().token).toBeNull();
  });

  it('keeps the user when the server cannot be reached', async () => {
    localStorage.setItem('smartagri_user', JSON.stringify(user));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    await restoreSession();
    expect(localStorage.getItem('smartagri_user')).not.toBeNull();
  });
});

describe('logout', () => {
  it('forgets the session at once and tells the server', () => {
    saveAuthSession({ access_token: 't', user: { id: 1 } });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    vi.stubGlobal('fetch', fetchMock);
    logout();
    expect(getAuthSession().token).toBeNull();
    expect(localStorage.getItem('smartagri_user')).toBeNull();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toContain('/auth/logout');
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', keepalive: true });
    expect(init.headers['X-Requested-With']).toBe('smartagri');
  });
});
