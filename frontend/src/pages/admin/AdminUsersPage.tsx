/**
 * Admin User Management (T-908)
 * Filters, pagination (limit 25), enable/disable toggle, delete with confirmation
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';

import { DashboardLayout } from '../../components/layout/DashboardLayout';

import { Input } from '../../components/common/Input';

import { Select } from '../../components/common/Select';

import { Button } from '../../components/common/Button';

import { adminService } from '../../services/adminService';

import { useAuth } from '../../hooks/useAuth';

import type { UserWithCounts } from '../../types/admin';

import { UserRole } from '../../types/auth';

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

/* ---------- Status badge: color always paired with icon + text ---------- */

const StatusBadge: React.FC<{ active: boolean }> = ({ active }) =>
  active ? (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 w-fit">
      <CheckIcon className="w-3.5 h-3.5" />
      Active
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700 w-fit">
      <XIcon className="w-3.5 h-3.5" />
      Disabled
    </span>
  );

function formatRole(role: string): string {
  return role.replace(/_/g, ' ');
}

function isAdminUser(user: UserWithCounts): boolean {
  return user.role === UserRole.ADMIN;
}

/* ---------- Row actions + mobile card (module scope, never defined in render) ---------- */

interface UserActionsProps {
  user: UserWithCounts;
  isSelf: boolean;
  busyId: string | null;
  onToggle: (user: UserWithCounts) => void;
  onDelete: (user: UserWithCounts) => void;
}

