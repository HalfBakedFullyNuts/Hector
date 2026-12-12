/**
 * Admin Audit Log (T-702/T-909 follow-up)
 * Privileged actions, newest first, with pagination (limit 25)
 */

import React, { useCallback, useEffect, useState } from 'react';

import { DashboardLayout } from '../../components/layout/DashboardLayout';

import { Button } from '../../components/common/Button';

import { adminService } from '../../services/adminService';

import type { AuditLogEntry } from '../../types/admin';

const PAGE_SIZE = 25;

/* ---------- Inline SVG icons (aria-hidden, paired with text labels) ---------- */

type IconProps = { className?: string };

const CheckIcon: React.FC<IconProps> = ({ className }) => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
    <path
      d="M3 8.5 6.5 12 13 4.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const XIcon: React.FC<IconProps> = ({ className }) => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
    <path
      d="M4 4l8 8M12 4l-8 8"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

const ToggleIcon: React.FC<IconProps> = ({ className }) => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
    <path
      d="M2 5h9M9 2.5 11.5 5 9 7.5M14 11H5M7 8.5 4.5 11 7 13.5"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const TrashIcon: React.FC<IconProps> = ({ className }) => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
    <path
      d="M2.5 4h11M6.5 4V2.8c0-.4.3-.8.8-.8h1.4c.5 0 .8.4.8.8V4M4 4l.6 8.2c0 .5.4.8.9.8h5c.5 0 .9-.3.9-.8L12 4M6.5 6.5v4M9.5 6.5v4"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const InfoIcon: React.FC<IconProps> = ({ className }) => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
    <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.6" />
    <path d="M8 7.2v3.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="8" cy="4.9" r="1" fill="currentColor" />
  </svg>
);

/* ---------- Action presentation metadata ---------- */

interface ActionMeta {
  label: string;
  badgeClass: string;
  Icon: React.FC<IconProps>;
}

const ACTION_META: Record<string, ActionMeta> = {
  'clinic.approve': {
    label: 'Clinic Approved',
    badgeClass: 'bg-green-100 text-green-800',
    Icon: CheckIcon,
  },
  'clinic.reject': {
    label: 'Clinic Rejected',
    badgeClass: 'bg-red-100 text-red-700',
    Icon: XIcon,
  },
  'user.toggle_active': {
    label: 'User Toggled',
    badgeClass: 'bg-blue-100 text-blue-800',
    Icon: ToggleIcon,
  },
  'user.delete': {
    label: 'User Deleted',
    badgeClass: 'bg-red-100 text-red-700',
    Icon: TrashIcon,
  },
};

function humanizeAction(action: string): string {
  const last = action.split('.').pop() ?? action;
  const words = last.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function getActionMeta(action: string): ActionMeta {
  return (
    ACTION_META[action] ?? {
      label: humanizeAction(action),
      badgeClass: 'bg-gray-100 text-gray-700',
      Icon: InfoIcon,
    }
  );
}

/** Compact readable summary of the structured details payload */
function summarizeDetails(details: Record<string, unknown> | null): string {
  if (!details || Object.keys(details).length === 0) return '—';
  const keys = Object.keys(details);
  const shown = keys.slice(0, 4).map((key) => {
    const value = details[key];
    const rendered = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return `${key.replace(/_/g, ' ')}: ${rendered}`;
  });
  const hidden = keys.length - shown.length;
  return shown.join(' · ') + (hidden > 0 ? ` · +${hidden} more` : '');
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

/* ---------- Presentational pieces ---------- */

const ActionBadge: React.FC<{ action: string }> = ({ action }) => {
  const { label, badgeClass, Icon } = getActionMeta(action);
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap ${badgeClass}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      {label}
    </span>
  );
};

const TargetCell: React.FC<{ entry: AuditLogEntry }> = ({ entry }) => (
  <span className="text-sm text-text-dark">
    <span className="capitalize">{entry.target_type.replace(/_/g, ' ')}</span>{' '}
    <span className="font-mono text-xs text-text-light break-all">{entry.target_id}</span>
  </span>
);

const EntryRow: React.FC<{ entry: AuditLogEntry }> = ({ entry }) => (
  <tr className="border-b border-gray-100 last:border-0">
    <td className="py-3 px-4 text-sm text-text-light whitespace-nowrap tabular-nums">
      {formatTimestamp(entry.created_at)}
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
        {formatTimestamp(entry.created_at)}
      </time>
    </div>
    <dl className="text-sm space-y-1">
      <div className="flex gap-2">
        <dt className="text-text-light shrink-0">Target</dt>
        <dd>
          <TargetCell entry={entry} />
        </dd>
      </div>
      <div className="flex gap-2">
        <dt className="text-text-light shrink-0">Actor</dt>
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

const Spinner: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex items-center justify-center py-20" role="status">
    <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary-blue border-r-transparent" />
    <p className="ml-4 text-text-light">{label}</p>
  </div>
);

/* ---------- Page ---------- */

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
      setError('Failed to load the audit log.');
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
          <h1 className="text-3xl font-bold text-text-dark mb-2">Audit Log</h1>
          <p className="text-text-light">
            Privileged admin actions, newest first.
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-200 rounded-input text-red-700 flex items-center justify-between gap-4">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        )}

        {loading ? (
          <Spinner label="Loading audit log..." />
        ) : entries.length === 0 && offset === 0 && !error ? (
          <div className="card p-8 text-center text-text-light">
            No audit entries yet. Privileged actions will appear here.
          </div>
        ) : (
          <>
            {entries.length === 0 && (
              <div className="card p-8 text-center text-text-light" role="status">
                No more entries on this page.
              </div>
            )}

            {entries.length > 0 && (
              <>
                {/* Desktop table */}
                <div className="hidden md:block card overflow-x-auto">
                  <table className="w-full text-left min-w-[860px]">
                    <thead>
                      <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-text-light">
                        <th scope="col" className="py-3 px-4">Timestamp</th>
                        <th scope="col" className="py-3 px-4">Action</th>
                        <th scope="col" className="py-3 px-4">Target</th>
                        <th scope="col" className="py-3 px-4">Actor</th>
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

                {/* Mobile cards */}
                <div className="md:hidden space-y-4">
                  {entries.map((entry) => (
                    <EntryCard key={entry.id} entry={entry} />
                  ))}
                </div>
              </>
            )}

            {/* Pagination */}
            <nav
              className="mt-6 flex items-center justify-between gap-4"
              aria-label="Audit log pagination"
            >
              <Button
                variant="secondary"
                onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
                disabled={offset === 0 || loading}
              >
                Previous
              </Button>
              <span className="text-sm text-text-light tabular-nums" aria-live="polite">
                Page {page}
              </span>
              <Button
                variant="secondary"
                onClick={() => setOffset((o) => o + PAGE_SIZE)}
                disabled={!canGoNext || loading}
              >
                Next
              </Button>
            </nav>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default AdminAuditLogPage;
