/**
 * Admin-Benutzerverwaltung (T-908)
 * Filter, Seitennavigation (Limit 25), Aktivieren/Deaktivieren, Löschen mit Bestätigung
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';

import { DashboardLayout } from '../../components/layout/DashboardLayout';

import { AlertBanner } from '../../components/common/AlertBanner';
import { Input } from '../../components/common/Input';
import { LoadingState } from '../../components/common/LoadingState';
import { Modal } from '../../components/common/Modal';
import { PaginationBar } from '../../components/common/PaginationBar';
import { Select } from '../../components/common/Select';
import { Button } from '../../components/common/Button';

import { adminService } from '../../services/adminService';

import { useAuth } from '../../hooks/useAuth';

import { apiErrorMessage } from '../../utils/apiError';
import { formatDateDe, formatUserRole } from '../../utils/formatters';

import type { UserWithCounts } from '../../types/admin';

import { UserRole } from '../../types/auth';

const PAGE_SIZE = 25;

/* ---------- Inline-SVG-Icons (aria-hidden, immer mit Text-Label kombiniert) ---------- */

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

/* ---------- Status-Badge: Farbe immer mit Icon + Text kombiniert ---------- */

const StatusBadge: React.FC<{ active: boolean }> = ({ active }) =>
  active ? (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 w-fit">
      <CheckIcon className="w-3.5 h-3.5" />
      Aktiv
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700 w-fit">
      <XIcon className="w-3.5 h-3.5" />
      Deaktiviert
    </span>
  );

function isAdminUser(user: UserWithCounts): boolean {
  return user.role === UserRole.ADMIN;
}

/* ---------- Zeilenaktionen + mobile Karte (Modul-Ebene, nie in Render definieren) ---------- */

interface UserActionsProps {
  user: UserWithCounts;
  isSelf: boolean;
  busyId: string | null;
  onToggle: (user: UserWithCounts) => void;
  onDelete: (user: UserWithCounts) => void;
}

const UserActions: React.FC<UserActionsProps> = ({ user, isSelf, busyId, onToggle, onDelete }) => {
  // Ein Admin darf das eigene Konto niemals deaktivieren oder löschen (Selbst-Ausschluss)
  if (isSelf) {
    return (
      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-gray-100 text-text-dark w-fit">
        Sie
      </span>
    );
  }
  return (
    <div className="flex gap-3 items-center">
      <button
        type="button"
        onClick={() => onToggle(user)}
        disabled={busyId === user.id}
        className="text-primary-blue-text hover:text-primary-blue-dark text-sm font-medium disabled:opacity-50 min-h-11 px-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-blue-dark rounded-button"
      >
        {busyId === user.id ? '…' : user.is_active ? 'Deaktivieren' : 'Aktivieren'}
      </button>
      {!isAdminUser(user) && (
        <button
          type="button"
          onClick={() => onDelete(user)}
          disabled={busyId === user.id}
          className="inline-flex items-center gap-1.5 text-red-700 hover:text-red-800 text-sm font-medium disabled:opacity-50 min-h-11 px-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 rounded-button"
        >
          <TrashIcon className="w-4 h-4" />
          Löschen
        </button>
      )}
    </div>
  );
};

const UserCard: React.FC<UserActionsProps> = (props) => {
  const { user } = props;
  return (
    <article className="card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-text-dark break-all">{user.email}</p>
          <p className="text-sm text-text-light">{formatUserRole(String(user.role))}</p>
        </div>
        <StatusBadge active={user.is_active} />
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-text-light uppercase tracking-wide">Hunde</dt>
          <dd className="font-semibold text-text-dark tabular-nums">{user.dog_count}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-light uppercase tracking-wide">Kliniken</dt>
          <dd className="font-semibold text-text-dark tabular-nums">{user.clinic_count}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-light uppercase tracking-wide">Registriert</dt>
          <dd className="text-text-dark tabular-nums">{formatDateDe(user.created_at)}</dd>
        </div>
      </dl>
      <UserActions {...props} />
    </article>
  );
};

