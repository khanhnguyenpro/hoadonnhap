import {Printer} from 'lucide-react';
import type {ActiveTab} from '../types/invoice';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  draftCount: number;
  customerCount: number;
  onPrint: () => void;
}

export function TopBar({
  activeTab,
  onSelectTab,
  draftCount,
  customerCount,
  onPrint,
}: TopBarProps) {
  const navItems: {id: ActiveTab; label: string; shortLabel: string}[] = [
    {id: 'editor', label: 'Soạn hóa đơn', shortLabel: 'Soạn'},
    {
      id: 'drafts',
      label: draftCount > 0 ? `Lịch sử nháp (${draftCount})` : 'Lịch sử nháp',
      shortLabel: draftCount > 0 ? `Nháp (${draftCount})` : 'Nháp',
    },
    {
      id: 'customers',
      label: customerCount > 0 ? `Khách hàng (${customerCount})` : 'Khách hàng',
      shortLabel: customerCount > 0 ? `Khách (${customerCount})` : 'Khách',
    },
  ];

  return (
    <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-13 sm:h-14 flex items-center justify-between gap-2 sm:gap-8">
        <button
          type="button"
          onClick={() => onSelectTab('editor')}
          className="text-sm sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-titan-blue rounded"
        >
          Titan Materials
        </button>

        <nav className="flex items-center gap-3 sm:gap-7">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative py-3.5 sm:py-4 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-titan-blue ${
                  isActive
                    ? 'text-titan-blue'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.shortLabel}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-titan-blue"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onPrint}
          className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-white bg-titan-blue hover:bg-[#0b4b84] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-titan-blue"
        >
          <Printer className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="hidden sm:inline">In / Xuất PDF</span>
          <span className="sm:hidden">PDF</span>
        </button>
      </div>
    </header>
  );
}
