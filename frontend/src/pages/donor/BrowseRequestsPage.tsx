/**
 * Blutspendeanfragen durchsuchen (T-906, T-1006, T-1004)
 * Suche, Blutgruppe, benötigt-bis, Dringlichkeit, Stadt, Entfernung und Sortierung.
 * Jeder Filter lebt in der URL; die Ergebnisse sind seitenweise aufgeteilt.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DonationRequestCard } from '../../components/common/DonationRequestCard';
import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { PaginationBar } from '../../components/common/PaginationBar';
import { Input } from '../../components/common/Input';
import { Select } from '../../components/common/Select';
import { Button } from '../../components/common/Button';
import { useAuth } from '../../hooks/useAuth';
import { dogService } from '../../services/dogService';
import { donationRequestService } from '../../services/donationRequestService';
import { formatBloodType, getUrgencyMeta } from '../../utils/formatters';
import type { CompatibleRequest, DonationRequestWithDistance } from '../../types/donationRequest';
import type { DogProfile } from '../../types/dog';
import { BloodType } from '../../types/dog';
import { RequestStatus, RequestUrgency } from '../../types/donationRequest';

const PAGE_SIZE = 12;
const SEARCH_DEBOUNCE_MS = 300;

type Sort = 'urgency' | 'date' | 'distance';

const BLOOD_TYPES = Object.values(BloodType).filter((bt) => bt !== BloodType.UNKNOWN);

/** Kurze deutsche Bezeichnung einer Blutgruppe für die Umschalter */
const bloodTypeShortLabel = (bt: string): string =>
  formatBloodType(bt, { short: true })
    .replace(/POSITIVE$/, 'positiv')
    .replace(/NEGATIVE$/, 'negativ');

