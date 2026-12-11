import type { components } from '../types/api.backend';

const API_BASE_URL: string = import.meta.env.VITE_API_URL || '';
export const ML_BASE_URL: string = import.meta.env.VITE_ML_URL || '';

// Every shape below comes from the backend's OpenAPI schema (npm run gen:api), so a
// renamed or removed field in the API stops the type check instead of a page.
type Schemas = components['schemas'];
export type User = Schemas['UserRead'];
export type UserRole = Schemas['UserRole'];
export type AuthResponse = Schemas['AuthResponse'];
export type MfaChallenge = Schemas['MfaChallenge'];
export type MfaStatus = Schemas['MfaStatus'];
export type MfaSetup = Schemas['MfaSetup'];
export type RegisterResponse = Schemas['RegisterResponse'];
export type PasswordChangeResponse = Schemas['PasswordChangeResponse'];
export type Notification = Schemas['NotificationRead'];
export type UserRegisterPayload = Schemas['UserRegister'];
export type UserLoginPayload = Schemas['UserLogin'];
export type UserUpdatePayload = Schemas['UserUpdate'];
export type PasswordChangePayload = Schemas['PasswordChange'];
export type FeedbackPayload = Schemas['FeedbackCreate'];
export type Jobs = Schemas['JobsRead'];

// What the browser keeps under smartagri_user. It is parsed from storage, so any field
// may be missing (an older sign-in, or a hand-edited entry).
export type StoredUser = Partial<User>;
export type AuthSession = { token: string | null; user: StoredUser | null };

// The access token lives only in this variable. A script that reads localStorage finds
// no token, and the refresh token is an httpOnly cookie that scripts cannot read at all.
// The price is that a reload starts with no token: restoreSession() gets one before the
// app renders.
let accessToken: string | null = null;

// Sent with every refresh and logout. A page on another site can make the browser send
// the cookie but cannot add this header (the server checks it, and the Origin).
const CSRF_HEADERS = { 'X-Requested-With': 'smartagri' };

// The OpenAPI schema gives no response model for the endpoints below, so these shapes are
// written by hand from the routers (api/auth.py, routers/admin.py, routers/notifications.py).
// If one of those routers changes what it returns, change the type here too.
export type MessageResponse = { message: string };
export type FeedbackSubmitted = { id: number; status: string };
export type OkResponse = { ok: boolean };
// A 204 answer has no body; the request helper hands back an empty object.
export type EmptyResponse = Record<string, never>;

export type RequestOptions = Omit<RequestInit, 'body'> & { body?: BodyInit | null };
type ErrorDetail = unknown;
type ApiError = { detail?: ErrorDetail; message?: string; error?: string };

//jwt token backend ekata yawana hama request ekatam alawala yawanne meken
export async function fetchBackendHealth(): Promise<{ status?: string }> {
  const response = await fetch(`${API_BASE_URL}/health`);
  if (!response.ok) throw new Error('Unable to reach SmartAgri backend');
  return response.json();
}

// One refresh at a time: every request that gets a 401 while a refresh is in
// flight waits for that same refresh instead of logging the user out.
let _refreshPromise: Promise<boolean> | null = null;

function _refreshOnce(): Promise<boolean> {
  if (!_refreshPromise) {
    _refreshPromise = _doRefresh().finally(() => {
      _refreshPromise = null;
    });
  }
  return _refreshPromise;
}

type RefreshOutcome = 'ok' | 'denied' | 'unreachable';

async function _callRefresh(): Promise<RefreshOutcome> {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: CSRF_HEADERS,
    });
    if (!res.ok) return 'denied';
    const data: Schemas['RefreshResponse'] = await res.json();
    accessToken = data.access_token;
    return 'ok';
  } catch {
    return 'unreachable';
  }
}

async function _doRefresh(): Promise<boolean> {
  return (await _callRefresh()) === 'ok';
}

