/**
 * Browse Donation Requests (T-906, T-1006, T-1004)
 * Search, blood type, needed-by, urgency, city, distance and sort filters.
 * Every filter lives in the URL; results are paged.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DonationRequestCard } from '../../components/common/DonationRequestCard';
import { Input } from '../../components/common/Input';
import { Select } from '../../components/common/Select';
import { Button } from '../../components/common/Button';
import { useAuth } from '../../hooks/useAuth';
import { dogService } from '../../services/dogService';
import { donationRequestService } from '../../services/donationRequestService';
import type { CompatibleRequest, DonationRequestWithDistance } from '../../types/donationRequest';
import type { DogProfile } from '../../types/dog';
import { BloodType } from '../../types/dog';
import { RequestStatus, RequestUrgency } from '../../types/donationRequest';

const PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 300;

type Sort = 'urgency' | 'date' | 'distance';

const BLOOD_TYPES = Object.values(BloodType).filter((bt) => bt !== BloodType.UNKNOWN);

function bloodTypeLabel(bt: string): string {
  const match = /^DEA_(\d)(?:_(\d))?_(POSITIVE|NEGATIVE)$/.exec(bt);
  if (!match) return bt.replace(/_/g, ' ');
  const [, major, minor, sign] = match;
  return `DEA ${major}${minor ? `.${minor}` : ''} ${sign === 'POSITIVE' ? 'Pos' : 'Neg'}`;
}

/** yyyy-mm-dd (local) to the last moment of that day as an ISO string */
function endOfDayIso(dateStr: string): string {
  return new Date(`${dateStr}T23:59:59`).toISOString();
}

