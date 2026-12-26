import {
  Download,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {
  COMMON_UNITS,
  PAYMENT_METHODS,
  SELLER_INFO,
  VAT_RATE_OPTIONS,
  type InvoiceDraft,
  type InvoiceLineItem,
  type PrintMode,
  type SavedCustomer,
} from '../types/invoice';
import {
  calculateInvoiceTotals,
  formatUnitPriceInput,
  formatVnd,
  formatVndStrict,
  isValidTaxCode,
  normalizeTaxCodeInput,
  parseBankTransferAmounts,
  parseBankTransferDetails,
  readVietnameseMoney,
} from '../utils/vietnamese';
import {BankTransferPanel} from './BankTransferPanel';

interface InvoiceEditorProps {
  draft: InvoiceDraft;
  savedCustomers: SavedCustomer[];
  recentSalesPhones: string[];
  printMode: PrintMode;
  onChangePrintMode: (mode: PrintMode) => void;
  onUpdateDraft: (updater: (prev: InvoiceDraft) => InvoiceDraft) => void;
  onSaveDraft: () => void;
  onResetDraft: () => void;
  onExportCsv: () => void;
  onAutoSaveCustomer: (customer: SavedCustomer) => void;
}

type LookupState =
  | {status: 'idle'}
  | {status: 'loading'}
  | {status: 'success'; message: string}
  | {status: 'error'; message: string};

export function InvoiceEditor({
  draft,
  savedCustomers,
  recentSalesPhones,
  printMode,
  onChangePrintMode,
  onUpdateDraft,
  onSaveDraft,
  onResetDraft,
  onExportCsv,
  onAutoSaveCustomer,
}: InvoiceEditorProps) {
  const [lookupState, setLookupState] = useState<LookupState>({status: 'idle'});
  const [logoError, setLogoError] = useState(false);
  const [qrError, setQrError] = useState(false);
  const lastQueriedMstRef = useRef<string>('');
  const abortRef = useRef<AbortController | null>(null);

  const {subtotal, vatAmount, grandTotal, lineTotals} =
    calculateInvoiceTotals(draft);
  const amountInWords = readVietnameseMoney(grandTotal);

  const transferCandidates = parseBankTransferAmounts(draft.bankTransferNote, [
    draft.buyerTaxCode,
    draft.invoiceNumber,
  ]);
  const reconciledTransferAmount =
    draft.selectedTransferAmount !== null
      ? draft.selectedTransferAmount
      : transferCandidates[0]?.amount ?? null;

  const parsedSmsDetails = parseBankTransferDetails(
    draft.bankTransferNote,
    [draft.buyerTaxCode, draft.invoiceNumber],
    reconciledTransferAmount,
  );

  let printReconciliationText = 'Chưa có thông tin chuyển khoản';
  let printReconciliationColor = 'text-slate-700';
  if (draft.paymentStatus === 'credit') {
    printReconciliationText = 'Công nợ (không cần SMS chuyển khoản)';
    printReconciliationColor = 'text-slate-900 font-semibold';
  } else if (draft.paymentStatus === 'other') {
    printReconciliationText = draft.accountingNote?.trim()
      ? 'Ghi chú/Khác (xem ghi chú cho kế toán bên dưới)'
      : 'Ghi chú/Khác (chưa nhập nội dung ghi chú)';
    printReconciliationColor = 'text-amber-800 font-semibold';
  } else if (reconciledTransferAmount !== null && grandTotal > 0) {
    const diff = reconciledTransferAmount - grandTotal;
    if (diff === 0) {
      printReconciliationText = `Đã khớp số tiền cần thanh toán (${formatVndStrict(reconciledTransferAmount)} đ)`;
      printReconciliationColor = 'text-emerald-800 font-semibold';
    } else if (diff < 0) {
      printReconciliationText = `Chuyển thiếu ${formatVndStrict(Math.abs(diff))} đ (Nhận ${formatVndStrict(reconciledTransferAmount)} đ / Cần thu ${formatVndStrict(grandTotal)} đ)`;
      printReconciliationColor = 'text-amber-800 font-semibold';
    } else {
      printReconciliationText = `Chuyển dư ${formatVndStrict(diff)} đ (Nhận ${formatVndStrict(reconciledTransferAmount)} đ / Hóa đơn ${formatVndStrict(grandTotal)} đ)`;
      printReconciliationColor = 'text-titan-blue font-semibold';
    }
  } else if (reconciledTransferAmount !== null) {
    printReconciliationText = `Nhận diện số tiền chuyển khoản: ${formatVndStrict(reconciledTransferAmount)} đ`;
    printReconciliationColor = 'text-slate-900 font-semibold';
  }

  const performTaxLookup = async (rawCode: string, forceRemote = false) => {
    const normalized = normalizeTaxCodeInput(rawCode);
    if (!isValidTaxCode(normalized)) {
      if (forceRemote) {
        setLookupState({
          status: 'error',
          message: 'MST cần gồm 10 số (hoặc 13 số cho chi nhánh).',
        });
      }
      return;
    }

    if (!forceRemote) {
      const localMatch = savedCustomers.find((c) => c.taxCode === normalized);
      if (localMatch) {
        onUpdateDraft((prev) => ({
          ...prev,
          buyerTaxCode: localMatch.taxCode,
          buyerName: localMatch.name,
          buyerAddress: localMatch.address,
        }));
        lastQueriedMstRef.current = normalized;
        setLookupState({
          status: 'success',
          message: 'Đã tự động điền từ danh bạ khách hàng đã lưu.',
        });
        return;
      }
    }

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    lastQueriedMstRef.current = normalized;
    setLookupState({status: 'loading'});

    try {
      const res = await fetch(
        `/api/tax-lookup/${encodeURIComponent(normalized)}`,
        {signal: controller.signal},
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        data?: {
          taxCode: string;
          name: string;
          address: string;
          internationalName?: string;
          shortName?: string;
          status?: string;
          source?: string;
        };
      };

      if (!res.ok || !json.ok || !json.data) {
        const localFallback = savedCustomers.find(
          (c) => c.taxCode === normalized,
        );
        if (localFallback) {
          onUpdateDraft((prev) => ({
            ...prev,
            buyerTaxCode: localFallback.taxCode,
            buyerName: localFallback.name,
            buyerAddress: localFallback.address,
          }));
          setLookupState({
            status: 'success',
            message: 'Đã điền từ danh bạ đã lưu.',
          });
          return;
        }
        setLookupState({
          status: 'error',
          message:
            json.error ||
            'Không tìm thấy doanh nghiệp với MST này. Bạn có thể nhập thủ công.',
        });
        return;
      }

      const found = json.data;
      onUpdateDraft((prev) => ({
        ...prev,
        buyerTaxCode: found.taxCode || normalized,
        buyerName: found.name,
        buyerAddress: found.address,
      }));
      onAutoSaveCustomer({
        taxCode: found.taxCode || normalized,
        name: found.name,
        address: found.address,
        internationalName: found.internationalName,
        shortName: found.shortName,
        status: found.status,
        source: found.source || 'Tra cứu MST',
        lastUsedAt: new Date().toISOString(),
      });

      const statusNote = found.status ? ` · ${found.status}` : '';
      setLookupState({
        status: 'success',
        message: `Đã tự động điền thông tin từ ${found.source || 'hệ thống thuế'}${statusNote}.`,
      });
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setLookupState({
        status: 'error',
        message:
          'Không kết nối được tra cứu MST lúc này. Vui lòng nhập tay thông tin khách hàng.',
      });
    }
  };

  useEffect(() => {
    const normalized = normalizeTaxCodeInput(draft.buyerTaxCode);
    if (!isValidTaxCode(normalized)) {
      return;
    }
    if (normalized === lastQueriedMstRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      void performTaxLookup(normalized, false);
    }, 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.buyerTaxCode]);

  const updateItem = (
    id: string,
    field: keyof InvoiceLineItem,
    value: string,
  ) => {
    onUpdateDraft((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === id ? {...item, [field]: value} : item,
      ),
    }));
  };

  const handleAddItem = () => {
    const newItem: InvoiceLineItem = {
      id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: '',
      unit: 'Kg',
      quantity: '',
      unitPrice: '',
      inputNote: '',
    };
    onUpdateDraft((prev) => ({
      ...prev,
      items: [...prev.items, newItem],
    }));
  };

  const handleRemoveItem = (id: string) => {
    onUpdateDraft((prev) => {
      if (prev.items.length <= 1) {
        return {
          ...prev,
          items: [
            {
              ...prev.items[0],
              name: '',
              unit: 'Kg',
              quantity: '',
              unitPrice: '',
              inputNote: '',
            },
          ],
        };
      }
      return {
        ...prev,
        items: prev.items.filter((item) => item.id !== id),
      };
    });
  };

  const notesWithContent = draft.items
    .map((item, idx) => ({index: idx + 1, name: item.name, note: item.inputNote}))
    .filter((entry) => entry.note.trim().length > 0);

  return (
    <div className="max-w-[980px] mx-auto px-3 sm:px-6 py-5 sm:py-6 invoice-workspace-grid">
      {/* Compact Workspace Toolbar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-4 sm:mb-5 pb-3 sm:pb-4 border-b border-slate-200">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-5">
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
              Thuế GTGT:
            </span>
            <div className="inline-flex items-center p-0.5 bg-slate-200/75 rounded-md">
              {VAT_RATE_OPTIONS.map((rate) => {
                const active = draft.vatRate === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() =>
                      onUpdateDraft((prev) => ({...prev, vatRate: rate}))
                    }
                    className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors cursor-pointer whitespace-nowrap min-h-[30px] ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {rate}%
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-start gap-2">
            <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
              Chế độ in:
            </span>
            <div className="inline-flex items-center p-0.5 bg-slate-200/75 rounded-md">
              <button
                type="button"
                onClick={() => onChangePrintMode('internal')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap min-h-[30px] ${
                  printMode === 'internal'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kèm TT & đầu vào
              </button>
              <button
                type="button"
                onClick={() => onChangePrintMode('customer')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap min-h-[30px] ${
                  printMode === 'customer'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chỉ hóa đơn
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 sm:flex items-center gap-2">
          <button
            type="button"
            onClick={onSaveDraft}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Lưu nháp
          </button>
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Tải CSV
          </button>
          <button
            type="button"
            onClick={() => {
              lastQueriedMstRef.current = '';
              setLookupState({status: 'idle'});
              onResetDraft();
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-slate-200/70 sm:bg-transparent hover:text-slate-900 hover:bg-slate-200/90 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Tạo mới
          </button>
        </div>
      </div>

      {/* Shared Datalists */}
      <datalist id="recent-sales-phones">
        {recentSalesPhones.map((phone) => (
          <option key={phone} value={phone} />
        ))}
      </datalist>
      <datalist id="saved-customers-mst">
        {savedCustomers.map((c) => (
          <option key={c.taxCode} value={c.taxCode}>
            {c.name}
          </option>
        ))}
      </datalist>
      <datalist id="payment-methods-list">
        {PAYMENT_METHODS.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <datalist id="common-units-list">
        {COMMON_UNITS.map((unit) => (
          <option key={unit} value={unit} />
        ))}
      </datalist>
      <datalist id="input-source-suggestions">
        <option value="HĐ đầu vào số " />
        <option value="Kho A - Tồn kho" />
        <option value="NCC: " />
        <option value="Nhập khẩu - Lô " />
      </datalist>

      {/* Main Centered A4 Invoice Sheet */}
      <div className="invoice-sheet-paper bg-white border border-slate-200 rounded-lg sm:rounded-sm p-4 sm:p-8 print:p-0 print:border-0">
        {/* Seller Info (exact match to uploaded PDF, responsive on mobile) */}
        <div className="flex flex-col sm:flex-row sm:items-start gap-3 sm:gap-5 pb-3 border-b-2 border-slate-900">
          <div className="flex items-center gap-3 sm:block sm:w-28 shrink-0 pt-0.5">
            {!logoError ? (
              <img
                src={SELLER_INFO.logoSrc}
                alt="Logo Titan Materials"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-16 sm:w-full h-auto object-contain shrink-0"
              />
            ) : (
              <div className="w-16 h-14 sm:w-24 sm:h-20 border border-titan-blue flex flex-col items-center justify-center text-titan-blue font-bold text-[10px] sm:text-xs text-center shrink-0">
                <span>TITAN</span>
                <span className="text-[9px] sm:text-[10px] font-medium">
                  MATERIALS
                </span>
              </div>
            )}
            <h1 className="sm:hidden font-serif font-bold text-titan-red text-[18px] leading-snug tracking-wide">
              {SELLER_INFO.companyName}
            </h1>
          </div>

          <div className="flex-1 min-w-0 text-[12.5px] sm:text-[13px] leading-[1.55] text-slate-900">
            <h1 className="hidden sm:block font-serif font-bold text-titan-red text-[26px] leading-tight tracking-wide">
              {SELLER_INFO.companyName}
            </h1>
            <div className="sm:mt-1">
              <span className="font-bold">MST (Tax code) </span>
              <span className="font-bold tracking-wider">
                {SELLER_INFO.taxCodeSpaced}
              </span>
            </div>
            <div>
              <span>Địa chỉ (Address): </span>
              <span>{SELLER_INFO.address}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                Điện thoại (Tel):{' '}
                <span className="tabular-nums">{SELLER_INFO.phone}</span>
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-slate-400">
                |
              </span>
              <span className="tabular-nums">
                {SELLER_INFO.accountantPhone} (kế toán)
              </span>
              <span
                aria-hidden="true"
                className={`hidden sm:inline text-slate-400 ${
                  draft.salesPhone.trim() ? '' : 'print:hidden'
                }`}
              >
                |
              </span>
              <span
                className={`inline-flex items-center gap-1 ${
                  draft.salesPhone.trim() ? '' : 'print:hidden'
                }`}
              >
                <label htmlFor="sales-phone" className="whitespace-nowrap">
                  Sales:
                </label>
                <input
                  id="sales-phone"
                  type="tel"
                  inputMode="tel"
                  list="recent-sales-phones"
                  value={draft.salesPhone}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      salesPhone: e.target.value,
                    }))
                  }
                  placeholder="Nhập số sales"
                  className="invoice-input-ghost w-32 px-1 py-0.5 text-[12.5px] sm:text-[13px] font-mono tabular-nums text-slate-900 placeholder:font-sans placeholder:text-slate-400 border-b border-dashed border-slate-300 print:border-0 print:w-auto"
                />
              </span>
            </div>
            <div className="mt-0.5">
              <span>Tài khoản (A/C number): </span>
              <span className="font-semibold font-mono text-slate-950">
                {SELLER_INFO.bankAccount}
              </span>
              <span> - Tài khoản {SELLER_INFO.bankName}</span>
            </div>
          </div>
        </div>

        {/* Invoice Title Band (QR + Red VAT Title + Symbol / No.) */}
        <div className="py-3 sm:py-4">
          <div className="flex items-start justify-between gap-3 sm:gap-4">
            <div className="w-16 sm:w-24 shrink-0">
              {!qrError ? (
                <img
                  src={SELLER_INFO.qrSrc}
                  alt="Mã QR hóa đơn Titan Materials"
                  referrerPolicy="no-referrer"
                  onError={() => setQrError(true)}
                  className="w-16 h-16 sm:w-20 sm:h-20 object-contain"
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-slate-400">
                  QR
                </div>
              )}
            </div>

            <div className="flex-1 text-center min-w-0">
              <h2 className="font-serif font-bold text-titan-red text-[18px] sm:text-[25px] leading-tight tracking-wide">
                HÓA ĐƠN GIÁ TRỊ GIA TĂNG
              </h2>
              <div className="font-serif font-bold text-titan-red text-xs sm:text-sm mt-0.5">
                (VAT INVOICE)
              </div>
              <div className="mt-1.5 inline-flex items-center justify-center gap-0.5 sm:gap-1 font-serif italic font-semibold text-xs sm:text-sm text-slate-900">
                <span>Ngày</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  value={draft.day}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      day: e.target.value.replace(/\D/g, '').slice(0, 2),
                    }))
                  }
                  aria-label="Ngày hóa đơn"
                  className="invoice-input-ghost w-7 sm:w-8 text-center font-serif italic font-semibold tabular-nums"
                />
                <span>Tháng</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  value={draft.month}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      month: e.target.value.replace(/\D/g, '').slice(0, 2),
                    }))
                  }
                  aria-label="Tháng hóa đơn"
                  className="invoice-input-ghost w-7 sm:w-8 text-center font-serif italic font-semibold tabular-nums"
                />
                <span>Năm</span>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={draft.year}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      year: e.target.value.replace(/\D/g, '').slice(0, 4),
                    }))
                  }
                  aria-label="Năm hóa đơn"
                  className="invoice-input-ghost w-11 sm:w-12 text-center font-serif italic font-semibold tabular-nums"
                />
              </div>
            </div>

            <div className="hidden sm:block sm:w-40 shrink-0 text-[13px] text-slate-900 space-y-1 pt-1">
              <div className="flex items-center justify-end gap-1.5">
                <span className="whitespace-nowrap">Ký hiệu :</span>
                <input
                  type="text"
                  value={draft.symbol}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      symbol: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="...."
                  aria-label="Ký hiệu hóa đơn"
                  className="invoice-input-ghost w-20 font-mono text-[13px] px-1 py-0.5 text-slate-900 placeholder:text-slate-400"
                />
              </div>
              <div className="flex items-center justify-end gap-1.5">
                <span className="whitespace-nowrap">Số (No.):</span>
                <input
                  type="text"
                  value={draft.invoiceNumber}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
                      ...prev,
                      invoiceNumber: e.target.value,
                    }))
                  }
                  placeholder="xxx"
                  aria-label="Số hóa đơn"
                  className="invoice-input-ghost w-20 font-mono text-[13px] px-1 py-0.5 text-slate-900 placeholder:text-slate-400 tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Mobile compact Symbol & Invoice No. row */}
          <div className="sm:hidden mt-3 pt-2.5 border-t border-dashed border-slate-200 grid grid-cols-2 gap-3 text-xs text-slate-900">
            <div className="flex items-center gap-1.5">
              <span className="whitespace-nowrap text-slate-600">Ký hiệu:</span>
              <input
                type="text"
                value={draft.symbol}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    symbol: e.target.value.toUpperCase(),
                  }))
                }
                placeholder="...."
                aria-label="Ký hiệu hóa đơn"
                className="flex-1 min-w-0 font-mono px-2 py-1 bg-slate-50 border border-slate-300 rounded text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-titan-blue focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="whitespace-nowrap text-slate-600">Số:</span>
              <input
                type="text"
                value={draft.invoiceNumber}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    invoiceNumber: e.target.value,
                  }))
                }
                placeholder="xxx"
                aria-label="Số hóa đơn"
                className="flex-1 min-w-0 font-mono px-2 py-1 bg-slate-50 border border-slate-300 rounded text-slate-900 placeholder:text-slate-400 tabular-nums focus:bg-white focus:border-titan-blue focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Framed Buyer Details (stacks labels above inputs on narrow phones) */}
        <div className="border border-slate-900 sm:border-b-0">
          <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 px-2.5 py-2 sm:py-1.5 border-b border-slate-900 text-[13px]">
            <label
              htmlFor="buyer-name"
              className="whitespace-nowrap text-slate-700 sm:text-slate-900 text-xs sm:text-[13px] font-medium sm:w-[92px] shrink-0"
            >
              Tên đơn vị:
            </label>
            <input
              id="buyer-name"
              type="text"
              value={draft.buyerName}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  buyerName: e.target.value,
                }))
              }
              placeholder="Tự động điền khi nhập MST bên dưới hoặc nhập tay"
              className="invoice-input-ghost flex-1 min-w-0 px-0 sm:px-1.5 py-0.5 text-[13px] font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400"
            />
          </div>

          <div className="px-2.5 py-2 sm:py-1.5 border-b border-slate-900 text-[13px] bg-blue-50/45 print:bg-transparent">
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
              <label
                htmlFor="buyer-mst"
                className="whitespace-nowrap text-slate-700 sm:text-slate-900 text-xs sm:text-[13px] font-medium sm:w-[92px] shrink-0"
              >
                Mã số thuế:
              </label>
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <input
                  id="buyer-mst"
                  type="text"
                  list="saved-customers-mst"
                  value={draft.buyerTaxCode}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateDraft((prev) => ({
                      ...prev,
                      buyerTaxCode: val,
                    }));
                    if (lookupState.status !== 'idle') {
                      setLookupState({status: 'idle'});
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void performTaxLookup(draft.buyerTaxCode, true);
                    }
                  }}
                  placeholder="Nhập MST khách (VD: 0312983281)"
                  className="invoice-input-ghost flex-1 min-w-0 px-0 sm:px-1.5 py-1 sm:py-0.5 font-mono text-[13px] font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 tracking-wider"
                />
                <button
                  type="button"
                  onClick={() => void performTaxLookup(draft.buyerTaxCode, true)}
                  disabled={lookupState.status === 'loading'}
                  className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-1 text-xs font-medium text-white bg-titan-blue hover:bg-[#0b4b84] disabled:opacity-60 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {lookupState.status === 'loading' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang tìm</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-3.5 h-3.5" />
                      <span>Tìm MST</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {lookupState.status === 'success' && (
              <p className="no-print text-xs text-emerald-700 mt-1 sm:pl-[100px]">
                {lookupState.message}
              </p>
            )}
            {lookupState.status === 'error' && (
              <p className="no-print text-xs text-red-600 mt-1 sm:pl-[100px]">
                {lookupState.message}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 px-2.5 py-2 sm:py-1.5 border-b border-slate-900 text-[13px]">
            <label
              htmlFor="buyer-address"
              className="whitespace-nowrap text-slate-700 sm:text-slate-900 text-xs sm:text-[13px] font-medium sm:w-[92px] shrink-0"
            >
              Địa chỉ:
            </label>
            <input
              id="buyer-address"
              type="text"
              value={draft.buyerAddress}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  buyerAddress: e.target.value,
                }))
              }
              placeholder="Địa chỉ xuất hóa đơn của khách hàng"
              className="invoice-input-ghost flex-1 min-w-0 px-0 sm:px-1.5 py-0.5 text-[13px] text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 px-2.5 py-2 sm:py-1.5 text-[13px]">
            <label
              htmlFor="payment-method"
              className="whitespace-nowrap text-slate-700 sm:text-slate-900 text-xs sm:text-[13px] font-medium sm:w-[92px] shrink-0"
            >
              Hình thức TT:
            </label>
            <input
              id="payment-method"
              type="text"
              list="payment-methods-list"
              value={draft.paymentMethod}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  paymentMethod: e.target.value,
                }))
              }
              className="invoice-input-ghost sm:w-56 px-0 sm:px-1.5 py-0.5 text-[13px] text-slate-900"
            />
          </div>
        </div>

        {/* Mobile Stacked Item Cards (No Horizontal Scrolling on Phones!) */}
        <div className="sm:hidden print:hidden mt-3 space-y-2.5">
          {draft.items.map((item, index) => {
            const rowTotal = lineTotals[index] || 0;
            return (
              <div
                key={`mobile-${item.id}`}
                className="border border-slate-300 rounded-md p-3 bg-white space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-semibold text-slate-600">
                    Mục #{index + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(item.id)}
                    aria-label={`Xóa dòng ${index + 1}`}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Xóa
                  </button>
                </div>

                <div>
                  <label className="sr-only">Tên, quy cách hàng dòng {index + 1}</label>
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => updateItem(item.id, 'name', e.target.value)}
                    placeholder="Tên & quy cách sản phẩm"
                    className="w-full px-2.5 py-2 text-sm font-medium text-slate-900 bg-slate-50/70 border border-slate-300 rounded focus:bg-white focus:border-titan-blue focus:outline-none"
                  />
                  <div className="mt-1.5 flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-slate-50 border border-dashed border-slate-300 focus-within:bg-white focus-within:border-solid focus-within:border-titan-blue">
                    <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                      Đầu vào:
                    </span>
                    <input
                      type="text"
                      list="input-source-suggestions"
                      value={item.inputNote}
                      onChange={(e) =>
                        updateItem(item.id, 'inputNote', e.target.value)
                      }
                      placeholder="NCC / số HĐ đầu vào (không in)"
                      className="w-full min-w-0 bg-transparent text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <span className="block text-[11px] text-slate-500 mb-0.5">
                      ĐVT
                    </span>
                    <input
                      type="text"
                      list="common-units-list"
                      value={item.unit}
                      onChange={(e) => updateItem(item.id, 'unit', e.target.value)}
                      className="w-full px-2 py-1.5 text-sm text-center border border-slate-300 rounded focus:border-titan-blue focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 mb-0.5">
                      SL
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={item.quantity}
                      onChange={(e) =>
                        updateItem(
                          item.id,
                          'quantity',
                          e.target.value.replace(/[^\d.,]/g, ''),
                        )
                      }
                      placeholder="0"
                      className="w-full px-2 py-1.5 text-sm text-right font-mono tabular-nums border border-slate-300 rounded focus:border-titan-blue focus:outline-none"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] text-slate-500 mb-0.5">
                      Đơn giá
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={item.unitPrice}
                      onChange={(e) =>
                        updateItem(
                          item.id,
                          'unitPrice',
                          formatUnitPriceInput(e.target.value),
                        )
                      }
                      placeholder="0"
                      className="w-full px-2 py-1.5 text-sm text-right font-mono tabular-nums border border-slate-300 rounded focus:border-titan-blue focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 text-xs">
                  <span className="text-slate-500">Thành tiền</span>
                  <span className="font-mono font-semibold text-sm text-slate-900 tabular-nums">
                    {formatVnd(rowTotal)}
                  </span>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleAddItem}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium text-titan-blue bg-blue-50/70 hover:bg-blue-100/70 border border-dashed border-titan-blue/50 rounded-md transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm dòng sản phẩm
          </button>

          {/* Mobile Totals Summary Card */}
          <div className="border border-slate-900 rounded-sm bg-white p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-700">Cộng tiền hàng:</span>
              <span className="font-mono font-medium tabular-nums text-slate-900">
                {formatVnd(subtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-700">Tiền thuế GTGT {draft.vatRate}%:</span>
              <span className="font-mono font-medium tabular-nums text-slate-900">
                {formatVnd(vatAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-slate-300 text-sm font-bold text-slate-950">
              <span>Tổng thanh toán:</span>
              <span className="font-mono tabular-nums">{formatVnd(grandTotal)}</span>
            </div>
            <div className="pt-1.5 border-t border-dashed border-slate-200 italic text-slate-800">
              <span className="font-bold">(Bằng chữ: </span>
              <span className="font-semibold">{amountInWords || '/'}</span>
              <span className="font-bold">)</span>
            </div>
          </div>
        </div>

        {/* Official 6-Column Line Items Table (Desktop & Print) */}
        <div className="hidden sm:block print:block overflow-x-auto">
          <table className="w-full min-w-[680px] print:min-w-0 border-collapse table-fixed">
            <colgroup>
              <col className="w-[46px]" />
              <col />
              <col className="w-[78px]" />
              <col className="w-[88px]" />
              <col className="w-[126px]" />
              <col className="w-[138px]" />
            </colgroup>

            <thead>
              <tr className="text-[13px] font-bold text-slate-900">
                <th className="border border-slate-900 bg-white py-2 px-1 text-center">
                  TT
                </th>
                <th className="border border-slate-900 bg-white py-2 px-2 text-center">
                  <span>Tên, quy cách hàng</span>
                  <span className="no-print block text-[11px] font-normal text-slate-500 mt-0.5">
                    kèm ghi chú nguồn đầu vào (nội bộ, không in)
                  </span>
                </th>
                <th className="border border-slate-900 bg-white py-2 px-1 text-center">
                  ĐVT
                </th>
                <th className="border border-slate-900 bg-white py-2 px-1 text-center">
                  SL
                </th>
                <th className="border border-slate-900 bg-white py-2 px-2 text-center">
                  Đơn giá
                </th>
                <th className="border border-slate-900 bg-white py-2 px-2 text-center">
                  Thành tiền
                </th>
              </tr>
            </thead>

            <tbody>
              {draft.items.map((item, index) => {
                const rowTotal = lineTotals[index] || 0;
                return (
                  <tr key={item.id} className="text-[13px] align-top">
                    <td className="border border-slate-900 bg-white py-2 px-1 text-center">
                      <div className="font-mono tabular-nums text-slate-900">
                        {index + 1}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        title={`Xóa dòng ${index + 1}`}
                        aria-label={`Xóa dòng ${index + 1}`}
                        className="no-print mt-1.5 inline-flex items-center justify-center p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>

                    <td className="border border-slate-900 bg-white py-1.5 px-2">
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) =>
                          updateItem(item.id, 'name', e.target.value)
                        }
                        placeholder="Tên & quy cách sản phẩm"
                        aria-label={`Tên hàng dòng ${index + 1}`}
                        className="invoice-input-ghost w-full px-1.5 py-1 text-[13px] font-medium text-slate-900 placeholder:font-normal placeholder:text-slate-400"
                      />

                      {/* Internal Input Source Note placed directly underneath Name / Spec (Hidden on Customer Print) */}
                      <div className="no-print mt-1 flex items-center gap-1.5 px-1.5 py-1 rounded bg-slate-50 border border-dashed border-slate-300 focus-within:bg-white focus-within:border-solid focus-within:border-titan-blue transition-colors">
                        <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                          Đầu vào HĐ:
                        </span>
                        <input
                          type="text"
                          list="input-source-suggestions"
                          value={item.inputNote}
                          onChange={(e) =>
                            updateItem(item.id, 'inputNote', e.target.value)
                          }
                          placeholder="NCC / số HĐ đầu vào / kho (không in lên HĐ)"
                          aria-label={`Nguồn đầu vào dòng ${index + 1}`}
                          className="w-full min-w-0 bg-transparent text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none"
                        />
                      </div>
                    </td>

                    <td className="border border-slate-900 bg-white py-1.5 px-1">
                      <input
                        type="text"
                        list="common-units-list"
                        value={item.unit}
                        onChange={(e) =>
                          updateItem(item.id, 'unit', e.target.value)
                        }
                        aria-label={`ĐVT dòng ${index + 1}`}
                        className="invoice-input-ghost w-full px-1 py-1 text-[13px] text-center text-slate-900"
                      />
                    </td>

                    <td className="border border-slate-900 bg-white py-1.5 px-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={item.quantity}
                        onChange={(e) =>
                          updateItem(
                            item.id,
                            'quantity',
                            e.target.value.replace(/[^\d.,]/g, ''),
                          )
                        }
                        placeholder="0"
                        aria-label={`Số lượng dòng ${index + 1}`}
                        className="invoice-input-ghost w-full px-1 py-1 text-[13px] text-right font-mono tabular-nums text-slate-900 placeholder:text-slate-300"
                      />
                    </td>

                    <td className="border border-slate-900 bg-white py-1.5 px-1.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={item.unitPrice}
                        onChange={(e) =>
                          updateItem(
                            item.id,
                            'unitPrice',
                            formatUnitPriceInput(e.target.value),
                          )
                        }
                        placeholder="0"
                        aria-label={`Đơn giá dòng ${index + 1}`}
                        className="invoice-input-ghost w-full px-1 py-1 text-[13px] text-right font-mono tabular-nums text-slate-900 placeholder:text-slate-300"
                      />
                    </td>

                    <td className="border border-slate-900 bg-white py-2.5 px-2 text-right font-mono tabular-nums text-slate-900 font-medium">
                      {formatVnd(rowTotal)}
                    </td>
                  </tr>
                );
              })}

              {/* Add Row Button Row */}
              <tr className="no-print">
                <td
                  colSpan={6}
                  className="border-x border-slate-900 bg-white py-1.5 px-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={handleAddItem}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-titan-blue hover:bg-blue-50 rounded transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm dòng sản phẩm
                    </button>
                    <span className="text-[11px] text-slate-500">
                      {notesWithContent.length} / {draft.items.length} dòng đã ghi nguồn đầu vào
                    </span>
                  </div>
                </td>
              </tr>

              {/* Totals Rows */}
              <tr className="text-[13px]">
                <td
                  colSpan={5}
                  className="border border-slate-900 bg-white py-1.5 px-3 text-right text-slate-900"
                >
                  Cộng tiền hàng:
                </td>
                <td className="border border-slate-900 bg-white py-1.5 px-2 text-right font-mono tabular-nums font-medium text-slate-900">
                  {formatVnd(subtotal)}
                </td>
              </tr>

              <tr className="text-[13px]">
                <td
                  colSpan={5}
                  className="border border-slate-900 bg-white py-1.5 px-3 text-right text-slate-900"
                >
                  Tiền thuế GTGT {draft.vatRate}%:
                </td>
                <td className="border border-slate-900 bg-white py-1.5 px-2 text-right font-mono tabular-nums font-medium text-slate-900">
                  {formatVnd(vatAmount)}
                </td>
              </tr>

              <tr className="text-[13px] font-bold">
                <td
                  colSpan={5}
                  className="border border-slate-900 bg-white py-1.5 px-3 text-right text-slate-900"
                >
                  Tổng cộng tiền thanh toán:
                </td>
                <td className="border border-slate-900 bg-white py-1.5 px-2 text-right font-mono tabular-nums text-slate-950">
                  {formatVnd(grandTotal)}
                </td>
              </tr>

              {/* Amount in Vietnamese Words */}
              <tr className="text-[13px]">
                <td
                  colSpan={6}
                  className="border border-slate-900 bg-white py-2 px-3 text-slate-900"
                >
                  <span className="font-bold italic">(Bằng chữ: </span>
                  <span className="font-semibold italic">
                    {amountInWords || '/'}
                  </span>
                  <span className="font-bold italic">)</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Signatures */}
        <div className="pt-6 pb-8 sm:pb-16 print:pt-4 print:pb-6">
          <div className="grid grid-cols-2 gap-4 sm:gap-8 text-center text-xs sm:text-[13px] text-slate-900">
            <div>
              <div className="font-semibold">Người mua hàng (Buyer)</div>
              <div className="text-[11px] sm:text-xs italic text-slate-500 mt-0.5 print:text-slate-600">
                (Ký, ghi rõ họ tên)
              </div>
            </div>
            <div>
              <div className="font-semibold">Người bán hàng (Seller)</div>
              <div className="text-[11px] sm:text-xs italic text-slate-500 mt-0.5 print:text-slate-600">
                (Ký, ghi rõ họ tên, đóng dấu)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Printable Internal Summary (printed together on the SAME A4 page when printMode === 'internal') */}
      <div className="hidden print-internal-section pt-2.5 border-t border-dashed border-slate-500 text-[11px] leading-snug text-slate-900">
        <div className="flex items-center justify-between gap-4 mb-1.5">
          <h3 className="font-bold text-xs uppercase tracking-wide text-slate-900">
            Thông tin đối chiếu nội bộ kế toán
          </h3>
          <span className="font-mono text-[10.5px] text-slate-700">
            KT: {SELLER_INFO.accountantPhone}
            {draft.salesPhone.trim() ? ` · Sales: ${draft.salesPhone.trim()}` : ''}
          </span>
        </div>

        {notesWithContent.length > 0 && (
          <table className="print-internal-table w-full border-collapse mb-2">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-400 px-2 py-0.5 text-center w-8">
                  TT
                </th>
                <th className="border border-slate-400 px-2 py-0.5 text-left w-[34%]">
                  Sản phẩm
                </th>
                <th className="border border-slate-400 px-2 py-0.5 text-left">
                  Nguồn hàng / HĐ đầu vào
                </th>
              </tr>
            </thead>
            <tbody>
              {notesWithContent.map((entry) => (
                <tr key={entry.index}>
                  <td className="border border-slate-400 px-2 py-0.5 text-center font-mono">
                    {entry.index}
                  </td>
                  <td className="border border-slate-400 px-2 py-0.5">
                    {entry.name || '—'}
                  </td>
                  <td className="border border-slate-400 px-2 py-0.5">
                    {entry.note}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="border border-slate-400 rounded-xs p-2 bg-slate-50/70">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <div>
              <span className="font-semibold">Tình trạng thanh toán: </span>
              <span>
                {draft.paymentStatus === 'credit'
                  ? 'Công nợ'
                  : draft.paymentStatus === 'other'
                    ? 'Ghi chú/Khác'
                    : 'Đã chuyển khoản'}
              </span>
            </div>
            <div className={`font-mono text-[10.5px] ${printReconciliationColor}`}>
              {printReconciliationText}
            </div>
          </div>

          {draft.paymentStatus === 'transferred' && draft.bankTransferNote.trim() && (
            <>
              <table className="print-internal-table w-full border-collapse mt-1.5 text-[10.5px]">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-400 px-1.5 py-0.5 text-left">
                      Ngày CK
                    </th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-left">
                      Số TK
                    </th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-right">
                      Số tiền
                    </th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-left">
                      Công ty CK
                    </th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-left">
                      Nội dung CK
                    </th>
                    <th className="border border-slate-400 px-1.5 py-0.5 text-left">
                      Số HĐ
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="bg-white">
                    <td className="border border-slate-400 px-1.5 py-0.5 font-mono">
                      {parsedSmsDetails.transferDate}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-0.5 font-mono">
                      {parsedSmsDetails.accountNumber}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-0.5 text-right font-mono">
                      {parsedSmsDetails.amount !== null
                        ? `${formatVndStrict(parsedSmsDetails.amount)} đ`
                        : ''}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-0.5">
                      {parsedSmsDetails.senderCompany}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-0.5 break-words">
                      {parsedSmsDetails.description}
                    </td>
                    <td className="border border-slate-400 px-1.5 py-0.5 font-mono">
                      {parsedSmsDetails.invoiceRef}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="mt-1.5 pt-1 border-t border-dashed border-slate-300 text-[10.5px]">
                <span className="font-semibold">SMS gốc: </span>
                <span className="whitespace-pre-wrap break-words">
                  {draft.bankTransferNote.trim()}
                </span>
              </div>
            </>
          )}
          {draft.paymentStatus === 'other' && draft.accountingNote?.trim() && (
            <div className="mt-1.5 pt-1 border-t border-dashed border-slate-300 text-[10.5px]">
              <span className="font-semibold">Ghi chú cho kế toán (TM / CK cá nhân): </span>
              <span className="whitespace-pre-wrap break-words">
                {draft.accountingNote.trim()}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Debt Reconciliation Box (Matched Width) */}
      <div className="mt-5">
        <BankTransferPanel
          paymentStatus={draft.paymentStatus ?? 'transferred'}
          value={draft.bankTransferNote}
          accountingNote={draft.accountingNote ?? ''}
          selectedAmount={draft.selectedTransferAmount}
          grandTotal={grandTotal}
          ignoreNumbers={[draft.buyerTaxCode, draft.invoiceNumber]}
          onChangePaymentStatus={(status) =>
            onUpdateDraft((prev) => ({
              ...prev,
              paymentStatus: status,
            }))
          }
          onChangeText={(text) =>
            onUpdateDraft((prev) => ({
              ...prev,
              bankTransferNote: text,
            }))
          }
          onChangeAccountingNote={(text) =>
            onUpdateDraft((prev) => ({
              ...prev,
              accountingNote: text,
            }))
          }
          onSelectAmount={(amount) =>
            onUpdateDraft((prev) => ({
              ...prev,
              selectedTransferAmount: amount,
            }))
          }
        />
      </div>
    </div>
  );
}
