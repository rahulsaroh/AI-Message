import { useState } from 'react';
import { FolderPlus, Plus, Trash2 } from 'lucide-react';
import { getAllCategoryIds, getCategoryLabel } from '../utils/classifier';
import type { ClassificationRule, CustomGroup, MessageCategory } from '../types';

interface RulesViewProps {
  rules: ClassificationRule[];
  customGroups?: CustomGroup[];
  onOpenManageGroups?: () => void;
  onAddRule: (rule: Omit<ClassificationRule, 'id'>) => void;
  onToggleRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
}

export function RulesView({
  rules,
  customGroups = [],
  onOpenManageGroups,
  onAddRule,
  onToggleRule,
  onDeleteRule,
}: RulesViewProps) {
  const [label, setLabel] = useState('');
  const [matchType, setMatchType] = useState<'keyword' | 'sender'>('keyword');
  const [pattern, setPattern] = useState('');
  const [targetCategory, setTargetCategory] = useState<MessageCategory>('bank');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pattern.trim()) {
      setError('Enter a keyword or sender text to match.');
      return;
    }
    onAddRule({
      label: label.trim() || `Route "${pattern.trim()}" to ${getCategoryLabel(targetCategory, customGroups)}`,
      matchType,
      pattern: pattern.trim(),
      targetCategory,
      enabled: true,
    });
    setLabel('');
    setPattern('');
    setError('');
  };

  return (
    <div className="flex-1 overflow-y-auto slim-scroll bg-[#f6f7f9] pb-20 md:pb-12">
      <div className="max-w-4xl mx-auto px-4 lg:px-8 py-8 lg:py-10 space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Auto-Grouping Rules
          </h1>
          <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed max-w-2xl">
            Rules run entirely on your device in priority order: sender overrides first (including permanent Family moves), then custom keywords, followed by spam, OTP, bank, family, company &amp; promo, saved-contact friends, and others. Updating a rule re-sorts your inbox immediately.
          </p>
        </div>

        {/* Add Custom Rule Form */}
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Create custom rule</h2>
            {onOpenManageGroups && (
              <button
                type="button"
                onClick={onOpenManageGroups}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                <FolderPlus className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                Manage groups
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="rule-pattern" className="block text-xs font-medium text-slate-700 mb-1.5">
                Match text (sender or keyword)
              </label>
              <input
                id="rule-pattern"
                type="text"
                value={pattern}
                onChange={(e) => {
                  setPattern(e.target.value);
                  setError('');
                }}
                placeholder={matchType === 'sender' ? 'e.g. Dr. Patel or HDFC' : 'e.g. parcel, invoice, payroll'}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
              />
            </div>

            <div>
              <label htmlFor="rule-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                Match on
              </label>
              <select
                id="rule-type"
                value={matchType}
                onChange={(e) => setMatchType(e.target.value as 'keyword' | 'sender')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 cursor-pointer"
              >
                <option value="keyword">Message keyword</option>
                <option value="sender">Sender name / ID</option>
              </select>
            </div>

            <div>
              <label htmlFor="rule-target" className="block text-xs font-medium text-slate-700 mb-1.5">
                Move to group
              </label>
              <select
                id="rule-target"
                value={targetCategory}
                onChange={(e) => setTargetCategory(e.target.value as MessageCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 cursor-pointer"
              >
                {getAllCategoryIds(customGroups).map((cat) => (
                  <option key={cat} value={cat}>
                    {getCategoryLabel(cat, customGroups)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex-1 max-w-md">
              <label htmlFor="rule-label" className="block text-xs font-medium text-slate-700 mb-1.5">
                Rule name (optional)
              </label>
              <input
                id="rule-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Delivery tracking updates"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700 focus:border-teal-700"
              />
            </div>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add rule
            </button>
          </div>

          {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
        </form>

        {/* Active Rules List */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Active sorting rules</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {rules.filter((r) => r.enabled).length} of {rules.length} enabled
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={`text-sm font-semibold ${rule.enabled ? 'text-slate-900' : 'text-slate-400'}`}>
                      {rule.label}
                    </span>
                    <span className="text-xs text-slate-400" aria-hidden="true">·</span>
                    <span className="text-xs text-teal-800 font-medium">
                      {getCategoryLabel(rule.targetCategory, customGroups)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 font-mono truncate">
                    {rule.builtIn ? 'Built-in' : rule.matchType === 'sender' ? 'Sender' : 'Keyword'}: {rule.pattern}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!rule.builtIn && (
                    <button
                      type="button"
                      onClick={() => onToggleRule(rule.id)}
                      aria-pressed={rule.enabled}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        rule.enabled
                          ? 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
                          : 'bg-slate-50 text-slate-500 border-slate-200 hover:text-slate-800'
                      }`}
                    >
                      {rule.enabled ? 'Enabled' : 'Paused'}
                    </button>
                  )}
                  {rule.builtIn ? (
                    <span className="text-xs text-slate-400 px-2">Always on</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onDeleteRule(rule.id)}
                      aria-label={`Delete rule ${rule.label}`}
                      className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
