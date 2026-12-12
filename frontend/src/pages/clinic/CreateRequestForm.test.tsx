/**
 * CreateRequestForm guard tests: no clinic / pending clinic / approved clinic
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  getMyClinic: vi.fn(),
  createRequest: vi.fn(),
}));

vi.mock('../../services/clinicService', () => ({
  clinicService: { getMyClinic: mocks.getMyClinic },
}));

vi.mock('../../services/donationRequestService', () => ({
  donationRequestService: { createRequest: mocks.createRequest },
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'staff-1', email: 'staff@hector.test', role: 'clinic_staff' },
    loading: false,
    logout: vi.fn(),
  }),
}));

import { CreateRequestForm } from './CreateRequestForm';
import type { Clinic } from '../../types/clinic';

const makeClinic = (overrides: Partial<Clinic> = {}): Clinic => ({
  id: 'c1',
  name: 'Paws Clinic',
  address: 'A 1',
  city: 'Berlin',
  postal_code: '10115',
  phone: '123',
  email: 'c@example.com',
  latitude: null,
  longitude: null,
  is_approved: true,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...overrides,
});

const renderForm = () =>
  render(
    <MemoryRouter>
      <CreateRequestForm />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CreateRequestForm clinic guard', () => {
  it('asks staff without a clinic to register one and hides the form', async () => {
    mocks.getMyClinic.mockResolvedValue(null);
    renderForm();

    expect(await screen.findByText('Register your clinic first')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Register your clinic' })).toHaveAttribute(
      'href',
      '/clinic/profile'
    );
    expect(screen.queryByRole('button', { name: /create request/i })).toBeNull();
  });

  it('shows a pending-approval callout instead of the form for unapproved clinics', async () => {
    mocks.getMyClinic.mockResolvedValue(makeClinic({ is_approved: false }));
    renderForm();

    expect(await screen.findByText('Pending Approval')).toBeInTheDocument();
    expect(screen.getByText(/as your clinic is approved/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to dashboard' })).toHaveAttribute('href', '/clinic');
    expect(screen.getByRole('link', { name: 'Review clinic details' })).toHaveAttribute(
      'href',
      '/clinic/profile'
    );
    expect(screen.queryByRole('button', { name: /create request/i })).toBeNull();
  });

  it('shows the form for an approved clinic', async () => {
    mocks.getMyClinic.mockResolvedValue(makeClinic());
    renderForm();

    expect(await screen.findByRole('button', { name: 'Create Request' })).toBeInTheDocument();
    expect(screen.queryByText('Pending Approval')).toBeNull();
  });

  it('shows an alert when the clinic status cannot be loaded', async () => {
    mocks.getMyClinic.mockRejectedValue(new Error('network'));
    renderForm();

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not check your clinic status/i);
    expect(screen.queryByRole('button', { name: /create request/i })).toBeNull();
  });
});
