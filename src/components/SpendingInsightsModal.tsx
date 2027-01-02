import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, BarChart3, X } from 'lucide-react';
import type { MessageThread } from '../types';
import { formatCurrency } from '../utils/messagingHelpers';
import { buildSpendingInsights } from '../utils/spendingInsights';

interface SpendingInsightsModalProps {
  open: boolean;
  threads: MessageThread[];
  onClose: () => void;
}

export function SpendingInsightsModal({ open, threads, onClose }: SpendingInsightsModalProps) {
  const [selectedCurrency, setSelectedCurrency] = useState<string | undefined>(undefined);

  const report = useMemo(
    () => buildSpendingInsights(threads, selectedCurrency),
    [threads, selectedCurrency]
  );

  if (!open) return null;

  const maxBucketValue = Math.max(
    1,
    ...report.monthlyBuckets.map((b) => Math.max(b.debit, b.credit))
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Spending insights"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[88vh] overflow-y-auto slim-scroll bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">Spending insights</h2>
              <p className="text-xs text-slate-500">Parsed automatically from your Bank SMS alerts</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close spending insights"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {report.availableCurrencies.length > 1 && (
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Currency filter">
              {report.availableCurrencies.map((curr) => {
                const active = curr === report.currency;
                return (
                  <button
                    key={curr}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCurrency(curr)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {curr}
                  </button>
                );
              })}
            </div>
          )}

          {report.debitCount === 0 && report.creditCount === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700">No bank transactions detected yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Incoming debit and credit alerts in your Banks tab appear here automatically.
              </p>
            </div>
          ) : (
            <>
              {/* Key stats */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                    <ArrowUpRight className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                    Spent
                  </div>
                  <div className="text-sm sm:text-base font-bold text-slate-900 tabular-nums mt-1">
                    {formatCurrency(report.totalDebit, report.currency)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {report.debitCount} {report.debitCount === 1 ? 'debit' : 'debits'}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                    <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Received
                  </div>
                  <div className="text-sm sm:text-base font-bold text-slate-900 tabular-nums mt-1">
                    {formatCurrency(report.totalCredit, report.currency)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    {report.creditCount} {report.creditCount === 1 ? 'credit' : 'credits'}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200/70">
                  <div className="text-[11px] font-medium text-teal-800">Net flow</div>
                  <div
                    className={`text-sm sm:text-base font-bold tabular-nums mt-1 ${
                      report.netFlow >= 0 ? 'text-teal-800' : 'text-rose-600'
                    }`}
                  >
                    {report.netFlow >= 0 ? '+' : ''}
                    {formatCurrency(report.netFlow, report.currency)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    Avg {formatCurrency(report.averageDebit, report.currency)}
                  </div>
                </div>
              </div>

              {/* Monthly flow chart */}
              {report.monthlyBuckets.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Monthly flow
                    </h3>
                    <div className="flex items-center gap-3 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-sm bg-emerald-500" aria-hidden="true" />
                        In
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-sm bg-rose-500" aria-hidden="true" />
                        Out
                      </span>
                    </div>
                  </div>
                  <div className="grid gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    {report.monthlyBuckets.map((bucket) => (
                      <div key={bucket.monthKey} className="grid grid-cols-[54px_1fr] items-center gap-2.5">
                        <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                          {bucket.label}
                        </span>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-slate-200/70 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-500 rounded-full transition-all"
                                style={{ width: `${Math.max(bucket.credit > 0 ? 4 : 0, (bucket.credit / maxBucketValue) * 100)}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-medium text-slate-500 tabular-nums w-16 text-right">
                              {formatCurrency(bucket.credit, report.currency)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-slate-200/70 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-rose-500 rounded-full transition-all"
                                style={{ width: `${Math.max(bucket.debit > 0 ? 4 : 0, (bucket.debit / maxBucketValue) * 100)}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-medium text-slate-500 tabular-nums w-16 text-right">
                              {formatCurrency(bucket.debit, report.currency)}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Top merchants */}
              {report.topMerchants.length > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-2.5">
                    Top merchants
                  </h3>
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden bg-white">
                    {report.topMerchants.map((item) => (
                      <div key={item.merchant} className="px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {item.merchant}
                          </span>
                          <span className="text-xs font-bold text-slate-900 tabular-nums shrink-0">
                            {item.amountLabel}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1.5">
                          <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-teal-600 rounded-full"
                              style={{ width: `${Math.max(6, item.sharePercent)}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-slate-500 tabular-nums shrink-0">
                            {item.sharePercent}% · {item.count}×
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
