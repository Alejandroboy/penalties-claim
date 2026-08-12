/** Все деньги — в копейках (integer). Никаких float в финансах. */
export type Kopecks = number;

/** Дата без времени и таймзон: 'YYYY-MM-DD'. Юридические сроки живут в днях. */
export type ISODate = string;

export type RateSpec =
  | { kind: 'percentPerDay'; percent: number }        // 0.1% в день — классика договоров
  | { kind: 'percentPerYear'; percent: number }       // 15% годовых
  /**
   * ДОЛЯ ключевой ставки: 1/N за каждый день просрочки.
   * Формула: долг × (ставка% / N) × дни. БЕЗ деления на число дней в году —
   * так считают налоговые пени, ЖКХ и 44-ФЗ, и так же считает consultant.ru
   * (эталон g04). N — любое число: 300, 150, 130, 360…
   */
  | { kind: 'keyRateFraction'; fraction: number; application?: KeyRateApplication }
  /**
   * КРАТНОСТЬ ключевой ставки: K годовых ставок ЦБ.
   * Формула: долг × (K × ставка% / дней_в_году) × дни — величина годовая,
   * поэтому знаменатель года обязателен (эталон g05).
   */
  | { kind: 'keyRateMultiple'; multiplier: number; application?: KeyRateApplication };

/**
 * Какую ключевую ставку применять:
 *  - byPeriods (по умолчанию): в каждом отрезке своя ставка, период дробится
 *    по датам решений ЦБ;
 *  - onDate: одна ставка, действовавшая на указанную дату, на весь период.
 */
export type KeyRateApplication =
  | { mode: 'byPeriods' }
  | { mode: 'onDate'; date: ISODate };

export interface DebtEvent {
  date: ISODate;
  amount: Kopecks;              // всегда положительное; смысл задаёт type
  type: 'initial' | 'increase' | 'payment';
  note?: string;
}

export interface KeyRatePeriod {
  from: ISODate;                // ставка действует с этой даты включительно
  annualPercent: number;        // например 16
}

export interface CalcInput {
  events: DebtEvent[];
  periodStart: ISODate;         // первый день начисления
  periodEnd: ISODate;           // последний день начисления, включительно
  rate: RateSpec;
  capPercentOfDebt?: number;    // «но не более N% от суммы долга»
  keyRates?: KeyRatePeriod[];   // обязательна для ставок, зависящих от ЦБ
}

export interface CalcSegment {
  from: ISODate;
  to: ISODate;                  // включительно
  days: number;
  debt: Kopecks;                // долг, действовавший в сегменте
  dailyRate: number;            // доля в день (0.001 = 0.1%/день)
  rateLabel: string;            // «0,1% в день», «16% годовых (366 дн.)», «ставка ЦБ 16% × 1/300»
  accrued: Kopecks;
}

export interface CalcResult {
  segments: CalcSegment[];
  totalAccrued: Kopecks;
  totalAfterCap: Kopecks;
  capApplied: boolean;
  capValue?: Kopecks;
  baseDebtForCap?: Kopecks;
  formulaNote: string;
  warnings: string[];           // непреградные замечания (переплата, долг обнулился и т.п.)
}

export class CalcInputError extends Error {
  constructor(public readonly issues: string[]) {
    super(issues.join('; '));
    this.name = 'CalcInputError';
  }
}
