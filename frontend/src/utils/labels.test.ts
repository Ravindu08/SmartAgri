import { describe, it, expect } from 'vitest';
import {
  notificationTitle,
  notificationBody,
  activityText,
  singularUnit,
  unitLabel,
} from './labels';

describe('labels for server text', () => {
  it('translates the titles the backend saves and keeps the item name', () => {
    expect(notificationTitle('Order Confirmed — Red Onion', 'si')).toBe(
      'ඇණවුම තහවුරු කළා — Red Onion',
    );
    expect(notificationTitle('You received a 4★ rating', 'ta')).toContain('4★');
    expect(notificationTitle('Counter-Offer — Rice', 'si')).toBe('ප්‍රති-දීමනාවක් — Rice');
    expect(notificationTitle('Counter-Offer — Rice', 'ta')).toBe('எதிர் விலை — Rice');
    expect(notificationBody('Kamal wants to buy 5 kg.', 'ta')).toContain('Kamal');
  });
  it('leaves unknown text and English alone', () => {
    expect(notificationTitle('Something new', 'si')).toBe('Something new');
    expect(notificationTitle('Order Confirmed — Rice', 'en')).toBe('Order Confirmed — Rice');
  });
  it('turns action codes into sentences', () => {
    expect(
      activityText({ action: 'admin_bulk_import_users', details: 'created=2 skipped=1' }, 'en'),
    ).toBe('Imported users: 2 added, 1 skipped');
    expect(activityText({ action: 'login', details: null }, 'si')).toBe('login');
  });
  it('translates what changed on an account', () => {
    expect(
      activityText({ action: 'admin_edit_user', details: 'a@b.lk: name, suspended' }, 'si'),
    ).toBe('a@b.lk ගිණුම වෙනස් කළා (නම, අත්හිටුවා ඇත)');
  });
  it('makes a unit singular for prices', () => {
    expect(['packs', 'boxes', 'kg', 'L'].map(singularUnit)).toEqual(['pack', 'box', 'kg', 'L']);
  });
});

describe('unitLabel', () => {
  it('uses the agreed Sinhala and Tamil words, plural or not', () => {
    expect(unitLabel('bags', 'si')).toBe('බෑගය');
    expect(unitLabel('crate', 'ta')).toBe('பெட்டி');
    expect(unitLabel('boxes', 'ta')).toBe('அட்டைப்பெட்டி');
    expect(unitLabel('quintal', 'si')).toBe('ක්වින්ටලය');
  });

  it('leaves English, kg, L and unknown or empty units as they are', () => {
    expect(unitLabel('bag', 'en')).toBe('bag');
    expect(['kg', 'L', 'sack', ''].map((u) => unitLabel(u, 'si'))).toEqual(['kg', 'L', 'sack', '']);
    expect(unitLabel(null, 'ta')).toBe('');
  });
});