// Runs once before the app renders. With a remembered user it asks for a new access
// token. A refusal means the sign-in is over (expired, signed out elsewhere, or a
// reused token), so the remembered user goes too. No answer at all (offline) keeps the
// user; the first request then refreshes or signs out.
export async function restoreSession(): Promise<void> {
  // Tokens an older version kept in localStorage: remove them, they are not used any more.
  localStorage.removeItem('smartagri_token');
  localStorage.removeItem('smartagri_refresh');
  if (!localStorage.getItem('smartagri_user')) return;
  if ((await _callRefresh()) === 'denied') clearAuthSession();
}

// FastAPI reports invalid input as a list of {loc, msg}; turn it into a
// sentence a person can read instead of showing the raw JSON.
export function errorMessage(detail: ErrorDetail, fallback = 'Request failed'): string {
  if (!detail) return fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item: unknown) => {
        if (typeof item === 'string') return item;
        const { loc, msg: rawMsg } = (item ?? {}) as { loc?: unknown; msg?: unknown };
        const field = Array.isArray(loc)
          ? loc
              .filter((p) => !['body', 'query', 'path'].includes(p))
              .join('.')
              .replace(/_/g, ' ')
          : '';
        const msg = String(rawMsg ?? '').replace(/^Value error, /, '');
        return field ? `${field}: ${msg}` : msg;
      })
      .filter(Boolean);
    return parts.length ? parts.join('; ') : fallback;
  }
  return JSON.stringify(detail);
}

// Authenticated request against either service (main backend or ML service).
async function requestTo<T = unknown>(
  baseUrl: string,
  path: string,
  options: RequestOptions = {},
  _retry = true,
): Promise<T> {
  const { token } = getAuthSession();
  const response = await fetch(`${baseUrl}${path}`, {
    // The sign-in and password-change answers set the refresh cookie, which a page on
    // another origin (local development) only accepts when the request says "include".
    credentials: baseUrl === API_BASE_URL ? 'include' : 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });

  const data: ApiError & Record<string, unknown> = await response.json().catch(() => ({}));

  if (response.status === 401) {
    // Try to refresh once before giving up
    if (_retry && path !== '/auth/refresh') {
      if (await _refreshOnce()) return requestTo<T>(baseUrl, path, options, false);
    }
    const msg = String(data?.detail ?? data?.message ?? 'Session expired. Please log in again.');
    if (window.location.pathname !== '/login') {
      clearAuthSession();
      window.location.href = '/login';
    }
    throw new Error(msg);
  }

  // An imported account that still has its shared password (see mustChangeFrom).
  if (response.status === 403 && data?.detail === 'PASSWORD_CHANGE_REQUIRED') {
    const { user } = getAuthSession();
    if (user) updateUserInSession({ ...user, must_change_password: true });
    if (mustChangeFrom(window.location.pathname)) window.location.href = CHANGE_PASSWORD_PATH;
  }

  if (!response.ok) {
    throw new Error(errorMessage(data?.detail ?? data?.message ?? data?.error));
  }

  return data as T;
}

function request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  return requestTo<T>(API_BASE_URL, path, options);
}

export { request, requestTo };

export function createWsTicket(): Promise<{ ticket: string }> {
  return request('/api/ws-ticket', { method: 'POST' });
}

