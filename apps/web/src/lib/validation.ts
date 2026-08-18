/**
 * Правила проверки полей формы. Отдельный модуль по той же причине, что и
 * расчётный движок: чистые функции без React, которые легко покрыть тестами
 * и переиспользовать на сервере.
 *
 * Соглашение: null — ошибки нет, строка — текст ошибки для пользователя.
 */
export type FieldError = string | null;

export function required(value: string, what: string): FieldError {
  return value.trim() ? null : `Укажите ${what}`;
}

/** ИНН: 10 знаков у организации, 12 у ИП. Пустое значение допустимо. */
export function validateInn(value: string): FieldError {
  const v = value.trim();
  if (!v) return null;
  if (!/^\d+$/.test(v)) return 'ИНН состоит только из цифр';
  if (v.length !== 10 && v.length !== 12) return 'ИНН — 10 цифр у организации или 12 у ИП';
  return null;
}

export function validateDays(value: string): FieldError {
  const v = value.trim();
  if (!v) return 'Укажите срок в днях';
  if (!/^\d+$/.test(v)) return 'Только число дней, без букв';
  const n = Number(v);
  if (n < 1) return 'Срок не может быть нулевым';
  if (n > 180) return 'Срок больше 180 дней выглядит опечаткой';
  return null;
}

/** Сумма в рублях: «1 234,56», «1234.56», «1234» → копейки. */
export function parseRubles(value: string): number | null {
  const cleaned = value.replace(/[\s\u00A0]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(parseFloat(cleaned) * 100);
}

export function validateAmount(value: string, what = 'сумму'): FieldError {
  const v = value.trim();
  if (!v) return `Укажите ${what}`;
  if (parseRubles(v) === null) return 'Сумма в рублях, например 500000 или 1 234,56';
  if (parseRubles(v) === 0) return 'Сумма должна быть больше нуля';
  return null;
}

/** «1/300», «300» → 300. Пользователь пишет как в договоре. */
export function parseFraction(value: string): number | null {
  const v = value.trim().replace(/\s/g, '');
  const asFraction = /^1\/(\d+)$/.exec(v);
  if (asFraction) return Number(asFraction[1]);
  if (/^\d+$/.test(v)) return Number(v);
  return null;
}

export function validateFraction(value: string): FieldError {
  const n = parseFraction(value);
  if (n === null) return 'Доля вида 1/300 или просто число 300';
  if (n <= 0) return 'Знаменатель должен быть больше нуля';
  return null;
}

export function validateMultiplier(value: string): FieldError {
  const v = value.trim().replace(',', '.');
  if (!v) return 'Укажите кратность';
  const n = Number(v);
  if (!Number.isFinite(n)) return 'Кратность — число, например 1 или 2';
  if (n <= 0) return 'Кратность должна быть больше нуля';
  return null;
}

export function hasErrors(errors: Record<string, FieldError>): boolean {
  return Object.values(errors).some(Boolean);
}

const MONTHS_RU = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
] as const;

/**
 * ISO-дата → «10 января 2025 г.» для текста документа.
 * Дату собираем кодом, а не доверяем вводу: свободная строка означает,
 * что в претензию попадёт всё что угодно, вплоть до «sdfsdf».
 */
export function formatRuDateLong(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const [, y, mo, d] = m;
  return `${Number(d)} ${MONTHS_RU[Number(mo) - 1]} ${y} г.`;
}

export function validateIsoDate(value: string, what: string): FieldError {
  if (!value.trim()) return `Укажите ${what}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Выберите дату в календаре';
  return null;
}

/**
 * Email покупателя. Проверяем мягко: задача — отсечь опечатки вроде
 * пропущенной собаки, а не реализовать RFC 5322.
 */
export function validateEmail(value: string): FieldError {
  const v = value.trim();
  if (!v) return 'Укажите email — на него придёт чек и ссылка на документ';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Похоже на опечатку в адресе';
  return null;
}