const todayStr = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const BrowseRequestsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [requests, setRequests] = useState<DonationRequestWithDistance[]>([]);
  const [compatibleIds, setCompatibleIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);

  // Filters persisted in URL query params (T-1006)
  const q = searchParams.get('q') ?? '';
  const urgency = searchParams.get('urgency') ?? '';
  const city = searchParams.get('city') ?? '';
  const bloodTypeParam = searchParams.get('blood_type') ?? '';
  const neededBefore = searchParams.get('needed_before') ?? '';
  const sortParam = searchParams.get('sort') ?? '';
  const latParam = searchParams.get('lat');
  const lngParam = searchParams.get('lng');
  const maxKm = searchParams.get('max_distance_km') ?? '';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);

  const selectedBloodTypes = bloodTypeParam ? bloodTypeParam.split(',').filter(Boolean) : [];

  // Coordinates: chosen on this page, else saved on the owner profile
  const lat = latParam ? Number(latParam) : (user?.latitude ?? undefined);
  const lng = lngParam ? Number(lngParam) : (user?.longitude ?? undefined);
  const hasCoords = typeof lat === 'number' && typeof lng === 'number';
  const sort: Sort =
    sortParam === 'date' ? 'date' : sortParam === 'distance' && hasCoords ? 'distance' : 'urgency';

  const [searchInput, setSearchInput] = useState(q);
  const [cityInput, setCityInput] = useState(city);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);

  /** Update URL params; any filter change returns to page 1 unless `page` is given */
  const updateParams = useCallback(
    (changes: Record<string, string>) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (!('page' in changes)) next.delete('page');
          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  // Debounce the text search before it reaches the URL (and the API)
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === q) return;
    const timer = setTimeout(() => updateParams({ q: trimmed }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, q, updateParams]);

  // Debounce the city filter the same way
  useEffect(() => {
    const trimmed = cityInput.trim();
    if (trimmed === city) return;
    const timer = setTimeout(() => updateParams({ city: trimmed }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [cityInput, city, updateParams]);

  const fetchCompatibleIds = useCallback(async (myDogs: DogProfile[]) => {
    // Mark requests compatible with any of my available dogs (bounded)
    const ids = new Set<string>();
    for (const dog of myDogs.slice(0, 5)) {
      if (!dog.is_available_for_donation || !dog.is_active) continue;
      try {
        const compatible: CompatibleRequest[] =
          await donationRequestService.getCompatibleRequests(dog.id);
        compatible.forEach((req) => ids.add(req.id));
      } catch {
        // Eligibility errors (e.g., recently donated) simply skip this dog
      }
    }
    setCompatibleIds(ids);
  }, []);

  const loadRequests = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      setLoading(true);
      setError(null);
      const results = await donationRequestService.getRequests({
        status: RequestStatus.OPEN,
        q: q || undefined,
        blood_type: bloodTypeParam || undefined,
        urgency: urgency || undefined,
        city: city || undefined,
        needed_before: neededBefore ? endOfDayIso(neededBefore) : undefined,
        sort,
        lat: hasCoords ? lat : undefined,
        lng: hasCoords ? lng : undefined,
        max_distance_km: hasCoords && maxKm ? Number(maxKm) : undefined,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      });
      if (seq === requestSeq.current) setRequests(results);
    } catch (err) {
      console.error('Error loading requests:', err);
      if (seq === requestSeq.current) setError('Failed to load donation requests.');
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [q, bloodTypeParam, urgency, city, neededBefore, sort, hasCoords, lat, lng, maxKm, page]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    dogService
      .getMyDogs(20)
      .then((myDogs) => {
        void fetchCompatibleIds(myDogs);
      })
      .catch(() => setCompatibleIds(new Set()));
  }, [fetchCompatibleIds]);

  const hasFilters = Boolean(
    q || urgency || city || bloodTypeParam || neededBefore || sortParam || maxKm || latParam || lngParam
  );

  const clearFilters = () => {
    setSearchInput('');
    setCityInput('');
    setLocationMessage(null);
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const toggleBloodType = (bt: string) => {
    const next = selectedBloodTypes.includes(bt)
      ? selectedBloodTypes.filter((t) => t !== bt)
      : [...selectedBloodTypes, bt];
    updateParams({ blood_type: next.join(',') });
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setLocationMessage('Your browser does not support location lookup. Set your location on your profile instead.');
      return;
    }
    setLocationMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationMessage(null);
        updateParams({
          lat: String(pos.coords.latitude),
          lng: String(pos.coords.longitude),
        });
      },
      (err) => {
        setLocationMessage(
          err.code === 1
            ? 'Location permission was denied. Allow location access in your browser, or set your location on your profile.'
            : 'Your location is unavailable right now. Please try again or set your location on your profile.'
        );
      }
    );
  };

  /** Keep the distance filter inside the backend range (1-2000 km) */
  const handleMaxKmChange = (value: string) => {
    if (value === '') {
      updateParams({ max_distance_km: '' });
      return;
    }
    const n = Math.round(Number(value));
    if (Number.isNaN(n)) return;
    updateParams({ max_distance_km: String(Math.min(2000, Math.max(1, n))) });
  };

  const hasNextPage = requests.length >= PAGE_SIZE;
  const hasPrevPage = page > 1;

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-dark mb-2">Browse Blood Requests</h1>
          <p className="text-text-light">
            {hasCoords
              ? 'Distances use your saved or chosen location.'
              : 'Set your location to sort by distance.'}
          </p>
        </div>

        {/* Filters */}
        <form
          role="search"
          aria-label="Filter blood requests"
          onSubmit={(e) => e.preventDefault()}
          className="card mb-6 space-y-4"
        >
          <Input
            id="request-search"
            label="Search"
            type="search"
            placeholder="Clinic name, city or patient info"
            maxLength={200}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />

          <fieldset>
            <legend className="block text-sm font-medium text-text-dark mb-1.5">Blood type</legend>
            <div className="flex flex-wrap gap-2">
              {BLOOD_TYPES.map((bt) => {
                const active = selectedBloodTypes.includes(bt);
                return (
                  <button
                    key={bt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleBloodType(bt)}
                    className={`min-h-[44px] px-3 rounded-full border text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                      active
                        ? 'bg-primary-blue text-text-dark border-primary-blue-dark'
                        : 'bg-white text-text-dark border-border-light hover:bg-base-off-white'
                    }`}
                  >
                    {active && <span aria-hidden="true">✓ </span>}
                    {bloodTypeLabel(bt)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <Select
              id="filter-urgency"
              label="Urgency"
              options={[
                { value: '', label: 'All' },
                { value: RequestUrgency.CRITICAL, label: 'Critical' },
                { value: RequestUrgency.URGENT, label: 'Urgent' },
                { value: RequestUrgency.ROUTINE, label: 'Routine' },
              ]}
              value={urgency}
              onChange={(e) => updateParams({ urgency: e.target.value })}
            />
            <Input
              id="filter-city"
              label="Clinic city"
              placeholder="e.g., Berlin"
              value={cityInput}
              maxLength={100}
              onChange={(e) => setCityInput(e.target.value)}
            />
            <Input
              id="filter-needed-before"
              label="Needed by (on or before)"
              type="date"
              min={todayStr()}
              value={neededBefore}
              onChange={(e) => updateParams({ needed_before: e.target.value })}
            />
            <Select
              id="filter-sort"
              label="Sort by"
              options={[
                { value: 'urgency', label: 'Most urgent' },
                { value: 'date', label: 'Soonest needed' },
                {
                  value: 'distance',
                  label: hasCoords ? 'Nearest first' : 'Nearest first (set location first)',
                  disabled: !hasCoords,
                },
              ]}
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value === 'urgency' ? '' : e.target.value })}
            />
            <div>
              <label htmlFor="filter-distance" className="block text-sm font-medium text-text-dark mb-1.5">
                Within (km)
              </label>
              <input
                id="filter-distance"
                type="number"
                min={1}
                max={2000}
                className="input w-full"
                value={maxKm}
                onChange={(e) => handleMaxKmChange(e.target.value)}
                disabled={!hasCoords}
                aria-describedby={hasCoords ? undefined : 'filter-distance-help'}
              />
              {!hasCoords && (
                <p id="filter-distance-help" className="mt-1 text-xs text-text-light">
                  Requires your location.
                </p>
              )}
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <p className="block text-sm font-medium text-text-dark mb-1.5">My location</p>
              <Button type="button" variant="secondary" className="min-h-[44px]" onClick={handleUseMyLocation} fullWidth>
                📍 {latParam && lngParam ? 'Location set ✓' : 'Use my location'}
              </Button>
              {locationMessage && (
                <p id="location-status" role="status" className="mt-2 text-sm text-amber-800">
                  {locationMessage}
                </p>
              )}
            </div>
          </div>
        </form>

        {/* Clear filters */}
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-primary-blue-dark underline text-sm font-medium mb-6 min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            ✕ Clear all filters
          </button>
        )}

        {/* Error */}
        {error && (
          <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-200 rounded-input text-red-700">
            <span aria-hidden="true">⚠️ </span>
            {error}
          </div>
        )}

        {/* Results */}
        {loading ? (
          <div className="flex items-center justify-center py-20" role="status">
            <div
              className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary-blue border-r-transparent"
              aria-hidden="true"
            ></div>
            <p className="ml-4 text-text-light">Loading requests...</p>
          </div>
        ) : requests.length === 0 ? (
          <div className="card text-center py-12">
            <span className="text-6xl mb-4 block" aria-hidden="true">🔍</span>
            <h2 className="text-xl font-semibold text-text-dark mb-2">No matching requests</h2>
            <p className="text-text-light">
              {hasPrevPage ? 'There are no more requests on this page.' : 'Try adjusting or clearing your filters.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {requests.map((request) => (
              <div key={request.id} className="relative">
                {compatibleIds.has(request.id) && (
                  <span className="absolute -top-2 right-0 z-10 px-3 py-1 rounded-full text-xs font-bold bg-green-700 text-white shadow">
                    ✓ Compatible with my dog
                  </span>
                )}
                <DonationRequestCard
                  request={request}
                  showOfferButton
                  onOffer={() => navigate(`/owner/requests/${request.id}/respond`)}
                />
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {!loading && (hasPrevPage || hasNextPage) && (
          <nav aria-label="Pagination" className="mt-8 flex items-center justify-between gap-4">
            <Button
              type="button"
              variant="secondary"
              className="min-h-[44px]"
              disabled={!hasPrevPage}
              onClick={() => updateParams({ page: page > 2 ? String(page - 1) : '' })}
            >
              ← Previous
            </Button>
            <span className="text-sm text-text-light" aria-live="polite">Page {page}</span>
            <Button
              type="button"
              variant="secondary"
              className="min-h-[44px]"
              disabled={!hasNextPage}
              onClick={() => updateParams({ page: String(page + 1) })}
            >
              Next →
            </Button>
          </nav>
        )}
      </div>
    </DashboardLayout>
  );
};

export default BrowseRequestsPage;
