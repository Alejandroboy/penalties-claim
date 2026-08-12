import { CalcInput } from './types';

/**
 * Человекочитаемое описание методики расчёта — попадает в претензию/иск
 * под таблицей. Юрист должен узнать в этой фразе привычную формулу.
 */
export function buildFormulaNote(input: CalcInput): string {
  const r = input.rate;
  const base = 'Начисление производится за каждый календарный день просрочки на сумму задолженности, действовавшую в соответствующий период';

  let rateNote: string;
  switch (r.kind) {
    case 'percentPerDay':
      rateNote = `по ставке ${fmt(r.percent)}% от суммы задолженности за каждый день просрочки`;
      break;
    case 'percentPerYear':
      rateNote = `по ставке ${fmt(r.percent)}% годовых; дневная ставка определяется делением годовой на фактическое число дней в соответствующем году (365 или 366)`;
      break;
    case 'keyRateFraction': {
      const app = r.application ?? { mode: 'byPeriods' as const };
      const when = app.mode === 'onDate'
        ? `действовавшей на ${app.date}`
        : 'действовавшей в соответствующий период';
      rateNote = `в размере 1/${r.fraction} ключевой ставки Банка России, ${when}, за каждый день просрочки`;
      break;
    }
    case 'keyRateMultiple': {
      const app = r.application ?? { mode: 'byPeriods' as const };
      const when = app.mode === 'onDate'
        ? `действовавшей на ${app.date}`
        : 'действовавшей в соответствующий период';
      rateNote = `в размере ${fmt(r.multiplier)}-кратной ключевой ставки Банка России, ${when}; ` +
        `дневная ставка определяется делением годовой на фактическое число дней в году`;
      break;
    }
  }

  const capNote = input.capPercentOfDebt != null
    ? `; общий размер неустойки ограничен ${fmt(input.capPercentOfDebt)}% от суммы задолженности`
    : '';

  return `${base}, ${rateNote}${capNote}. Частичные оплаты уменьшают сумму задолженности со дня платежа.`;
}

function fmt(n: number): string {
  return String(n).replace('.', ',');
}
