import { CalcInput, CalcInputError } from './types';
import { isValidISODate } from './dates';

/**
 * Валидация собирает ВСЕ проблемы, а не падает на первой:
 * пользователь формы должен увидеть весь список ошибок сразу.
 */
export function validateInput(input: CalcInput): void {
  const issues: string[] = [];

  // Даты периода
  for (const [label, d] of [['periodStart', input.periodStart], ['periodEnd', input.periodEnd]] as const) {
    if (!isValidISODate(d)) issues.push(`${label}: некорректная дата «${d}»`);
  }
  if (isValidISODate(input.periodStart) && isValidISODate(input.periodEnd) && input.periodStart > input.periodEnd) {
    issues.push(`Начало периода (${input.periodStart}) позже конца (${input.periodEnd})`);
  }

  // События
  const initials = input.events.filter(e => e.type === 'initial');
  if (initials.length === 0) issues.push('Нет события initial — не задана исходная сумма долга');
  if (initials.length > 1) issues.push('Событие initial должно быть ровно одно');

  for (const e of input.events) {
    if (!isValidISODate(e.date)) issues.push(`Событие ${e.type}: некорректная дата «${e.date}»`);
    if (!Number.isInteger(e.amount)) issues.push(`Событие ${e.type} ${e.date}: сумма должна быть целым числом копеек, получено ${e.amount}`);
    if (e.amount <= 0) issues.push(`Событие ${e.type} ${e.date}: сумма должна быть положительной`);
  }

  const initial = initials[0];
  if (initial && isValidISODate(initial.date) && isValidISODate(input.periodStart) && initial.date > input.periodStart) {
    issues.push(`Долг возник ${initial.date}, позже начала периода начисления ${input.periodStart}`);
  }
  for (const e of input.events) {
    if (e.type !== 'initial' && initial && isValidISODate(e.date) && e.date < initial.date) {
      issues.push(`Событие ${e.type} ${e.date} раньше возникновения долга ${initial.date}`);
    }
  }

  // Ставка
  const r = input.rate;
  if (r.kind === 'percentPerDay' || r.kind === 'percentPerYear') {
    if (!(r.percent > 0)) issues.push('Процент ставки должен быть положительным');
    if (r.percent > (r.kind === 'percentPerDay' ? 10 : 1000)) {
      issues.push(`Подозрительно большая ставка: ${r.percent}${r.kind === 'percentPerDay' ? '% в день' : '% годовых'}`);
    }
  }
  if (r.kind === 'keyRateFraction' && !(r.fraction > 0)) {
    issues.push('Доля ключевой ставки должна быть положительной (например, 300 для 1/300)');
  }
  if (r.kind === 'keyRateMultiple' && !(r.multiplier > 0)) {
    issues.push('Кратность ключевой ставки должна быть положительной');
  }
  if (r.kind === 'keyRateFraction' || r.kind === 'keyRateMultiple') {
    const rates = input.keyRates ?? [];
    if (rates.length === 0) {
      issues.push('Для расчёта в долях ставки ЦБ нужна таблица keyRates');
    } else {
      for (const kr of rates) {
        if (!isValidISODate(kr.from)) issues.push(`keyRates: некорректная дата «${kr.from}»`);
        if (!(kr.annualPercent > 0)) issues.push(`keyRates ${kr.from}: ставка должна быть положительной`);
      }
      const earliest = [...rates].sort((a, b) => (a.from < b.from ? -1 : 1))[0]!;
      const app = r.application ?? { mode: 'byPeriods' as const };
      if (app.mode === 'onDate') {
        if (!isValidISODate(app.date)) {
          issues.push(`Некорректная дата применения ставки «${app.date}»`);
        } else if (earliest.from > app.date) {
          issues.push(`Нет ключевой ставки ЦБ на ${app.date}`);
        }
      }
      if (isValidISODate(input.periodStart) && app.mode === 'byPeriods' && earliest.from > input.periodStart) {
        issues.push(`Таблица ставок ЦБ начинается ${earliest.from} — позже начала периода ${input.periodStart}`);
      }
    }
  }

  // Потолок
  if (input.capPercentOfDebt != null && !(input.capPercentOfDebt > 0)) {
    issues.push('capPercentOfDebt должен быть положительным');
  }

  if (issues.length) throw new CalcInputError(issues);
}