const UserActions: React.FC<UserActionsProps> = ({ user, isSelf, busyId, onToggle, onDelete }) => {
  // An admin must never be able to disable or delete their own account (self-lockout)
  if (isSelf) {
    return (
      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-gray-100 text-text-dark w-fit">
        You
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
        {busyId === user.id ? '…' : user.is_active ? 'Disable' : 'Enable'}
      </button>
      {!isAdminUser(user) && (
        <button
          type="button"
          onClick={() => onDelete(user)}
          disabled={busyId === user.id}
          className="inline-flex items-center gap-1.5 text-red-700 hover:text-red-800 text-sm font-medium disabled:opacity-50 min-h-11 px-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 rounded-button"
        >
          <TrashIcon className="w-4 h-4" />
          Delete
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
          <p className="text-sm text-text-light capitalize">{formatRole(String(user.role))}</p>
        </div>
        <StatusBadge active={user.is_active} />
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-text-light uppercase tracking-wide">Dogs</dt>
          <dd className="font-semibold text-text-dark tabular-nums">{user.dog_count}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-light uppercase tracking-wide">Clinics</dt>
          <dd className="font-semibold text-text-dark tabular-nums">{user.clinic_count}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-light uppercase tracking-wide">Joined</dt>
          <dd className="text-text-dark tabular-nums">
            {new Date(user.created_at).toLocaleDateString()}
          </dd>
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

  // Debounce the email search (300 ms) and return to the first page
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedEmail(emailSearch.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [emailSearch]);

  const loadUsers = useCallback(async () => {
    // Out-of-order guard: only the newest request may update state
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
      setError('Failed to load users.');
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

  // Esc closes the delete confirmation modal
  useEffect(() => {
    if (!deleteTarget) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDeleteModal();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [deleteTarget, closeDeleteModal]);

  const handleToggle = async (user: UserWithCounts) => {
    setBusyId(user.id);
    try {
      await adminService.toggleUserActive(user.id, {
        reason: user.is_active ? 'Disabled by admin' : 'Re-enabled by admin',
      });
      await loadUsers();
    } catch (err) {
      console.error(err);
      setError('Could not toggle this account.');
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
      setDeleteError('Could not delete this user. Please try again.');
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
          <h1 className="text-3xl font-bold text-text-dark mb-2">User Management</h1>
          <p className="text-text-light">Oversee platform accounts.</p>
        </div>

        {/* Filters */}
        <div className="card mb-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div className="lg:col-span-2">
            <Input
              label="Search by email"
              placeholder="e.g., @example.com"
              value={emailSearch}
              onChange={(e) => setEmailSearch(e.target.value)}
            />
          </div>
          <Select
            label="Role"
            options={[
              { value: '', label: 'All roles' },
              { value: 'dog_owner', label: 'Dog owner' },
              { value: 'clinic_staff', label: 'Clinic staff' },
              { value: 'admin', label: 'Admin' },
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
              { value: '', label: 'All' },
              { value: 'true', label: 'Active' },
              { value: 'false', label: 'Disabled' },
            ]}
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value);
              setOffset(0);
            }}
          />
        </div>

        {error && (
          <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-200 rounded-input text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20" role="status">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary-blue border-r-transparent"></div>
            <p className="ml-4 text-text-light">Loading users...</p>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden md:block card overflow-x-auto">
              <table className="w-full text-left min-w-[720px]">
                <thead>
                  <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-text-light">
                    <th scope="col" className="py-3 px-4">Email</th>
                    <th scope="col" className="py-3 px-4">Role</th>
                    <th scope="col" className="py-3 px-4">Dogs</th>
                    <th scope="col" className="py-3 px-4">Clinics</th>
                    <th scope="col" className="py-3 px-4">Joined</th>
                    <th scope="col" className="py-3 px-4">Status</th>
                    <th scope="col" className="py-3 px-4" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.id} className="border-b border-gray-100 last:border-0">
                      <td className="py-3 px-4 font-medium text-text-dark break-all">
                        {user.email}
                      </td>
                      <td className="py-3 px-4 capitalize">{formatRole(String(user.role))}</td>
                      <td className="py-3 px-4 tabular-nums">{user.dog_count}</td>
                      <td className="py-3 px-4 tabular-nums">{user.clinic_count}</td>
                      <td className="py-3 px-4 tabular-nums">
                        {new Date(user.created_at).toLocaleDateString()}
                      </td>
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
                <p className="p-6 text-text-light text-center">No users match your filters.</p>
              )}
            </div>

            {/* Mobile cards */}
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
                  No users match your filters.
                </div>
              )}
            </div>

            {/* Pagination */}
            <nav
              className="mt-6 flex items-center justify-between gap-4"
              aria-label="User list pagination"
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

        {/* Delete confirmation modal */}
        {deleteTarget && (
          <div
            className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
            onClick={closeDeleteModal}
          >
            <div
              className="card max-w-md w-full p-6"
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-modal-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="delete-modal-title" className="text-lg font-semibold text-text-dark mb-2">
                Delete “{deleteTarget.email}”?
              </h3>
              <p className="text-sm text-text-light mb-4">
                This soft-deletes the account and its dogs. Historical data is preserved. A
                reason is optional.
              </p>
              <div className="mb-4">
                <label
                  htmlFor="delete-reason"
                  className="block text-sm font-medium text-text-dark mb-1.5"
                >
                  Reason (optional)
                </label>
                <textarea
                  id="delete-reason"
                  className="input w-full"
                  rows={3}
                  placeholder="e.g., Spam account"
                  value={deleteReason}
                  autoFocus
                  onChange={(e) => setDeleteReason(e.target.value)}
                />
              </div>
              {deleteError && (
                <div
                  role="alert"
                  className="mb-4 p-3 bg-red-50 border border-red-200 rounded-input text-sm text-red-700"
                >
                  {deleteError}
                </div>
              )}
              <div className="flex gap-3 justify-end">
                <Button variant="secondary" onClick={closeDeleteModal}>
                  Cancel
                </Button>
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={busyId !== null}
                  className="px-6 py-2.5 rounded-button font-medium bg-red-600 text-white hover:bg-red-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed min-h-11"
                >
                  {busyId === deleteTarget.id ? 'Deleting…' : 'Delete User'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default AdminUsersPage;
