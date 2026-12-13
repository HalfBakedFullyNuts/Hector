/**
 * Admin-Klinik-Freigaben (T-909)
 * Warteschlange mit Freigeben/Ablehnen; verifizierbare Klinikdaten in jeder Zeile
 */

import React, { useCallback, useEffect, useState } from 'react';

import { DashboardLayout } from '../../components/layout/DashboardLayout';

import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { Modal } from '../../components/common/Modal';
import { Button } from '../../components/common/Button';

import { adminService } from '../../services/adminService';

import { apiErrorMessage } from '../../utils/apiError';
import { formatDateDe } from '../../utils/formatters';

import type { Clinic } from '../../types/clinic';

/* ---------- Inline-SVG-Icons (aria-hidden, immer mit Text-Label kombiniert) ---------- */

type IconProps = { className?: string };

const CheckIcon: React.FC<IconProps> = ({ className }) => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
    <path
      d="M3 8.5 6.5 12 13 4.5"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const ClockIcon: React.FC<IconProps> = ({ className }) => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
    <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.6" />
    <path
      d="M8 4.5V8l2.4 1.6"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const PinIcon: React.FC<IconProps> = ({ className }) => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
    <path
      d="M8 14.5s-4.5-4-4.5-7.3a4.5 4.5 0 0 1 9 0c0 3.3-4.5 7.3-4.5 7.3Z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <circle cx="8" cy="7" r="1.6" fill="currentColor" />
  </svg>
);

const PinOffIcon: React.FC<IconProps> = ({ className }) => (
  <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
    <path
      d="M8 14.5s-4.5-4-4.5-7.3a4.5 4.5 0 0 1 9 0c0 3.3-4.5 7.3-4.5 7.3Z"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path d="M3 13 13 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/* ---------- Status-Badges: Farbe immer mit Icon + Text kombiniert ---------- */

const ApprovedBadge: React.FC = () => (
  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 w-fit shrink-0">
    <CheckIcon className="w-3.5 h-3.5" />
    Freigegeben
  </span>
);

const PendingBadge: React.FC = () => (
  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-orange-100 text-orange-800 w-fit shrink-0">
    <ClockIcon className="w-3.5 h-3.5" />
    Ausstehend
  </span>
);

const GpsBadge: React.FC<{ clinic: Clinic }> = ({ clinic }) => {
  const hasGps = clinic.latitude != null && clinic.longitude != null;
  return hasGps ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
      <PinIcon className="w-3.5 h-3.5" />
      GPS hinterlegt
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
      <PinOffIcon className="w-3.5 h-3.5" />
      Kein GPS
    </span>
  );
};

interface ClinicRowProps {
  clinic: Clinic;
  isPending: boolean;
  busyId: string | null;
  onApprove: (clinic: Clinic) => void;
  onReject: (clinic: Clinic) => void;
}

const ClinicRow: React.FC<ClinicRowProps> = ({
  clinic,
  isPending,
  busyId,
  onApprove,
  onReject,
}) => (
  <div className="py-4 first:pt-0 last:pb-0 border-b border-gray-100 last:border-0 flex flex-col md:flex-row md:items-center justify-between gap-3">
    <div className="min-w-0">
      <div className="flex items-center gap-2 flex-wrap">
        <h4 className="font-medium text-text-dark">{clinic.name}</h4>
        {isPending ? <PendingBadge /> : <ApprovedBadge />}
      </div>
      <p className="text-sm text-text-light truncate">
        {clinic.address}, {clinic.city} {clinic.postal_code} · {clinic.phone} ·{' '}
        {clinic.email} · {formatDateDe(clinic.created_at)}
      </p>
      <div className="mt-1.5">
        <GpsBadge clinic={clinic} />
      </div>
    </div>
    {isPending && (
      <div className="flex gap-2 shrink-0">
        <Button onClick={() => onApprove(clinic)} disabled={busyId === clinic.id}>
          {busyId === clinic.id ? '…' : 'Freigeben'}
        </Button>
        <Button variant="secondary" onClick={() => onReject(clinic)}>
          Ablehnen
        </Button>
      </div>
    )}
  </div>
);

