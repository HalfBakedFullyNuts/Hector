/**
 * CreateRequestForm-Schutztests: keine Klinik / Freigabe ausstehend / freigegebene Klinik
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
  it('bittet Mitarbeitende ohne Tierklinik um Registrierung und blendet das Formular aus', async () => {
    mocks.getMyClinic.mockResolvedValue(null);
    renderForm();

    expect(await screen.findByText('Registrieren Sie zuerst Ihre Tierklinik')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /tierklinik registrieren/i })).toHaveAttribute(
      'href',
      '/clinic/profile'
    );
    expect(screen.queryByRole('button', { name: /anfrage erstellen/i })).toBeNull();
  });

  it('zeigt für nicht freigegebene Kliniken den Freigabe-Hinweis statt des Formulars', async () => {
    mocks.getMyClinic.mockResolvedValue(makeClinic({ is_approved: false }));
    renderForm();

    expect(await screen.findByText('Freigabe ausstehend')).toBeInTheDocument();
    expect(screen.getByText(/sobald ihre tierklinik freigegeben ist/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zurück zur Übersicht' })).toHaveAttribute('href', '/clinic');
    expect(screen.getByRole('link', { name: 'Klinikangaben prüfen' })).toHaveAttribute(
      'href',
      '/clinic/profile'
    );
    expect(screen.queryByRole('button', { name: /anfrage erstellen/i })).toBeNull();
  });

  it('zeigt das Formular für eine freigegebene Tierklinik', async () => {
    mocks.getMyClinic.mockResolvedValue(makeClinic());
    renderForm();

    expect(await screen.findByRole('button', { name: 'Anfrage erstellen' })).toBeInTheDocument();
    expect(screen.queryByText('Freigabe ausstehend')).toBeNull();
  });

  it('zeigt eine Fehlermeldung, wenn der Klinikstatus nicht geladen werden kann', async () => {
    mocks.getMyClinic.mockRejectedValue(new Error('network'));
    renderForm();

    expect(await screen.findByRole('alert')).toHaveTextContent(/klinikstatus nicht prüfen/i);
    expect(screen.queryByRole('button', { name: /anfrage erstellen/i })).toBeNull();
  });
});