// The API's address with ws(s) for http(s). An empty API address means this page's own.
export function liveSocketUrl(): string {
  const url = new URL('/ws', API_BASE_URL || window.location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

// The sign-in response, or the pieces of it a page rebuilds after a profile or password change.
export type SessionInput = {
  access_token: string;
  user: StoredUser;
};

export function saveAuthSession({ access_token, user }: SessionInput): void {
  accessToken = access_token;
  localStorage.setItem('smartagri_user', JSON.stringify(user));
}

export function getAuthSession(): AuthSession {
  const token = accessToken;
  const rawUser = localStorage.getItem('smartagri_user');
  let user: StoredUser | null = null;
  try {
    user = rawUser ? (JSON.parse(rawUser) as StoredUser) : null;
  } catch {
    // A damaged entry must not crash every page that reads the session.
    user = null;
  }
  return { token, user };
}

// Forgets the session in this tab. Use it when the server has already ended the sign-in.
// What must stop when the sign-in ends (the live-update socket).
const sessionCleared = new Set<() => void>();
export function onSessionCleared(listener: () => void): void {
  sessionCleared.add(listener);
}

export function clearAuthSession(): void {
  sessionCleared.forEach((listener) => listener());
  accessToken = null;
  localStorage.removeItem('smartagri_user');
  localStorage.removeItem('sa-active-role');
}

// The sign-out button: forget the session here at once, and tell the server to end it so
// the refresh cookie stops working. keepalive lets the request finish even if the page
// navigates away straight after.
export function logout(): void {
  clearAuthSession();
  fetch(`${API_BASE_URL}/auth/logout`, {
    method: 'POST',
    credentials: 'include',
    headers: CSRF_HEADERS,
    keepalive: true,
  }).catch(() => {});
}

// Returns the role the user is currently acting as.
// For dual-role users this is set by RoleSelectPage; for single-role it falls back to user.role.
export function getActiveRole(): string | null {
  const stored = localStorage.getItem('sa-active-role');
  if (stored) return stored;
  const { user } = getAuthSession();
  return user?.role ?? null;
}

export const ACTIVE_ROLE_EVENT = 'sa-active-role-change';

export function setActiveRole(role: string): void {
  localStorage.setItem('sa-active-role', role);
  // Components outside the one that switched roles (e.g. the Navbar) re-read the role on this event.
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(ACTIVE_ROLE_EVENT));
}

export function getUserRoles(): string[] {
  const { user } = getAuthSession();
  if (!user) return [];
  return user.roles?.length ? user.roles : user.role ? [user.role] : [];
}

export function isDualRole(): boolean {
  return getUserRoles().length > 1;
}

export const CHANGE_PASSWORD_PATH = '/change-password'; // allow-secret

// The pages an account that must change its password may still open: the
// change itself, help, contact, and the signed-out account pages.
const OPEN_PATHS = [
  CHANGE_PASSWORD_PATH,
  '/help',
  '/contact',
  '/login',
  '/register',
  '/verify-code',
  '/forgot-password',
  '/reset-password',
];

// True when this page has to send the signed-in person to the password change.
export function mustChangeFrom(pathname: string): boolean {
  const { token, user } = getAuthSession();
  return (
    Boolean(token && user?.must_change_password) &&
    !OPEN_PATHS.includes(pathname.replace(/\/+$/, '').toLowerCase())
  );
}

export function registerUser(payload: UserRegisterPayload) {
  return request<RegisterResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// An admin with an authenticator app gets a challenge first (no token, no cookie yet) and
// finishes with loginWithCode().
export function loginUser(payload: UserLoginPayload) {
  return request<AuthResponse | MfaChallenge>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function isMfaChallenge(response: AuthResponse | MfaChallenge): response is MfaChallenge {
  return 'mfa_required' in response && response.mfa_required === true;
}

export function loginWithCode(mfa_token: string, code: string) {
  return request<AuthResponse>('/auth/login/mfa', {
    method: 'POST',
    body: JSON.stringify({ mfa_token, code }),
  });
}

// ── Admin authenticator app ──
export function fetchMfaStatus() {
  return request<MfaStatus>('/auth/mfa');
}
export function startMfaSetup() {
  return request<MfaSetup>('/auth/mfa/setup', { method: 'POST' });
}
export function enableMfa(code: string) {
  return request<{ recovery_codes: string[] }>('/auth/mfa/enable', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}
export function disableMfa(password: string, code: string) {
  return request<EmptyResponse>('/auth/mfa/disable', {
    method: 'POST',
    body: JSON.stringify({ password, code }),
  });
}

export function resendVerificationEmail(email: string) {
  return request<MessageResponse>(`/auth/resend-verification?email=${encodeURIComponent(email)}`, {
    method: 'POST',
  });
}

export function verifyEmail(email: string, code: string) {
  return request<MessageResponse>('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ email, code }),
  });
}

export function forgotPassword(email: string) {
  return request<MessageResponse>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function resetPassword(token: string, new_password: string) {
  return request<MessageResponse>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, new_password }),
  });
}