export const AdminClinicsPage: React.FC = () => {
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Clinic | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [rejectError, setRejectError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      // Die Admin-Liste zeigt alle Kliniken; der öffentliche Endpunkt blendet inaktive aus.
      setClinics(await adminService.listAllClinics());
    } catch (err) {
      console.error(err);
      setError(apiErrorMessage(err, 'Die Kliniken konnten nicht geladen werden.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const closeRejectModal = useCallback(() => {
    setRejectTarget(null);
    setRejectionReason('');
    setReasonError(null);
    setRejectError(null);
  }, []);

  const handleApprove = async (clinic: Clinic) => {
    setBusyId(clinic.id);
    try {
      await adminService.approveClinic(clinic.id);
      await load();
    } catch (err) {
      console.error(err);
      setError(apiErrorMessage(err, 'Die Klinik konnte nicht freigegeben werden.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    const reason = rejectionReason.trim();
    if (!reason) {
      setReasonError('Bitte geben Sie einen Ablehnungsgrund an.');
      return;
    }
    setReasonError(null);
    setRejectError(null);
    setBusyId(rejectTarget.id);
    try {
      await adminService.rejectClinic(rejectTarget.id, reason);
      closeRejectModal();
      await load();
    } catch (err) {
      console.error(err);
      setRejectError(
        apiErrorMessage(err, 'Die Klinik konnte nicht abgelehnt werden. Bitte versuchen Sie es erneut.')
      );
    } finally {
      setBusyId(null);
    }
  };

  const pending = clinics.filter((c) => !c.is_approved);
  const approved = clinics.filter((c) => c.is_approved);

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8 max-w-5xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-dark mb-2">Klinik-Freigaben</h1>
          <p className="text-text-light">Nur freigegebene Kliniken können Anfragen stellen.</p>
        </div>

        {error && (
          <AlertBanner variant="error" className="mb-6">
            {error}
          </AlertBanner>
        )}

        {loading ? (
          <LoadingState label="Kliniken werden geladen…" />
        ) : (
          <>
            <section className="mb-8" aria-labelledby="pending-clinics-heading">
              <h2 id="pending-clinics-heading" className="section-title mb-4">
                Ausstehend ({pending.length})
              </h2>
              <div className="card px-6 py-4">
                {pending.length === 0 ? (
                  <p className="text-text-light">Keine ausstehenden Anträge.</p>
                ) : (
                  pending.map((clinic) => (
                    <ClinicRow
                      key={clinic.id}
                      clinic={clinic}
                      isPending
                      busyId={busyId}
                      onApprove={(c) => void handleApprove(c)}
                      onReject={setRejectTarget}
                    />
                  ))
                )}
              </div>
            </section>

            <section aria-labelledby="approved-clinics-heading">
              <h2 id="approved-clinics-heading" className="section-title mb-4">
                Freigegeben ({approved.length})
              </h2>
              <div className="card px-6 py-4">
                {approved.length === 0 ? (
                  <p className="text-text-light">Noch keine freigegebenen Kliniken.</p>
                ) : (
                  approved.map((clinic) => (
                    <ClinicRow
                      key={clinic.id}
                      clinic={clinic}
                      isPending={false}
                      busyId={busyId}
                      onApprove={(c) => void handleApprove(c)}
                      onReject={setRejectTarget}
                    />
                  ))
                )}
              </div>
            </section>
          </>
        )}

        {/* Ablehnungs-Dialog (geteilter, barrierefreier Modal) */}
        <Modal
          open={rejectTarget !== null}
          onClose={closeRejectModal}
          titleId="reject-modal-title"
          title={rejectTarget ? `„${rejectTarget.name}“ ablehnen?` : ''}
        >
          <p className="text-sm text-text-light mb-4">
            Die Tierklinik wird auf der Plattform ausgeblendet. Ein Grund ist erforderlich.
          </p>
          <div className="mb-4">
            <label
              htmlFor="rejection-reason"
              className="block text-sm font-medium text-text-dark mb-1.5"
            >
              Ablehnungsgrund
            </label>
            <textarea
              id="rejection-reason"
              className={`input w-full ${reasonError ? 'border-red-500 focus:ring-red-500' : ''}`}
              rows={3}
              placeholder="z. B. Zulassung konnte nicht nachgewiesen werden"
              value={rejectionReason}
              autoFocus
              aria-invalid={reasonError ? true : undefined}
              aria-describedby={reasonError ? 'rejection-reason-error' : undefined}
              onChange={(e) => {
                setRejectionReason(e.target.value);
                if (reasonError && e.target.value.trim()) setReasonError(null);
              }}
            />
            {reasonError && (
              <p id="rejection-reason-error" className="mt-1.5 text-sm text-red-700" role="alert">
                {reasonError}
              </p>
            )}
          </div>
          {rejectError && (
            <AlertBanner variant="error" className="mb-4">
              {rejectError}
            </AlertBanner>
          )}
          <div className="flex gap-3 justify-end">
            <Button variant="secondary" onClick={closeRejectModal}>
              Abbrechen
            </Button>
            <Button onClick={() => void handleReject()} disabled={busyId !== null}>
              Ablehnung bestätigen
            </Button>
          </div>
        </Modal>
      </div>
    </DashboardLayout>
  );
};

export default AdminClinicsPage;
