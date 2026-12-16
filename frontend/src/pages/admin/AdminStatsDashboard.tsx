/**
 * Admin-Statistik-Dashboard (T-910)
 * KPI-Karten + einfache CSS-Balken (ohne Chart-Bibliothek) + Datumsbereichs-Filter
 */

import React, { useCallback, useEffect, useState } from 'react';

import { DashboardLayout } from '../../components/layout/DashboardLayout';

import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { Button } from '../../components/common/Button';

import { adminService } from '../../services/adminService';

import { apiErrorMessage } from '../../utils/apiError';
import { formatDateDe, formatStatKeyDe } from '../../utils/formatters';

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

/** Lokales YYYY-MM-DD für <input type="date"> */
function toInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Tagesbeginn (lokal) als sauberer ISO-Zeitstempel */
function toIsoStart(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00`).toISOString();
}

/** Tagesende (lokal) als sauberer ISO-Zeitstempel */
function toIsoEnd(dateStr: string): string {
  return new Date(`${dateStr}T23:59:59.999`).toISOString();
}

const PRESETS: Preset[] = [
  {
    id: 'all',
    label: 'Gesamter Zeitraum',
    range: () => ({ start: null, end: null }),
  },
  {
    id: '7d',
    label: 'Letzte 7 Tage',
    range: () => ({ start: new Date(Date.now() - 7 * DAY_MS), end: new Date() }),
  },
  {
    id: '30d',
    label: 'Letzte 30 Tage',
    range: () => ({ start: new Date(Date.now() - 30 * DAY_MS), end: new Date() }),
  },
  {
    id: 'month',
    label: 'Dieser Monat',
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
      <p
        className="text-3xl font-bold text-text-dark tabular-nums"
        aria-label={`${label}: ${value}`}
      >
        {value.toLocaleString('de-DE')}
      </p>
      {hint && <p className="text-xs text-text-light mt-1">{hint}</p>}
    </div>
  );
}

/** Reine CSS-Horizontalbalken */
function BarList({ data }: { data: Record<string, number> }) {
  const entries = Object.entries(data);
  const max = Math.max(1, ...entries.map(([, v]) => v));

  if (entries.length === 0) {
    return <p className="text-sm text-text-light">Noch keine Daten.</p>;
  }

  return (
    <ul className="space-y-2">
      {entries.map(([key, value]) => {
        const label = formatStatKeyDe(key);
        return (
          <li key={key} className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-sm text-text-dark truncate">{label}</span>
            <div className="flex-1 h-4 bg-base-off-white rounded-full overflow-hidden">
              <div
                className="h-full bg-primary-blue-text rounded-full"
                style={{ width: `${Math.round((value / max) * 100)}%` }}
                role="img"
                aria-label={`${label}: ${value}`}
              />
            </div>
            <span className="text-sm font-semibold text-text-dark w-8 text-right tabular-nums">
              {value.toLocaleString('de-DE')}
            </span>
          </li>
        );
      })}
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
      setError(apiErrorMessage(err, 'Die Plattform-Statistiken konnten nicht geladen werden.'));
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
      setError('Das Startdatum muss vor dem Enddatum liegen.');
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
      ? 'Gesamter Zeitraum wird angezeigt'
      : `Von ${startDate ? formatDateDe(`${startDate}T00:00:00`) : '…'} bis ${endDate ? formatDateDe(`${endDate}T00:00:00`) : '…'}`;

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-dark mb-2">Plattform-Statistiken</h1>
          <p className="text-text-light">Der Zustand des Netzwerks auf einen Blick.</p>
        </div>

        {/* Datumsbereichs-Filter */}
        <section className="card mb-8" aria-label="Datumsbereich-Filter">
          <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label="Voreingestellte Zeiträume">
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
                Von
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
                Bis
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
              Zeitraum anwenden
            </Button>
          </div>
          <p className="text-xs text-text-light mt-3" aria-live="polite">
            {rangeDescription}
          </p>
        </section>

        {error && (
          <AlertBanner variant="error" className="mb-6">
            {error}
          </AlertBanner>
        )}

        {loading ? (
          <LoadingState label="Statistiken werden geladen…" />
        ) : stats ? (
          <div className="space-y-8" aria-busy={loading}>
            {/* KPI-Karten */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
              <KpiCard label="Benutzer gesamt" value={stats.total_users} />
              <KpiCard label="Spenderhunde" value={stats.total_dogs} />
              <KpiCard
                label="Tierkliniken"
                value={stats.total_clinics}
                hint={`${stats.approved_clinics.toLocaleString('de-DE')} freigegeben · ${stats.pending_clinics.toLocaleString('de-DE')} ausstehend`}
              />
              <KpiCard
                label="Erfolgreiche Spenden"
                value={stats.successful_donations_this_month}
                hint="Dieser Monat"
              />
            </div>

            {/* Aufschlüsselungen */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="card">
                <h3 className="font-semibold text-text-dark mb-4">Benutzer nach Rolle</h3>
                <BarList data={stats.users_by_role} />
              </div>
              <div className="card">
                <h3 className="font-semibold text-text-dark mb-4">Anfragen nach Status</h3>
                <BarList data={stats.requests_by_status} />
              </div>
              <div className="card">
                <h3 className="font-semibold text-text-dark mb-4">Antworten nach Status</h3>
                <BarList data={stats.responses_by_status} />
              </div>
            </div>

            <p className="text-xs text-text-light tabular-nums">
              Anfragen gesamt: {stats.total_requests.toLocaleString('de-DE')} · Antworten gesamt:{' '}
              {stats.total_responses.toLocaleString('de-DE')}
            </p>
          </div>
        ) : null}
      </div>
    </DashboardLayout>
  );
};

export default AdminStatsDashboard;
