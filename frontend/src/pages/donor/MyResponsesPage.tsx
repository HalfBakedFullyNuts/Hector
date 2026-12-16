/**
 * Meine Antworten (T-602)
 * Listet alle Antworten des Hundehalters mit Anfrage- und Klinikkontext auf
 */

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import {
  donationRequestService,
} from '../../services/donationRequestService';
import {
  formatBloodType,
  formatDateTimeDe,
  getResponseStatusMeta,
} from '../../utils/formatters';
import type { DonationResponse } from '../../types/donationRequest';

export const MyResponsesPage: React.FC = () => {
  const navigate = useNavigate();
  const [responses, setResponses] = useState<DonationResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    donationRequestService
      .getMyResponses()
      .then(setResponses)
      .catch(() => setError('Ihre Antworten konnten nicht geladen werden. Bitte versuchen Sie es erneut.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-dark mb-2">Meine Antworten</h1>
          <p className="text-text-light">Ihre Spendenhistorie zu allen Anfragen.</p>
        </div>

        {error && (
          <AlertBanner variant="error" className="mb-6">
            {error}
          </AlertBanner>
        )}

        {loading ? (
          <LoadingState label="Antworten werden geladen…" />
        ) : responses.length === 0 ? (
          <div className="card text-center py-12">
            <span className="text-6xl mb-4 block">📋</span>
            <h3 className="text-xl font-semibold text-text-dark mb-2">Noch keine Antworten</h3>
            <p className="text-text-light mb-4">
              Stöbern Sie in offenen Anfragen, um Ihre erste Zusage zu geben.
            </p>
            <button
              onClick={() => navigate('/owner/requests')}
              className="text-primary-blue-text font-medium hover:underline"
            >
              Anfragen durchsuchen →
            </button>
          </div>
        ) : (
          <div className="card divide-y divide-gray-100">
            {responses.map((response) => {
              const clinic =
                (response.request?.clinic as { name?: string } | null | undefined)?.name ??
                'Tierklinik';
              const status = getResponseStatusMeta(response.status);
              return (
                <div
                  key={response.id}
                  className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <h4 className="font-medium text-text-dark">
                      {(response.dog?.name as string) ?? 'Hund'} →{' '}
                      {formatBloodType(response.request?.blood_type_needed as string | null)}{' '}
                      @ {clinic}
                    </h4>
                    <p className="text-xs text-text-light mt-1">
                      {formatDateTimeDe(response.created_at)}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium w-fit ${status.className}`}
                  >
                    <span aria-hidden="true">{status.icon}</span>
                    {status.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default MyResponsesPage;
