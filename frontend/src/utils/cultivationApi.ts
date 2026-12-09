import type { components } from '../types/api.ml';
import { ML_BASE_URL, requestTo } from '../services/api';

type MlSchemas = components['schemas'];
export type StartCultivationPayload = MlSchemas['StartCultivationRequest'];
export type TaskStatusPayload = MlSchemas['TaskStatusUpdate'];

// The ML service declares no response models for these endpoints, so the shapes below are
// written by hand from ml_service/cultivation/routes.py. Only the fields the app relies
// on are listed; the service adds more (translated titles, dates, photos).
export type CultivationTask = {
  id?: string;
  status: string;
  [field: string]: unknown;
};
export type CultivationSession = {
  id: string;
  crop?: string;
  crop_id?: string | null;
  farm_id?: string | null;
  planting_date?: string;
  status: string;
  tasks?: Record<string, CultivationTask>;
  [field: string]: unknown;
};
export type CultivationList = { sessions: CultivationSession[] };
type CropRef = {
  id?: string | number | null;
  farm_id?: string | number | null;
  crop_name?: string;
  planting_date?: string | null;
};

// Cultivation endpoints live on the ML service (port 8001) and require the
// logged-in user's token, so they go through the shared authenticated request.
// ML_BASE_URL is empty in dev, so Vite's proxy forwards /cultivation → port 8001.
function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const opts: { method: string; body?: string } = { method };
  if (body !== undefined) opts.body = JSON.stringify(body);
  return requestTo<T>(ML_BASE_URL, path, opts);
}

export const startCultivation = (
  userId: string,
  crop: string,
  plantingDate: string,
  district?: string | null,
  cropId?: string | null,
  farmId?: string | null,
) =>
  req<CultivationSession>('POST', '/cultivation', {
    user_id: userId,
    crop,
    planting_date: plantingDate,
    district: district || null,
    crop_id: cropId || null,
    farm_id: farmId || null,
  } satisfies StartCultivationPayload);

const _listCache: { userId: string | null; data: CultivationList | null; ts: number } = {
  userId: null,
  data: null,
  ts: 0,
};
const CACHE_MS = 5000;

export async function listCultivations(userId: string): Promise<CultivationList> {
  const now = Date.now();
  if (_listCache.userId === userId && _listCache.data && now - _listCache.ts < CACHE_MS) {
    return _listCache.data;
  }
  const data = await req<CultivationList>('GET', `/cultivation/${encodeURIComponent(userId)}`);
  _listCache.userId = userId;
  _listCache.data = data;
  _listCache.ts = now;
  return data;
}

export async function updateTask(
  userId: string,
  sessionId: string,
  taskId: string,
  status: string,
  photo?: string | null,
) {
  const body: TaskStatusPayload = { status };
  if (photo !== undefined) body.photo = photo; // data URI, or null to clear
  const { session_status: sessionStatus, ...task } = await req<
    CultivationTask & { session_status?: string }
  >(
    'PUT',
    `/cultivation/${encodeURIComponent(userId)}/${encodeURIComponent(sessionId)}/task/${encodeURIComponent(taskId)}`,
    body,
  );
  _listCache.ts = 0; // bust cache so next listCultivations call fetches fresh data
  // sessionStatus flips to "completed" on the call that closes the last task.
  return { task, sessionStatus };
}

export const abandonCultivation = (userId: string, sessionId: string) =>
  req<unknown>(
    'DELETE',
    `/cultivation/${encodeURIComponent(userId)}/${encodeURIComponent(sessionId)}`,
  );

// A session belongs to exactly one crop row, linked by crop_id. Matching on the
// crop name alone would hand a new Chilli on farm 2 — or a second Chilli season
// on farm 1 — the progress and "Completed" status of an older Chilli session.
// Sessions created before crop_id existed have no link, so those fall back to
// name + planting date (+ farm when both sides have one): a re-planted crop
// always has a different planting date.
const _day = (d: unknown) => (d ? String(d).slice(0, 10) : '');

export function sessionBelongsToCrop(
  session: CultivationSession | null | undefined,
  crop: CropRef | null | undefined,
): boolean {
  if (!session || !crop) return false;
  if (session.crop_id) return crop.id != null && session.crop_id === String(crop.id);
  if (session.farm_id && crop.farm_id && session.farm_id !== String(crop.farm_id)) return false;
  return (
    (session.crop || '').toLowerCase() === (crop.crop_name || '').toLowerCase() &&
    _day(session.planting_date) === _day(crop.planting_date)
  );
}

export function findSessionForCrop(
  sessions: CultivationSession[] | null | undefined,
  crop: CropRef | null | undefined,
  statuses?: string[],
): CultivationSession | null {
  return (
    (sessions || []).find(
      (s) => (!statuses || statuses.includes(s.status)) && sessionBelongsToCrop(s, crop),
    ) || null
  );
}