/** yyyy-mm-dd (lokal) zum letzten Zeitpunkt des Tages als ISO-Zeichenkette */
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

  // Filter, in URL-Parametern gespeichert (T-1006)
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

  // Koordinaten: auf dieser Seite gewählt, sonst im Profil gespeichert
  const lat = latParam ? Number(latParam) : (user?.latitude ?? undefined);
  const lng = lngParam ? Number(lngParam) : (user?.longitude ?? undefined);
  const hasCoords = typeof lat === 'number' && typeof lng === 'number';
  const sort: Sort =
    sortParam === 'date' ? 'date' : sortParam === 'distance' && hasCoords ? 'distance' : 'urgency';

  const [searchInput, setSearchInput] = useState(q);
  const [cityInput, setCityInput] = useState(city);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);

  /** URL-Parameter aktualisieren; jede Filteränderung führt zurück zu Seite 1, außer `page` ist angegeben */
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

  // Textsuche verzögern, bevor sie die URL (und die API) erreicht
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === q) return;
    const timer = setTimeout(() => updateParams({ q: trimmed }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput, q, updateParams]);

  // Stadtfilter auf dieselbe Weise verzögern
  useEffect(() => {
    const trimmed = cityInput.trim();
    if (trimmed === city) return;
    const timer = setTimeout(() => updateParams({ city: trimmed }), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [cityInput, city, updateParams]);

  const fetchCompatibleIds = useCallback(async (myDogs: DogProfile[]) => {
    // Anfragen markieren, die zu einem meiner verfügbaren Hunde passen (begrenzt)
    const ids = new Set<string>();
    for (const dog of myDogs.slice(0, 5)) {
      if (!dog.is_available_for_donation || !dog.is_active) continue;
      try {
        const compatible: CompatibleRequest[] =
          await donationRequestService.getCompatibleRequests(dog.id);
        compatible.forEach((req) => ids.add(req.id));
      } catch {
        // Eignungsfehler (z. B. kürzlich gespendet) überspringen diesen Hund einfach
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
      console.error('Fehler beim Laden der Anfragen:', err);
      if (seq === requestSeq.current) setError('Die Blutspendeanfragen konnten nicht geladen werden. Bitte versuchen Sie es erneut.');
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
      setLocationMessage('Ihr Browser unterstützt die Standortermittlung nicht. Hinterlegen Sie Ihren Standort stattdessen in Ihrem Profil.');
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
            ? 'Der Zugriff auf Ihren Standort wurde abgelehnt. Bitte erlauben Sie den Standortzugriff in Ihrem Browser oder hinterlegen Sie Ihren Standort in Ihrem Profil.'
            : 'Ihr Standort ist derzeit nicht verfügbar. Bitte versuchen Sie es erneut oder hinterlegen Sie Ihren Standort in Ihrem Profil.'
        );
      }
    );
  };

  /** Entfernungsfilter im Backend-Bereich halten (1–2000 km) */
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
          <h1 className="text-3xl font-bold text-text-dark mb-2">Blutspendeanfragen durchsuchen</h1>
          <p className="text-text-light">
            {hasCoords
              ? 'Die Entfernungen basieren auf Ihrem gespeicherten oder gewählten Standort.'
              : 'Hinterlegen Sie Ihren Standort, um nach Entfernung zu sortieren.'}
          </p>
        </div>

        {/* Filter */}
        <form
          role="search"
          aria-label="Anfragen filtern"
          onSubmit={(e) => e.preventDefault()}
          className="card mb-6 space-y-4"
        >
          <Input
            id="request-search"
            label="Suche"
            type="search"
            placeholder="Klinikname, Stadt oder Patienteninfo"
            maxLength={200}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />

          <fieldset>
            <legend className="block text-sm font-medium text-text-dark mb-1.5">Blutgruppe</legend>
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
                    {bloodTypeShortLabel(bt)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <Select
              id="filter-urgency"
              label="Dringlichkeit"
              options={[
                { value: '', label: 'Alle' },
                { value: RequestUrgency.CRITICAL, label: getUrgencyMeta(RequestUrgency.CRITICAL).label },
                { value: RequestUrgency.URGENT, label: getUrgencyMeta(RequestUrgency.URGENT).label },
                { value: RequestUrgency.ROUTINE, label: getUrgencyMeta(RequestUrgency.ROUTINE).label },
              ]}
              value={urgency}
              onChange={(e) => updateParams({ urgency: e.target.value })}
            />
            <Input
              id="filter-city"
              label="Stadt der Klinik"
              placeholder="z. B. Berlin"
              value={cityInput}
              maxLength={100}
              onChange={(e) => setCityInput(e.target.value)}
            />
            <Input
              id="filter-needed-before"
              label="Benötigt bis"
              type="date"
              min={todayStr()}
              value={neededBefore}
              onChange={(e) => updateParams({ needed_before: e.target.value })}
            />
            <Select
              id="filter-sort"
              label="Sortierung"
              options={[
                { value: 'urgency', label: 'Dringendste zuerst' },
                { value: 'date', label: 'Frühestes Datum' },
                {
                  value: 'distance',
                  label: hasCoords ? 'Nächste zuerst' : 'Nächste zuerst (zuerst Standort festlegen)',
                  disabled: !hasCoords,
                },
              ]}
              value={sort}
              onChange={(e) => updateParams({ sort: e.target.value === 'urgency' ? '' : e.target.value })}
            />
            <div>
              <label htmlFor="filter-distance" className="block text-sm font-medium text-text-dark mb-1.5">
                Umkreis (km)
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
                  Erfordert Ihren Standort.
                </p>
              )}
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <p className="block text-sm font-medium text-text-dark mb-1.5">Mein Standort</p>
              <Button type="button" variant="secondary" className="min-h-[44px]" onClick={handleUseMyLocation} fullWidth>
                📍 {latParam && lngParam ? 'Standort festgelegt ✓' : 'Standort verwenden'}
              </Button>
              {locationMessage && (
                <p id="location-status" role="status" className="mt-2 text-sm text-amber-800">
                  {locationMessage}
                </p>
              )}
            </div>
          </div>
        </form>

        {/* Filter zurücksetzen */}
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-primary-blue-dark underline text-sm font-medium mb-6 min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            ✕ Alle Filter zurücksetzen
          </button>
        )}

        {/* Fehler */}
        {error && (
          <AlertBanner variant="error" className="mb-6">
            {error}
          </AlertBanner>
        )}

        {/* Ergebnisse */}
        {loading ? (
          <LoadingState label="Anfragen werden geladen…" />
        ) : requests.length === 0 ? (
          <div className="card text-center py-12">
            <span className="text-6xl mb-4 block" aria-hidden="true">🔍</span>
            <h2 className="text-xl font-semibold text-text-dark mb-2">Keine passenden Anfragen</h2>
            <p className="text-text-light">
              {hasPrevPage ? 'Auf dieser Seite gibt es keine weiteren Anfragen.' : 'Passen Sie Ihre Filter an oder setzen Sie sie zurück.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {requests.map((request) => (
              <div key={request.id} className="relative">
                {compatibleIds.has(request.id) && (
                  <span className="absolute -top-2 right-0 z-10 px-3 py-1 rounded-full text-xs font-bold bg-green-700 text-white shadow">
                    ✓ Passend für Ihren Hund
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

        {/* Seitennavigation */}
        {!loading && (hasPrevPage || hasNextPage) && (
          <PaginationBar
            page={page}
            hasPrevious={hasPrevPage}
            hasNext={hasNextPage}
            onPrevious={() => updateParams({ page: page > 2 ? String(page - 1) : '' })}
            onNext={() => updateParams({ page: String(page + 1) })}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default BrowseRequestsPage;
