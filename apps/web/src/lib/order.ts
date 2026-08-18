import type { CalcInput } from '@penalties-claim/engine';
import type { PartyDetails, ContractDetails } from '@penalties-claim/docgen';

/** Цена документа. Одно место на всё приложение. */
export const PRICE_KOPECKS = 290_00;

/** Всё, что нужно для документа сверх самого расчёта. */
export interface OrderParties {
  creditor: PartyDetails;
  debtor: PartyDetails;
  contract: ContractDetails;
  debtAmount: number;
  responseDays: number;
  city: string;
  date: string;
}

export interface CreateOrderBody {
  calcInput: CalcInput;
  parties: OrderParties;
  /** Email покупателя: фискальный чек и письмо со ссылкой на документ. */
  email: string;
}
