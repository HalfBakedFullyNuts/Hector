/**
 * BrowseRequestsPage-Tests: URL-persistierte Filter, verzögerte Suche, Sortierung und Seitennavigation
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { BloodType } from '../../types/dog';
import {
  RequestStatus,
  RequestUrgency,
  type DonationRequestWithDistance,
} from '../../types/donationRequest';

const authState: { user: { latitude?: number | null; longitude?: number | null } | null } = {
  user: { latitude: null, longitude: null },
};

vi.mock('../../hooks/useAuth', () => ({ useAuth: () => authState }));

vi.mock('../../components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../services/dogService', () => ({
  dogService: { getMyDogs: vi.fn() },
}));

vi.mock('../../services/donationRequestService', () => ({
  donationRequestService: { getRequests: vi.fn(), getCompatibleRequests: vi.fn() },
}));

import { dogService } from '../../services/dogService';
import { donationRequestService } from '../../services/donationRequestService';
import { BrowseRequestsPage } from './BrowseRequestsPage';

const getRequests = vi.mocked(donationRequestService.getRequests);

const makeRequest = (i: number): DonationRequestWithDistance => ({
  id: `r${i}`,
  clinic_id: 'c1',
  blood_type_needed: BloodType.DEA_1_1_NEGATIVE,
  urgency: RequestUrgency.URGENT,
  volume_ml: 450,
  patient_info: null,
  needed_by_date: new Date(Date.now() + 3 * 86400000).toISOString(),
  status: RequestStatus.OPEN,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  clinic: { id: 'c1', name: `Clinic ${i}`, address: 'A 1', city: 'Berlin' },
});

const fullPage = Array.from({ length: 12 }, (_, i) => makeRequest(i));

const SearchEcho: React.FC = () => <div data-testid="search">{useLocation().search}</div>;

const renderPage = (url = '/owner/requests') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <BrowseRequestsPage />
      <SearchEcho />
    </MemoryRouter>
  );

const lastParams = () => getRequests.mock.calls[getRequests.mock.calls.length - 1][0];

beforeEach(() => {
  vi.clearAllMocks();
  authState.user = { latitude: null, longitude: null };
  getRequests.mockResolvedValue([makeRequest(1)]);
  vi.mocked(dogService.getMyDogs).mockResolvedValue([]);
});

describe('BrowseRequestsPage', () => {
  it('lädt offene Anfragen auf der ersten Seite, nach Dringlichkeit sortiert', async () => {
    renderPage();
    expect(await screen.findByText('Clinic 1')).toBeInTheDocument();
    expect(lastParams()).toMatchObject({
      status: 'OPEN',
      sort: 'urgency',
      limit: 12,
      offset: 0,
    });
  });

  it('verzögert die Textsuche um etwa 300 ms und speichert sie in der URL', async () => {
    renderPage();
    await screen.findByText('Clinic 1');
    const callsBefore = getRequests.mock.calls.length;

    const input = screen.getByLabelText('Suche');
    fireEvent.change(input, { target: { value: 'ber' } });
    fireEvent.change(input, { target: { value: 'berlin' } });
    expect(getRequests.mock.calls.length).toBe(callsBefore);

    await waitFor(() => expect(lastParams()).toMatchObject({ q: 'berlin' }));
    expect(getRequests.mock.calls.some(([p]) => p?.q === 'ber')).toBe(false);
    expect(screen.getByTestId('search')).toHaveTextContent('q=berlin');
  });

  it('filtert über Blutgruppen-Umschalter, die ihren Zustand anzeigen', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Clinic 1');

    const pill = screen.getByRole('button', { name: 'DEA 1.1 negativ' });
    expect(pill).toHaveAttribute('aria-pressed', 'false');
    await user.click(pill);
    await user.click(screen.getByRole('button', { name: 'DEA 4 positiv' }));

    await waitFor(() =>
      expect(lastParams()).toMatchObject({ blood_type: 'DEA_1_1_NEGATIVE,DEA_4_POSITIVE' })
    );
    expect(screen.getByRole('button', { name: /DEA 1\.1 negativ/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('search')).toHaveTextContent('blood_type=DEA_1_1_NEGATIVE%2CDEA_4_POSITIVE');
  });

  it('filtert nach benötigt-bis-Datum und sortiert nach frühestem Datum', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Clinic 1');

    fireEvent.change(screen.getByLabelText('Benötigt bis'), {
      target: { value: '2099-01-15' },
    });
    await user.selectOptions(screen.getByLabelText('Sortierung'), 'date');

    await waitFor(() => expect(lastParams()).toMatchObject({ sort: 'date' }));
    const needed = lastParams()?.needed_before as string;
    expect(new Date(needed).getFullYear()).toBe(2099);
    expect(screen.getByTestId('search')).toHaveTextContent('needed_before=2099-01-15');
    expect(screen.getByTestId('search')).toHaveTextContent('sort=date');
  });

  it('stellt jeden Filter aus der URL wieder her', async () => {
    renderPage('/owner/requests?q=rex&blood_type=DEA_3_POSITIVE&urgency=CRITICAL&city=Bonn&sort=date&page=2');
    await screen.findByText('Clinic 1');

    expect(lastParams()).toMatchObject({
      q: 'rex',
      blood_type: 'DEA_3_POSITIVE',
      urgency: 'CRITICAL',
      city: 'Bonn',
      sort: 'date',
      offset: 12,
    });
    expect(screen.getByLabelText('Suche')).toHaveValue('rex');
    expect(screen.getByLabelText('Sortierung')).toHaveValue('date');
  });

  it('sortiert erst nach Entfernung, wenn Koordinaten vorliegen', async () => {
    renderPage('/owner/requests?sort=distance');
    await screen.findByText('Clinic 1');
    expect(lastParams()).toMatchObject({ sort: 'urgency' });
    expect(lastParams()?.lat).toBeUndefined();
    expect(screen.getByLabelText('Umkreis (km)')).toBeDisabled();
  });

  it('nutzt die im Profil gespeicherten Koordinaten für die Entfernungssortierung', async () => {
    authState.user = { latitude: 52.5, longitude: 13.4 };
    renderPage('/owner/requests?sort=distance&max_distance_km=25');
    await screen.findByText('Clinic 1');
    expect(lastParams()).toMatchObject({
      sort: 'distance',
      lat: 52.5,
      lng: 13.4,
      max_distance_km: 25,
    });
    expect(screen.getByLabelText('Umkreis (km)')).toBeEnabled();
  });

  it('blättert durch die Ergebnisse, wenn eine Seite voll ist', async () => {
    const user = userEvent.setup();
    getRequests.mockResolvedValue(fullPage);
    renderPage();
    await screen.findByText('Clinic 0');

    expect(screen.getByRole('button', { name: /zurück/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /weiter/i }));

    await waitFor(() => expect(lastParams()).toMatchObject({ offset: 12 }));
    expect(await screen.findByText('Seite 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /zurück/i })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: /zurück/i }));
    await waitFor(() => expect(lastParams()).toMatchObject({ offset: 0 }));
  });

  it('blendet die Seitennavigation aus, wenn eine Seite nicht voll ist', async () => {
    renderPage();
    await screen.findByText('Clinic 1');
    expect(screen.queryByRole('navigation', { name: /seitennavigation/i })).not.toBeInTheDocument();
  });

  it('setzt alle Filter zurück, auch das Suchfeld', async () => {
    const user = userEvent.setup();
    renderPage('/owner/requests?q=rex&blood_type=DEA_3_POSITIVE');
    await screen.findByText('Clinic 1');

    await user.click(screen.getByRole('button', { name: /alle filter zurücksetzen/i }));

    await waitFor(() => expect(screen.getByLabelText('Suche')).toHaveValue(''));
    await waitFor(() => expect(lastParams()?.q).toBeUndefined());
    expect(lastParams()?.blood_type).toBeUndefined();
    expect(screen.getByTestId('search')).toHaveTextContent(/^$/);
    expect(screen.queryByRole('button', { name: /alle filter zurücksetzen/i })).not.toBeInTheDocument();
  });

  it('deaktiviert die Option „Nächste zuerst“, bis Koordinaten vorliegen', async () => {
    renderPage();
    await screen.findByText('Clinic 1');
    const option = screen.getByRole('option', { name: /nächste zuerst/i });
    expect(option).toBeDisabled();
    expect(option).toHaveTextContent(/zuerst standort festlegen/i);
  });

  it('hält „Nächste zuerst“ aktiv, wenn gespeicherte Koordinaten existieren', async () => {
    authState.user = { latitude: 52.5, longitude: 13.4 };
    renderPage();
    await screen.findByText('Clinic 1');
    expect(screen.getByRole('option', { name: 'Nächste zuerst' })).toBeEnabled();
  });

  it('verzögert den Stadtfilter und begrenzt die Suchlänge', async () => {
    renderPage();
    await screen.findByText('Clinic 1');
    const callsBefore = getRequests.mock.calls.length;

    expect(screen.getByLabelText('Suche')).toHaveAttribute('maxlength', '200');
    const city = screen.getByLabelText('Stadt der Klinik');
    fireEvent.change(city, { target: { value: 'Bo' } });
    fireEvent.change(city, { target: { value: 'Bonn' } });
    expect(getRequests.mock.calls.length).toBe(callsBefore);

    await waitFor(() => expect(lastParams()).toMatchObject({ city: 'Bonn' }));
    expect(getRequests.mock.calls.some(([p]) => p?.city === 'Bo')).toBe(false);
  });

  it('begrenzt den Entfernungsfilter auf 1–2000 km', async () => {
    authState.user = { latitude: 52.5, longitude: 13.4 };
    renderPage();
    await screen.findByText('Clinic 1');

    const km = screen.getByLabelText('Umkreis (km)');
    fireEvent.change(km, { target: { value: '99999' } });
    await waitFor(() => expect(lastParams()).toMatchObject({ max_distance_km: 2000 }));
    fireEvent.change(km, { target: { value: '0' } });
    await waitFor(() => expect(lastParams()).toMatchObject({ max_distance_km: 1 }));
  });

  it('zeigt eine zugängliche Statusmeldung, wenn der Standortzugriff abgelehnt wird', async () => {
    const user = userEvent.setup();
    const getCurrentPosition = vi.fn((_ok: unknown, fail: (e: { code: number }) => void) =>
      fail({ code: 1 })
    );
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    renderPage();
    await screen.findByText('Clinic 1');

    await user.click(screen.getByRole('button', { name: /standort verwenden/i }));

    const message = await screen.findByText(/zugriff auf ihren standort wurde abgelehnt/i);
    expect(message).toHaveAttribute('role', 'status');
  });

  it('markiert Anfragen, die zu meinen Hunden passen', async () => {
    vi.mocked(dogService.getMyDogs).mockResolvedValue([
      {
        id: 'd1',
        is_active: true,
        is_available_for_donation: true,
      } as never,
    ]);
    vi.mocked(donationRequestService.getCompatibleRequests).mockResolvedValue([
      { ...makeRequest(1), compatibility_score: 0.9 },
    ]);
    renderPage();
    expect(await screen.findByText(/passend für ihren hund/i)).toBeInTheDocument();
  });
});
