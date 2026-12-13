/**
 * Admin-Prüfprotokoll (T-702/T-909-Follow-up)
 * Privilegierte Aktionen, neueste zuerst, mit Seitennavigation (Limit 25)
 */

import React, { useCallback, useEffect, useState } from 'react';

import { DashboardLayout } from '../../components/layout/DashboardLayout';

import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { PaginationBar } from '../../components/common/PaginationBar';
import { Button } from '../../components/common/Button';

import { adminService } from '../../services/adminService';

import { apiErrorMessage } from '../../utils/apiError';
import { formatDateTimeDe, formatUserRole, getAuditActionMeta } from '../../utils/formatters';

import type { AuditLogEntry } from '../../types/admin';

const PAGE_SIZE = 25;

/* ---------- Deutsche Bezeichnungen für strukturierte Detail-Felder ---------- */

const DETAIL_KEY_LABELS_DE: Record<string, string> = {
  reason: 'Grund',
  rejection_reason: 'Ablehnungsgrund',
  approval_notes: 'Freigabe-Notiz',
  notes: 'Notizen',
  note: 'Notiz',
  email: 'E-Mail',
  user_id: 'Benutzer-ID',
  clinic_id: 'Klinik-ID',
  role: 'Rolle',
  is_active: 'Status',
  new_state: 'Neuer Status',
};

function detailKeyDe(key: string): string {
  return DETAIL_KEY_LABELS_DE[key] ?? key.replace(/_/g, ' ');
}

function formatDetailValue(key: string, value: unknown): string {
  if (typeof value === 'boolean') {
    if (key === 'new_state' || key === 'is_active') {
      return value ? 'Aktiv' : 'Deaktiviert';
    }
    return value ? 'Ja' : 'Nein';
  }
  if (key === 'role' && typeof value === 'string') {
    return formatUserRole(value);
  }
  if (typeof value === 'object' && value !== null) {
    return JSON.stringify(value);
  }
  return String(value ?? '—');
}

/** Kompakte, lesbare Zusammenfassung des strukturierten Detail-Payloads */
function summarizeDetails(details: Record<string, unknown> | null): string {
  if (!details || Object.keys(details).length === 0) return '—';
  const keys = Object.keys(details);
  const shown = keys.slice(0, 4).map((key) => {
    const rendered = formatDetailValue(key, details[key]);
    return `${detailKeyDe(key)}: ${rendered}`;
  });
  const hidden = keys.length - shown.length;
  return shown.join(' · ') + (hidden > 0 ? ` · +${hidden} weitere` : '');
}

/** Deutsche Bezeichnung für Ziel-Typen */
function targetTypeDe(targetType: string): string {
  switch (targetType) {
    case 'clinic':
      return 'Klinik';
    case 'user':
      return 'Benutzer';
    case 'dog':
      return 'Hund';
    case 'donation_request':
      return 'Spendeanfrage';
    default:
      return targetType.replace(/_/g, ' ');
  }
}

/* ---------- Darstellungs-Komponenten ---------- */

