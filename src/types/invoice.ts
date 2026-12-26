export const SELLER_INFO = {
  companyName: 'CÔNG TY TNHH MTV VẬT LIỆU TITAN',
  taxCode: '0312983281',
  taxCodeSpaced: '0 3 1 2 9 8 3 2 8 1',
  address: '133/14/5 Bình Thành, Phường Bình Tân, Thành phố Hồ Chí Minh, Việt Nam',
  phone: '0934 006 588',
  accountantPhone: '0909979316',
  bankAccount: '188.533.919',
  bankAccountDigits: '188533919',
  bankName: 'Ngân Hàng TMCP Á Châu (ACB) - PGD Gò Mây, HCM',
  bankShort: 'ACB - PGD Gò Mây, HCM',
  logoSrc: '/assets/titan-logo.png',
  qrSrc: '/assets/titan-qr.png',
} as const;

export const DEFAULT_PRODUCT_NAMES = [
  'Tấm Inox',
  'Cuộn Đồng',
  'Nhôm Ống',
  'Thép Tròn',
] as const;

export const COMMON_UNITS = [
  'Kg',
  'Tấm',
  'Cuộn',
  'Ống',
  'Cây',
  'Mét',
  'Bộ',
  'Cái',
  'Lô',
] as const;

export const PAYMENT_METHODS = [
  'TM/CK',
  'Chuyển khoản (CK)',
  'Tiền mặt (TM)',
] as const;

export const VAT_RATE_OPTIONS = [0, 5, 8, 10] as const;

export interface InvoiceLineItem {
  id: string;
  name: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  /** External accounting note — NEVER printed on customer VAT invoice */
  inputNote: string;
}

export type PaymentStatus = 'transferred' | 'credit' | 'other';

export interface InvoiceDraft {
  id: string;
  symbol: string;
  invoiceNumber: string;
  day: string;
  month: string;
  year: string;
  buyerName: string;
  buyerTaxCode: string;
  buyerAddress: string;
  paymentMethod: string;
  vatRate: number;
  items: InvoiceLineItem[];
  paymentStatus: PaymentStatus;
  salesPhone: string;
  bankTransferNote: string;
  accountingNote: string;
  selectedTransferAmount: number | null;
  updatedAt: string;
}

export interface SavedCustomer {
  taxCode: string;
  name: string;
  address: string;
  internationalName?: string;
  shortName?: string;
  status?: string;
  source?: string;
  lastUsedAt: string;
}

export type ActiveTab = 'editor' | 'drafts' | 'customers';
export type PrintMode = 'customer' | 'internal';

export function createItemId(): string {
  return `item_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createDefaultItems(): InvoiceLineItem[] {
  return DEFAULT_PRODUCT_NAMES.map((name) => ({
    id: createItemId(),
    name,
    unit: 'Kg',
    quantity: '',
    unitPrice: '',
    inputNote: '',
  }));
}

export function createBlankDraft(date = new Date()): InvoiceDraft {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear());

  return {
    id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    symbol: '',
    invoiceNumber: '',
    day,
    month,
    year,
    buyerName: '',
    buyerTaxCode: '',
    buyerAddress: '',
    paymentMethod: 'TM/CK',
    vatRate: 10,
    items: createDefaultItems(),
    paymentStatus: 'transferred',
    salesPhone: '',
    bankTransferNote: '',
    accountingNote: '',
    selectedTransferAmount: null,
    updatedAt: date.toISOString(),
  };
}
