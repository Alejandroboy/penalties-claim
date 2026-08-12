/**
 * Сумма прописью по-русски (реализация: Алехандро).
 * Контракт: вход — копейки (целое), выход — «сто одиннадцать тысяч двести
 * шестьдесят шесть рублей 67 копеек». Копейки всегда цифрами с ведущим нулём.
 */

const UNITS_M = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const UNITS_F = ['', 'одна', 'две', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const TEENS = [
  'десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать',
  'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать',
];
const TENS = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
const HUNDREDS = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];

type Forms = readonly [one: string, few: string, many: string];

const RUBLES: Forms = ['рубль', 'рубля', 'рублей'];
const KOPECKS: Forms = ['копейка', 'копейки', 'копеек'];

const SCALES: ReadonlyArray<readonly [Forms, boolean]> = [
  [['тысяча', 'тысячи', 'тысяч'], true],
  [['миллион', 'миллиона', 'миллионов'], false],
  [['миллиард', 'миллиарда', 'миллиардов'], false],
  [['триллион', 'триллиона', 'триллионов'], false],
];

function plural(n: number, [one, few, many]: Forms): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 14) return many;
  const mod10 = n % 10;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function triadToWords(n: number, feminine: boolean): string {
  const units = feminine ? UNITS_F : UNITS_M;
  const words: string[] = [];
  words.push(HUNDREDS[Math.floor(n / 100)]!);
  const rest = n % 100;
  if (rest >= 10 && rest <= 19) {
    words.push(TEENS[rest - 10]!);
  } else {
    words.push(TENS[Math.floor(rest / 10)]!);
    words.push(units[rest % 10]!);
  }
  return words.filter(Boolean).join(' ');
}

export function numberToWordsRu(kopecks: number): string {
  if (!Number.isSafeInteger(kopecks)) {
    throw new RangeError(`numberToWordsRu: ожидается целое число копеек, получено ${kopecks}`);
  }

  const negative = kopecks < 0;
  const abs = Math.abs(kopecks);
  const rubles = Math.floor(abs / 100);
  const kop = abs % 100;

  let rublesWords: string;
  if (rubles === 0) {
    rublesWords = 'ноль';
  } else {
    const triads: number[] = [];
    for (let n = rubles; n > 0; n = Math.floor(n / 1000)) {
      triads.push(n % 1000);
    }
    if (triads.length > SCALES.length + 1) {
      throw new RangeError(`numberToWordsRu: сумма слишком велика (${rubles} руб.)`);
    }

    const parts: string[] = [];
    for (let i = triads.length - 1; i >= 0; i--) {
      const triad = triads[i]!;
      if (triad === 0) continue;
      if (i === 0) {
        parts.push(triadToWords(triad, false));
      } else {
        const [forms, feminine] = SCALES[i - 1]!;
        parts.push(triadToWords(triad, feminine), plural(triad, forms));
      }
    }
    rublesWords = parts.join(' ');
  }

  const kopDigits = String(kop).padStart(2, '0');
  const result = `${rublesWords} ${plural(rubles, RUBLES)} ${kopDigits} ${plural(kop, KOPECKS)}`;
  return negative ? `минус ${result}` : result;
}
