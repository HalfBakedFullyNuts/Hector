/**
 * BrowseRequestsPage tests: URL-persisted filters, debounced search, sort and paging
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
  it('loads open requests sorted by urgency on the first page', async () => {
    renderPage();
    expect(await screen.findByText('Clinic 1')).toBeInTheDocument();
    expect(lastParams()).toMatchObject({
      status: 'OPEN',
      sort: 'urgency',
      limit: 12,
      offset: 0,
    });
  });

  it('debounces the text search by about 300ms and stores it in the URL', async () => {
    renderPage();
    await screen.findByText('Clinic 1');
    const callsBefore = getRequests.mock.calls.length;

    const input = screen.getByLabelText('Search');
    fireEvent.change(input, { target: { value: 'ber' } });
    fireEvent.change(input, { target: { value: 'berlin' } });
    expect(getRequests.mock.calls.length).toBe(callsBefore);

    await waitFor(() => expect(lastParams()).toMatchObject({ q: 'berlin' }));
    expect(getRequests.mock.calls.some(([p]) => p?.q === 'ber')).toBe(false);
    expect(screen.getByTestId('search')).toHaveTextContent('q=berlin');
  });

  it('filters by blood type with toggle pills that show their state', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Clinic 1');

    const pill = screen.getByRole('button', { name: 'DEA 1.1 Neg' });
    expect(pill).toHaveAttribute('aria-pressed', 'false');
    await user.click(pill);
    await user.click(screen.getByRole('button', { name: 'DEA 4 Pos' }));

    await waitFor(() =>
      expect(lastParams()).toMatchObject({ blood_type: 'DEA_1_1_NEGATIVE,DEA_4_POSITIVE' })
    );
    expect(screen.getByRole('button', { name: /DEA 1\.1 Neg/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('search')).toHaveTextContent('blood_type=DEA_1_1_NEGATIVE%2CDEA_4_POSITIVE');
  });

  it('filters by needed-by date and sorts by soonest needed', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Clinic 1');

    fireEvent.change(screen.getByLabelText('Needed by (on or before)'), {
      target: { value: '2099-01-15' },
    });
    await user.selectOptions(screen.getByLabelText('Sort by'), 'date');

    await waitFor(() => expect(lastParams()).toMatchObject({ sort: 'date' }));
    const needed = lastParams()?.needed_before as string;
    expect(new Date(needed).getFullYear()).toBe(2099);
    expect(screen.getByTestId('search')).toHaveTextContent('needed_before=2099-01-15');
    expect(screen.getByTestId('search')).toHaveTextContent('sort=date');
  });

  it('restores every filter from the URL', async () => {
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
    expect(screen.getByLabelText('Search')).toHaveValue('rex');
    expect(screen.getByLabelText('Sort by')).toHaveValue('date');
  });

  it('only sorts by distance once coordinates are known', async () => {
    renderPage('/owner/requests?sort=distance');
    await screen.findByText('Clinic 1');
    expect(lastParams()).toMatchObject({ sort: 'urgency' });
    expect(lastParams()?.lat).toBeUndefined();
    expect(screen.getByLabelText('Within (km)')).toBeDisabled();
  });

  it('uses coordinates saved on the owner profile for distance sorting', async () => {
    authState.user = { latitude: 52.5, longitude: 13.4 };
    renderPage('/owner/requests?sort=distance&max_distance_km=25');
    await screen.findByText('Clinic 1');
    expect(lastParams()).toMatchObject({
      sort: 'distance',
      lat: 52.5,
      lng: 13.4,
      max_distance_km: 25,
    });
    expect(screen.getByLabelText('Within (km)')).toBeEnabled();
  });

  it('pages through results when a page is full', async () => {
    const user = userEvent.setup();
    getRequests.mockResolvedValue(fullPage);
    renderPage();
    await screen.findByText('Clinic 0');

    expect(screen.getByRole('button', { name: /previous/i })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /next/i }));

    await waitFor(() => expect(lastParams()).toMatchObject({ offset: 12 }));
    expect(await screen.findByText('Page 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /previous/i })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: /previous/i }));
    await waitFor(() => expect(lastParams()).toMatchObject({ offset: 0 }));
  });

  it('hides pagination when results do not fill a page', async () => {
    renderPage();
    await screen.findByText('Clinic 1');
    expect(screen.queryByRole('navigation', { name: /pagination/i })).not.toBeInTheDocument();
  });

  it('clears all filters, including the search box', async () => {
    const user = userEvent.setup();
    renderPage('/owner/requests?q=rex&blood_type=DEA_3_POSITIVE');
    await screen.findByText('Clinic 1');

    await user.click(screen.getByRole('button', { name: /clear all filters/i }));

    await waitFor(() => expect(screen.getByLabelText('Search')).toHaveValue(''));
    await waitFor(() => expect(lastParams()?.q).toBeUndefined());
    expect(lastParams()?.blood_type).toBeUndefined();
    expect(screen.getByTestId('search')).toHaveTextContent(/^$/);
    expect(screen.queryByRole('button', { name: /clear all filters/i })).not.toBeInTheDocument();
  });

  it('disables the "Nearest first" option until coordinates are available', async () => {
    renderPage();
    await screen.findByText('Clinic 1');
    const option = screen.getByRole('option', { name: /nearest first/i });
    expect(option).toBeDisabled();
    expect(option).toHaveTextContent(/set location first/i);
  });

  it('keeps "Nearest first" enabled when saved coordinates exist', async () => {
    authState.user = { latitude: 52.5, longitude: 13.4 };
    renderPage();
    await screen.findByText('Clinic 1');
    expect(screen.getByRole('option', { name: 'Nearest first' })).toBeEnabled();
  });

  it('debounces the city filter and caps the search length', async () => {
    renderPage();
    await screen.findByText('Clinic 1');
    const callsBefore = getRequests.mock.calls.length;

    expect(screen.getByLabelText('Search')).toHaveAttribute('maxlength', '200');
    const city = screen.getByLabelText('Clinic city');
    fireEvent.change(city, { target: { value: 'Bo' } });
    fireEvent.change(city, { target: { value: 'Bonn' } });
    expect(getRequests.mock.calls.length).toBe(callsBefore);

    await waitFor(() => expect(lastParams()).toMatchObject({ city: 'Bonn' }));
    expect(getRequests.mock.calls.some(([p]) => p?.city === 'Bo')).toBe(false);
  });

  it('clamps the distance filter to 1-2000 km', async () => {
    authState.user = { latitude: 52.5, longitude: 13.4 };
    renderPage();
    await screen.findByText('Clinic 1');

    const km = screen.getByLabelText('Within (km)');
    fireEvent.change(km, { target: { value: '99999' } });
    await waitFor(() => expect(lastParams()).toMatchObject({ max_distance_km: 2000 }));
    fireEvent.change(km, { target: { value: '0' } });
    await waitFor(() => expect(lastParams()).toMatchObject({ max_distance_km: 1 }));
  });

  it('shows an accessible status message when location permission is denied', async () => {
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

    await user.click(screen.getByRole('button', { name: /use my location/i }));

    const message = await screen.findByText(/location permission was denied/i);
    expect(message).toHaveAttribute('role', 'status');
  });

  it('marks requests that are compatible with my dogs', async () => {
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
    expect(await screen.findByText(/compatible with my dog/i)).toBeInTheDocument();
  });
});
