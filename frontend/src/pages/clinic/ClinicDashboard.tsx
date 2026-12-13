/**
 * Tierklinik-Dashboard (T-901)
 * Zuerst Onboarding-/Freigabe-Zustände; freigegebene Kliniken sehen ihre Anfragen
 * am Desktop als Tabelle und mobil als Karten.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { Button } from '../../components/common/Button';
import { clinicService } from '../../services/clinicService';
import { donationRequestService } from '../../services/donationRequestService';
import {
  formatBloodType,
  formatDateDe,
  getRequestStatusMeta,
  getUrgencyMeta,
} from '../../utils/formatters';
import type { Clinic } from '../../types/clinic';
import type { ClinicRequest } from '../../types/donationRequest';

const Badge: React.FC<{ icon: string; className: string; children: React.ReactNode }> = ({
  icon,
  className,
  children,
}) => (
  <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium ${className}`}>
    <span aria-hidden="true">{icon}</span>
    {children}
  </span>
);

const bloodTypeLabel = (request: ClinicRequest) =>
  formatBloodType(request.blood_type_needed, { short: true, anyLabel: 'Alle' });

export const ClinicDashboard: React.FC = () => {
  const navigate = useNavigate();
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [requests, setRequests] = useState<ClinicRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const mine = await clinicService.getMyClinic();
      setClinic(mine);
      if (mine?.is_approved) {
        setRequests(await donationRequestService.getMyClinicRequests());
      } else {
        setRequests([]);
      }
    } catch (err) {
      console.error('Fehler beim Laden des Klinik-Dashboards:', err);
      setError('Ihre Übersicht konnte nicht geladen werden. Bitte versuchen Sie es erneut.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pending = clinic !== null && !clinic.is_approved;
  const approved = clinic !== null && clinic.is_approved;

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-text-dark mb-2">Tierklinik-Übersicht</h1>
            <p className="text-text-light">
              {clinic ? `${clinic.name} · verwalten Sie Ihre Blutspendeanfragen.` : 'Verwalten Sie Ihre Blutspendeanfragen.'}
            </p>
          </div>
          {!loading && !error && clinic && (
            <div className="flex flex-col sm:items-end gap-2">
              <div className="flex flex-col sm:flex-row gap-3">
                <Link
                  to="/clinic/profile"
                  className="btn-secondary min-h-[44px] inline-flex items-center justify-center text-center"
                >
                  Klinikprofil
                </Link>
                <Button
                  className="min-h-[44px]"
                  onClick={() => navigate('/clinic/requests/new')}
                  disabled={pending}
                  aria-describedby={pending ? 'create-request-help' : undefined}
                >
                  + Neue Anfrage
                </Button>
              </div>
              {pending && (
                <p id="create-request-help" className="text-sm text-text-light sm:text-right">
                  Verfügbar, sobald ein Administrator Ihre Tierklinik freigegeben hat.
                </p>
              )}
            </div>
          )}
        </div>

        {error && (
          <AlertBanner variant="error" className="mb-6">
            {error}{' '}
            <button type="button" onClick={() => void load()} className="underline font-medium min-h-[44px]">
              Erneut versuchen
            </button>
          </AlertBanner>
        )}

        {loading ? (
          <LoadingState label="Übersicht wird geladen…" />
        ) : error ? null : clinic === null ? (
          <div className="card text-center py-12">
            <span className="text-6xl mb-4 block" aria-hidden="true">🏥</span>
            <h2 className="text-xl font-semibold text-text-dark mb-2">Willkommen bei Hector</h2>
            <p className="text-text-light mb-6 max-w-md mx-auto">
              Registrieren Sie Ihre Tierklinik, um Blutspendeanfragen zu veröffentlichen.
            </p>
            <Link
              to="/clinic/profile"
              className="btn-primary min-h-[44px] inline-flex items-center justify-center"
            >
              Registrieren Sie Ihre Tierklinik
            </Link>
          </div>
        ) : (
          <>
            {pending && (
              <AlertBanner variant="warning" className="mb-8">
                <p className="font-semibold">Freigabe ausstehend</p>
                <p className="text-sm">
                  Ein Administrator prüft derzeit Ihre Tierklinik. Nach der Freigabe können Sie
                  Anfragen erstellen. Bis dahin können Sie Ihre Klinikangaben prüfen oder korrigieren.
                </p>
                <Link
                  to="/clinic/profile"
                  className="btn-secondary min-h-[44px] inline-flex items-center justify-center text-center mt-2"
                >
                  Klinikangaben prüfen
                </Link>
              </AlertBanner>
            )}

            {approved &&
              (requests.length === 0 ? (
                <div className="card text-center py-12">
                  <span className="text-6xl mb-4 block" aria-hidden="true">🩸</span>
                  <h2 className="text-xl font-semibold text-text-dark mb-2">Noch keine Anfragen</h2>
                  <p className="text-text-light mb-4">
                    Veröffentlichen Sie Ihre erste Blutspendeanfrage, um Spender:innen in der Nähe zu erreichen.
                  </p>
                  <Button className="min-h-[44px]" onClick={() => navigate('/clinic/requests/new')}>
                    Erste Anfrage erstellen
                  </Button>
                </div>
              ) : (
                <>
                  {/* Desktop-Tabelle */}
                  <div className="hidden md:block card overflow-x-auto">
                    <table className="w-full text-left min-w-[640px]">
                      <caption className="sr-only">Ihre Blutspendeanfragen</caption>
                      <thead>
                        <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-text-light">
                          <th scope="col" className="py-3 px-4">Blutgruppe</th>
                          <th scope="col" className="py-3 px-4">Dringlichkeit</th>
                          <th scope="col" className="py-3 px-4">Menge</th>
                          <th scope="col" className="py-3 px-4">Benötigt bis</th>
                          <th scope="col" className="py-3 px-4">Status</th>
                          <th scope="col" className="py-3 px-4">Antworten</th>
                          <th scope="col" className="py-3 px-4"><span className="sr-only">Aktionen</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {requests.map((request) => {
                          const urgency = getUrgencyMeta(request.urgency);
                          const status = getRequestStatusMeta(request.status);
                          return (
                            <tr
                              key={request.id}
                              className="border-b border-gray-100 last:border-0 hover:bg-base-off-white cursor-pointer"
                              onClick={() => navigate(`/clinic/requests/${request.id}`)}
                            >
                              <td className="py-3 px-4 font-medium text-text-dark">{bloodTypeLabel(request)}</td>
                              <td className="py-3 px-4">
                                <Badge icon={urgency.icon} className={urgency.className}>{urgency.label}</Badge>
                              </td>
                              <td className="py-3 px-4">{request.volume_ml} ml</td>
                              <td className="py-3 px-4">{formatDateDe(request.needed_by_date)}</td>
                              <td className="py-3 px-4">
                                <Badge icon={status.icon} className={status.className}>{status.label}</Badge>
                              </td>
                              <td className="py-3 px-4 font-semibold">{request.response_count}</td>
                              <td className="py-3 px-4">
                                <Link
                                  to={`/clinic/requests/${request.id}`}
                                  className="text-primary-blue-dark font-medium underline min-h-[44px] inline-flex items-center"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  Details →
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Karten */}
                  <ul className="md:hidden space-y-4" aria-label="Ihre Blutspendeanfragen">
                    {requests.map((request) => {
                      const urgency = getUrgencyMeta(request.urgency);
                      const status = getRequestStatusMeta(request.status);
                      return (
                        <li key={request.id} className="card">
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <p className="text-lg font-semibold text-text-dark">
                              <span aria-hidden="true">🩸 </span>
                              {bloodTypeLabel(request)}
                            </p>
                            <Badge icon={urgency.icon} className={urgency.className}>{urgency.label}</Badge>
                          </div>
                          <dl className="grid grid-cols-2 gap-2 text-sm mb-4">
                            <dt className="text-text-light">Menge</dt>
                            <dd className="text-text-dark">{request.volume_ml} ml</dd>
                            <dt className="text-text-light">Benötigt bis</dt>
                            <dd className="text-text-dark">{formatDateDe(request.needed_by_date)}</dd>
                            <dt className="text-text-light">Status</dt>
                            <dd><Badge icon={status.icon} className={status.className}>{status.label}</Badge></dd>
                            <dt className="text-text-light">Antworten</dt>
                            <dd className="font-semibold text-text-dark">{request.response_count}</dd>
                          </dl>
                          <Link
                            to={`/clinic/requests/${request.id}`}
                            className="btn-secondary min-h-[44px] inline-flex w-full items-center justify-center"
                          >
                            Details →
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ))}
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default ClinicDashboard;
