/**
 * DonorDashboard tests: routes, available-dog count and the city banner
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { BloodType, DogSex, type DogProfile } from '../../types/dog';
import {
  RequestStatus,
  RequestUrgency,
  ResponseStatus,
  type BloodDonationRequest,
  type DonationResponse,
} from '../../types/donationRequest';

const authState: { user: { city?: string | null } | null } = { user: { city: 'Berlin' } };

vi.mock('../../hooks/useAuth', () => ({ useAuth: () => authState }));

vi.mock('../../components/layout/DashboardLayout', () => ({
  DashboardLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../../services/dogService', () => ({
  dogService: { getMyDogs: vi.fn() },
}));

vi.mock('../../services/donationRequestService', () => ({
  donationRequestService: { getRequests: vi.fn(), getMyResponses: vi.fn() },
}));

import { dogService } from '../../services/dogService';
import { donationRequestService } from '../../services/donationRequestService';
import { DonorDashboard } from './DonorDashboard';

const makeDog = (over: Partial<DogProfile>): DogProfile => ({
  id: 'd1',
  owner_id: 'o1',
  name: 'Rex',
  breed: 'Lab',
  date_of_birth: '2022-01-01',
  weight_kg: 30,
  sex: DogSex.MALE,
  blood_type: BloodType.DEA_1_1_NEGATIVE,
  last_donation_date: null,
  medical_notes: null,
  vaccination_status: null,
  photo_url: null,
  is_active: true,
  is_available_for_donation: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
});

const request: BloodDonationRequest = {
  id: 'r1',
  clinic_id: 'c1',
  blood_type_needed: BloodType.DEA_1_1_NEGATIVE,
  urgency: RequestUrgency.URGENT,
  volume_ml: 450,
  patient_info: null,
  needed_by_date: new Date(Date.now() + 3 * 86400000).toISOString(),
  status: RequestStatus.OPEN,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  clinic: { id: 'c1', name: 'Vet Berlin', address: 'A 1', city: 'Berlin' },
};

const response: DonationResponse = {
  id: 'resp1',
  request_id: 'r1',
  dog_id: 'd1',
  owner_id: 'o1',
  status: ResponseStatus.ACCEPTED,
  response_message: null,
  created_at: '2026-02-01T00:00:00Z',
  updated_at: '2026-02-01T00:00:00Z',
  dog: { name: 'Rex' },
};

const Where: React.FC = () => <div data-testid="where">{useLocation().pathname}</div>;

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/owner']}>
      <Routes>
        <Route path="/owner" element={<DonorDashboard />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  authState.user = { city: 'Berlin' };
  vi.mocked(dogService.getMyDogs).mockResolvedValue([
    makeDog({ id: 'd1' }),
    makeDog({ id: 'd2', name: 'Paused', is_available_for_donation: false }),
    makeDog({ id: 'd3', name: 'Gone', is_active: false }),
  ]);
  vi.mocked(donationRequestService.getRequests).mockResolvedValue([request]);
  vi.mocked(donationRequestService.getMyResponses).mockResolvedValue([response]);
});

describe('DonorDashboard', () => {
  it('counts only active dogs that are available for donation', async () => {
    renderPage();
    expect(await screen.findByText('1 available')).toBeInTheDocument();
  });

  it('opens the respond page from a request', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /offer to help/i }));
    expect(screen.getByTestId('where')).toHaveTextContent('/owner/requests/r1/respond');
  });

  it('sends the response View button to the responses list', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'View' }));
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/owner\/responses$/);
  });

  it('hides the city banner when the owner already has a city', async () => {
    renderPage();
    await screen.findByText('1 available');
    expect(screen.queryByRole('region', { name: /set your city/i })).not.toBeInTheDocument();
  });

  it('shows a dismissible city banner linking to the profile page', async () => {
    authState.user = { city: null };
    const user = userEvent.setup();
    renderPage();

    const banner = await screen.findByRole('region', { name: /set your city/i });
    expect(screen.getByRole('link', { name: /set your city/i })).toHaveAttribute('href', '/owner/profile');

    await user.click(screen.getByRole('button', { name: /dismiss/i }));
    await waitFor(() => expect(banner).not.toBeInTheDocument());
    expect(localStorage.getItem('hector.cityBannerDismissed')).toBe('1');
  });
});
