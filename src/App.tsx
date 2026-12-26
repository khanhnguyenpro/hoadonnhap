import {useCallback, useEffect, useState} from 'react';
import {CustomersList} from './components/CustomersList';
import {DraftsList} from './components/DraftsList';
import {InvoiceEditor} from './components/InvoiceEditor';
import {TopBar} from './components/TopBar';
import {
  createBlankDraft,
  type ActiveTab,
  type InvoiceDraft,
  type PrintMode,
  type SavedCustomer,
} from './types/invoice';
import {buildInvoiceCsv, isValidTaxCode, normalizeTaxCodeInput} from './utils/vietnamese';

const STORAGE_KEYS = {
  currentDraft: 'titan_vat_current_draft_v1',
  savedDrafts: 'titan_vat_saved_drafts_v1',
  savedCustomers: 'titan_vat_saved_customers_v1',
} as const;

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('editor');
  const [printMode, setPrintMode] = useState<PrintMode>('internal');
  const [toast, setToast] = useState<string | null>(null);

  const [currentDraft, setCurrentDraft] = useState<InvoiceDraft>(() => {
    const stored = readStorage<InvoiceDraft | null>(
      STORAGE_KEYS.currentDraft,
      null,
    );
    if (stored && Array.isArray(stored.items) && stored.items.length > 0) {
      return {
        ...stored,
        paymentStatus: stored.paymentStatus ?? 'transferred',
        salesPhone: stored.salesPhone ?? '',
        accountingNote: stored.accountingNote ?? '',
      };
    }
    return createBlankDraft();
  });

  const [savedDrafts, setSavedDrafts] = useState<InvoiceDraft[]>(() =>
    readStorage<InvoiceDraft[]>(STORAGE_KEYS.savedDrafts, []),
  );

  const [savedCustomers, setSavedCustomers] = useState<SavedCustomer[]>(() =>
    readStorage<SavedCustomer[]>(STORAGE_KEYS.savedCustomers, []),
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  // Persist current draft, draft history, and customer directory locally
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.currentDraft,
        JSON.stringify(currentDraft),
      );
    } catch {
      // Storage quota ignored
    }
  }, [currentDraft]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.savedDrafts,
        JSON.stringify(savedDrafts),
      );
    } catch {
      // Storage quota ignored
    }
  }, [savedDrafts]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.savedCustomers,
        JSON.stringify(savedCustomers),
      );
    } catch {
      // Storage quota ignored
    }
  }, [savedCustomers]);

  // Sync body class for internal vs customer print stylesheet
  useEffect(() => {
    if (printMode === 'internal') {
      document.body.classList.add('print-internal');
    } else {
      document.body.classList.remove('print-internal');
    }
  }, [printMode]);

  const handleSaveCustomer = useCallback((customer: SavedCustomer) => {
    const normalized = normalizeTaxCodeInput(customer.taxCode);
    setSavedCustomers((prev) => {
      const rest = prev.filter((c) => c.taxCode !== normalized);
      return [{...customer, taxCode: normalized}, ...rest].slice(0, 200);
    });
  }, []);

  const handleSaveDraft = () => {
    const now = new Date().toISOString();
    const draftToSave: InvoiceDraft = {...currentDraft, updatedAt: now};
    setSavedDrafts((prev) => {
      const existingIndex = prev.findIndex((d) => d.id === draftToSave.id);
      if (existingIndex >= 0) {
        const next = [...prev];
        next[existingIndex] = draftToSave;
        return next;
      }
      return [draftToSave, ...prev].slice(0, 100);
    });

    if (
      isValidTaxCode(draftToSave.buyerTaxCode) &&
      draftToSave.buyerName.trim()
    ) {
      handleSaveCustomer({
        taxCode: normalizeTaxCodeInput(draftToSave.buyerTaxCode),
        name: draftToSave.buyerName.trim(),
        address: draftToSave.buyerAddress.trim(),
        source: 'Hóa đơn nháp',
        lastUsedAt: now,
      });
    }

    showToast('Đã lưu hóa đơn nháp thành công.');
  };

  const handleResetDraft = () => {
    setCurrentDraft(createBlankDraft());
    showToast('Đã tạo hóa đơn nháp mới với 4 dòng sản phẩm mặc định.');
  };

  const handleLoadDraft = (draft: InvoiceDraft) => {
    setCurrentDraft({
      ...draft,
      items: draft.items.map((item) => ({...item})),
    });
    setActiveTab('editor');
    showToast('Đã mở lại hóa đơn nháp.');
  };

  const handleDuplicateDraft = (draft: InvoiceDraft) => {
    const now = new Date().toISOString();
    const copy: InvoiceDraft = {
      ...draft,
      id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      invoiceNumber: '',
      bankTransferNote: '',
      selectedTransferAmount: null,
      items: draft.items.map((item, idx) => ({
        ...item,
        id: `item_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      })),
      updatedAt: now,
    };
    setCurrentDraft(copy);
    setActiveTab('editor');
    showToast('Đã nhân bản hóa đơn nháp.');
  };

  const handleDeleteDraft = (id: string) => {
    setSavedDrafts((prev) => prev.filter((d) => d.id !== id));
    showToast('Đã xóa bản nháp.');
  };

  const handleSelectCustomer = (customer: SavedCustomer) => {
    setCurrentDraft((prev) => ({
      ...prev,
      buyerTaxCode: customer.taxCode,
      buyerName: customer.name,
      buyerAddress: customer.address,
      updatedAt: new Date().toISOString(),
    }));
    setActiveTab('editor');
    showToast(`Đã điền thông tin ${customer.name}.`);
  };

  const handleDeleteCustomer = (taxCode: string) => {
    setSavedCustomers((prev) => prev.filter((c) => c.taxCode !== taxCode));
    showToast('Đã xóa khách hàng khỏi danh bạ.');
  };

  const handleExportCsv = () => {
    const csvContent = buildInvoiceCsv(currentDraft);
    const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const fileSlug = currentDraft.buyerTaxCode
      ? normalizeTaxCodeInput(currentDraft.buyerTaxCode)
      : `${currentDraft.year}${currentDraft.month}${currentDraft.day}`;
    anchor.href = url;
    anchor.download = `hoa-don-nhap-titan-${fileSlug}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    showToast('Đã tải xuống file CSV kèm ghi chú đầu vào.');
  };

  const handlePrint = () => {
    setActiveTab('editor');
    setTimeout(() => {
      window.print();
    }, 80);
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        draftCount={savedDrafts.length}
        customerCount={savedCustomers.length}
        onPrint={handlePrint}
      />

      <main>
        {activeTab === 'editor' && (
          <InvoiceEditor
            draft={currentDraft}
            savedCustomers={savedCustomers}
            recentSalesPhones={Array.from(
              new Set(
                [currentDraft.salesPhone, ...savedDrafts.map((d) => d.salesPhone)]
                  .map((p) => (p ?? '').trim())
                  .filter(Boolean),
              ),
            )}
            printMode={printMode}
            onChangePrintMode={setPrintMode}
            onUpdateDraft={(updater) =>
              setCurrentDraft((prev) => ({
                ...updater(prev),
                updatedAt: new Date().toISOString(),
              }))
            }
            onSaveDraft={handleSaveDraft}
            onResetDraft={handleResetDraft}
            onExportCsv={handleExportCsv}
            onAutoSaveCustomer={handleSaveCustomer}
          />
        )}

        {activeTab === 'drafts' && (
          <DraftsList
            drafts={savedDrafts}
            onLoadDraft={handleLoadDraft}
            onDuplicateDraft={handleDuplicateDraft}
            onDeleteDraft={handleDeleteDraft}
            onCreateNew={() => {
              handleResetDraft();
              setActiveTab('editor');
            }}
          />
        )}

        {activeTab === 'customers' && (
          <CustomersList
            customers={savedCustomers}
            onSelectCustomer={handleSelectCustomer}
            onSaveCustomer={(customer) => {
              handleSaveCustomer(customer);
              showToast('Đã lưu thông tin khách hàng.');
            }}
            onDeleteCustomer={handleDeleteCustomer}
          />
        )}
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-sm px-4 py-2.5 rounded-md shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
