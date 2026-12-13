/**
 * ClinicProfilePage-Tests: Registrierungsformular, Freigabe-Status und Aktualisierungen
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
  it('zeigt das Registrierungsformular, wenn noch keine Tierklinik existiert', async () => {
    mocked.getMyClinic.mockResolvedValue(null);
    renderPage();

    expect(
      await screen.findByRole('heading', { name: /tierklinik registrieren/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Klinikname')).toBeInTheDocument();
    expect(screen.getByLabelText('Breitengrad')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /aktuelle klinik-koordinaten verwenden/i })).toBeInTheDocument();
    expect(screen.queryByText(/freigabe ausstehend/i)).not.toBeInTheDocument();
  });

  it('prüft Pflichtfelder, bevor eine Tierklinik erstellt wird', async () => {
    mocked.getMyClinic.mockResolvedValue(null);
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: /tierklinik registrieren/i }));

    expect(await screen.findByText('Bitte geben Sie den Namen Ihrer Tierklinik an.')).toBeInTheDocument();
    expect(screen.getByText('Bitte geben Sie eine gültige E-Mail-Adresse ein.')).toBeInTheDocument();
    expect(mocked.createClinic).not.toHaveBeenCalled();
  });

  it('erstellt die Tierklinik und zeigt danach den Hinweis zur ausstehenden Freigabe', async () => {
    mocked.getMyClinic.mockResolvedValue(null);
    mocked.createClinic.mockResolvedValue(baseClinic);
    const user = userEvent.setup();
    renderPage();

    await user.type(await screen.findByLabelText('Klinikname'), 'Vet Berlin');
    await user.type(screen.getByLabelText('Straße & Hausnummer'), 'Main St 1');
    await user.type(screen.getByLabelText('Stadt'), 'Berlin');
    await user.type(screen.getByLabelText('Postleitzahl'), '10115');
    await user.type(screen.getByLabelText('Telefonnummer'), '+4930123456');
    await user.type(screen.getByLabelText('E-Mail-Adresse'), 'vet@berlin.de');
    await user.click(screen.getByRole('button', { name: /tierklinik registrieren/i }));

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
    expect(await screen.findByText('Freigabe ausstehend')).toBeInTheDocument();
  });

  it('verlangt Breitengrad und Längengrad gemeinsam', async () => {
    mocked.getMyClinic.mockResolvedValue(baseClinic);
    const user = userEvent.setup();
    renderPage();

    await user.type(await screen.findByLabelText('Breitengrad'), '52.5');
    await user.click(screen.getByRole('button', { name: /änderungen speichern/i }));

    expect(
      await screen.findByText(/breitengrad und längengrad gemeinsam an/i)
    ).toBeInTheDocument();
    expect(mocked.updateClinic).not.toHaveBeenCalled();
  });

  it('zeigt den Freigabe-Hinweis und aktualisiert eine bestehende Tierklinik', async () => {
    mocked.getMyClinic.mockResolvedValue(baseClinic);
    mocked.updateClinic.mockResolvedValue({ ...baseClinic, name: 'Vet Berlin Mitte' });
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Freigabe ausstehend')).toBeInTheDocument();
    expect(screen.getByText(/sobald ihre tierklinik freigegeben ist, können sie anfragen erstellen/i)).toBeInTheDocument();

    const name = screen.getByLabelText('Klinikname');
    await user.clear(name);
    await user.type(name, 'Vet Berlin Mitte');
    await user.click(screen.getByRole('button', { name: /änderungen speichern/i }));

    await waitFor(() =>
      expect(mocked.updateClinic).toHaveBeenCalledWith(
        'c1',
        expect.objectContaining({ name: 'Vet Berlin Mitte', city: 'Berlin' })
      )
    );
    expect(await screen.findByText('Klinikdaten gespeichert.')).toBeInTheDocument();
  });

  it('zeigt den freigegebenen Status für eine freigegebene Tierklinik', async () => {
    mocked.getMyClinic.mockResolvedValue({ ...baseClinic, is_approved: true });
    renderPage();

    expect(await screen.findByText(/freigegeben & aktiv/i)).toBeInTheDocument();
    expect(screen.queryByText('Freigabe ausstehend')).not.toBeInTheDocument();
  });

  it('zeigt eine klare Fehlermeldung, wenn die Tierklinik nicht geladen werden kann', async () => {
    mocked.getMyClinic.mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(/klinikdaten konnten nicht geladen werden/i);
  });
});
