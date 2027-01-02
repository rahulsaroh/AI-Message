import type { MessageThread } from '../types';
import { extractBankSummary, formatCurrency } from './messagingHelpers';

export interface MerchantSpend {
  merchant: string;
  currency: string;
  totalSpent: number;
  count: number;
  sharePercent: number;
  amountLabel: string;
}

export interface MonthlyFlowBucket {
  monthKey: string;
  label: string;
  currency: string;
  debit: number;
  credit: number;
}

export interface SpendingInsightsReport {
  currency: string;
  availableCurrencies: string[];
  totalDebit: number;
  totalCredit: number;
  netFlow: number;
  averageDebit: number;
  debitCount: number;
  creditCount: number;
  topMerchants: MerchantSpend[];
  monthlyBuckets: MonthlyFlowBucket[];
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function buildSpendingInsights(
  threads: MessageThread[],
  preferredCurrency?: string
): SpendingInsightsReport {
  const summary = extractBankSummary(threads);
  const availableCurrencies = summary.byCurrency.map((c) => c.currency);
  const currency =
    preferredCurrency && availableCurrencies.includes(preferredCurrency)
      ? preferredCurrency
      : summary.currency;

  const filtered = summary.transactions.filter((tx) => tx.currency === currency);
  const merchantMap = new Map<string, { total: number; count: number }>();
  const monthMap = new Map<string, { label: string; debit: number; credit: number }>();

  let totalDebit = 0;
  let totalCredit = 0;
  let debitCount = 0;
  let creditCount = 0;

  for (const tx of filtered) {
    const d = new Date(tx.timestamp);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = `${MONTH_NAMES[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
    const monthBucket = monthMap.get(monthKey) ?? { label, debit: 0, credit: 0 };

    if (tx.transactionType === 'debit') {
      totalDebit += tx.amountValue;
      debitCount += 1;
      monthBucket.debit += tx.amountValue;

      const merchantName = (tx.merchant || tx.senderName || 'Other').trim();
      const existing = merchantMap.get(merchantName) ?? { total: 0, count: 0 };
      existing.total += tx.amountValue;
      existing.count += 1;
      merchantMap.set(merchantName, existing);
    } else {
      totalCredit += tx.amountValue;
      creditCount += 1;
      monthBucket.credit += tx.amountValue;
    }

    monthMap.set(monthKey, monthBucket);
  }

  const topMerchants: MerchantSpend[] = Array.from(merchantMap.entries())
    .map(([merchant, stats]) => ({
      merchant,
      currency,
      totalSpent: stats.total,
      count: stats.count,
      sharePercent: totalDebit > 0 ? Math.round((stats.total / totalDebit) * 100) : 0,
      amountLabel: formatCurrency(stats.total, currency),
    }))
    .sort((a, b) => b.totalSpent - a.totalSpent)
    .slice(0, 6);

  const monthlyBuckets: MonthlyFlowBucket[] = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([monthKey, val]) => ({
      monthKey,
      label: val.label,
      currency,
      debit: val.debit,
      credit: val.credit,
    }));

  return {
    currency,
    availableCurrencies,
    totalDebit,
    totalCredit,
    netFlow: totalCredit - totalDebit,
    averageDebit: debitCount > 0 ? totalDebit / debitCount : 0,
    debitCount,
    creditCount,
    topMerchants,
    monthlyBuckets,
  };
}
