/**
 * AdminAuditLogPage tests: newest-first list, badges, pagination, states
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { render, screen, within } from '@testing-library/react';

import userEvent from '@testing-library/user-event';

import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  getAuditLog: vi.fn(),
}));

vi.mock('../../services/adminService', () => ({
  adminService: {
    getAuditLog: mocks.getAuditLog,
  },
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', email: 'admin@hector.test', role: 'admin' },
    loading: false,
    logout: vi.fn(),
  }),
}));

import { AdminAuditLogPage } from './AdminAuditLogPage';

import type { AuditLogEntry } from '../../types/admin';

function makeEntry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    id: 'e1',
    actor_user_id: 'admin-1',
    action: 'clinic.approve',
    target_type: 'clinic',
    target_id: 'c1',
    details: { note: 'verified' },
    created_at: '2026-12-10T12:00:00Z',
    ...overrides,
  };
}

function makeEntries(count: number): AuditLogEntry[] {
  return Array.from({ length: count }, (_, i) =>
    makeEntry({ id: `e${i}`, target_id: `t${i}`, created_at: `2026-12-1${i % 10}T12:00:00Z` })
  );
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminAuditLogPage />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AdminAuditLogPage', () => {
  it('renders privileged actions newest-first with badges, target, actor and details', async () => {
    mocks.getAuditLog.mockResolvedValue([
      makeEntry({ id: 'n1', action: 'user.delete', target_type: 'user', target_id: 'u9', details: { reason: 'spam' }, created_at: '2026-12-12T09:00:00Z' }),
      makeEntry({ id: 'n2', action: 'clinic.reject', target_type: 'clinic', target_id: 'c7', details: { rejection_reason: 'unverified' }, created_at: '2026-12-11T09:00:00Z' }),
      makeEntry({ id: 'n3', action: 'user.toggle_active', target_type: 'user', target_id: 'u3', details: null, created_at: '2026-12-10T09:00:00Z' }),
      makeEntry({ id: 'n4', action: 'clinic.approve', target_type: 'clinic', target_id: 'c1', details: { note: 'ok' }, created_at: '2026-12-09T09:00:00Z' }),
    ]);

    renderPage();

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1); // skip header
    const order = rows.map((r) => r.textContent ?? '');
    expect(order[0]).toContain('User Deleted');
    expect(order[1]).toContain('Clinic Rejected');
    expect(order[2]).toContain('User Toggled');
    expect(order[3]).toContain('Clinic Approved');

    expect(within(table).getByText('u9')).toBeInTheDocument();
    expect(within(table).getAllByText('admin-1').length).toBeGreaterThan(0);
    expect(within(table).getByText(/reason: spam/)).toBeInTheDocument();
    expect(within(table).getByText(/rejection reason: unverified/)).toBeInTheDocument();

    // Newest-first fetch parameters
    expect(mocks.getAuditLog).toHaveBeenCalledWith(25, 0);
  });

  it('paginates with Previous/Next at limit 25', async () => {
    mocks.getAuditLog
      .mockResolvedValueOnce(makeEntries(25))
      .mockResolvedValueOnce(makeEntries(3));
    const user = userEvent.setup();
    renderPage();

    const next = await screen.findByRole('button', { name: 'Next' });
    expect(next).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    await user.click(next);

    expect(mocks.getAuditLog).toHaveBeenLastCalledWith(25, 25);
    expect(await screen.findByText('Page 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(mocks.getAuditLog).toHaveBeenLastCalledWith(25, 0);
  });

  it('keeps Previous available when a later page comes back empty', async () => {
    mocks.getAuditLog
      .mockResolvedValueOnce(makeEntries(25))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(makeEntries(25));
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Next' }));

    expect(await screen.findByText('No more entries on this page.')).toBeInTheDocument();
    expect(screen.getByText('Page 2')).toBeInTheDocument();
    const previous = screen.getByRole('button', { name: 'Previous' });
    expect(previous).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await user.click(previous);
    expect(mocks.getAuditLog).toHaveBeenLastCalledWith(25, 0);
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows an empty state when there are no entries', async () => {
    mocks.getAuditLog.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText(/No audit entries yet\. Privileged actions will appear here\./)
    ).toBeInTheDocument();
  });

  it('shows an error state with retry when loading fails', async () => {
    mocks.getAuditLog.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Failed to load the audit log.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(mocks.getAuditLog).toHaveBeenCalledTimes(2);
  });
});
