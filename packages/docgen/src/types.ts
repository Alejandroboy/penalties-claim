import { CalcResult, CalcInput } from '@penalties-claim/engine';

export interface PartyDetails {
  name: string;            // «ООО „Ромашка"» / «ИП Иванов Иван Иванович»
  inn?: string;
  ogrn?: string;
  address: string;
  bankDetails?: string;    // многострочные реквизиты для оплаты (только кредитор)
  signerName?: string;     // «Генеральный директор Иванов И.И.»
}

export interface ContractDetails {
  number: string;          // «№ 42-П»
  date: string;            // «12 марта 2025 г.» — уже отформатированная
  subject: string;         // «поставки товара» — родительный падеж после «договор …»
  obligation: string;      // «оплатить поставленный товар в срок до 31.05.2025»
  penaltyClause: string;   // «п. 6.2 Договора» — где прописана неустойка
}

export interface PretenziyaOptions {
  creditor: PartyDetails;
  debtor: PartyDetails;
  contract: ContractDetails;
  calcInput: CalcInput;    // для описания методики
  calc: CalcResult;
  debtAmount: number;      // основной долг на дату претензии, копейки
  responseDays: number;    // срок ответа, обычно 10 или 30
  city: string;
  date: string;            // дата претензии, «20 июля 2026 г.»
}
