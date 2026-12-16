import React from 'react';
import type {
  BloodDonationRequest,
} from '../../types/donationRequest';
import { Button } from './Button';
import {
  formatBloodType,
  formatDateDe,
  getRequestStatusMeta,
  getUrgencyMeta,
} from '../../utils/formatters';

interface DonationRequestCardProps {
  request: BloodDonationRequest;
  onClick?: () => void;
  showOfferButton?: boolean;
  onOffer?: () => void;
}

export const DonationRequestCard: React.FC<DonationRequestCardProps> = ({
  request,
  onClick,
  showOfferButton = false,
  onOffer,
}) => {
  // Format blood type for display
  const bloodTypeDisplay = formatBloodType(request.blood_type_needed, {
    short: true,
    anyLabel: 'Alle Blutgruppen',
  });

  // Urgency and status badges
  const urgencyMeta = getUrgencyMeta(request.urgency);
  const statusMeta = getRequestStatusMeta(request.status);

  // Days until the donation is needed
  const neededByDate = new Date(request.needed_by_date);
  const daysUntilNeeded = Math.ceil(
    (neededByDate.getTime() - new Date().getTime()) / (24 * 60 * 60 * 1000)
  );

  return (
    <div
      className={`card hover:shadow-lg transition-shadow ${onClick ? 'cursor-pointer' : ''}`}
      onClick={onClick && !showOfferButton ? onClick : undefined}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex-1">
          <h3 className="text-lg font-semibold text-text-dark mb-1">
            {request.clinic?.name || 'Tierklinik'}
          </h3>
          <div className="flex items-center gap-2 text-sm text-text-light">
            <span aria-hidden="true">📍</span>
            <span>
              {request.clinic?.city || 'Ort unbekannt'}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className={`px-3 py-1 rounded-full text-xs font-medium ${urgencyMeta.className}`}>
            {urgencyMeta.icon} {urgencyMeta.label}
          </div>
          <div className={`px-3 py-1 rounded-full text-xs font-medium ${statusMeta.className}`}>
            {statusMeta.icon} {statusMeta.label}
          </div>
        </div>
      </div>

      {/* Blood Type and Volume */}
      <div className="grid grid-cols-2 gap-4 mb-4">
        <div>
          <p className="text-xs text-text-light mb-1">Benötigte Blutgruppe</p>
          <div className="flex items-center gap-2">
            <span className="text-lg" aria-hidden="true">🩸</span>
            <p className="text-sm font-medium text-text-dark">{bloodTypeDisplay}</p>
          </div>
        </div>
        <div>
          <p className="text-xs text-text-light mb-1">Benötigte Menge</p>
          <p className="text-sm font-medium text-text-dark">
            {request.volume_ml} ml
          </p>
        </div>
      </div>

      {/* Patient Info */}
      {request.patient_info && (
        <div className="mb-4">
          <p className="text-xs text-text-light mb-1">Patient</p>
          <p className="text-sm text-text-dark line-clamp-2">
            {request.patient_info}
          </p>
        </div>
      )}

      {/* Distance badge when geo-sorted (T-1004) */}
      {typeof (request as { distance_km?: number | null }).distance_km === 'number' && (
        <div className="mb-4">
          <span className="px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800 border border-indigo-200">
            📏 Entfernung: {(request as { distance_km?: number }).distance_km} km
          </span>
        </div>
      )}

      {/* Needed By Date */}
      <div
        className={`p-3 rounded-input text-sm mb-4 ${daysUntilNeeded <= 2
          ? 'bg-red-50 border border-red-200 text-red-700'
          : daysUntilNeeded <= 7
            ? 'bg-yellow-50 border border-yellow-200 text-yellow-700'
            : 'bg-blue-50 border border-blue-200 text-blue-700'
          } `}
      >
        <span className="font-medium">
          Benötigt bis: {formatDateDe(request.needed_by_date)}
        </span>
        <p className="text-xs mt-1">
          {daysUntilNeeded < 0
            ? 'Bereits überfällig'
            : daysUntilNeeded === 0
              ? 'Heute benötigt'
              : daysUntilNeeded === 1
                ? 'Morgen benötigt'
                : `In ${daysUntilNeeded} Tagen`}
        </p>
      </div>

      {/* Action Button */}
      {showOfferButton && onOffer && (
        <Button onClick={onOffer} fullWidth>
          Hilfe anbieten
        </Button>
      )}
    </div>
  );
};

export default DonationRequestCard;
