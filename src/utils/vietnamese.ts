import {SELLER_INFO, type InvoiceDraft} from '../types/invoice';

export function normalizeTaxCodeInput(raw: string): string {
  const cleaned = raw.replace(/[^\d-]/g, '');
  if (/^\d{13}$/.test(cleaned)) {
    return `${cleaned.slice(0, 10)}-${cleaned.slice(10)}`;
  }
  return cleaned;
}

export function isValidTaxCode(raw: string): boolean {
  return /^\d{10}(-\d{3})?$/.test(normalizeTaxCodeInput(raw));
}

export function parseLocaleNumber(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 0;
  }

  // Strip spaces and currency symbols
  let s = trimmed.replace(/\s/g, '').replace(/[₫đd]|vnd/gi, '');

  // If both "." and "," appear, treat the last one as decimal separator
  if (s.includes('.') && s.includes(',')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    // If single comma followed by 1-2 digits, treat as decimal; otherwise thousand separator
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      s = `${parts[0]}.${parts[1]}`;
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes('.')) {
    const parts = s.split('.');
    // If multiple dots or 3 digits after single dot, treat as thousand separator
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      s = s.replace(/\./g, '');
    }
  }

  const num = Number(s);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export function parseIntegerVnd(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) {
    return 0;
  }
  const num = Number(digits);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

export function formatVnd(amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) {
    return '-';
  }
  return Math.round(amount).toLocaleString('vi-VN');
}

export function formatVndStrict(amount: number): string {
  if (!Number.isFinite(amount)) {
    return '0';
  }
  return Math.round(amount).toLocaleString('vi-VN');
}

export function formatUnitPriceInput(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) {
    return '';
  }
  const num = Number(digits);
  if (!Number.isFinite(num)) {
    return '';
  }
  return num.toLocaleString('vi-VN');
}

export function calculateInvoiceTotals(draft: InvoiceDraft): {
  subtotal: number;
  vatAmount: number;
  grandTotal: number;
  lineTotals: number[];
} {
  const lineTotals = draft.items.map((item) => {
    const qty = parseLocaleNumber(item.quantity);
    const price = parseIntegerVnd(item.unitPrice);
    if (qty <= 0 || price <= 0) {
      return 0;
    }
    return Math.round(qty * price);
  });

  const subtotal = lineTotals.reduce((acc, value) => acc + value, 0);
  const vatAmount = Math.round((subtotal * draft.vatRate) / 100);
  const grandTotal = subtotal + vatAmount;

  return {subtotal, vatAmount, grandTotal, lineTotals};
}

const DIGITS = [
  'không',
  'một',
  'hai',
  'ba',
  'bốn',
  'năm',
  'sáu',
  'bảy',
  'tám',
  'chín',
];

function readThreeDigits(num: number, showZeroHundred: boolean): string {
  const hundred = Math.floor(num / 100);
  const ten = Math.floor((num % 100) / 10);
  const unit = num % 10;
  const parts: string[] = [];

  if (hundred > 0 || showZeroHundred) {
    parts.push(`${DIGITS[hundred]} trăm`);
  }

  if (ten > 1) {
    parts.push(`${DIGITS[ten]} mươi`);
    if (unit === 1) {
      parts.push('mốt');
    } else if (unit === 4) {
      parts.push('tư');
    } else if (unit === 5) {
      parts.push('lăm');
    } else if (unit > 0) {
      parts.push(DIGITS[unit]);
    }
  } else if (ten === 1) {
    parts.push('mười');
    if (unit === 5) {
      parts.push('lăm');
    } else if (unit > 0) {
      parts.push(DIGITS[unit]);
    }
  } else if (unit > 0) {
    if (hundred > 0 || showZeroHundred) {
      parts.push('lẻ');
    }
    parts.push(DIGITS[unit]);
  }

  return parts.join(' ');
}

