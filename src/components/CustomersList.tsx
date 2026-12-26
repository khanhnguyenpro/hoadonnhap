import {Building2, Plus, Search, Trash2} from 'lucide-react';
import {type FormEvent, useMemo, useState} from 'react';
import type {SavedCustomer} from '../types/invoice';
import {isValidTaxCode, normalizeTaxCodeInput} from '../utils/vietnamese';

interface CustomersListProps {
  customers: SavedCustomer[];
  onSelectCustomer: (customer: SavedCustomer) => void;
  onSaveCustomer: (customer: SavedCustomer) => void;
  onDeleteCustomer: (taxCode: string) => void;
}

export function CustomersList({
  customers,
  onSelectCustomer,
  onSaveCustomer,
  onDeleteCustomer,
}: CustomersListProps) {
  const [query, setQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [taxCode, setTaxCode] = useState('');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [formError, setFormError] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return customers;
    }
    return customers.filter(
      (c) =>
        c.taxCode.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q),
    );
  }, [customers, query]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeTaxCodeInput(taxCode);
    if (!isValidTaxCode(normalized)) {
      setFormError('Mã số thuế cần gồm 10 số hoặc 13 số (VD: 0312983281 hoặc 0312983281-001).');
      return;
    }
    if (!name.trim()) {
      setFormError('Vui lòng nhập tên đơn vị.');
      return;
    }
    onSaveCustomer({
      taxCode: normalized,
      name: name.trim(),
      address: address.trim(),
      source: 'Nhập thủ công',
      lastUsedAt: new Date().toISOString(),
    });
    setTaxCode('');
    setName('');
    setAddress('');
    setFormError('');
    setShowAddForm(false);
  };

  return (
    <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Danh bạ khách hàng đã lưu
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Mỗi lần tra cứu MST thành công hoặc lưu hóa đơn nháp, thông tin khách sẽ tự động lưu vào đây để lần sau điền ngay.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm MST, tên công ty..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:border-titan-blue focus:outline-none focus:ring-2 focus:ring-titan-blue/15"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-titan-blue hover:bg-[#0b4b84] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm khách
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-lg p-5 mb-6"
        >
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Thêm nhanh thông tin khách hàng
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Mã số thuế
              </label>
              <input
                type="text"
                value={taxCode}
                onChange={(e) => {
                  setTaxCode(e.target.value);
                  setFormError('');
                }}
                placeholder="VD: 0312983281"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:border-titan-blue focus:outline-none"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Tên đơn vị
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setFormError('');
                }}
                placeholder="CÔNG TY TNHH ..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-titan-blue focus:outline-none"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Địa chỉ xuất hóa đơn
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/TP"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:border-titan-blue focus:outline-none"
              />
            </div>
          </div>

          {formError && <p className="text-xs text-red-600 mt-2">{formError}</p>}

          <div className="flex items-center justify-end gap-2 mt-4">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setFormError('');
              }}
              className="px-3.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-sm font-medium text-white bg-titan-blue hover:bg-[#0b4b84] rounded-md transition-colors cursor-pointer"
            >
              Lưu khách hàng
            </button>
          </div>
        </form>
      )}

      {customers.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg py-16 px-6 text-center">
          <Building2 className="w-9 h-9 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900">
            Danh bạ khách hàng đang trống
          </h2>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Khi bạn tra cứu một MST mới ở màn hình soạn hóa đơn, thông tin công ty sẽ tự động xuất hiện ở đây cho những lần xuất hóa đơn sau.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg py-12 px-6 text-center">
          <p className="text-sm text-slate-600">
            Không tìm thấy khách hàng nào với từ khóa “{query}”.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile card list */}
          <div className="sm:hidden space-y-3">
            {filtered.map((customer) => (
              <div
                key={`mobile-${customer.taxCode}`}
                className="bg-white border border-slate-200 rounded-lg p-4 space-y-2"
              >
                <div className="font-mono text-xs font-semibold text-titan-blue">
                  MST: {customer.taxCode}
                </div>
                <div className="font-medium text-sm text-slate-900">
                  {customer.name}
                </div>
                <div className="text-xs text-slate-500">
                  {customer.address || 'Chưa có địa chỉ'}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <span className="text-[11px] text-slate-400">
                    {customer.source || 'Tra cứu MST'}
                  </span>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectCustomer(customer)}
                      className="px-2.5 py-1 text-xs font-medium text-titan-blue bg-blue-50 rounded cursor-pointer"
                    >
                      Điền vào HĐ
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomer(customer.taxCode)}
                      aria-label="Xóa khách hàng"
                      className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden sm:block bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">Mã số thuế</th>
                    <th className="py-3 px-4">Tên đơn vị / Địa chỉ</th>
                    <th className="py-3 px-4 whitespace-nowrap">Nguồn</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filtered.map((customer) => (
                    <tr
                      key={customer.taxCode}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 align-top font-mono font-medium text-slate-900 whitespace-nowrap">
                        {customer.taxCode}
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="font-medium text-slate-900">
                          {customer.name}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {customer.address || 'Chưa có địa chỉ'}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-xs text-slate-500 whitespace-nowrap">
                        {customer.source || 'Tra cứu MST'}
                      </td>
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onSelectCustomer(customer)}
                            className="px-2.5 py-1.5 text-xs font-medium text-titan-blue hover:bg-blue-50 rounded transition-colors cursor-pointer"
                          >
                            Điền vào hóa đơn
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomer(customer.taxCode)}
                            title="Xóa khách hàng"
                            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