const ActionBadge: React.FC<{ action: string }> = ({ action }) => {
  const meta = getAuditActionMeta(action);
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap ${meta.className}`}
    >
      <span aria-hidden="true" className="shrink-0">
        {meta.icon}
      </span>
      {meta.label}
    </span>
  );
};

const TargetCell: React.FC<{ entry: AuditLogEntry }> = ({ entry }) => (
  <span className="text-sm text-text-dark">
    <span>{targetTypeDe(entry.target_type)}</span>{' '}
    <span className="font-mono text-xs text-text-light break-all">{entry.target_id}</span>
  </span>
);

const EntryRow: React.FC<{ entry: AuditLogEntry }> = ({ entry }) => (
  <tr className="border-b border-gray-100 last:border-0">
    <td className="py-3 px-4 text-sm text-text-light whitespace-nowrap tabular-nums">
      {formatDateTimeDe(entry.created_at)}
    </td>
    <td className="py-3 px-4">
      <ActionBadge action={entry.action} />
    </td>
    <td className="py-3 px-4">
      <TargetCell entry={entry} />
    </td>
    <td className="py-3 px-4 font-mono text-xs text-text-light break-all">
      {entry.actor_user_id ?? '—'}
    </td>
    <td className="py-3 px-4 text-sm text-text-light max-w-xs">
      <span className="break-words">{summarizeDetails(entry.details)}</span>
    </td>
  </tr>
);

const EntryCard: React.FC<{ entry: AuditLogEntry }> = ({ entry }) => (
  <article className="card p-4 space-y-2">
    <div className="flex items-start justify-between gap-3">
      <ActionBadge action={entry.action} />
      <time
        dateTime={entry.created_at}
        className="text-xs text-text-light whitespace-nowrap tabular-nums"
      >
        {formatDateTimeDe(entry.created_at)}
      </time>
    </div>
    <dl className="text-sm space-y-1">
      <div className="flex gap-2">
        <dt className="text-text-light shrink-0">Ziel</dt>
        <dd>
          <TargetCell entry={entry} />
        </dd>
      </div>
      <div className="flex gap-2">
        <dt className="text-text-light shrink-0">Ausgeführt von</dt>
        <dd className="font-mono text-xs text-text-light break-all">
          {entry.actor_user_id ?? '—'}
        </dd>
      </div>
      <div className="flex gap-2">
        <dt className="text-text-light shrink-0">Details</dt>
        <dd className="text-text-light break-words">{summarizeDetails(entry.details)}</dd>
      </div>
    </dl>
  </article>
);

/* ---------- Seite ---------- */

export const AdminAuditLogPage: React.FC = () => {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setEntries(await adminService.getAuditLog(PAGE_SIZE, offset));
    } catch (err) {
      console.error(err);
      setError(apiErrorMessage(err, 'Das Prüfprotokoll konnte nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, [offset]);

  useEffect(() => {
    void load();
  }, [load]);

  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const canGoNext = entries.length === PAGE_SIZE;

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8 max-w-6xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-dark mb-2">Prüfprotokoll</h1>
          <p className="text-text-light">
            Privilegierte Administrator-Aktionen, neueste zuerst.
          </p>
        </div>

        {error && (
          <AlertBanner variant="error" className="mb-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <span>{error}</span>
              <Button variant="secondary" onClick={() => void load()}>
                Erneut versuchen
              </Button>
            </div>
          </AlertBanner>
        )}

        {loading ? (
          <LoadingState label="Prüfprotokoll wird geladen…" />
        ) : entries.length === 0 && offset === 0 && !error ? (
          <div className="card p-8 text-center text-text-light">
            Noch keine Einträge. Privilegierte Aktionen erscheinen hier.
          </div>
        ) : (
          <>
            {entries.length === 0 && (
              <div className="card p-8 text-center text-text-light" role="status">
                Keine weiteren Einträge auf dieser Seite.
              </div>
            )}

            {entries.length > 0 && (
              <>
                {/* Desktop-Tabelle */}
                <div className="hidden md:block card overflow-x-auto">
                  <table className="w-full text-left min-w-[860px]">
                    <thead>
                      <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-text-light">
                        <th scope="col" className="py-3 px-4">Zeitpunkt</th>
                        <th scope="col" className="py-3 px-4">Aktion</th>
                        <th scope="col" className="py-3 px-4">Ziel</th>
                        <th scope="col" className="py-3 px-4">Ausgeführt von</th>
                        <th scope="col" className="py-3 px-4">Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entries.map((entry) => (
                        <EntryRow key={entry.id} entry={entry} />
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Karten */}
                <div className="md:hidden space-y-4">
                  {entries.map((entry) => (
                    <EntryCard key={entry.id} entry={entry} />
                  ))}
                </div>
              </>
            )}

            {/* Seitennavigation: Zurück bleibt ab offset > 0 auch auf leeren Seiten verfügbar */}
            <PaginationBar
              page={page}
              hasPrevious={offset > 0}
              hasNext={canGoNext}
              onPrevious={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
              onNext={() => setOffset((o) => o + PAGE_SIZE)}
              disabled={loading}
            />
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default AdminAuditLogPage;
