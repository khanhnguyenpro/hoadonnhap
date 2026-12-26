import {Copy, FileText, Search, Trash2} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {InvoiceDraft} from '../types/invoice';
import {
  calculateInvoiceTotals,
  formatVndStrict,
  parseBankTransferAmounts,
} from '../utils/vietnamese';

interface DraftsListProps {
  drafts: InvoiceDraft[];
  onLoadDraft: (draft: InvoiceDraft) => void;
  onDuplicateDraft: (draft: InvoiceDraft) => void;
  onDeleteDraft: (id: string) => void;
  onCreateNew: () => void;
}

export function DraftsList({
  drafts,
  onLoadDraft,
  onDuplicateDraft,
  onDeleteDraft,
  onCreateNew,
}: DraftsListProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return drafts;
    }
    return drafts.filter(
      (d) =>
        d.buyerName.toLowerCase().includes(q) ||
        d.buyerTaxCode.toLowerCase().includes(q) ||
        d.invoiceNumber.toLowerCase().includes(q) ||
        d.items.some(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            i.inputNote.toLowerCase().includes(q),
        ),
    );
  }, [drafts, query]);

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Lịch sử hóa đơn nháp
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Các bản nháp được lưu cục bộ trên trình duyệt này để đối chiếu và chỉnh sửa lại nhanh chóng.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tên khách, MST, số HĐ, ghi chú..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:border-titan-blue focus:outline-none focus:ring-2 focus:ring-titan-blue/15"
          />
        </div>
      </div>

      {drafts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg py-16 px-6 text-center">
          <FileText className="w-9 h-9 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">
            Chưa có hóa đơn nháp nào được lưu
          </h2>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Sau khi nhập thông tin khách hàng và sản phẩm, nhấn “Lưu nháp” để lưu lại bản nháp kèm ghi chú đầu vào và thông tin chuyển khoản.
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="mt-5 px-4 py-2 text-sm font-medium text-white bg-titan-blue hover:bg-[#0b4b84] rounded-md transition-colors cursor-pointer"
          >
            Soạn hóa đơn đầu tiên
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg py-12 px-6 text-center">
          <p className="text-sm text-slate-600">
            Không tìm thấy hóa đơn nháp nào phù hợp với từ khóa “{query}”.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile card list */}
          <div className="sm:hidden space-y-3">
            {filtered.map((draft) => {
              const {grandTotal} = calculateInvoiceTotals(draft);
              const candidates = parseBankTransferAmounts(draft.bankTransferNote, [
                draft.buyerTaxCode,
                draft.invoiceNumber,
              ]);
              const matchedAmount =
                draft.selectedTransferAmount !== null
                  ? draft.selectedTransferAmount
                  : candidates[0]?.amount ?? null;

              let transferStatus = 'Chưa có thông tin CK';
              let statusClass = 'text-slate-500';
              if (draft.paymentStatus === 'credit') {
                transferStatus = 'Công nợ';
                statusClass = 'text-slate-800 font-medium';
              } else if (draft.paymentStatus === 'other') {
                transferStatus = 'Ghi chú/Khác';
                statusClass = 'text-amber-700 font-medium';
              } else if (matchedAmount !== null && grandTotal > 0) {
                if (matchedAmount === grandTotal) {
                  transferStatus = 'Đã khớp tiền';
                  statusClass = 'text-emerald-700 font-medium';
                } else if (matchedAmount < grandTotal) {
                  transferStatus = `Thiếu ${formatVndStrict(grandTotal - matchedAmount)} đ`;
                  statusClass = 'text-amber-700 font-medium';
                } else {
                  transferStatus = `Dư ${formatVndStrict(matchedAmount - grandTotal)} đ`;
                  statusClass = 'text-titan-blue font-medium';
                }
              } else if (matchedAmount !== null) {
                transferStatus = `Đã nhận ${formatVndStrict(matchedAmount)} đ`;
                statusClass = 'text-slate-700';
              }

              return (
                <div
                  key={`mobile-${draft.id}`}
                  className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">
                        {draft.buyerName || 'Chưa điền tên đơn vị'}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 font-mono">
                        {draft.day}/{draft.month}/{draft.year} ·{' '}
                        {draft.buyerTaxCode || 'Chưa có MST'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-bold text-sm text-slate-900 tabular-nums">
                        {formatVndStrict(grandTotal)} đ
                      </div>
                      <div className={`text-[11px] mt-0.5 ${statusClass}`}>
                        {transferStatus}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="text-[11px] text-slate-500">
                      {draft.items.length} dòng · VAT {draft.vatRate}%
                      {draft.salesPhone?.trim() ? ` · Sales: ${draft.salesPhone.trim()}` : ''}
                    </span>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onLoadDraft(draft)}
                        className="px-2.5 py-1 text-xs font-medium text-titan-blue bg-blue-50 rounded cursor-pointer"
                      >
                        Mở sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateDraft(draft)}
                        aria-label="Nhân bản hóa đơn nháp"
                        className="p-1.5 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteDraft(draft.id)}
                        aria-label="Xóa bản nháp"
                        className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden sm:block bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">Ngày / Số HĐ</th>
                    <th className="py-3 px-4">Khách hàng / MST</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Tổng thanh toán</th>
                    <th className="py-3 px-4 whitespace-nowrap">Chuyển khoản</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filtered.map((draft) => {
                    const {grandTotal} = calculateInvoiceTotals(draft);
                    const candidates = parseBankTransferAmounts(draft.bankTransferNote, [
                      draft.buyerTaxCode,
                      draft.invoiceNumber,
                    ]);
                    const matchedAmount =
                      draft.selectedTransferAmount !== null
                        ? draft.selectedTransferAmount
                        : candidates[0]?.amount ?? null;

                    let transferStatus = 'Chưa có thông tin CK';
                    let statusClass = 'text-slate-500';
                    if (draft.paymentStatus === 'credit') {
                      transferStatus = 'Công nợ';
                      statusClass = 'text-slate-800 font-medium';
                    } else if (draft.paymentStatus === 'other') {
                      transferStatus = 'Ghi chú/Khác';
                      statusClass = 'text-amber-700 font-medium';
                    } else if (matchedAmount !== null && grandTotal > 0) {
                      if (matchedAmount === grandTotal) {
                        transferStatus = 'Đã khớp tiền';
                        statusClass = 'text-emerald-700 font-medium';
                      } else if (matchedAmount < grandTotal) {
                        transferStatus = `Thiếu ${formatVndStrict(grandTotal - matchedAmount)} đ`;
                        statusClass = 'text-amber-700 font-medium';
                      } else {
                        transferStatus = `Dư ${formatVndStrict(matchedAmount - grandTotal)} đ`;
                        statusClass = 'text-titan-blue font-medium';
                      }
                    } else if (matchedAmount !== null) {
                      transferStatus = `Đã nhận ${formatVndStrict(matchedAmount)} đ`;
                      statusClass = 'text-slate-700';
                    }

                    const noteCount = draft.items.filter((i) => i.inputNote.trim().length > 0).length;

                    return (
                      <tr key={draft.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap align-top">
                          <div className="font-mono text-slate-900 tabular-nums">
                            {draft.day}/{draft.month}/{draft.year}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 font-mono">
                            {draft.symbol || '—'} · {draft.invoiceNumber || 'Nháp'}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="font-medium text-slate-900">
                            {draft.buyerName || 'Chưa điền tên đơn vị'}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                            <span className="font-mono">{draft.buyerTaxCode || 'Chưa có MST'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{draft.items.length} dòng hàng</span>
                            {noteCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{noteCount} ghi chú đầu vào</span>
                              </>
                            )}
                            {draft.salesPhone?.trim() && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">Sales: {draft.salesPhone.trim()}</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right align-top whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatVndStrict(grandTotal)} đ
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            VAT {draft.vatRate}%
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top whitespace-nowrap">
                          <div className={`text-xs ${statusClass}`}>{transferStatus}</div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            Cập nhật {new Date(draft.updatedAt).toLocaleDateString('vi-VN')}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onLoadDraft(draft)}
                              className="px-2.5 py-1.5 text-xs font-medium text-titan-blue hover:bg-blue-50 rounded transition-colors cursor-pointer"
                            >
                              Mở sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicateDraft(draft)}
                              title="Nhân bản hóa đơn nháp"
                              className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                            >
                              <Copy className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteDraft(draft.id)}
                              title="Xóa bản nháp"
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
