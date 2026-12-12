/**
 * AdminUsersPage tests: self-lockout guard, debounced search, stale-response guard
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  getUsers: vi.fn(),
  toggleUserActive: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock('../../services/adminService', () => ({
  adminService: {
    getUsers: mocks.getUsers,
    toggleUserActive: mocks.toggleUserActive,
    deleteUser: mocks.deleteUser,
  },
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', email: 'admin@hector.test', role: 'admin' },
    loading: false,
    logout: vi.fn(),
  }),
}));

import { AdminUsersPage } from './AdminUsersPage';
import type { UserWithCounts } from '../../types/admin';

function makeUser(overrides: Partial<UserWithCounts> = {}): UserWithCounts {
  return {
    id: 'u1',
    email: 'owner@example.com',
    role: 'dog_owner',
    is_active: true,
    created_at: '2026-12-01T10:00:00Z',
    dog_count: 1,
    clinic_count: 0,
    ...overrides,
  } as UserWithCounts;
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminUsersPage />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AdminUsersPage', () => {
  it('hides Disable/Delete for the logged-in admin and shows a "You" badge', async () => {
    mocks.getUsers.mockResolvedValue([
      makeUser({ id: 'admin-1', email: 'admin@hector.test', role: 'admin' as never }),
      makeUser({ id: 'u1', email: 'owner@example.com' }),
    ]);
    renderPage();

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    const ownRow = rows.find((r) => r.textContent?.includes('admin@hector.test'))!;
    const otherRow = rows.find((r) => r.textContent?.includes('owner@example.com'))!;

    expect(within(ownRow).getByText('You')).toBeInTheDocument();
    expect(within(ownRow).queryByRole('button', { name: /disable|enable/i })).toBeNull();
    expect(within(ownRow).queryByRole('button', { name: /delete/i })).toBeNull();

    expect(within(otherRow).getByRole('button', { name: 'Disable' })).toBeInTheDocument();
    expect(within(otherRow).getByRole('button', { name: /delete/i })).toBeInTheDocument();
  });

  it('shows delete failures inside the dialog with role="alert"', async () => {
    mocks.getUsers.mockResolvedValue([makeUser()]);
    mocks.deleteUser.mockRejectedValue(new Error('nope'));
    const user = userEvent.setup();
    renderPage();

    const table = await screen.findByRole('table');
    await user.click(within(table).getByRole('button', { name: /delete/i }));
    await user.click(screen.getByRole('button', { name: 'Delete User' }));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/could not delete/i);
  });

  it('debounces the email search by 300 ms', async () => {
    mocks.getUsers.mockResolvedValue([]);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderPage();
    await waitFor(() => expect(mocks.getUsers).toHaveBeenCalledTimes(1));

    await user.type(screen.getByLabelText('Search by email'), 'abc');
    expect(mocks.getUsers).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(350);
    });
    await waitFor(() => expect(mocks.getUsers).toHaveBeenCalledTimes(2));
    expect(mocks.getUsers).toHaveBeenLastCalledWith(expect.objectContaining({ email: 'abc' }));
  });

  it('ignores out-of-order responses from older requests', async () => {
    let resolveFirst: (v: UserWithCounts[]) => void = () => {};
    mocks.getUsers
      .mockImplementationOnce(() => new Promise<UserWithCounts[]>((r) => (resolveFirst = r)))
      .mockResolvedValueOnce([makeUser({ id: 'u2', email: 'new@example.com' })]);
    const user = userEvent.setup();
    renderPage();

    // Changing a filter fires a second request while the first is still pending
    await user.selectOptions(screen.getByLabelText('Role'), 'clinic_staff');
    expect((await screen.findAllByText('new@example.com')).length).toBeGreaterThan(0);

    await act(async () => {
      resolveFirst([makeUser({ id: 'u1', email: 'stale@example.com' })]);
    });
    expect(screen.queryByText('stale@example.com')).toBeNull();
    expect(screen.getAllByText('new@example.com').length).toBeGreaterThan(0);
  });
});
