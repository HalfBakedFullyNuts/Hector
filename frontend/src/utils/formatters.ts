/**
 * Zentrale deutsche Bezeichnungen, Status-Badges und Datumsformatierung (de-DE).
 */

import { BloodType, DogSex } from '../types/dog';
import {
  RequestStatus,
  RequestUrgency,
  ResponseStatus,
} from '../types/donationRequest';

export interface BadgeMeta {
  label: string;
  icon: string;
  className: string;
}

const BLOOD_TYPE_LABELS: Record<string, string> = {
  [BloodType.DEA_1_1_POSITIVE]: 'DEA 1.1 positiv',
  [BloodType.DEA_1_1_NEGATIVE]: 'DEA 1.1 negativ (Universalspender)',
  [BloodType.DEA_1_2_POSITIVE]: 'DEA 1.2 positiv',
  [BloodType.DEA_1_2_NEGATIVE]: 'DEA 1.2 negativ',
  [BloodType.DEA_3_POSITIVE]: 'DEA 3 positiv',
  [BloodType.DEA_3_NEGATIVE]: 'DEA 3 negativ',
  [BloodType.DEA_4_POSITIVE]: 'DEA 4 positiv',
  [BloodType.DEA_4_NEGATIVE]: 'DEA 4 negativ',
  [BloodType.DEA_5_POSITIVE]: 'DEA 5 positiv',
  [BloodType.DEA_5_NEGATIVE]: 'DEA 5 negativ',
  [BloodType.DEA_7_POSITIVE]: 'DEA 7 positiv',
  [BloodType.DEA_7_NEGATIVE]: 'DEA 7 negativ',
  [BloodType.UNKNOWN]: 'Unbekannt',
};

const BLOOD_TYPE_SHORT_LABELS: Record<string, string> = {
  ...BLOOD_TYPE_LABELS,
  [BloodType.DEA_1_1_NEGATIVE]: 'DEA 1.1 negativ',
};

export function formatBloodType(
  bloodType: string | null | undefined,
  options?: { short?: boolean; anyLabel?: string }
): string {
  if (!bloodType) return options?.anyLabel ?? 'Alle Blutgruppen';
  const map = options?.short ? BLOOD_TYPE_SHORT_LABELS : BLOOD_TYPE_LABELS;
  return map[bloodType] ?? bloodType.replace(/_/g, ' ');
}

export function formatDogSex(sex: string | null | undefined): string {
  if (sex === DogSex.MALE) return 'Rüde';
  if (sex === DogSex.FEMALE) return 'Hündin';
  return sex ?? 'Unbekannt';
}

export function formatUserRole(role: string | null | undefined): string {
  switch (role) {
    case 'dog_owner':
      return 'Hundehalter:in';
    case 'clinic_staff':
      return 'Tierklinik';
    case 'admin':
      return 'Administrator';
    default:
      return role ?? '';
  }
}

export function getUrgencyMeta(urgency: RequestUrgency | string): BadgeMeta {
  switch (urgency) {
    case RequestUrgency.CRITICAL:
      return {
        label: 'Kritisch',
        icon: '🚨',
        className: 'bg-red-100 text-red-800 border border-red-200',
      };
    case RequestUrgency.URGENT:
      return {
        label: 'Dringend',
        icon: '⚠️',
        className: 'bg-orange-100 text-orange-800 border border-orange-200',
      };
    default:
      return {
        label: 'Planbar',
        icon: 'ℹ️',
        className: 'bg-blue-100 text-blue-900 border border-blue-200',
      };
  }
}

export function getRequestStatusMeta(status: RequestStatus | string): BadgeMeta {
  switch (status) {
    case RequestStatus.OPEN:
      return {
        label: 'Offen',
        icon: '●',
        className: 'bg-green-100 text-green-800 border border-green-200',
      };
    case RequestStatus.FULFILLED:
      return {
        label: 'Erfüllt',
        icon: '✓',
        className: 'bg-indigo-100 text-indigo-800 border border-indigo-200',
      };
    case RequestStatus.CANCELLED:
      return {
        label: 'Storniert',
        icon: '✕',
        className: 'bg-gray-200 text-gray-700 border border-gray-300',
      };
    case RequestStatus.EXPIRED:
      return {
        label: 'Abgelaufen',
        icon: '⏱',
        className: 'bg-amber-100 text-amber-900 border border-amber-200',
      };
    default:
      return {
        label: String(status),
        icon: '•',
        className: 'bg-gray-100 text-gray-800 border border-gray-200',
      };
  }
}

export function getResponseStatusMeta(status: ResponseStatus | string): BadgeMeta {
  switch (status) {
    case ResponseStatus.ACCEPTED:
      return {
        label: 'Zugesagt',
        icon: '✓',
        className: 'bg-green-100 text-green-800 border border-green-200',
      };
    case ResponseStatus.DECLINED:
      return {
        label: 'Abgelehnt',
        icon: '✕',
        className: 'bg-gray-200 text-gray-700 border border-gray-300',
      };
    case ResponseStatus.COMPLETED:
      return {
        label: 'Abgeschlossen',
        icon: '★',
        className: 'bg-indigo-100 text-indigo-800 border border-indigo-200',
      };
    default:
      return {
        label: String(status),
        icon: '•',
        className: 'bg-gray-100 text-gray-800 border border-gray-200',
      };
  }
}

export function getAuditActionMeta(action: string): BadgeMeta {
  switch (action) {
    case 'clinic.approve':
      return {
        label: 'Klinik freigegeben',
        icon: '✓',
        className: 'bg-green-100 text-green-800 border border-green-200',
      };
    case 'clinic.reject':
      return {
        label: 'Klinik abgelehnt',
        icon: '✕',
        className: 'bg-red-100 text-red-800 border border-red-200',
      };
    case 'user.toggle_active':
      return {
        label: 'Konto umgeschaltet',
        icon: '⇄',
        className: 'bg-amber-100 text-amber-900 border border-amber-200',
      };
    case 'user.delete':
      return {
        label: 'Konto gelöscht',
        icon: '🗑',
        className: 'bg-red-100 text-red-800 border border-red-200',
      };
    default:
      return {
        label: action.replace(/[._]/g, ' '),
        icon: '•',
        className: 'bg-gray-100 text-gray-800 border border-gray-200',
      };
  }
}

export function formatDateDe(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString('de-DE');
}

export function formatDateTimeDe(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatStatKeyDe(key: string): string {
  const normalized = key.toLowerCase();
  if (normalized === 'dog_owner' || normalized === 'clinic_staff' || normalized === 'admin') {
    return formatUserRole(normalized);
  }
  const upper = key.toUpperCase();
  if (Object.values(RequestStatus).includes(upper as RequestStatus)) {
    return getRequestStatusMeta(upper).label;
  }
  if (Object.values(ResponseStatus).includes(upper as ResponseStatus)) {
    return getResponseStatusMeta(upper).label;
  }
  return key.replace(/_/g, ' ');
}
