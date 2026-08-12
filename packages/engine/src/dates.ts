import { ISODate } from './types';

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2 && isLeapYear(year)) return 29;
  return DAYS_IN_MONTH[month - 1]!;
}

export function isValidISODate(s: string): boolean {
  const m = ISO_RE.exec(s);
  if (!m) return false;
  const year = +m[1]!, month = +m[2]!, day = +m[3]!;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > daysInMonth(year, month)) return false;
  return true;
}

export function yearOf(date: ISODate): number {
  return +date.slice(0, 4);
}

/**
 * Порядковый номер дня от условной эпохи. Чистая целочисленная арифметика,
 * без Date: никакие таймзоны и DST не могут исказить юридический счёт дней.
 * Алгоритм: дни от 0000-03-01 (год, «начинающийся» с марта, делает
 * високосный день последним днём года и упрощает формулу).
 */
export function toDayNumber(date: ISODate): number {
  const m = ISO_RE.exec(date);
  if (!m) throw new Error(`Некорректная дата: ${date}`);
  let year = +m[1]!;
  let month = +m[2]!;
  const day = +m[3]!;
  if (month <= 2) {
    year -= 1;
    month += 12;
  }
  const era = Math.floor(year / 400);
  const yoe = year - era * 400;                                  // [0, 399]
  const doy = Math.floor((153 * (month - 3) + 2) / 5) + day - 1; // [0, 365]
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe;
}

export function fromDayNumber(n: number): ISODate {
  const era = Math.floor(n / 146097);
  const doe = n - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = month <= 2 ? y + 1 : y;
  const pad = (x: number, w: number) => String(x).padStart(w, '0');
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/** Дней между датами, обе границы включительно. from <= to. */
export function daysBetweenInclusive(from: ISODate, to: ISODate): number {
  return toDayNumber(to) - toDayNumber(from) + 1;
}

export function nextDay(date: ISODate): ISODate {
  return fromDayNumber(toDayNumber(date) + 1);
}

export function prevDay(date: ISODate): ISODate {
  return fromDayNumber(toDayNumber(date) - 1);
}

/** ISO-строки сравниваются лексикографически — этим пользуется весь движок. */
export function maxDate(a: ISODate, b: ISODate): ISODate {
  return a >= b ? a : b;
}
