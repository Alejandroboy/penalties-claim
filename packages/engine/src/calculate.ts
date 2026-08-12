import {
  CalcInput, CalcResult, CalcSegment, DebtEvent, Kopecks, KeyRatePeriod,
  RateSpec, KeyRateApplication,
} from './types';
import { daysBetweenInclusive, isLeapYear, nextDay, prevDay, yearOf } from './dates';
import { validateInput } from './validate';
import { buildFormulaNote } from './formula';

export function calculate(input: CalcInput): CalcResult {
  validateInput(input);
  const warnings: string[] = [];

  // ---- 1. Точки разрыва ------------------------------------------------
  // Сегмент — это отрезок времени, внутри которого НИЧЕГО не меняется:
  // ни сумма долга, ни дневная ставка. Значит, точка разрыва — любая дата,
  // где меняется хотя бы одно из двух.
  const breakpoints = new Set<string>([input.periodStart]);

  for (const e of input.events) {
    // Возникновение/увеличение долга действует с даты события (включительно).
    // Платёж — со СЛЕДУЮЩЕГО дня: день оплаты ещё входит в период просрочки
    // и начисляется по прежней сумме долга (п. 65 Пленума ВС РФ № 7,
    // подтверждено эталоном consultant.ru, кейс g02).
    const effective = e.type === 'payment' ? nextDay(e.date) : e.date;
    if (effective > input.periodStart && effective <= input.periodEnd) breakpoints.add(effective);
  }

  // Смены ключевой ставки дробят период только в режиме «по периодам действия».
  // В режиме «на дату» ставка одна на весь период — дробить нечего.
  if (isKeyRate(input.rate) && rateApplication(input.rate).mode === 'byPeriods') {
    for (const kr of input.keyRates ?? []) {
      if (kr.from > input.periodStart && kr.from <= input.periodEnd) breakpoints.add(kr.from);
    }
  }

  // Тонкое место: у годовой ставки дневная доля зависит от числа дней в году
  // (365 или 366). Период, пересекающий 31 декабря между високосным и обычным
  // годом, обязан разорваться на 1 января — иначе весь хвост посчитается
  // по знаменателю года, в котором сегмент начался.
  // Кратность ставки — годовая величина и делится на 365/366, поэтому требует
  // того же разрыва на 1 января, что и «процент годовых».
  if (input.rate.kind === 'percentPerYear' || input.rate.kind === 'keyRateMultiple') {
    for (let y = yearOf(input.periodStart) + 1; y <= yearOf(input.periodEnd); y++) {
      breakpoints.add(`${String(y).padStart(4, '0')}-01-01`);
    }
  }

  const points = [...breakpoints].sort();

  // ---- 2. Хронологический прогон долга ---------------------------------
  // Долг применяем событие за событием с зажимом в ноль: юридически долг
  // не бывает отрицательным, а переплата не «хранится» и не гасит будущие
  // начисления. Это осознанная модельная договорённость — см. warnings.
  const sortedEvents = [...input.events].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const debtAsOf = (date: string): Kopecks => {
    let debt = 0;
    for (const e of sortedEvents) {
      // Платёж влияет на долг со следующего дня: на дату `date` учитываем
      // только платежи, совершённые ранее этой даты.
      if (e.type === 'payment' ? e.date >= date : e.date > date) continue;
      if (e.type === 'payment') {
        if (e.amount > debt) {
          // предупреждение добавится один раз при прогоне сегментов
          debt = 0;
        } else {
          debt -= e.amount;
        }
      } else {
        debt += e.amount;
      }
    }
    return debt;
  };

  // Отдельно найдём переплаты для warnings (однократно, вне горячего пути)
  {
    let debt = 0;
    for (const e of sortedEvents) {
      if (e.type === 'payment') {
        if (e.amount > debt) {
          warnings.push(
            `Платёж ${e.date} (${fmtRub(e.amount)}) превышает остаток долга (${fmtRub(debt)}); ` +
            `переплата ${fmtRub(e.amount - debt)} не переносится и не уменьшает будущие начисления`,
          );
          debt = 0;
        } else debt -= e.amount;
      } else debt += e.amount;
    }
  }

  // ---- 3. Сегменты и начисления ----------------------------------------
  const segments: CalcSegment[] = [];
  let hadZeroDebtGap = false;

  for (let i = 0; i < points.length; i++) {
    const from = points[i]!;
    const to = i + 1 < points.length ? prevDay(points[i + 1]!) : input.periodEnd;
    if (from > to) continue;

    const debt = debtAsOf(from);
    if (debt <= 0) { hadZeroDebtGap = true; continue; }

    const { dailyRate, rateLabel } = resolveDailyRate(input, from);
    const days = daysBetweenInclusive(from, to);

    // Округление до копейки на уровне сегмента (Math.round = полкопейки вверх).
    // ВАЖНО: способ округления обязан сойтись с consultant.ru в золотых
    // тестах; если не сойдётся — меняем это место, а не тесты.
    const accrued = Math.round(debt * dailyRate * days);

    segments.push({ from, to, days, debt, dailyRate, rateLabel, accrued });
  }

  if (hadZeroDebtGap) {
    warnings.push('В части периода долг был полностью погашен — за эти дни начисления не производились');
  }

  // ---- 4. Итог и потолок -------------------------------------------------
  const totalAccrued = segments.reduce((s, x) => s + x.accrued, 0);

  // База потолка «N% от суммы долга» — исходная сумма долга (initial + increases
  // не позднее конца периода). Платежи базу не уменьшают: «сумма долга» в
  // договорных формулировках — это цена неисполненного обязательства.
  const baseDebtForCap = sortedEvents
    .filter(e => e.type !== 'payment' && e.date <= input.periodEnd)
    .reduce((s, e) => s + e.amount, 0);

  let capValue: Kopecks | undefined;
  let totalAfterCap = totalAccrued;
  let capApplied = false;
  if (input.capPercentOfDebt != null) {
    capValue = Math.round(baseDebtForCap * input.capPercentOfDebt / 100);
    if (totalAccrued > capValue) {
      totalAfterCap = capValue;
      capApplied = true;
    }
  }

  return {
    segments,
    totalAccrued,
    totalAfterCap,
    capApplied,
    capValue,
    baseDebtForCap: input.capPercentOfDebt != null ? baseDebtForCap : undefined,
    formulaNote: buildFormulaNote(input),
    warnings,
  };
}

