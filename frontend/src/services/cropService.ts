import type { components } from '../types/api.backend';
import { request, type EmptyResponse } from './api';

type Schemas = components['schemas'];
export type Crop = Schemas['CropRead'];
export type CropCreate = Schemas['CropCreate'];
export type CropUpdate = Schemas['CropUpdate'];

export function getCrops() {
  return request<Crop[]>('/api/crops');
}

export function getCrop(cropId: string) {
  return request<Crop>(`/api/crops/${cropId}`);
}

export function getCropsByFarm(farmId: string) {
  return request<Crop[]>(`/api/farms/${farmId}/crops`);
}

export function createCrop(payload: CropCreate) {
  return request<Crop>('/api/crops', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateCrop(cropId: string, payload: CropUpdate) {
  return request<Crop>(`/api/crops/${cropId}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteCrop(cropId: string) {
  return request<EmptyResponse>(`/api/crops/${cropId}`, {
    method: 'DELETE',
  });
}
