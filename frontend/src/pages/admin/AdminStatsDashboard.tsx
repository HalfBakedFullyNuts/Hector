/**
 * Admin Statistics Dashboard (T-910)
 * KPI cards + simple CSS bar visuals (no chart library) + date-range filter
 */

import React, { useCallback, useEffect, useState } from 'react';

import { DashboardLayout } from '../../components/layout/DashboardLayout';

import { Button } from '../../components/common/Button';

import { adminService } from '../../services/adminService';

import type { PlatformStatistics } from '../../types/admin';

interface DateRangeParams {
  start_date?: string;
  end_date?: string;
}

interface Preset {
  id: string;
  label: string;
  range: () => { start: Date | null; end: Date | null };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Local-time YYYY-MM-DD for <input type="date"> */
function toInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Start of day (local) as clean ISO timestamp */
function toIsoStart(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00`).toISOString();
}

/** End of day (local) as clean ISO timestamp */
function toIsoEnd(dateStr: string): string {
  return new Date(`${dateStr}T23:59:59.999`).toISOString();
}

const PRESETS: Preset[] = [
  {
    id: 'all',
    label: 'All time',
    range: () => ({ start: null, end: null }),
  },
  {
    id: '7d',
    label: 'Last 7 days',
    range: () => ({ start: new Date(Date.now() - 7 * DAY_MS), end: new Date() }),
  },
  {
    id: '30d',
    label: 'Last 30 days',
    range: () => ({ start: new Date(Date.now() - 30 * DAY_MS), end: new Date() }),
  },
  {
    id: 'month',
    label: 'This month',
    range: () => {
      const now = new Date();
      return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: now };
    },
  },
];

function KpiCard({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="card">
      <h3 className="text-sm font-medium text-text-light mb-2">{label}</h3>
      <p className="text-3xl font-bold text-text-dark tabular-nums" aria-label={`${label}: ${value}`}>
        {value.toLocaleString()}
      </p>
      {hint && <p className="text-xs text-text-light mt-1">{hint}</p>}
    </div>
  );
}

/** Pure-CSS horizontal bar list */
function BarList({ data }: { data: Record<string, number> }) {
  const entries = Object.entries(data);
  const max = Math.max(1, ...entries.map(([, v]) => v));

  if (entries.length === 0) {
    return <p className="text-sm text-text-light">No data yet.</p>;
  }

  return (
    <ul className="space-y-2">
      {entries.map(([key, value]) => (
        <li key={key} className="flex items-center gap-3">
          <span className="w-28 shrink-0 text-sm text-text-dark capitalize truncate">
            {key.replace(/_/g, ' ').toLowerCase()}
          </span>
          <div className="flex-1 h-4 bg-base-off-white rounded-full overflow-hidden">
            <div
              className="h-full bg-primary-blue-text rounded-full"
              style={{ width: `${Math.round((value / max) * 100)}%` }}
              role="img"
              aria-label={`${key.replace(/_/g, ' ')}: ${value}`}
            />
          </div>
          <span className="text-sm font-semibold text-text-dark w-8 text-right tabular-nums">
            {value.toLocaleString()}
          </span>
        </li>
      ))}
    </ul>
  );
}

export const AdminStatsDashboard: React.FC = () => {
  const [stats, setStats] = useState<PlatformStatistics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [appliedRange, setAppliedRange] = useState<DateRangeParams>({});
  const [activePreset, setActivePreset] = useState<string>('all');

  const load = useCallback(async (range: DateRangeParams) => {
    try {
      setLoading(true);
      setError(null);
      setStats(await adminService.getStats(range));
    } catch (err) {
      console.error(err);
      setError('Failed to load platform statistics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(appliedRange);
  }, [load, appliedRange]);

  const applyRange = (range: DateRangeParams, presetId: string, start = '', end = '') => {
    setStartDate(start);
    setEndDate(end);
    setActivePreset(presetId);
    setAppliedRange(range);
  };

  const handlePreset = (preset: Preset) => {
    const { start, end } = preset.range();
    applyRange(
      {
        start_date: start ? start.toISOString() : undefined,
        end_date: end ? end.toISOString() : undefined,
      },
      preset.id,
      start ? toInputValue(start) : '',
      end ? toInputValue(end) : ''
    );
  };

  const handleApplyCustom = () => {
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      setError('Start date must be before the end date.');
      return;
    }
    applyRange(
      {
        start_date: startDate ? toIsoStart(startDate) : undefined,
        end_date: endDate ? toIsoEnd(endDate) : undefined,
      },
      'custom',
      startDate,
      endDate
    );
  };

  const rangeDescription =
    activePreset === 'all'
      ? 'Showing all time'
      : `Showing ${startDate || '…'} to ${endDate || '…'}`;

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-dark mb-2">Platform Statistics</h1>
          <p className="text-text-light">Health of the network at a glance.</p>
        </div>

        {/* Date range filter */}
        <section className="card mb-8" aria-label="Date range filter">
          <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Date range presets">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handlePreset(preset)}
                aria-pressed={activePreset === preset.id}
                className={`px-4 py-2 rounded-button text-sm font-medium border transition-colors min-h-11 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-blue-dark ${
                  activePreset === preset.id
                    ? 'bg-primary-blue-text text-white border-primary-blue-text'
                    : 'bg-white text-text-dark border-border-light hover:bg-base-off-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row gap-4 items-end">
            <div className="w-full sm:w-48">
              <label htmlFor="stats-start-date" className="block text-sm font-medium text-text-dark mb-1.5">
                Start date
              </label>
              <input
                id="stats-start-date"
                type="date"
                className="input"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActivePreset('custom');
                }}
              />
            </div>
            <div className="w-full sm:w-48">
              <label htmlFor="stats-end-date" className="block text-sm font-medium text-text-dark mb-1.5">
                End date
              </label>
              <input
                id="stats-end-date"
                type="date"
                className="input"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setActivePreset('custom');
                }}
              />
            </div>
            <Button onClick={handleApplyCustom} disabled={loading}>
              Apply range
            </Button>
          </div>
          <p className="text-xs text-text-light mt-3" aria-live="polite">
            {rangeDescription}
          </p>
        </section>

        {error && (
          <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-200 rounded-input text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20" role="status">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary-blue border-r-transparent"></div>
            <p className="ml-4 text-text-light">Loading statistics...</p>
          </div>
        ) : stats ? (
          <div className="space-y-8" aria-busy={loading}>
            {/* KPI cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
              <KpiCard label="Total Users" value={stats.total_users} />
              <KpiCard label="Donor Dogs" value={stats.total_dogs} />
              <KpiCard
                label="Clinics"
                value={stats.total_clinics}
                hint={`${stats.approved_clinics} approved · ${stats.pending_clinics} pending`}
              />
              <KpiCard
                label="Successful Donations"
                value={stats.successful_donations_this_month}
                hint="This month"
              />
            </div>

            {/* Breakdowns */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="card">
                <h3 className="font-semibold text-text-dark mb-4">Users by role</h3>
                <BarList data={stats.users_by_role} />
              </div>
              <div className="card">
                <h3 className="font-semibold text-text-dark mb-4">Requests by status</h3>
                <BarList data={stats.requests_by_status} />
              </div>
              <div className="card">
                <h3 className="font-semibold text-text-dark mb-4">Responses by status</h3>
                <BarList data={stats.responses_by_status} />
              </div>
            </div>

            <p className="text-xs text-text-light tabular-nums">
              Total requests: {stats.total_requests.toLocaleString()} · Total responses:{' '}
              {stats.total_responses.toLocaleString()}
            </p>
          </div>
        ) : null}
      </div>
    </DashboardLayout>
  );
};

export default AdminStatsDashboard;