export function updateUserProfile(payload: UserUpdatePayload) {
  return request<User>('/auth/me', { method: 'PUT', body: JSON.stringify(payload) });
}

export function changePassword(payload: PasswordChangePayload) {
  return request<PasswordChangeResponse>('/auth/me/password', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/** The account as the server has it now. */
export function fetchMe() {
  return request<User>('/auth/me');
}

/** Asks for deletion after the 7-day wait; the user stays signed in. */
export function deleteAccount() {
  return request<User>('/auth/me', { method: 'DELETE' });
}

/** The language e-mails to the signed-in user are written in. */
export function updateLanguage(language: 'en' | 'si' | 'ta') {
  return request<User>('/auth/me/language', {
    method: 'PUT',
    body: JSON.stringify({ language }),
  });
}

/** Alerts, reminders and weekly summaries by e-mail. Other mail is always sent. */
export function updateEmailAlerts(emailAlerts: boolean) {
  return request<User>('/auth/me/email-alerts', {
    method: 'PUT',
    body: JSON.stringify({ email_alerts: emailAlerts }),
  });
}

export function keepAccount() {
  return request<User>('/auth/me/keep', { method: 'POST' });
}

export function updateUserInSession(user: StoredUser): void {
  localStorage.setItem('smartagri_user', JSON.stringify(user));
  window.dispatchEvent(new Event('smartagri-user'));
}

export function updateUserAvatar(profile_image: string | null) {
  return request<User>('/auth/me', { method: 'PUT', body: JSON.stringify({ profile_image }) });
}

export function submitFeedback(payload: FeedbackPayload) {
  return request<FeedbackSubmitted>('/api/admin/submit-feedback', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// Admin API helpers
export function adminRequest<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  return request<T>(`/api/admin${path}`, options);
}

export function fetchJobs() {
  return adminRequest<Jobs>('/jobs');
}

// ── Notifications ─────────────────────────────────────────────────────────────
export function fetchNotifications() {
  return request<Notification[]>('/api/notifications');
}
export function markNotificationRead(id: number) {
  return request<OkResponse>(`/api/notifications/${id}/read`, { method: 'POST' });
}
export function markAllNotificationsRead() {
  return request<OkResponse>('/api/notifications/read-all', { method: 'POST' });
}

// ── Download my data ──────────────────────────────────────────────────────────
export async function downloadMyData(): Promise<void> {
  const download = () =>
    fetch(`${API_BASE_URL}/auth/me/export`, {
      headers: { Authorization: `Bearer ${getAuthSession().token}` },
    });
  let response = await download();
  if (response.status === 401 && (await _refreshOnce())) response = await download();
  if (!response.ok) throw new Error('Export failed');
  const url = URL.createObjectURL(await response.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'smartagri-my-data.json';
  a.click();
  URL.revokeObjectURL(url);
}

// ── Admin exports ─────────────────────────────────────────────────────────────
export async function downloadAdminCSV(type: string): Promise<void> {
  const download = () =>
    fetch(`${API_BASE_URL}/api/admin/export/${type}.csv`, {
      headers: { Authorization: `Bearer ${getAuthSession().token}` },
    });
  let response = await download();
  // An export is often the first click after the page has sat open for a while.
  if (response.status === 401 && (await _refreshOnce())) response = await download();
  if (!response.ok) throw new Error('Export failed');
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `smartagri_${type}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
