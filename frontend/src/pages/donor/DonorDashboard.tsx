/**
 * Hundehalter:innen-Dashboard
 * Übersicht für Hundehalter:innen: Hunde verwalten und Blutspendeanfragen sehen
 */

import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { DogProfileCard } from '../../components/common/DogProfileCard';
import { DonationRequestCard } from '../../components/common/DonationRequestCard';
import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { Button } from '../../components/common/Button';
import { useAuth } from '../../hooks/useAuth';
import { dogService } from '../../services/dogService';
import { donationRequestService } from '../../services/donationRequestService';
import { apiErrorMessage } from '../../utils/apiError';
import { formatDateDe, getResponseStatusMeta } from '../../utils/formatters';
import type { DogProfile } from '../../types/dog';
import { type BloodDonationRequest, type DonationResponse, RequestStatus } from '../../types/donationRequest';

const CITY_BANNER_DISMISSED_KEY = 'hector.cityBannerDismissed';

export const DonorDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [cityBannerDismissed, setCityBannerDismissed] = useState(
    () => localStorage.getItem(CITY_BANNER_DISMISSED_KEY) === '1'
  );
  const [dogs, setDogs] = useState<DogProfile[]>([]);
  const [requests, setRequests] = useState<BloodDonationRequest[]>([]);
  const [responses, setResponses] = useState<DonationResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Daten beim Laden der Seite abrufen
  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    try {
      setLoading(true);
      setError(null);

      // Alle Daten parallel laden
      const [dogsData, requestsData, responsesData] = await Promise.all([
        dogService.getMyDogs(),
        donationRequestService.getRequests({ status: 'OPEN' as RequestStatus }),
        donationRequestService.getMyResponses(),
      ]);

      setDogs(dogsData);
      setRequests(requestsData.slice(0, 6)); // Nur die ersten 6 anzeigen
      setResponses(responsesData.slice(0, 5)); // Nur die ersten 5 anzeigen
    } catch (err) {
      console.error('Fehler beim Laden der Übersichtsdaten:', err);
      setError(apiErrorMessage(err, 'Die Übersicht konnte nicht geladen werden. Bitte versuchen Sie es erneut.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8">
        {/* Kopfzeile */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-dark mb-2">
            Willkommen zurück!
          </h1>
          <p className="text-text-light">
            Hier sehen Sie eine Zusammenfassung Ihrer Spendeaktivität und aktueller Anfragen.
          </p>
        </div>

        {/* Stadt-Hinweis: wird für lokale Benachrichtigungs-E-Mails benötigt */}
        {user && !user.city && !cityBannerDismissed && (
          <section role="region" aria-label="Stadt festlegen" className="mb-6">
            <AlertBanner variant="info">
              <p>
                Hinterlegen Sie Ihre Stadt, damit wir Ihnen per E-Mail über Blutspendeanfragen in
                Ihrer Nähe schreiben können.{' '}
                <Link to="/owner/profile" className="font-semibold underline">
                  Stadt festlegen
                </Link>
              </p>
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem(CITY_BANNER_DISMISSED_KEY, '1');
                  setCityBannerDismissed(true);
                }}
                className="mt-2 min-h-[44px] px-3 rounded-button text-sm font-medium underline hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Ausblenden
              </button>
            </AlertBanner>
          </section>
        )}

        {/* Fehlermeldung */}
        {error && (
          <AlertBanner variant="error" className="mb-6">
            {error}
          </AlertBanner>
        )}

        {/* Ladezustand */}
        {loading ? (
          <LoadingState label="Übersicht wird geladen…" />
        ) : (
          <>
            {/* Kennzahlen */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
              <div className="card">
                <h3 className="text-sm font-medium text-text-light mb-2">
                  Meine Hunde
                </h3>
                <p className="text-3xl font-bold text-text-dark">{dogs.length}</p>
                <p className="text-xs text-text-light mt-1">
                  {dogs.filter((d) => d.is_active && d.is_available_for_donation).length} verfügbar
                </p>
              </div>

              <div className="card">
                <h3 className="text-sm font-medium text-text-light mb-2">
                  Aktive Anfragen
                </h3>
                <p className="text-3xl font-bold text-text-dark">
                  {requests.length}
                </p>
                <p className="text-xs text-text-light mt-1">In Ihrer Nähe</p>
              </div>

              <div className="card">
                <h3 className="text-sm font-medium text-text-light mb-2">
                  Meine Antworten
                </h3>
                <p className="text-3xl font-bold text-text-dark">
                  {responses.length}
                </p>
                <p className="text-xs text-text-light mt-1">Bisher eingereicht</p>
              </div>
            </div>

            {/* Meine Hunde */}
            <section className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-title">Meine Hunde</h2>
                <Button onClick={() => navigate('/owner/dogs/new')}>
                  + Neuen Hund hinzufügen
                </Button>
              </div>

              {dogs.length === 0 ? (
                <div className="card text-center py-12">
                  <span className="text-6xl mb-4 block">🐕</span>
                  <h3 className="text-xl font-semibold text-text-dark mb-2">
                    Noch keine Hunde
                  </h3>
                  <p className="text-text-light mb-4">
                    Legen Sie das erste Hundeprofil an, um mit Blutspenden zu beginnen
                  </p>
                  <Button onClick={() => navigate('/owner/dogs/new')}>
                    Ersten Hund anlegen
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {dogs.map((dog) => (
                    <DogProfileCard
                      key={dog.id}
                      dog={dog}
                      onClick={() => navigate(`/owner/dogs/${dog.id}`)}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Aktive Blutspendeanfragen */}
            <section className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h2 className="section-title">Aktive Anfragen</h2>
                <Button
                  variant="secondary"
                  onClick={() => navigate('/owner/requests')}
                >
                  Alle durchsuchen
                </Button>
              </div>

              {requests.length === 0 ? (
                <div className="card text-center py-12">
                  <span className="text-6xl mb-4 block">🩸</span>
                  <h3 className="text-xl font-semibold text-text-dark mb-2">
                    Keine aktiven Anfragen
                  </h3>
                  <p className="text-text-light">
                    Schauen Sie später wieder vorbei – neue Spendenmöglichkeiten folgen
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {requests.map((request) => (
                    <DonationRequestCard
                      key={request.id}
                      request={request}
                      onClick={() => navigate(`/owner/requests/${request.id}/respond`)}
                      showOfferButton
                      onOffer={() => navigate(`/owner/requests/${request.id}/respond`)}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Meine Antworten */}
            {responses.length > 0 && (
              <section>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="section-title">Meine Antworten</h2>
                  <Button
                    variant="secondary"
                    onClick={() => navigate('/owner/responses')}
                  >
                    Alle anzeigen
                  </Button>
                </div>

                <div className="card">
                  <div className="divide-y divide-gray-200">
                    {responses.map((response) => {
                      const status = getResponseStatusMeta(response.status);
                      return (
                        <div key={response.id} className="py-4 first:pt-0 last:pb-0">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <h4 className="font-medium text-text-dark mb-1">
                                {(response.dog?.name as string) || 'Hund'}
                              </h4>
                              <p className="text-sm text-text-light">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${status.className}`}
                                >
                                  <span aria-hidden="true">{status.icon}</span>
                                  {status.label}
                                </span>
                              </p>
                              <p className="text-xs text-text-light mt-1">
                                {formatDateDe(response.created_at)}
                              </p>
                            </div>
                            <Button
                              variant="secondary"
                              className="min-h-[44px]"
                              onClick={() => navigate('/owner/responses')}
                            >
                              Ansehen
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default DonorDashboard;
