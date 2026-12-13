/**
 * Anfrage-Detail für Tierkliniken (T-903)
 * Zeigt Anfragedetails und Antworten; Aktionen „abgeschlossen markieren“/„stornieren“
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { Button } from '../../components/common/Button';
import {
  donationRequestService,
} from '../../services/donationRequestService';
import {
  formatBloodType,
  formatDateDe,
  getRequestStatusMeta,
  getResponseStatusMeta,
} from '../../utils/formatters';
import type { BloodDonationRequest, DonationResponse } from '../../types/donationRequest';
import { RequestStatus, ResponseStatus } from '../../types/donationRequest';

export const ClinicRequestDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const { requestId } = useParams<{ requestId: string }>();

  const [request, setRequest] = useState<BloodDonationRequest | null>(null);
  const [responses, setResponses] = useState<DonationResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const load = useCallback(async () => {
    if (!requestId) return;
    try {
      setLoading(true);
      setError(null);
      const [req, resp] = await Promise.all([
        donationRequestService.getRequestById(requestId),
        donationRequestService
          .getRequestResponses(requestId)
          .catch(() => [] as DonationResponse[]),
      ]);
      setRequest(req as BloodDonationRequest);
      setResponses(resp);
    } catch (err) {
      console.error('Fehler beim Laden der Anfrage:', err);
      setError('Die Anfrage konnte nicht geladen werden. Bitte versuchen Sie es erneut.');
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleComplete = async (responseId: string) => {
    setActionError(null);
    try {
      await donationRequestService.completeResponse(responseId);
      await load();
    } catch (err) {
      console.error(err);
      setActionError('Diese Antwort konnte nicht als abgeschlossen markiert werden.');
    }
  };

  const handleCancel = async () => {
    if (!requestId) return;
    setActionError(null);
    try {
      await donationRequestService.cancelRequest(requestId);
      await load();
    } catch (err) {
      console.error(err);
      setActionError('Die Anfrage konnte nicht storniert werden.');
    } finally {
      setShowCancelConfirm(false);
    }
  };

  const ownerEmail = (response: DonationResponse): string =>
    response.owner_email ?? 'unbekannt';

  const dogName = (response: DonationResponse): string =>
    ((response.dog?.name as string | undefined) ?? 'Hund');

  const accepted = responses.filter(
    (r) => r.status === ResponseStatus.ACCEPTED || r.status === ResponseStatus.COMPLETED
  );
  const declined = responses.filter((r) => r.status === ResponseStatus.DECLINED);

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center min-h-screen">
          <LoadingState label="Anfrage wird geladen…" />
        </div>
      </DashboardLayout>
    );
  }

  if (error || !request) {
    return (
      <DashboardLayout>
        <div className="p-8">
          <AlertBanner variant="error">
            {error ?? 'Die Anfrage wurde nicht gefunden.'}
          </AlertBanner>
        </div>
      </DashboardLayout>
    );
  }

  const canCancel =
    request.status === RequestStatus.OPEN || request.status === RequestStatus.EXPIRED;

  const completedMeta = getResponseStatusMeta(ResponseStatus.COMPLETED);

  const ResponseCard: React.FC<{ response: DonationResponse }> = ({ response }) => (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4 first:pt-0 last:pb-0 border-b border-gray-100 last:border-0">
      <div className="min-w-0">
        <h4 className="font-medium text-text-dark">
          🐕 {dogName(response)}{' '}
          <span className="text-xs text-text-light font-normal">
            ({(response.dog?.breed as string) || 'Mischling'})
          </span>
        </h4>
        <p className="text-sm text-text-light truncate">
          Halter:in: {ownerEmail(response)}
        </p>
        {response.response_message && (
          <p className="text-sm text-text-dark mt-1 italic">
            „{response.response_message}“
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={`mailto:${ownerEmail(response)}?subject=${encodeURIComponent('Blutspende für Ihre Zusage')}`}
          className="text-primary-blue-text hover:text-primary-blue-dark text-sm font-medium"
        >
          ✉️ Kontakt
        </a>
        {response.status === ResponseStatus.ACCEPTED && (
          <Button onClick={() => void handleComplete(response.id)}>Als abgeschlossen markieren</Button>
        )}
        {response.status === ResponseStatus.COMPLETED && (
          <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium ${completedMeta.className}`}>
            <span aria-hidden="true">{completedMeta.icon}</span>
            {completedMeta.label}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8 max-w-4xl mx-auto">
        {/* Kopfzeile */}
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 mb-6">
          <div>
            <button
              onClick={() => navigate('/clinic')}
              className="text-sm text-text-light hover:text-text-dark mb-2"
            >
              ← Zurück zur Übersicht
            </button>
            <h1 className="text-2xl font-bold text-text-dark mb-1">
              Anfrage: {formatBloodType(request.blood_type_needed)}
            </h1>
            <p className="text-text-light">
              {request.volume_ml} ml · benötigt bis{' '}
              {formatDateDe(request.needed_by_date)} ·{' '}
              <span className="font-semibold">{getRequestStatusMeta(request.status).label}</span>
            </p>
          </div>

          {canCancel && !showCancelConfirm && (
            <Button variant="secondary" onClick={() => setShowCancelConfirm(true)}>
              Anfrage stornieren
            </Button>
          )}
          {showCancelConfirm && (
            <div className="card p-4 bg-red-50 border border-red-200">
              <p className="text-sm text-red-700 mb-3">Diese Anfrage stornieren? Spender:innen sehen sie dann nicht mehr.</p>
              <div className="flex gap-2">
                <Button onClick={() => void handleCancel()}>Ja, stornieren</Button>
                <Button variant="secondary" onClick={() => setShowCancelConfirm(false)}>
                  Behalten
                </Button>
              </div>
            </div>
          )}
        </div>

        {actionError && (
          <AlertBanner variant="error" className="mb-6">
            {actionError}
          </AlertBanner>
        )}

        {request.patient_info && (
          <div className="card mb-6">
            <h2 className="font-semibold text-text-dark mb-2">Patienteninformationen</h2>
            <p className="text-sm text-text-dark">{request.patient_info}</p>
          </div>
        )}

        {/* Zugesagt / Abgeschlossen */}
        <section className="mb-8">
          <h2 className="section-title mb-4">
            Zugesagte Spender ({accepted.length})
          </h2>
          <div className="card px-6 py-4">
            {accepted.length === 0 ? (
              <p className="text-text-light">Noch keine zugesagten Antworten.</p>
            ) : (
              accepted.map((r) => <ResponseCard key={r.id} response={r} />)
            )}
          </div>
        </section>

        {/* Abgelehnt */}
        {declined.length > 0 && (
          <section>
            <h2 className="section-title mb-4">Abgelehnte Antworten ({declined.length})</h2>
            <div className="card px-6 py-4 opacity-75">
              {declined.map((r) => (
                <ResponseCard key={r.id} response={r} />
              ))}
            </div>
          </section>
        )}
      </div>
    </DashboardLayout>
  );
};

export default ClinicRequestDetailPage;
