/**
 * ClinicProfilePage tests: onboarding form, approval status and updates
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { Clinic } from '../../types/clinic';

vi.mock('../../components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../services/clinicService', () => {
  const clinicService = {
    getMyClinic: vi.fn(),
    createClinic: vi.fn(),
    updateClinic: vi.fn(),
  };
  return { clinicService, default: clinicService };
});

import { clinicService } from '../../services/clinicService';
import { ClinicProfilePage } from './ClinicProfilePage';

const mocked = vi.mocked(clinicService);

const baseClinic: Clinic = {
  id: 'c1',
  name: 'Vet Berlin',
  address: 'Main St 1',
  city: 'Berlin',
  postal_code: '10115',
  phone: '+4930123456',
  email: 'vet@berlin.de',
  latitude: null,
  longitude: null,
  is_approved: false,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <ClinicProfilePage />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ClinicProfilePage', () => {
  it('shows the registration form when the staff has no clinic yet', async () => {
    mocked.getMyClinic.mockResolvedValue(null);
    renderPage();

    expect(
      await screen.findByRole('heading', { name: /register your veterinary clinic/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Clinic name')).toBeInTheDocument();
    expect(screen.getByLabelText('Latitude')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /use current clinic coordinates/i })).toBeInTheDocument();
    expect(screen.queryByText(/pending admin approval/i)).not.toBeInTheDocument();
  });

  it('validates required fields before creating a clinic', async () => {
    mocked.getMyClinic.mockResolvedValue(null);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: /register clinic/i }));

    expect(await screen.findByText('Clinic name is required')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(mocked.createClinic).not.toHaveBeenCalled();
  });

  it('creates the clinic and then shows the pending approval banner', async () => {
    mocked.getMyClinic.mockResolvedValue(null);
    mocked.createClinic.mockResolvedValue(baseClinic);
    const user = userEvent.setup();
    renderPage();

    await user.type(await screen.findByLabelText('Clinic name'), 'Vet Berlin');
    await user.type(screen.getByLabelText('Street address'), 'Main St 1');
    await user.type(screen.getByLabelText('City'), 'Berlin');
    await user.type(screen.getByLabelText('Postal code'), '10115');
    await user.type(screen.getByLabelText('Phone'), '+4930123456');
    await user.type(screen.getByLabelText('Clinic email'), 'vet@berlin.de');
    await user.click(screen.getByRole('button', { name: /register clinic/i }));

    await waitFor(() =>
      expect(mocked.createClinic).toHaveBeenCalledWith({
        name: 'Vet Berlin',
        address: 'Main St 1',
        city: 'Berlin',
        postal_code: '10115',
        phone: '+4930123456',
        email: 'vet@berlin.de',
        latitude: null,
        longitude: null,
      })
    );
    expect(await screen.findByText('Pending Admin Approval')).toBeInTheDocument();
  });

  it('requires latitude and longitude together', async () => {
    mocked.getMyClinic.mockResolvedValue(baseClinic);
    const user = userEvent.setup();
    renderPage();

    await user.type(await screen.findByLabelText('Latitude'), '52.5');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    expect(
      await screen.findByText(/enter both latitude and longitude, or leave both empty/i)
    ).toBeInTheDocument();
    expect(mocked.updateClinic).not.toHaveBeenCalled();
  });

  it('shows a pending banner and updates an existing clinic', async () => {
    mocked.getMyClinic.mockResolvedValue(baseClinic);
    mocked.updateClinic.mockResolvedValue({ ...baseClinic, name: 'Vet Berlin Mitte' });
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Pending Admin Approval')).toBeInTheDocument();
    expect(screen.getByText(/you will be able to post requests as soon as your clinic is approved/i)).toBeInTheDocument();

    const name = screen.getByLabelText('Clinic name');
    await user.clear(name);
    await user.type(name, 'Vet Berlin Mitte');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() =>
      expect(mocked.updateClinic).toHaveBeenCalledWith(
        'c1',
        expect.objectContaining({ name: 'Vet Berlin Mitte', city: 'Berlin' })
      )
    );
    expect(await screen.findByText('Clinic details saved.')).toBeInTheDocument();
  });

  it('shows the approved status for an approved clinic', async () => {
    mocked.getMyClinic.mockResolvedValue({ ...baseClinic, is_approved: true });
    renderPage();

    expect(await screen.findByText(/approved & active/i)).toBeInTheDocument();
    expect(screen.queryByText('Pending Admin Approval')).not.toBeInTheDocument();
  });

  it('shows a plain error when the clinic cannot be loaded', async () => {
    mocked.getMyClinic.mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load your clinic/i);
  });
});
