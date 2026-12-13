/**
 * Dog Profile Card Component
 * Displays dog information in a card format
 */

import React from 'react';
import type { DogProfile } from '../../types/dog';
import { formatBloodType, formatDateDe, formatDogSex } from '../../utils/formatters';

interface DogProfileCardProps {
  dog: DogProfile;
  onClick?: () => void;
}

export const DogProfileCard: React.FC<DogProfileCardProps> = ({ dog, onClick }) => {
  // Calculate age
  const ageYears = calculateAge(dog.date_of_birth);

  // Determine eligibility status
  const eligibilityStatus = getEligibilityStatus(dog, ageYears);

  // Format blood type for display
  const bloodTypeDisplay = formatBloodType(dog.blood_type, { anyLabel: 'Unbekannt' });

  return (
    <div
      onClick={onClick}
      className={`card hover:shadow-lg transition-shadow ${onClick ? 'cursor-pointer' : ''
        }`}
    >
      {/* Header with name and availability */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex-1">
          <h3 className="text-xl font-semibold text-text-dark mb-1">
            {dog.name}
          </h3>
          <p className="text-sm text-text-light">
            {dog.breed ?? 'Mischling'} · {formatDogSex(dog.sex)}
          </p>
        </div>
        <div
          className={`px-3 py-1 rounded-full text-xs font-medium ${dog.is_available_for_donation
            ? 'bg-primary-green text-green-800'
            : 'bg-gray-200 text-gray-600'
            }`}
        >
          {dog.is_available_for_donation ? 'Verfügbar' : 'Pausiert'}
        </div>
      </div>

      {/* Dog Photo */}
      <div className="w-full h-40 bg-base-off-white rounded-input mb-4 flex items-center justify-center overflow-hidden">
        {dog.photo_url ? (
          <img
            src={dog.photo_url}
            alt={`Foto von ${dog.name}`}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className="text-6xl" aria-hidden="true">🐕</span>
        )}
      </div>

      {/* Details Grid */}
      <div className="grid grid-cols-2 gap-4 mb-4">
        <div>
          <p className="text-xs text-text-light mb-1">Alter</p>
          <p className="text-sm font-medium text-text-dark">
            {ageYears} {ageYears === 1 ? 'Jahr' : 'Jahre'}
          </p>
        </div>
        <div>
          <p className="text-xs text-text-light mb-1">Gewicht</p>
          <p className="text-sm font-medium text-text-dark">{dog.weight_kg} kg</p>
        </div>
        <div>
          <p className="text-xs text-text-light mb-1">Blutgruppe</p>
          <p className="text-sm font-medium text-text-dark">{bloodTypeDisplay}</p>
        </div>
        <div>
          <p className="text-xs text-text-light mb-1">Letzte Spende</p>
          <p className="text-sm font-medium text-text-dark">
            {dog.last_donation_date
              ? formatDateDe(dog.last_donation_date)
              : 'Noch nie'}
          </p>
        </div>
      </div>

      {/* Eligibility Status */}
      <div
        className={`p-3 rounded-input text-sm ${eligibilityStatus.eligible
          ? 'bg-green-50 border border-green-200 text-green-700'
          : 'bg-yellow-50 border border-yellow-200 text-yellow-700'
          }`}
      >
        <span className="font-medium">
          {eligibilityStatus.eligible ? '✅ Spendetauglich' : '⚠️ Derzeit nicht spendetauglich'}
        </span>
        {!eligibilityStatus.eligible && eligibilityStatus.reason && (
          <p className="text-xs mt-1">{eligibilityStatus.reason}</p>
        )}
      </div>
    </div>
  );
};

// Helper functions
function calculateAge(dateOfBirth: string): number {
  const birthDate = new Date(dateOfBirth);
  const today = new Date();
  const ageInYears = Math.floor(
    (today.getTime() - birthDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000)
  );
  return ageInYears;
}

function getEligibilityStatus(
  dog: DogProfile,
  ageYears: number
): { eligible: boolean; reason?: string } {
  if (!dog.is_active) {
    return { eligible: false, reason: 'Derzeit als nicht verfügbar markiert' };
  }

  if (dog.weight_kg < 25) {
    return { eligible: false, reason: 'Mindestens 25 kg Körpergewicht erforderlich' };
  }

  if (ageYears < 1) {
    return { eligible: false, reason: 'Mindestens 1 Jahr alt erforderlich' };
  }

  if (ageYears > 8) {
    return { eligible: false, reason: 'Höchstens 8 Jahre alt' };
  }

  if (dog.last_donation_date) {
    const lastDonation = new Date(dog.last_donation_date);
    const today = new Date();
    const weeksSince = Math.floor(
      (today.getTime() - lastDonation.getTime()) / (7 * 24 * 60 * 60 * 1000)
    );
    if (weeksSince < 8) {
      const remaining = 8 - weeksSince;
      return {
        eligible: false,
        reason: `Noch ${remaining} ${remaining === 1 ? 'Woche' : 'Wochen'} Wartezeit seit der letzten Spende`,
      };
    }
  }

  return { eligible: true };
}

export default DogProfileCard;
