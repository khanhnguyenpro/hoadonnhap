import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Info,
  Lock,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import {SELLER_INFO, type PaymentStatus} from '../types/invoice';
import {
  formatVndStrict,
  parseBankTransferAmounts,
  parseBankTransferDetails,
} from '../utils/vietnamese';

interface BankTransferPanelProps {
  paymentStatus: PaymentStatus;
  value: string;
  accountingNote: string;
  selectedAmount: number | null;
  grandTotal: number;
  ignoreNumbers: string[];
  onChangePaymentStatus: (status: PaymentStatus) => void;
  onChangeText: (text: string) => void;
  onChangeAccountingNote: (text: string) => void;
  onSelectAmount: (amount: number | null) => void;
}

export function BankTransferPanel({
  paymentStatus,
  value,
  accountingNote,
  selectedAmount,
  grandTotal,
  ignoreNumbers,
  onChangePaymentStatus,
  onChangeText,
  onChangeAccountingNote,
  onSelectAmount,
}: BankTransferPanelProps) {
  const [copiedBank, setCopiedBank] = useState(false);
  const isTransferred = paymentStatus === 'transferred';
  const isCredit = paymentStatus === 'credit';
  const isOther = paymentStatus === 'other';

  const candidates = useMemo(
    () => parseBankTransferAmounts(value, ignoreNumbers),
    [value, ignoreNumbers],
  );

  const activeAmount = useMemo(() => {
    if (selectedAmount !== null) {
      return selectedAmount;
    }
    return candidates[0]?.amount ?? null;
  }, [selectedAmount, candidates]);

  const parsedDetails = useMemo(
    () => parseBankTransferDetails(value, ignoreNumbers, activeAmount),
    [value, ignoreNumbers, activeAmount],
  );

  const handleCopyBankInfo = async () => {
    const bankLine = `${SELLER_INFO.companyName}\nSTK: ${SELLER_INFO.bankAccount}\nNgân hàng: ${SELLER_INFO.bankName}`;
    try {
      await navigator.clipboard.writeText(bankLine);
      setCopiedBank(true);
      setTimeout(() => setCopiedBank(false), 2000);
    } catch {
      // Clipboard fallback not needed if blocked
    }
  };

  let statusIcon = <Info className="w-4 h-4 text-slate-400 shrink-0" />;
  let statusTitle = 'Chưa dán thông tin chuyển khoản';
  let statusDetail =
    'Dán tin nhắn biến động số dư hoặc số tiền khách đã chuyển khoản để đối chiếu với tổng hóa đơn.';
  let statusTone = 'bg-slate-50 border-slate-200 text-slate-700';

  if (isCredit) {
    statusIcon = <Lock className="w-4 h-4 text-slate-600 shrink-0" />;
    statusTitle = 'Công nợ — đã khóa ô dán SMS và ô ghi chú';
    statusDetail =
      'Đơn hàng ghi nhận công nợ không cần nhập SMS chuyển khoản hay ghi chú thanh toán khác.';
    statusTone = 'bg-slate-100 border-slate-200 text-slate-800';
  } else if (isOther) {
    statusIcon = <ClipboardCheck className="w-4 h-4 text-amber-600 shrink-0" />;
    statusTitle = accountingNote.trim()
      ? 'Đã ghi chú thanh toán khác cho kế toán'
      : 'Ghi chú/Khác — mở ô ghi chú cho kế toán';
    statusDetail = accountingNote.trim()
      ? 'Thông tin ghi chú sẽ được lưu và xuất kèm trên bản PDF nội bộ để kế toán cập nhật vào hệ thống.'
      : 'Ghi rõ nếu khách thanh toán tiền mặt, chuyển khoản tài khoản cá nhân hoặc lưu ý khác bên dưới.';
    statusTone = accountingNote.trim()
      ? 'bg-amber-50 border-amber-200 text-amber-900'
      : 'bg-amber-50/50 border-amber-200 text-slate-800';
  } else if (activeAmount !== null && grandTotal > 0) {
    const diff = activeAmount - grandTotal;
    if (diff === 0) {
      statusIcon = <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
      statusTitle = 'Đã khớp số tiền cần thanh toán';
      statusDetail = `Số tiền khách chuyển (${formatVndStrict(activeAmount)} đ) bằng đúng tổng cộng hóa đơn. Sẵn sàng làm đơn và xuất hóa đơn.`;
      statusTone = 'bg-emerald-50 border-emerald-200 text-emerald-900';
    } else if (diff < 0) {
      statusIcon = <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />;
      statusTitle = `Khách chuyển thiếu ${formatVndStrict(Math.abs(diff))} đ`;
      statusDetail = `Nhận diện ${formatVndStrict(activeAmount)} đ / cần thu ${formatVndStrict(grandTotal)} đ.`;
      statusTone = 'bg-amber-50 border-amber-200 text-amber-900';
    } else {
      statusIcon = <Info className="w-4 h-4 text-titan-blue shrink-0" />;
      statusTitle = `Khách chuyển dư ${formatVndStrict(diff)} đ`;
      statusDetail = `Nhận diện ${formatVndStrict(activeAmount)} đ / tổng hóa đơn ${formatVndStrict(grandTotal)} đ.`;
      statusTone = 'bg-blue-50 border-blue-200 text-slate-900';
    }
  } else if (activeAmount !== null && grandTotal === 0) {
    statusIcon = <ClipboardCheck className="w-4 h-4 text-titan-blue shrink-0" />;
    statusTitle = `Nhận diện số tiền chuyển khoản: ${formatVndStrict(activeAmount)} đ`;
    statusDetail = 'Nhập số lượng và đơn giá ở bảng trên để đối chiếu tự động.';
    statusTone = 'bg-blue-50 border-blue-200 text-slate-900';
  } else if (value.trim().length > 0) {
    statusIcon = <AlertCircle className="w-4 h-4 text-slate-500 shrink-0" />;
    statusTitle = 'Chưa nhận diện được số tiền hợp lệ trong nội dung đã dán';
    statusDetail = 'Vui lòng ghi rõ số tiền (ví dụ: 16.500.000 đ hoặc +16500000 VND).';
    statusTone = 'bg-slate-50 border-slate-200 text-slate-700';
  }

  const parsedColumns: {label: string; value: string; mono?: boolean; wide?: boolean}[] = [
    {label: 'Ngày chuyển khoản', value: parsedDetails.transferDate, mono: true},
    {label: 'Số tài khoản', value: parsedDetails.accountNumber, mono: true},
    {
      label: 'Số tiền',
      value: parsedDetails.amount !== null ? `${formatVndStrict(parsedDetails.amount)} đ` : '',
      mono: true,
    },
    {label: 'Công ty chuyển khoản', value: parsedDetails.senderCompany},
    {label: 'Nội dung chuyển khoản', value: parsedDetails.description, wide: true},
    {label: 'Số hóa đơn', value: parsedDetails.invoiceRef, mono: true},
  ];

  const showParsedGrid = isTransferred && value.trim().length > 0;

  return (
    <section
      aria-label="Đối chiếu công nợ"
      className="no-print bg-white border border-slate-200 rounded-lg p-4 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 mb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Đối chiếu công nợ
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Chọn 1 trong 3 hình thức đối chiếu thanh toán trước khi làm đơn và xuất hóa đơn.
          </p>
        </div>

        <div className="flex items-center justify-between sm:justify-start gap-3 bg-slate-50 border border-slate-200 rounded-md px-3 py-2 shrink-0">
          <div className="text-xs leading-relaxed min-w-0">
            <div className="font-mono font-semibold text-slate-900">
              ACB: {SELLER_INFO.bankAccount}
            </div>
            <div className="text-slate-500 truncate">PGD Gò Mây, HCM · Titan Materials</div>
          </div>
          <button
            type="button"
            onClick={handleCopyBankInfo}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-titan-blue hover:bg-blue-50 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedBank ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700">Đã chép</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Chép STK</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 3 Mutually Exclusive Checkboxes: Đã chuyển khoản / Công nợ / Ghi chú/Khác */}
      <div
        role="group"
        aria-label="Tình trạng thanh toán"
        className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4"
      >
        <label
          className={`flex items-start gap-2.5 p-3 rounded-md border cursor-pointer transition-colors select-none ${
            isTransferred
              ? 'bg-blue-50/60 border-titan-blue text-slate-900'
              : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
          }`}
        >
          <input
            type="checkbox"
            checked={isTransferred}
            onChange={() => onChangePaymentStatus('transferred')}
            className="mt-0.5 h-4 w-4 accent-[#0e5a9e] rounded cursor-pointer shrink-0"
          />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">
              Đã chuyển khoản
            </div>
            <div className="text-xs text-slate-600 mt-0.5">
              Mở ô dán tin nhắn ACB SMS để đối chiếu
            </div>
          </div>
        </label>

        <label
          className={`flex items-start gap-2.5 p-3 rounded-md border cursor-pointer transition-colors select-none ${
            isCredit
              ? 'bg-slate-100 border-slate-500 text-slate-900'
              : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
          }`}
        >
          <input
            type="checkbox"
            checked={isCredit}
            onChange={() => onChangePaymentStatus('credit')}
            className="mt-0.5 h-4 w-4 accent-slate-700 rounded cursor-pointer shrink-0"
          />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">
              Công nợ
            </div>
            <div className="text-xs text-slate-600 mt-0.5">
              Khóa ô dán SMS và ghi chú với đơn công nợ
            </div>
          </div>
        </label>

        <label
          className={`flex items-start gap-2.5 p-3 rounded-md border cursor-pointer transition-colors select-none ${
            isOther
              ? 'bg-amber-50/70 border-amber-500 text-slate-900'
              : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
          }`}
        >
          <input
            type="checkbox"
            checked={isOther}
            onChange={() => onChangePaymentStatus('other')}
            className="mt-0.5 h-4 w-4 accent-amber-600 rounded cursor-pointer shrink-0"
          />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">
              Ghi chú/Khác
            </div>
            <div className="text-xs text-slate-600 mt-0.5">
              Tiền mặt, CK cá nhân hoặc lưu ý cho kế toán
            </div>
          </div>
        </label>
      </div>

      <label
        htmlFor="bank-transfer-note"
        className={`block text-xs font-semibold mb-1.5 ${
          isTransferred ? 'text-slate-700' : 'text-slate-400'
        }`}
      >
        Nội dung chuyển khoản (ACB SMS)
      </label>
      <div className="relative">
        <textarea
          id="bank-transfer-note"
          rows={3}
          disabled={!isTransferred}
          value={value}
          onChange={(e) => {
            onChangeText(e.target.value);
            if (selectedAmount !== null) {
              onSelectAmount(null);
            }
          }}
          placeholder={
            isCredit
              ? 'Ô nhập đã bị khóa vì đang chọn "Công nợ"'
              : isOther
                ? 'Ô nhập đã bị khóa vì đang chọn "Ghi chú/Khác"'
                : 'Dán tin nhắn ACB SMS vào đây... (VD: ACB: TK 188533919 +16,500,000 VND luc 14:25 24/12/2026. SD: 120,000,000. ND: CTY TNHH ABC thanh toan que han So_HD 123)'
          }
          className={`w-full px-3 sm:px-3.5 py-2.5 text-sm border rounded-md resize-y transition-colors ${
            !isTransferred
              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed placeholder:text-slate-400'
              : 'bg-slate-50/50 text-slate-900 border-slate-300 placeholder:text-slate-400 focus:bg-white focus:border-titan-blue focus:outline-none focus:ring-2 focus:ring-titan-blue/15'
          }`}
        />
      </div>

      {isTransferred && candidates.length > 1 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span>Chọn số tiền đúng:</span>
          {candidates.slice(0, 4).map((candidate) => {
            const isSelected = activeAmount === candidate.amount;
            return (
              <button
                key={candidate.amount}
                type="button"
                onClick={() => onSelectAmount(candidate.amount)}
                className={`px-2.5 py-1 font-mono rounded border transition-colors cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'bg-titan-blue text-white border-titan-blue font-medium'
                    : 'bg-white text-slate-700 border-slate-300 hover:border-titan-blue'
                }`}
              >
                {formatVndStrict(candidate.amount)} đ
              </button>
            );
          })}
        </div>
      )}

      {/* Structured Parsed ACB SMS Table (Desktop) & Card Grid (Mobile) */}
      {showParsedGrid && (
        <div className="mt-4">
          <div className="text-xs font-semibold text-slate-700 mb-2">
            Bóc tách thông tin tin nhắn chuyển khoản (mục không tìm thấy sẽ để trống)
          </div>

          {/* Desktop / Tablet table */}
          <div className="hidden sm:block overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  {parsedColumns.map((col) => (
                    <th
                      key={col.label}
                      className="py-2 px-2.5 text-left border-r last:border-r-0 border-slate-200 whitespace-nowrap"
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="bg-white text-slate-900 align-top">
                  {parsedColumns.map((col) => (
                    <td
                      key={col.label}
                      className={`py-2.5 px-2.5 border-r last:border-r-0 border-slate-200 min-h-[34px] ${
                        col.mono ? 'font-mono tabular-nums whitespace-nowrap' : ''
                      } ${col.wide ? 'max-w-[240px] break-words' : ''}`}
                    >
                      {col.value}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Mobile 2-column stacked field grid */}
          <div className="sm:hidden grid grid-cols-2 border border-slate-200 rounded-md overflow-hidden bg-white divide-y divide-slate-200">
            {parsedColumns.map((col) => (
              <div
                key={col.label}
                className={`p-2.5 ${col.wide ? 'col-span-2' : 'odd:border-r odd:border-slate-200'}`}
              >
                <div className="text-[11px] font-medium text-slate-500">
                  {col.label}
                </div>
                <div
                  className={`text-xs text-slate-900 mt-0.5 min-h-[16px] break-words ${
                    col.mono ? 'font-mono tabular-nums font-medium' : ''
                  }`}
                >
                  {col.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        className={`mt-3 flex items-start gap-2.5 px-3.5 py-2.5 rounded-md border text-sm ${statusTone}`}
      >
        <div className="mt-0.5">{statusIcon}</div>
        <div className="min-w-0">
          <div className="font-semibold text-xs sm:text-sm">{statusTitle}</div>
          <div className="text-xs opacity-90 mt-0.5 tabular-nums">{statusDetail}</div>
        </div>
      </div>

      {/* Accounting note textbox — unlocked ONLY when "Ghi chú/Khác" is selected */}
      <div className="mt-4 pt-4 border-t border-slate-200">
        <label
          htmlFor="accounting-sales-note"
          className={`block text-xs font-semibold ${
            isOther ? 'text-slate-900' : 'text-slate-400'
          }`}
        >
          Ghi chú cho kế toán (TM / CK cá nhân / khác)
        </label>
        <p className={`text-xs mt-0.5 mb-2 ${isOther ? 'text-slate-500' : 'text-slate-400'}`}>
          Dùng khi khách thanh toán tiền mặt, chuyển khoản tài khoản cá nhân hoặc lưu ý khác để kế toán cập nhật vào hệ thống.
        </p>
        <textarea
          id="accounting-sales-note"
          rows={2}
          disabled={!isOther}
          value={accountingNote}
          onChange={(e) => onChangeAccountingNote(e.target.value)}
          placeholder={
            isOther
              ? 'Nhập ghi chú thanh toán tiền mặt / chuyển khoản cá nhân...'
              : 'Ô nhập đã bị khóa — chọn "Ghi chú/Khác" để nhập ghi chú cho kế toán'
          }
          className={`w-full px-3 sm:px-3.5 py-2 text-sm border rounded-md resize-y transition-colors ${
            !isOther
              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed placeholder:text-slate-400'
              : 'bg-slate-50/50 text-slate-900 border-slate-300 placeholder:text-slate-400 focus:bg-white focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/15'
          }`}
        />
      </div>
    </section>
  );
}
