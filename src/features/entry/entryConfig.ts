import { ArrowLeftRight, CreditCard, HandCoins, PiggyBank, Receipt, type LucideIcon } from 'lucide-react';
import type { TransactionType } from '../../db/types';
import type { Lang, MessageKey } from '../../i18n';

export interface TypeTab {
  type: TransactionType;
  label: MessageKey;
  icon: LucideIcon;
  /** Tailwind text color class for the amount and active tab. */
  color: string;
  pickerTitle: MessageKey;
}

export const TYPE_TABS: TypeTab[] = [
  { type: 'income', label: 'income', icon: HandCoins, color: 'text-income', pickerTitle: 'pickCategory' },
  { type: 'expense', label: 'expense', icon: Receipt, color: 'text-expense', pickerTitle: 'pickCategory' },
  { type: 'transfer', label: 'transfer', icon: ArrowLeftRight, color: 'text-asset', pickerTitle: 'transferTo' },
  { type: 'debt_payment', label: 'debtPayment', icon: CreditCard, color: 'text-liability', pickerTitle: 'pickLiability' },
  // Legacy: only shown when editing an old balance-only entry.
  { type: 'asset', label: 'asset', icon: PiggyBank, color: 'text-asset', pickerTitle: 'pickAsset' },
  { type: 'liability', label: 'liability', icon: CreditCard, color: 'text-liability', pickerTitle: 'pickLiability' },
];

const NOTE_PLACEHOLDERS: Record<Lang, Record<TransactionType, string[]>> = {
  th: {
    expense: ['เช่น ค่าอาหาร', 'เช่น ค่าน้ำมัน', 'เช่น ค่าซ่อมรถ', 'เช่น เติมเงินมือถือ', 'เช่น กาแฟเย็น'],
    income: ['เช่น รอบส่งอาหาร', 'เช่น ทิปจากลูกค้า', 'เช่น โบนัสรายวัน', 'เช่น รับส่งผู้โดยสาร'],
    asset: ['เช่น ฝากเงินออม', 'เช่น ซื้อทอง', 'เช่น เงินสดในกระเป๋า'],
    liability: ['เช่น ยืมเงินเพื่อน', 'เช่น งวดรถ', 'เช่น ค้างจ่ายค่าห้อง'],
    transfer: ['เช่น ฝากเงินเข้าธนาคาร', 'เช่น ถอนเงินสด', 'เช่น โอนเข้าวอลเล็ต', 'เช่น จ่ายบัตรเครดิต'],
    debt_payment: ['เช่น จ่ายเงินต้นและดอกเบี้ย', 'เช่น ชำระบัตรเครดิต', 'เช่น จ่ายงวดรถ'],
  },
  en: {
    expense: ['e.g. Food', 'e.g. Gas', 'e.g. Bike repair', 'e.g. Phone top-up', 'e.g. Iced coffee'],
    income: ['e.g. Food delivery run', 'e.g. Customer tip', 'e.g. Daily bonus', 'e.g. Passenger ride'],
    asset: ['e.g. Savings deposit', 'e.g. Gold', 'e.g. Cash in wallet'],
    liability: ['e.g. Loan from a friend', 'e.g. Bike installment', 'e.g. Rent owed'],
    transfer: ['e.g. Bank deposit', 'e.g. Cash withdrawal', 'e.g. Wallet top-up', 'e.g. Card payment'],
    debt_payment: ['e.g. Loan principal and interest', 'e.g. Credit card payment', 'e.g. Car installment'],
  },
};

/** A random placeholder for the type, avoiding an immediate repeat of `previous`. */
export function randomPlaceholder(type: TransactionType, lang: Lang, previous?: string): string {
  const list = NOTE_PLACEHOLDERS[lang][type];
  const options = list.length > 1 ? list.filter((p) => p !== previous) : list;
  return options[Math.floor(Math.random() * options.length)];
}
