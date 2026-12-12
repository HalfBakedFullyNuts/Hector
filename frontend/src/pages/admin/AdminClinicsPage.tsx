/**
 * Admin Clinic Approval (T-909)
 * Pending queue with approve/reject actions; verifiable clinic details on each row
 */

import React, { useCallback, useEffect, useState } from 'react';

import { DashboardLayout } from '../../components/layout/DashboardLayout';

import { Button } from '../../components/common/Button';

import { adminService } from '../../services/adminService';

import type { Clinic } from '../../types/clinic';

/* ---------- Inline SVG icons (aria-hidden, paired with text labels) ---------- */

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

/* ---------- Status badges: color always paired with icon + text ---------- */

const ApprovedBadge: React.FC = () => (
  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 w-fit shrink-0">
    <CheckIcon className="w-3.5 h-3.5" />
    Approved
  </span>
);

const PendingBadge: React.FC = () => (
  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-orange-100 text-orange-800 w-fit shrink-0">
    <ClockIcon className="w-3.5 h-3.5" />
    Pending
  </span>
);

const GpsBadge: React.FC<{ clinic: Clinic }> = ({ clinic }) => {
  const hasGps = clinic.latitude != null && clinic.longitude != null;
  return hasGps ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
      <PinIcon className="w-3.5 h-3.5" />
      GPS set
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
      <PinOffIcon className="w-3.5 h-3.5" />
      No GPS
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
        {clinic.email} · {new Date(clinic.created_at).toLocaleDateString()}
      </p>
      <div className="mt-1.5">
        <GpsBadge clinic={clinic} />
      </div>
    </div>
    {isPending && (
      <div className="flex gap-2 shrink-0">
        <Button onClick={() => onApprove(clinic)} disabled={busyId === clinic.id}>
          {busyId === clinic.id ? '…' : 'Approve'}
        </Button>
        <Button variant="secondary" onClick={() => onReject(clinic)}>
          Reject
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
      // Admin listing shows all clinics; public endpoint hides inactive ones.
      setClinics(await adminService.listAllClinics());
    } catch (err) {
      console.error(err);
      setError('Failed to load clinics.');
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

  // Esc closes the reject modal
  useEffect(() => {
    if (!rejectTarget) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRejectModal();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [rejectTarget, closeRejectModal]);

  const handleApprove = async (clinic: Clinic) => {
    setBusyId(clinic.id);
    try {
      await adminService.approveClinic(clinic.id);
      await load();
    } catch (err) {
      console.error(err);
      setError('Could not approve this clinic.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget) return;
    const reason = rejectionReason.trim();
    if (!reason) {
      setReasonError('Please provide a rejection reason.');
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
      setRejectError('Could not reject this clinic. Please try again.');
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
          <h1 className="text-3xl font-bold text-text-dark mb-2">Clinic Approvals</h1>
          <p className="text-text-light">Only approved clinics can post requests.</p>
        </div>

        {error && (
          <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-200 rounded-input text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20" role="status">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary-blue border-r-transparent"></div>
            <p className="ml-4 text-text-light">Loading clinics...</p>
          </div>
        ) : (
          <>
            <section className="mb-8" aria-labelledby="pending-clinics-heading">
              <h2 id="pending-clinics-heading" className="section-title mb-4">
                Pending ({pending.length})
              </h2>
              <div className="card px-6 py-4">
                {pending.length === 0 ? (
                  <p className="text-text-light">No pending applications.</p>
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
                Approved ({approved.length})
              </h2>
              <div className="card px-6 py-4">
                {approved.length === 0 ? (
                  <p className="text-text-light">No approved clinics yet.</p>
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

        {/* Reject confirmation modal */}
        {rejectTarget && (
          <div
            className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50"
            onClick={closeRejectModal}
          >
            <div
              className="card max-w-md w-full p-6"
              role="dialog"
              aria-modal="true"
              aria-labelledby="reject-modal-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id="reject-modal-title" className="text-lg font-semibold text-text-dark mb-2">
                Reject “{rejectTarget.name}”?
              </h3>
              <p className="text-sm text-text-light mb-4">
                The clinic will be hidden from the platform. A reason is required.
              </p>
              <div className="mb-4">
                <label
                  htmlFor="rejection-reason"
                  className="block text-sm font-medium text-text-dark mb-1.5"
                >
                  Rejection reason
                </label>
                <textarea
                  id="rejection-reason"
                  className={`input w-full ${reasonError ? 'border-red-500 focus:ring-red-500' : ''}`}
                  rows={3}
                  placeholder="e.g., Could not verify credentials"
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
                <div
                  role="alert"
                  className="mb-4 p-3 bg-red-50 border border-red-200 rounded-input text-sm text-red-700"
                >
                  {rejectError}
                </div>
              )}
              <div className="flex gap-3 justify-end">
                <Button variant="secondary" onClick={closeRejectModal}>
                  Cancel
                </Button>
                <Button onClick={() => void handleReject()} disabled={busyId !== null}>
                  Confirm Reject
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default AdminClinicsPage;