function resolveDailyRate(input: CalcInput, onDate: string): { dailyRate: number; rateLabel: string } {
  const r = input.rate;
  switch (r.kind) {
    case 'percentPerDay':
      return { dailyRate: r.percent / 100, rateLabel: `${fmtPct(r.percent)} в день` };
    case 'percentPerYear': {
      const days = isLeapYear(yearOf(onDate)) ? 366 : 365;
      return {
        dailyRate: r.percent / 100 / days,
        rateLabel: `${fmtPct(r.percent)} годовых (${days} дн. в году)`,
      };
    }
    case 'keyRateFraction': {
      const { kr, suffix } = pickKeyRate(input, r, onDate);
      return {
        // Доля ставки — уже дневная величина, на дни года НЕ делится (эталон g04)
        dailyRate: kr.annualPercent / 100 / r.fraction,
        rateLabel: `1/${r.fraction} ключевой ставки ЦБ ${fmtPct(kr.annualPercent)}${suffix}`,
      };
    }
    case 'keyRateMultiple': {
      const { kr, suffix } = pickKeyRate(input, r, onDate);
      const daysInYear = isLeapYear(yearOf(onDate)) ? 366 : 365;
      return {
        // Кратность — годовая величина, делится на дни года (эталон g05)
        dailyRate: (r.multiplier * kr.annualPercent) / 100 / daysInYear,
        rateLabel:
          `${fmtNum(r.multiplier)} × ключевая ставка ЦБ ${fmtPct(kr.annualPercent)}${suffix}` +
          ` / ${daysInYear} дн.`,
      };
    }
  }
}


type KeyRateSpec = Extract<RateSpec, { kind: 'keyRateFraction' } | { kind: 'keyRateMultiple' }>;

export function isKeyRate(r: RateSpec): r is KeyRateSpec {
  return r.kind === 'keyRateFraction' || r.kind === 'keyRateMultiple';
}

/** Режим применения ставки; по умолчанию — «по периодам действия». */
export function rateApplication(r: KeyRateSpec): KeyRateApplication {
  return r.application ?? { mode: 'byPeriods' };
}

function pickKeyRate(input: CalcInput, r: KeyRateSpec, segmentDate: string) {
  const app = rateApplication(r);
  const rateDate = app.mode === 'onDate' ? app.date : segmentDate;
  const kr = latestRateOn(input.keyRates ?? [], rateDate);
  if (!kr) throw new Error(`Нет ключевой ставки ЦБ на ${rateDate}`);
  return { kr, suffix: app.mode === 'onDate' ? ` (на ${app.date})` : '' };
}

function fmtNum(n: number): string {
  return String(n).replace('.', ',');
}

function latestRateOn(rates: KeyRatePeriod[], date: string): KeyRatePeriod | undefined {
  let best: KeyRatePeriod | undefined;
  for (const kr of rates) {
    if (kr.from <= date && (!best || kr.from > best.from)) best = kr;
  }
  return best;
}

export function fmtRub(kopecks: Kopecks): string {
  const sign = kopecks < 0 ? '-' : '';
  const abs = Math.abs(kopecks);
  const rub = Math.floor(abs / 100);
  const kop = String(abs % 100).padStart(2, '0');
  const rubStr = String(rub).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${sign}${rubStr},${kop} ₽`;
}

function fmtPct(p: number): string {
  return `${String(p).replace('.', ',')}%`;
}
