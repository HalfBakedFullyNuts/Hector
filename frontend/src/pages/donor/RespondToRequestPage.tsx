/**
 * Auf Anfrage antworten (T-907)
 * Hundeawahl mit Eignungsanzeige, Zusagen/Ablehnen, optionale Nachricht
 */

import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { Select } from '../../components/common/Select';
import { Textarea } from '../../components/common/Textarea';
import { Button } from '../../components/common/Button';
import { dogService } from '../../services/dogService';
import { donationRequestService } from '../../services/donationRequestService';
import { apiErrorMessage } from '../../utils/apiError';
import { formatBloodType, formatDateDe, getUrgencyMeta } from '../../utils/formatters';
import type { BloodDonationRequest } from '../../types/donationRequest';
import { ResponseStatus } from '../../types/donationRequest';
import type { DogProfile } from '../../types/dog';

function weeksSinceLastDonation(dog: DogProfile): number | null {
  if (!dog.last_donation_date) return null;
  const last = new Date(dog.last_donation_date);
  return Math.floor((Date.now() - last.getTime()) / (7 * 24 * 60 * 60 * 1000));
}

export const RespondToRequestPage: React.FC = () => {
  const navigate = useNavigate();
  const { requestId } = useParams<{ requestId: string }>();

  const [request, setRequest] = useState<BloodDonationRequest | null>(null);
  const [dogs, setDogs] = useState<DogProfile[]>([]);
  const [selectedDogId, setSelectedDogId] = useState('');
  const [decision, setDecision] = useState<ResponseStatus>(ResponseStatus.ACCEPTED);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const [req, myDogs] = await Promise.all([
          donationRequestService.getRequestById(requestId ?? ''),
          dogService.getMyDogs(50),
        ]);
        setRequest(req);
        const eligibleDogs = myDogs.filter((d) => d.is_active && d.is_available_for_donation);
        setDogs(eligibleDogs);
        // Nur ein geeigneter Hund: direkt auswählen, damit das Formular bereit ist
        if (eligibleDogs.length === 1) setSelectedDogId(eligibleDogs[0].id);
      } catch (err) {
        console.error('Fehler beim Laden der Antwortseite:', err);
        setApiError('Diese Anfrage konnte nicht geladen werden. Bitte versuchen Sie es erneut.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [requestId]);

  const selectedDog = dogs.find((d) => d.id === selectedDogId) ?? null;
  const weeksSince = selectedDog ? weeksSinceLastDonation(selectedDog) : null;
  const recentlyDonated =
    decision === ResponseStatus.ACCEPTED &&
    selectedDog !== null &&
    weeksSince !== null &&
    weeksSince < 8;

  const handleSubmit = async () => {
    if (!requestId || !selectedDogId) return;
    setSubmitting(true);
    setApiError(null);
    try {
      await donationRequestService.respondToRequest(requestId, {
        dog_id: selectedDogId,
        status: decision,
        response_message: message || undefined,
      });
      navigate('/owner/responses');
    } catch (err: unknown) {
      console.error(err);
      setApiError(apiErrorMessage(err, 'Ihre Antwort konnte nicht gesendet werden. Bitte versuchen Sie es erneut.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center min-h-screen">
          <LoadingState label="Anfrage wird geladen…" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8 max-w-2xl mx-auto">
        <button
          onClick={() => navigate('/owner/requests')}
          className="text-sm text-text-light hover:text-text-dark mb-4"
        >
          ← Zurück zu den Anfragen
        </button>

        <h1 className="text-3xl font-bold text-text-dark mb-6">
          Auf Anfrage antworten
        </h1>

        {apiError && (
          <AlertBanner variant="error" className="mb-6">
            {apiError}
          </AlertBanner>
        )}

        {request && (
          <div className="card mb-8">
            <h2 className="text-lg font-semibold text-text-dark mb-2">
              {request.clinic?.name ?? 'Tierklinik'} ·{' '}
              {formatBloodType(request.blood_type_needed, { anyLabel: 'Alle Blutgruppen' })}
            </h2>
            <p className="text-text-light">
              {request.volume_ml} ml · benötigt bis{' '}
              {formatDateDe(request.needed_by_date)} · Dringlichkeit{' '}
              {getUrgencyMeta(request.urgency).label}
            </p>
            {request.patient_info && (
              <p className="text-sm text-text-dark mt-3">{request.patient_info}</p>
            )}
          </div>
        )}

        {dogs.length === 0 ? (
          <div className="card text-center py-10">
            <span className="text-5xl block mb-3">🐕</span>
            <h3 className="text-lg font-semibold text-text-dark mb-2">
              Keine verfügbaren Hunde
            </h3>
            <p className="text-text-light mb-4">
              Sie benötigen ein aktives, verfügbares Hundeprofil, um zu antworten.
            </p>
            <Button onClick={() => navigate('/owner/dogs/new')}>Hund anlegen</Button>
          </div>
        ) : (
          <div className="card space-y-4">
            <Select
              label="Hund auswählen"
              placeholder="Hund auswählen…"
              options={dogs.map((dog) => ({
                value: dog.id,
                label: `${dog.name}${dog.blood_type ? ` (${formatBloodType(dog.blood_type, { short: true })})` : ''}`,
              }))}
              value={selectedDogId}
              onChange={(e) => setSelectedDogId(e.target.value)}
            />

            {selectedDog && (
              <AlertBanner variant={recentlyDonated ? 'error' : 'success'}>
                {recentlyDonated
                  ? `${selectedDog.name} hat vor weniger als 8 Wochen gespendet — Tierkliniken erwarten mindestens 8 Wochen Abstand zwischen zwei Spenden.`
                  : `${selectedDog.name} ist voraussichtlich spendetauglich.`}
              </AlertBanner>
            )}

            <div>
              <p className="block text-sm font-medium text-text-dark mb-2">Ihre Antwort</p>
              <div className="flex flex-col sm:flex-row gap-4">
                {([ResponseStatus.ACCEPTED, ResponseStatus.DECLINED] as const).map(
                  (status) => (
                    <label
                      key={status}
                      className={`flex-1 cursor-pointer rounded-input border p-4 transition-colors ${
                        decision === status
                          ? status === ResponseStatus.ACCEPTED
                            ? 'border-primary-blue bg-blue-50'
                            : 'border-gray-400 bg-gray-100'
                          : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="decision"
                        value={status}
                        checked={decision === status}
                        onChange={() => setDecision(status)}
                        className="mr-2"
                      />
                      {status === ResponseStatus.ACCEPTED ? 'Ich kann helfen ✓' : 'Dieses Mal leider nicht'}
                    </label>
                  )
                )}
              </div>
            </div>

            <Textarea
              label="Nachricht an die Tierklinik (optional)"
              placeholder="Fragen zur Verfügbarkeit, Terminwünsche…"
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />

            <Button
              onClick={() => void handleSubmit()}
              disabled={submitting || !selectedDogId || recentlyDonated}
              fullWidth
            >
              {submitting ? 'Wird gesendet…' : 'Antwort senden'}
            </Button>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default RespondToRequestPage;
