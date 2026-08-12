import { KeyRatePeriod } from './types';

/**
 * Справочник ключевой ставки ЦБ РФ.
 * Источник истины: cbr.ru/hd_base/keyrate — сверяй при каждом обновлении.
 * Ритуал: после каждого заседания ЦБ (≈8 раз в год) добавлять строку.
 * Ближайшее заседание: 24.07.2026.
 */
export const KEY_RATES_RU: KeyRatePeriod[] = [
  { from: '2024-07-29', annualPercent: 18 },
  { from: '2024-09-16', annualPercent: 19 },
  { from: '2024-10-28', annualPercent: 21 },
  { from: '2025-06-09', annualPercent: 20 },
  { from: '2025-07-28', annualPercent: 18 },
  { from: '2025-09-15', annualPercent: 17 },
  { from: '2025-10-27', annualPercent: 16.5 },
  { from: '2025-12-22', annualPercent: 16 },
  { from: '2026-02-16', annualPercent: 15.5 },
  { from: '2026-04-27', annualPercent: 14.5 },
  { from: '2026-06-22', annualPercent: 14.25 },
];
