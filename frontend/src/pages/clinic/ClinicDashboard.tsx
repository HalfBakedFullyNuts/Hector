/**
 * Clinic Dashboard (T-901)
 * Onboarding / pending-approval states first; approved clinics see their requests
 * as a table on desktop and cards on mobile.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { Button } from '../../components/common/Button';
import { clinicService } from '../../services/clinicService';
import { donationRequestService } from '../../services/donationRequestService';
import type { Clinic } from '../../types/clinic';
import type { ClinicRequest } from '../../types/donationRequest';
import { RequestStatus, RequestUrgency } from '../../types/donationRequest';

function urgencyBadge(urgency: RequestUrgency): { className: string; icon: string } {
  switch (urgency) {
    case RequestUrgency.CRITICAL:
      return { className: 'bg-red-100 text-red-800 border border-red-200', icon: '🚨' };
    case RequestUrgency.URGENT:
      return { className: 'bg-orange-100 text-orange-800 border border-orange-200', icon: '⚠️' };
    default:
      return { className: 'bg-blue-100 text-blue-800 border border-blue-200', icon: 'ℹ️' };
  }
}

function statusBadge(status: RequestStatus): { className: string; icon: string } {
  switch (status) {
    case RequestStatus.OPEN:
      return { className: 'bg-green-100 text-green-800 border border-green-200', icon: '🟢' };
    case RequestStatus.FULFILLED:
      return { className: 'bg-indigo-100 text-indigo-800 border border-indigo-200', icon: '✅' };
    case RequestStatus.CANCELLED:
      return { className: 'bg-gray-200 text-gray-700 border border-gray-300', icon: '🚫' };
    default:
      return { className: 'bg-yellow-50 text-yellow-800 border border-yellow-200', icon: '⌛' };
  }
}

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
  request.blood_type_needed ? request.blood_type_needed.replace(/_/g, ' ') : 'Any';

const Spinner: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex items-center justify-center py-20" role="status">
    <div
      className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary-blue border-r-transparent"
      aria-hidden="true"
    ></div>
    <p className="ml-4 text-text-light">{label}</p>
  </div>
);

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
      console.error('Error loading clinic dashboard:', err);
      setError('Failed to load your dashboard. Please try again.');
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
            <h1 className="text-3xl font-bold text-text-dark mb-2">Clinic Dashboard</h1>
            <p className="text-text-light">
              {clinic ? `${clinic.name} · manage your blood donation requests.` : 'Manage your blood donation requests.'}
            </p>
          </div>
          {!loading && !error && clinic && (
            <div className="flex flex-col sm:items-end gap-2">
              <div className="flex flex-col sm:flex-row gap-3">
                <Link
                  to="/clinic/profile"
                  className="btn-secondary min-h-[44px] inline-flex items-center justify-center text-center"
                >
                  Clinic profile
                </Link>
                <Button
                  className="min-h-[44px]"
                  onClick={() => navigate('/clinic/requests/new')}
                  disabled={pending}
                  aria-describedby={pending ? 'create-request-help' : undefined}
                >
                  + Create New Request
                </Button>
              </div>
              {pending && (
                <p id="create-request-help" className="text-sm text-text-light sm:text-right">
                  Available once an administrator approves your clinic.
                </p>
              )}
            </div>
          )}
        </div>

        {error && (
          <div role="alert" className="mb-6 p-4 bg-red-50 border border-red-200 rounded-input text-red-700">
            <span aria-hidden="true">⚠️ </span>
            {error}{' '}
            <button type="button" onClick={() => void load()} className="underline font-medium min-h-[44px]">
              Try again
            </button>
          </div>
        )}

        {loading ? (
          <Spinner label="Loading your dashboard..." />
        ) : error ? null : clinic === null ? (
          <div className="card text-center py-12">
            <span className="text-6xl mb-4 block" aria-hidden="true">🏥</span>
            <h2 className="text-xl font-semibold text-text-dark mb-2">Welcome to Hector</h2>
            <p className="text-text-light mb-6 max-w-md mx-auto">
              Register your veterinary clinic to start posting blood donation requests.
            </p>
            <Link
              to="/clinic/profile"
              className="btn-primary min-h-[44px] inline-flex items-center justify-center"
            >
              Register your clinic
            </Link>
          </div>
        ) : (
          <>
            {pending && (
              <div
                role="status"
                className="mb-8 flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-input border border-amber-300 bg-amber-50 text-amber-900"
              >
                <span aria-hidden="true" className="text-2xl">⏳</span>
                <div className="flex-1">
                  <p className="font-semibold">Pending Approval</p>
                  <p className="text-sm">
                    An administrator is reviewing your clinic. You can post requests after approval.
                    Until then, you can review or correct your clinic details.
                  </p>
                </div>
                <Link
                  to="/clinic/profile"
                  className="btn-secondary min-h-[44px] inline-flex items-center justify-center text-center"
                >
                  Review clinic details
                </Link>
              </div>
            )}

            {approved &&
              (requests.length === 0 ? (
                <div className="card text-center py-12">
                  <span className="text-6xl mb-4 block" aria-hidden="true">🩸</span>
                  <h2 className="text-xl font-semibold text-text-dark mb-2">No requests yet</h2>
                  <p className="text-text-light mb-4">
                    Post your first blood donation request to reach local donors.
                  </p>
                  <Button className="min-h-[44px]" onClick={() => navigate('/clinic/requests/new')}>
                    Create Your First Request
                  </Button>
                </div>
              ) : (
                <>
                  {/* Desktop table */}
                  <div className="hidden md:block card overflow-x-auto">
                    <table className="w-full text-left min-w-[640px]">
                      <caption className="sr-only">Your blood donation requests</caption>
                      <thead>
                        <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-text-light">
                          <th scope="col" className="py-3 px-4">Blood Type</th>
                          <th scope="col" className="py-3 px-4">Urgency</th>
                          <th scope="col" className="py-3 px-4">Volume</th>
                          <th scope="col" className="py-3 px-4">Needed By</th>
                          <th scope="col" className="py-3 px-4">Status</th>
                          <th scope="col" className="py-3 px-4">Responses</th>
                          <th scope="col" className="py-3 px-4"><span className="sr-only">Actions</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {requests.map((request) => {
                          const urgency = urgencyBadge(request.urgency);
                          const status = statusBadge(request.status);
                          return (
                            <tr
                              key={request.id}
                              className="border-b border-gray-100 last:border-0 hover:bg-base-off-white cursor-pointer"
                              onClick={() => navigate(`/clinic/requests/${request.id}`)}
                            >
                              <td className="py-3 px-4 font-medium text-text-dark">{bloodTypeLabel(request)}</td>
                              <td className="py-3 px-4">
                                <Badge icon={urgency.icon} className={urgency.className}>{request.urgency}</Badge>
                              </td>
                              <td className="py-3 px-4">{request.volume_ml} ml</td>
                              <td className="py-3 px-4">{new Date(request.needed_by_date).toLocaleDateString()}</td>
                              <td className="py-3 px-4">
                                <Badge icon={status.icon} className={status.className}>{request.status}</Badge>
                              </td>
                              <td className="py-3 px-4 font-semibold">{request.response_count}</td>
                              <td className="py-3 px-4">
                                <Link
                                  to={`/clinic/requests/${request.id}`}
                                  className="text-primary-blue-dark font-medium underline min-h-[44px] inline-flex items-center"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  View →
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile cards */}
                  <ul className="md:hidden space-y-4" aria-label="Your blood donation requests">
                    {requests.map((request) => {
                      const urgency = urgencyBadge(request.urgency);
                      const status = statusBadge(request.status);
                      return (
                        <li key={request.id} className="card">
                          <div className="flex items-start justify-between gap-2 mb-3">
                            <p className="text-lg font-semibold text-text-dark">
                              <span aria-hidden="true">🩸 </span>
                              {bloodTypeLabel(request)}
                            </p>
                            <Badge icon={urgency.icon} className={urgency.className}>{request.urgency}</Badge>
                          </div>
                          <dl className="grid grid-cols-2 gap-2 text-sm mb-4">
                            <dt className="text-text-light">Volume</dt>
                            <dd className="text-text-dark">{request.volume_ml} ml</dd>
                            <dt className="text-text-light">Needed by</dt>
                            <dd className="text-text-dark">{new Date(request.needed_by_date).toLocaleDateString()}</dd>
                            <dt className="text-text-light">Status</dt>
                            <dd><Badge icon={status.icon} className={status.className}>{request.status}</Badge></dd>
                            <dt className="text-text-light">Responses</dt>
                            <dd className="font-semibold text-text-dark">{request.response_count}</dd>
                          </dl>
                          <Link
                            to={`/clinic/requests/${request.id}`}
                            className="btn-secondary min-h-[44px] inline-flex w-full items-center justify-center"
                          >
                            View request →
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