export const AdminUsersPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserWithCounts[]>([]);
  const [emailSearch, setEmailSearch] = useState('');
  const [debouncedEmail, setDebouncedEmail] = useState('');
  const requestSeq = useRef(0);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserWithCounts | null>(null);
  const [deleteReason, setDeleteReason] = useState('');

  // E-Mail-Suche debouncen (300 ms) und zur ersten Seite zurücksetzen
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedEmail(emailSearch.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [emailSearch]);

  const loadUsers = useCallback(async () => {
    // Schutz gegen veraltete Antworten: nur die neueste Anfrage darf State setzen
    const seq = ++requestSeq.current;
    try {
      setLoading(true);
      setError(null);
      const result = await adminService.getUsers({
        email: debouncedEmail || undefined,
        role: roleFilter || undefined,
        is_active: activeFilter === '' ? undefined : activeFilter === 'true',
        limit: PAGE_SIZE,
        offset,
      });
      if (seq !== requestSeq.current) return;
      setUsers(result);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      console.error(err);
      setError(apiErrorMessage(err, 'Die Benutzer konnten nicht geladen werden.'));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [debouncedEmail, roleFilter, activeFilter, offset]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const closeDeleteModal = useCallback(() => {
    setDeleteTarget(null);
    setDeleteReason('');
    setDeleteError(null);
  }, []);

  const handleToggle = async (user: UserWithCounts) => {
    setBusyId(user.id);
    try {
      await adminService.toggleUserActive(user.id, {
        reason: user.is_active
          ? 'Vom Administrator deaktiviert'
          : 'Vom Administrator wieder aktiviert',
      });
      await loadUsers();
    } catch (err) {
      console.error(err);
      setError(apiErrorMessage(err, 'Das Konto konnte nicht umgeschaltet werden.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setDeleteError(null);
    try {
      const reason = deleteReason.trim();
      await adminService.deleteUser(deleteTarget.id, reason ? reason : undefined);
      closeDeleteModal();
      await loadUsers();
    } catch (err) {
      console.error(err);
      setDeleteError(
        apiErrorMessage(
          err,
          'Das Benutzerkonto konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.'
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const canGoNext = users.length === PAGE_SIZE;

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-dark mb-2">Benutzerverwaltung</h1>
          <p className="text-text-light">Platformkonten verwalten.</p>
        </div>

        {/* Filter */}
        <div className="card mb-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div className="lg:col-span-2">
            <Input
              label="Nach E-Mail suchen"
              placeholder="z. B. @beispiel.de"
              value={emailSearch}
              onChange={(e) => setEmailSearch(e.target.value)}
            />
          </div>
          <Select
            label="Rolle"
            options={[
              { value: '', label: 'Alle Rollen' },
              { value: 'dog_owner', label: 'Hundehalter:in' },
              { value: 'clinic_staff', label: 'Tierklinik' },
              { value: 'admin', label: 'Administrator' },
            ]}
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setOffset(0);
            }}
          />
          <Select
            label="Status"
            options={[
              { value: '', label: 'Alle' },
              { value: 'true', label: 'Aktiv' },
              { value: 'false', label: 'Deaktiviert' },
            ]}
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value);
              setOffset(0);
            }}
          />
        </div>

        {error && (
          <AlertBanner variant="error" className="mb-6">
            {error}
          </AlertBanner>
        )}

        {loading ? (
          <LoadingState label="Benutzer werden geladen…" />
        ) : (
          <>
            {/* Desktop-Tabelle */}
            <div className="hidden md:block card overflow-x-auto">
              <table className="w-full text-left min-w-[720px]">
                <thead>
                  <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-text-light">
                    <th scope="col" className="py-3 px-4">E-Mail</th>
                    <th scope="col" className="py-3 px-4">Rolle</th>
                    <th scope="col" className="py-3 px-4">Hunde</th>
                    <th scope="col" className="py-3 px-4">Kliniken</th>
                    <th scope="col" className="py-3 px-4">Registriert</th>
                    <th scope="col" className="py-3 px-4">Status</th>
                    <th scope="col" className="py-3 px-4" aria-label="Aktionen" />
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.id} className="border-b border-gray-100 last:border-0">
                      <td className="py-3 px-4 font-medium text-text-dark break-all">
                        {user.email}
                      </td>
                      <td className="py-3 px-4">{formatUserRole(String(user.role))}</td>
                      <td className="py-3 px-4 tabular-nums">{user.dog_count}</td>
                      <td className="py-3 px-4 tabular-nums">{user.clinic_count}</td>
                      <td className="py-3 px-4 tabular-nums">{formatDateDe(user.created_at)}</td>
                      <td className="py-3 px-4">
                        <StatusBadge active={user.is_active} />
                      </td>
                      <td className="py-3 px-4">
                        <UserActions
                          user={user}
                          isSelf={user.id === currentUser?.id}
                          busyId={busyId}
                          onToggle={(u) => void handleToggle(u)}
                          onDelete={setDeleteTarget}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {users.length === 0 && (
                <p className="p-6 text-text-light text-center">
                  Keine Benutzer entsprechen Ihren Filtern.
                </p>
              )}
            </div>

            {/* Mobile Karten */}
            <div className="md:hidden space-y-4">
              {users.map((user) => (
                <UserCard
                  key={user.id}
                  user={user}
                  isSelf={user.id === currentUser?.id}
                  busyId={busyId}
                  onToggle={(u) => void handleToggle(u)}
                  onDelete={setDeleteTarget}
                />
              ))}
              {users.length === 0 && (
                <div className="card p-6 text-text-light text-center">
                  Keine Benutzer entsprechen Ihren Filtern.
                </div>
              )}
            </div>

            {/* Seitennavigation */}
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

        {/* Lösch-Bestätigungsdialog (geteilter, barrierefreier Modal) */}
        <Modal
          open={deleteTarget !== null}
          onClose={closeDeleteModal}
          titleId="delete-modal-title"
          title={deleteTarget ? `„${deleteTarget.email}“ löschen?` : ''}
        >
          <p className="text-sm text-text-light mb-4">
            Das Konto und seine Hundeprofile werden deaktiviert (Soft-Delete). Historische Daten
            bleiben erhalten. Ein Grund ist optional.
          </p>
          <div className="mb-4">
            <label
              htmlFor="delete-reason"
              className="block text-sm font-medium text-text-dark mb-1.5"
            >
              Grund (optional)
            </label>
            <textarea
              id="delete-reason"
              className="input w-full"
              rows={3}
              placeholder="z. B. Spam-Konto"
              value={deleteReason}
              autoFocus
              onChange={(e) => setDeleteReason(e.target.value)}
            />
          </div>
          {deleteError && (
            <AlertBanner variant="error" className="mb-4">
              {deleteError}
            </AlertBanner>
          )}
          <div className="flex gap-3 justify-end">
            <Button variant="secondary" onClick={closeDeleteModal}>
              Abbrechen
            </Button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={busyId !== null}
              className="px-6 py-2.5 rounded-button font-medium bg-red-700 text-white hover:bg-red-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed min-h-11"
            >
              {busyId === deleteTarget?.id ? 'Wird gelöscht…' : 'Löschen'}
            </button>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
};

export default AdminUsersPage;
