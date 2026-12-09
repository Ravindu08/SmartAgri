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
} from './api';

beforeEach(() => localStorage.clear());

// ── getAuthSession ─────────────────────────────────────────────────────────────

describe('getAuthSession', () => {
  it('returns null token and user when storage is empty', () => {
    const { token, user } = getAuthSession();
    expect(token).toBeNull();
    expect(user).toBeNull();
  });

  it('returns stored token and parsed user object', () => {
    const u = { id: 1, email: 'lo@test.com', role: 'Land Owner', roles: ['Land Owner'] };
    localStorage.setItem('smartagri_token', 'mytoken');
    localStorage.setItem('smartagri_user', JSON.stringify(u));
    const { token, user } = getAuthSession();
    expect(token).toBe('mytoken');
    expect(user?.email).toBe('lo@test.com');
  });
});

// ── saveAuthSession ───────────────────────────────────────────────────────────

describe('saveAuthSession', () => {
  it('stores access token, refresh token, and user', () => {
    const u = { id: 2, email: 'tr@test.com', role: 'Trader' as const, roles: ['Trader'] };
    saveAuthSession({ access_token: 'acc', refresh_token: 'ref', user: u });
    expect(localStorage.getItem('smartagri_token')).toBe('acc');
    expect(localStorage.getItem('smartagri_refresh')).toBe('ref');
    expect(JSON.parse(localStorage.getItem('smartagri_user') ?? '{}').email).toBe('tr@test.com');
  });

  it('skips refresh token when not provided', () => {
    const u = { id: 3, email: 'x@x.com', role: 'Land Owner' as const, roles: ['Land Owner'] };
    saveAuthSession({ access_token: 'acc2', user: u });
    expect(localStorage.getItem('smartagri_refresh')).toBeNull();
  });
});

// ── clearAuthSession ──────────────────────────────────────────────────────────

describe('clearAuthSession', () => {
  it('removes all four auth keys', () => {
    localStorage.setItem('smartagri_token', 't');
    localStorage.setItem('smartagri_refresh', 'r');
    localStorage.setItem('smartagri_user', '{}');
    localStorage.setItem('sa-active-role', 'Trader');
    clearAuthSession();
    expect(localStorage.getItem('smartagri_token')).toBeNull();
    expect(localStorage.getItem('smartagri_refresh')).toBeNull();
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
