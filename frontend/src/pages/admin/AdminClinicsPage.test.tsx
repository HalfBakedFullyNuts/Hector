/**
 * AdminClinicsPage tests: verification details, accessible reject modal (T-909)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { render, screen, fireEvent, within } from '@testing-library/react';

import userEvent from '@testing-library/user-event';

import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  listAllClinics: vi.fn(),
  approveClinic: vi.fn(),
  rejectClinic: vi.fn(),
}));

vi.mock('../../services/adminService', () => ({
  adminService: {
    listAllClinics: mocks.listAllClinics,
    approveClinic: mocks.approveClinic,
    rejectClinic: mocks.rejectClinic,
  },
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', email: 'admin@hector.test', role: 'admin' },
    loading: false,
    logout: vi.fn(),
  }),
}));

import { AdminClinicsPage } from './AdminClinicsPage';

import type { Clinic } from '../../types/clinic';

function makeClinic(overrides: Partial<Clinic> = {}): Clinic {
  return {
    id: 'c1',
    name: 'Vet Berlin',
    address: 'Hauptstr 1',
    city: 'Berlin',
    postal_code: '10115',
    phone: '+49 30 555 111',
    email: 'info@vet-berlin.test',
    latitude: 52.52,
    longitude: 13.405,
    is_approved: false,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminClinicsPage />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.approveClinic.mockResolvedValue(makeClinic({ is_approved: true }));
  mocks.rejectClinic.mockResolvedValue(undefined);
});

describe('AdminClinicsPage', () => {
  it('shows phone, postal code and GPS status so admins can verify clinics', async () => {
    mocks.listAllClinics.mockResolvedValue([
      makeClinic(),
      makeClinic({
        id: 'c2',
        name: 'Tierklinik Hamburg',
        postal_code: '20095',
        phone: '+49 40 222 333',
        latitude: null,
        longitude: null,
        is_approved: true,
      }),
    ]);

    renderPage();

    expect(await screen.findByText('Vet Berlin')).toBeInTheDocument();
    expect(screen.getByText(/\+49 30 555 111/)).toBeInTheDocument();
    expect(screen.getByText(/10115/)).toBeInTheDocument();
    expect(screen.getByText('GPS set')).toBeInTheDocument();
    expect(screen.getByText('Tierklinik Hamburg')).toBeInTheDocument();
    expect(screen.getByText(/20095/)).toBeInTheDocument();
    expect(screen.getByText('No GPS')).toBeInTheDocument();
    // Status badges pair icon + text
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.getByText('Approved')).toBeInTheDocument();
  });

  it('approves a pending clinic via adminService.approveClinic', async () => {
    mocks.listAllClinics.mockResolvedValue([makeClinic()]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Approve' }));

    expect(mocks.approveClinic).toHaveBeenCalledWith('c1', expect.any(String));
  });

  it('requires a non-empty rejection reason with an inline validation message', async () => {
    mocks.listAllClinics.mockResolvedValue([makeClinic()]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    await user.click(within(dialog).getByRole('button', { name: 'Confirm Reject' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Please provide a rejection reason.'
    );
    expect(mocks.rejectClinic).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Rejection reason'), 'Cannot verify license');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm Reject' }));

    expect(mocks.rejectClinic).toHaveBeenCalledWith('c1', 'Cannot verify license');
  });

  it('closes the reject modal with the Escape key', async () => {
    mocks.listAllClinics.mockResolvedValue([makeClinic()]);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows an error state when loading fails', async () => {
    mocks.listAllClinics.mockRejectedValue(new Error('network down'));
    renderPage();

    expect(await screen.findByText('Failed to load clinics.')).toBeInTheDocument();
  });
});