export function readVietnameseMoney(amount: number): string {
  const rounded = Math.round(Math.abs(amount));
  if (!Number.isFinite(rounded) || rounded === 0) {
    return '';
  }

  const units = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];
  const groups: number[] = [];
  let remaining = rounded;

  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const group = groups[i];
    if (group === 0) {
      continue;
    }
    const isMostSignificant = i === groups.length - 1;
    const chunkText = readThreeDigits(group, !isMostSignificant);
    const unitLabel = units[i] || '';
    words.push(unitLabel ? `${chunkText} ${unitLabel}` : chunkText);
  }

  const sentence = `${words.join(' ')} đồng chẵn.`.replace(/\s+/g, ' ').trim();
  const prefix = amount < 0 ? 'Âm ' : '';
  const combined = prefix + sentence;
  return combined.charAt(0).toUpperCase() + combined.slice(1);
}

export interface ParsedTransferCandidate {
  amount: number;
  rawMatch: string;
  score: number;
}

/**
 * Extracts likely VND bank transfer amounts from pasted SMS/app notifications
 * or manual text, prioritizing explicitly tagged currency values (+, VND, đ, CK).
 */
export function parseBankTransferAmounts(
  text: string,
  ignoreNumbers: string[] = [],
): ParsedTransferCandidate[] {
  if (!text.trim()) {
    return [];
  }

  const normalizedIgnored = new Set(
    ignoreNumbers.map((s) => s.replace(/\D/g, '')).filter(Boolean),
  );
  // Always ignore Titan's own bank account and tax code digits
  normalizedIgnored.add(SELLER_INFO.bankAccountDigits);
  normalizedIgnored.add(SELLER_INFO.taxCode);
  normalizedIgnored.add(SELLER_INFO.phone.replace(/\D/g, ''));

  // Remove dates like 24/12/2026 or 24-12-2026 and times like 14:30:05
  const sanitized = text
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ');

  const pattern =
    /([+\-]\s*)?(\d{1,3}(?:[.,\s]\d{3})+|\d{5,12})(?:\s*(?:VND|VNĐ|vnđ|vnd|đ|Đ|d|đồng|dong))?/g;

  const byAmount = new Map<number, ParsedTransferCandidate>();
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(sanitized)) !== null) {
    const rawFull = match[0].trim();
    const hasSign = Boolean(match[1]?.includes('+'));
    const hasMinus = Boolean(match[1]?.includes('-'));
    if (hasMinus) {
      continue;
    }

    const numStr = match[2];
    const digitsOnly = numStr.replace(/\D/g, '');
    if (normalizedIgnored.has(digitsOnly)) {
      continue;
    }

    const amount = Number(digitsOnly);
    if (!Number.isFinite(amount) || amount < 1000) {
      continue;
    }

    // Check surrounding context for keywords
    const startIdx = Math.max(0, match.index - 20);
    const endIdx = Math.min(sanitized.length, match.index + rawFull.length + 20);
    const context = sanitized.slice(startIdx, endIdx).toLowerCase();

    // Skip balance values like "SD: 120,000,000" / "số dư: ..." unless it's the only thing
    const isBalance = /(?:^|\s)(?:sd|so du|số dư)\s*[:=]?\s*[+\-]?\s*$/.test(
      sanitized.slice(Math.max(0, match.index - 12), match.index).toLowerCase(),
    );

    const isAccount = /(?:tk|stk|tai khoan|tài khoản|ac|a\/c)\s*[:#]?\s*$/.test(
      sanitized.slice(Math.max(0, match.index - 16), match.index).toLowerCase(),
    );

    if (isAccount) {
      continue;
    }

    const hasCurrencySuffix = /(?:vnd|vnđ|đ|đồng|dong)\s*$/i.test(rawFull);
    const hasSeparator = /[.,]/.test(numStr);
    const hasTransferKeyword = /(?:ck|chuyen|chuyển|gd|nhận|nhan|tt|thanh toan|thanh toán)/i.test(
      context,
    );

    let score = 0;
    if (hasSign) score += 5;
    if (hasCurrencySuffix) score += 4;
    if (hasSeparator) score += 2;
    if (hasTransferKeyword) score += 2;
    if (isBalance) score -= 4;

    // Ignore very long bare digit strings without separators/currency (likely transaction IDs)
    if (!hasSeparator && !hasCurrencySuffix && !hasSign && digitsOnly.length >= 10) {
      continue;
    }

    const existing = byAmount.get(amount);
    if (!existing || score > existing.score) {
      byAmount.set(amount, {amount, rawMatch: rawFull, score});
    }
  }

  return Array.from(byAmount.values()).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.amount - a.amount;
  });
}

