import type { components } from '../types/api.backend';
import { request, type EmptyResponse } from './api';

type Schemas = components['schemas'];
export type Farm = Schemas['FarmRead'];
export type FarmCreate = Schemas['FarmCreate'];
export type FarmUpdate = Schemas['FarmUpdate'];

export function getFarms() {
  return request<Farm[]>('/api/farms');
}

export function getFarm(id: string) {
  return request<Farm>(`/api/farms/${id}`);
}

export function createFarm(payload: FarmCreate) {
  return request<Farm>('/api/farms', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateFarm(id: string, payload: FarmUpdate) {
  return request<Farm>(`/api/farms/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteFarm(id: string) {
  return request<EmptyResponse>(`/api/farms/${id}`, {
    method: 'DELETE',
  });
}
