import { ISODate } from './types';
import { toDayNumber, nextDay, prevDay, yearOf, isValidISODate } from './dates';
import { CALENDAR_COVERED_UNTIL, isNonWorkingWeekday, isWorkingWeekend } from './holidays';

const WEEKDAYS_RU = [
  'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье',
] as const;

/** 2024-01-01 — понедельник; от него и считаем. */
const MONDAY_ANCHOR = toDayNumber('2024-01-01');

/** 0 = понедельник … 6 = воскресенье. */
export function weekdayIndex(date: ISODate): number {
  return (((toDayNumber(date) - MONDAY_ANCHOR) % 7) + 7) % 7;
}

export function weekdayNameRu(date: ISODate): string {
  return WEEKDAYS_RU[weekdayIndex(date)]!;
}

export function isWorkingDay(date: ISODate): boolean {
  if (isNonWorkingWeekday(date)) return false;
  if (isWorkingWeekend(date)) return true;
  return weekdayIndex(date) < 5;
}

/** Ближайший рабочий день, начиная с указанного (включительно). */
export function nextWorkingDay(date: ISODate): ISODate {
  let d = date;
  for (let i = 0; i < 30; i++) {
    if (isWorkingDay(d)) return d;
    d = nextDay(d);
  }
  return d; // предохранитель: 30 нерабочих дней подряд не бывает
}

export interface PeriodStartAdvice {
  /** Последний день срока исполнения — день перед введённым началом просрочки. */
  dueDate: ISODate;
  dueDateWeekday: string;
  /** День оплаты с учётом переноса по ст. 193 ГК РФ. */
  paymentDay: ISODate;
  /** Первый день просрочки, каким он получается после переноса. */
  suggestedStart: ISODate;
  /** Готовый текст примечания для формы. */
  reason: string;
}

/**
 * Совет, а не автоисправление: договор может прямо исключать перенос по ст. 193,
 * поэтому решение остаётся за пользователем — ровно как в calc.consultant.ru.
 *
 * Возвращает null, если переносить нечего: срок оплаты пришёлся на рабочий день,
 * либо год за пределами заполненного календаря (лучше промолчать, чем соврать).
 */
export function advisePeriodStart(enteredStart: ISODate): PeriodStartAdvice | null {
  // Поле даты можно очистить — на пустой или битой строке молча ничего не советуем,
  // а не роняем рендер формы.
  if (!isValidISODate(enteredStart)) return null;
  const dueDate = prevDay(enteredStart);
  if (yearOf(dueDate) > CALENDAR_COVERED_UNTIL || yearOf(enteredStart) > CALENDAR_COVERED_UNTIL) {
    return null;
  }
  if (isWorkingDay(dueDate)) return null;

  const paymentDay = nextWorkingDay(dueDate);
  const suggestedStart = nextDay(paymentDay);
  if (suggestedStart === enteredStart) return null;

  const ru = (d: ISODate) => d.split('-').reverse().join('.');
  const reason =
    `${ru(enteredStart)} указано как первый день начисления неустойки. ` +
    `Тогда последним днём срока для оплаты будет ${ru(dueDate)} (${weekdayNameRu(dueDate)}) — ` +
    `нерабочий день. По правилам ст. 193 ГК РФ днём оплаты считается ближайший рабочий день, ` +
    `следующий за ним, — ${ru(paymentDay)}, а первым днём просрочки — ${ru(suggestedStart)}.`;

  return { dueDate, dueDateWeekday: weekdayNameRu(dueDate), paymentDay, suggestedStart, reason };
}