export interface ParsedTransferDetails {
  transferDate: string;
  accountNumber: string;
  amount: number | null;
  senderCompany: string;
  description: string;
  invoiceRef: string;
}

function cleanParsedField(value: string): string {
  return value.replace(/^[\s:;\-_,./]+|[\s:;\-_,./]+$/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Parses Vietnamese ACB SMS / banking notification text into structured columns.
 * Any field that cannot be detected reliably is returned as an empty string (or null for amount).
 */
export function parseBankTransferDetails(
  text: string,
  ignoreNumbers: string[] = [],
  overrideAmount: number | null = null,
): ParsedTransferDetails {
  const empty: ParsedTransferDetails = {
    transferDate: '',
    accountNumber: '',
    amount: null,
    senderCompany: '',
    description: '',
    invoiceRef: '',
  };

  if (!text.trim()) {
    return empty;
  }

  const normalized = text.replace(/\r\n/g, '\n').trim();

  // 1. Amount (re-use scored currency matcher unless user manually picked one)
  const candidates = parseBankTransferAmounts(normalized, ignoreNumbers);
  const amount =
    overrideAmount !== null ? overrideAmount : candidates[0]?.amount ?? null;

  // 2. Transfer date (supports dd/mm/yyyy, dd-mm-yyyy, dd/mm/yy + optional HH:MM)
  let transferDate = '';
  const dateTimePatterns = [
    /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s+(\d{1,2}:\d{2}(?::\d{2})?)\b/,
    /\b(\d{1,2}:\d{2}(?::\d{2})?)\s+(?:ngay|ngày)?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/i,
    /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/,
  ];

  const dtMatch1 = normalized.match(dateTimePatterns[0]);
  if (dtMatch1) {
    transferDate = `${dtMatch1[1]} ${dtMatch1[2]}`;
  } else {
    const dtMatch2 = normalized.match(dateTimePatterns[1]);
    if (dtMatch2) {
      transferDate = `${dtMatch2[2]} ${dtMatch2[1]}`;
    } else {
      const dtMatch3 = normalized.match(dateTimePatterns[2]);
      if (dtMatch3) {
        transferDate = dtMatch3[1];
      }
    }
  }

  // 3. Account number (after TK / STK / Tài khoản / A/C)
  let accountNumber = '';
  const accountMatch = normalized.match(
    /(?:\bSTK\b|\bTK\b|Tài khoản|Tai khoan|\bA\/C\b)\s*[:#]?\s*([0-9][0-9.\-]{5,19})/i,
  );
  if (accountMatch) {
    accountNumber = cleanParsedField(accountMatch[1]);
  }

  // 4. Transfer description (ND: / Nội dung: / GD: / Diễn giải: / fallback after SD or amount)
  let description = '';
  const labeledContentMatch = normalized.match(
    /(?:Nội dung(?:\s+chuyển khoản|\s+CK|\s+GD)?|Noi dung(?:\s+CK|\s+GD)?|\bND\b|\bGD\b|Diễn giải|Dien giai)\s*[:\-]\s*([\s\S]+?)(?=\n\s*(?:Số dư|So du|\bSD\b|Mã GD|Ma GD|Ref|Thời gian|Thoi gian)\b|\.\s*(?:Số dư|So du|\bSD\b|Mã GD|Ma GD|Ref)\b|$)/i,
  );

  if (labeledContentMatch) {
    description = labeledContentMatch[1].replace(/\n+/g, ' ').trim();
  } else {
    // Try segment after "SD: ..." / "So du ..."
    const afterBalanceMatch = normalized.match(
      /(?:\bSD\b|So du|Số dư)\s*[:=]?\s*[\d.,\s]+(?:VND|VNĐ|đ|d)?\s*[.,;\-]?\s*([A-Za-zÀ-ỹ][\s\S]+)$/i,
    );
    if (afterBalanceMatch) {
      description = afterBalanceMatch[1].replace(/\n+/g, ' ').trim();
    } else {
      // Try stripping leading bank header tokens (e.g. "ACB: TK 188... +16.500.000 VND 24/12/2026")
      const stripped = normalized
        .replace(/^.*?(?:\bVND\b|\bVNĐ\b|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}:\d{2})\s*[.,;\-]?\s*/i, '')
        .trim();
      if (/[A-Za-zÀ-ỹ]{2,}/.test(stripped) && stripped.length < normalized.length) {
        description = stripped.replace(/\n+/g, ' ').trim();
      }
    }
  }

  // Strip trailing bank trace tokens (Ref, Mã GD, SD)
  description = cleanParsedField(
    description.replace(
      /\s*(?:\.|\s-\s|;|\n)\s*(?:Số dư|So du|\bSD\b|Mã GD|Ma GD|Ma giao dich|Ref|Trace|FT\d{6,})\b.*$/i,
      '',
    ),
  );

  // Guard: if description is just currency / pure numbers / date fragment, clear it
  if (description && !/[A-Za-zÀ-ỹ]{2,}/.test(description)) {
    description = '';
  }

  const searchPool = description || normalized;

  // 5. Sender company (CTY, CONG TY, CÔNG TY, CTCP, DNTN, HKD, ...)
  let senderCompany = '';
  const companyRegex =
    /\b((?:CÔNG TY|CONG TY|CTY|CTCP|CTTNHH|CT\s+TNHH|CT\s+CP|DNTN|HỘ KINH DOANH|HO KINH DOANH|HKD|DOANH NGHIỆP|DOANH NGHIEP|CHI NHÁNH|CHI NHANH)\b[^\n;|]*)/i;
  const companyMatch = searchPool.match(companyRegex);
  if (companyMatch) {
    let rawCompany = companyMatch[1];
    // Stop before common transfer verbs / product words / invoice tags / dash separators
    rawCompany = rawCompany.replace(
      /\s*(?:[-–—_]\s*(?:chuyen|chuyển|thanh|ck|tt|tra|trả|mua|dat|đặt|tam|tạm|que|hd|hđ|so_hd|so\s*hd|số\s*hđ|inv)\b|\b(?:chuyen\s+tien|chuyển\s+tiền|chuyen\s+khoan|chuyển\s+khoản|chuyen\s+tk|thanh\s+toan|thanh\s+toán|tra\s+tien|trả\s+tiền|dat\s+coc|đặt\s+cọc|tam\s+ung|tạm\s+ứng|ck|tt|mua|nop\s+tien|nộp\s+tiền|hoa\s+don|hóa\s+đơn|so_hd|so\s*hd|số\s*hđ|sohd|que\s+han|que\s+hàn|tam\s+inox|tấm\s+inox|cuon\s+dong|cuộn\s+đồng|nhom\s+ong|nhôm\s+ống|thep\s+tron|thép\s+tròn)\b|\b(?:hd|hđ)\s*[:#_\-]?\s*\d).*$/i,
      '',
    );
    rawCompany = rawCompany.replace(/\s*[-–—]\s*.*$/, '');
    rawCompany = cleanParsedField(rawCompany);

    // Ensure there's actual company name beyond the prefix
    const words = rawCompany.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      senderCompany = rawCompany;
    }
  }

  // 6. Invoice number reference (So_HD, So HD, Số HĐ, SOHD, HD 123, INV-123)
  let invoiceRef = '';
  const invoicePatterns = [
    /(?:So_HD|So\s*HD|Số\s*HĐ|SoHD|SOHD|HĐ\s*số|HD\s*so|Số\s*hóa\s*đơn|So\s*hoa\s*don|\bINV\b)\s*[:#_\-\s]*([A-Z0-9]*\d[A-Z0-9\-/]{0,16})/i,
    /\b(?:HD|HĐ)\s*[:#_\-\s]+([A-Z0-9]*\d[A-Z0-9\-/]{0,16})/i,
    /\bHD(\d{1,12})\b/i,
  ];

  for (const pattern of invoicePatterns) {
    const invMatch = searchPool.match(pattern) ?? normalized.match(pattern);
    if (invMatch && invMatch[1]) {
      invoiceRef = cleanParsedField(invMatch[1]);
      break;
    }
  }

  return {
    transferDate,
    accountNumber,
    amount,
    senderCompany,
    description,
    invoiceRef,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildInvoiceCsv(draft: InvoiceDraft): string {
  const {subtotal, vatAmount, grandTotal, lineTotals} = calculateInvoiceTotals(draft);
  const parsedSms = parseBankTransferDetails(
    draft.bankTransferNote,
    [draft.buyerTaxCode, draft.invoiceNumber],
    draft.selectedTransferAmount,
  );
  const rows: (string | number)[][] = [
    ['Đơn vị bán hàng', SELLER_INFO.companyName],
    ['MST bên bán', SELLER_INFO.taxCode],
    ['Tài khoản ACB', `${SELLER_INFO.bankAccount} - ${SELLER_INFO.bankName}`],
    ['Ngày hóa đơn', `${draft.day}/${draft.month}/${draft.year}`],
    ['Ký hiệu', draft.symbol],
    ['Số hóa đơn', draft.invoiceNumber],
    ['Tên đơn vị mua', draft.buyerName],
    ['MST khách hàng', draft.buyerTaxCode],
    ['Địa chỉ khách hàng', draft.buyerAddress],
    ['Hình thức TT', draft.paymentMethod],
    [],
    ['TT', 'Tên, quy cách hàng', 'ĐVT', 'SL', 'Đơn giá', 'Thành tiền', 'Ghi chú đầu vào (Nội bộ)'],
  ];

  draft.items.forEach((item, index) => {
    rows.push([
      index + 1,
      item.name,
      item.unit,
      item.quantity,
      parseIntegerVnd(item.unitPrice) || '',
      lineTotals[index] || '',
      item.inputNote,
    ]);
  });

  rows.push([]);
  rows.push(['', '', '', '', 'Cộng tiền hàng', subtotal, '']);
  rows.push(['', '', '', '', `Tiền thuế GTGT ${draft.vatRate}%`, vatAmount, '']);
  rows.push(['', '', '', '', 'Tổng cộng tiền thanh toán', grandTotal, '']);
  rows.push(['', 'Bằng chữ', readVietnameseMoney(grandTotal)]);
  rows.push([]);
  rows.push(['Số ĐT Kế toán', SELLER_INFO.accountantPhone]);
  rows.push(['Số ĐT Sales', draft.salesPhone]);
  rows.push([
    'Đối chiếu công nợ',
    draft.paymentStatus === 'credit'
      ? 'Công nợ'
      : draft.paymentStatus === 'other'
        ? 'Ghi chú/Khác'
        : 'Đã chuyển khoản',
  ]);
  rows.push([
    'Thông tin chuyển khoản khách hàng',
    draft.paymentStatus === 'transferred' ? draft.bankTransferNote : '',
  ]);
  rows.push([
    'Ghi chú cho kế toán (TM / CK cá nhân)',
    draft.paymentStatus === 'other' ? draft.accountingNote ?? '' : '',
  ]);
  if (draft.paymentStatus === 'transferred' && draft.bankTransferNote.trim()) {
    rows.push([]);
    rows.push([
      'Ngày chuyển khoản',
      'Số tài khoản',
      'Số tiền',
      'Công ty chuyển khoản',
      'Nội dung chuyển khoản',
      'Số hóa đơn (SMS)',
    ]);
    rows.push([
      parsedSms.transferDate,
      parsedSms.accountNumber,
      parsedSms.amount ?? '',
      parsedSms.senderCompany,
      parsedSms.description,
      parsedSms.invoiceRef,
    ]);
  }

  // Prepend UTF-8 BOM so Microsoft Excel opens Vietnamese characters cleanly
  return `\uFEFF${rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n')}`;
}
