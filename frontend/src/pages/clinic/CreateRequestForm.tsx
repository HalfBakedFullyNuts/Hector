/**
 * Neue Blutspendeanfrage erstellen (T-902)
 */

import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { Input } from '../../components/common/Input';
import { Select } from '../../components/common/Select';
import { Textarea } from '../../components/common/Textarea';
import { Button } from '../../components/common/Button';
import { clinicService } from '../../services/clinicService';
import { donationRequestService } from '../../services/donationRequestService';
import { apiErrorMessage } from '../../utils/apiError';
import { formatBloodType, getUrgencyMeta } from '../../utils/formatters';
import type { Clinic } from '../../types/clinic';
import { RequestUrgency } from '../../types/donationRequest';
import { BloodType } from '../../types/dog';

const createRequestSchema = z.object({
  blood_type_needed: z.string().optional(),
  volume_ml: z.coerce
    .number()
    .int('Die Menge muss eine ganze Zahl sein.')
    .min(50, 'Die Mindestmenge beträgt 50 ml.')
    .max(500, 'Die Höchstmenge beträgt 500 ml.'),
  urgency: z.nativeEnum(RequestUrgency),
  needed_by_date: z.string().min(1, 'Bitte geben Sie das Datum an, bis wann das Blut benötigt wird.').refine(
    (dateStr) => new Date(dateStr) > new Date(),
    { message: 'Das Datum muss in der Zukunft liegen.' }
  ).refine(
    (dateStr) =>
      new Date(dateStr) <=
      new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    { message: 'Das Datum darf höchstens 30 Tage in der Zukunft liegen.' }
  ),
  patient_info: z.string().max(2000, 'Die Patienteninformationen sind zu lang.').optional(),
});

type CreateRequestFormData = z.infer<typeof createRequestSchema>;

const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
const inThirtyDays = new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];

/** Deutsche Bezeichnung einer Blutgruppe; übernimmt formatBloodType und übersetzt Reste */
const blutgruppeLabel = (bt: string): string =>
  formatBloodType(bt).replace(/POSITIVE$/, 'positiv').replace(/NEGATIVE$/, 'negativ');

export const CreateRequestForm: React.FC = () => {
  const navigate = useNavigate();
  const [apiError, setApiError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  // Klinikprüfung: nur eine freigegebene Klinik darf Anfragen erstellen (das Backend antwortet sonst 403)
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [clinicStatus, setClinicStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    clinicService
      .getMyClinic()
      .then((mine) => {
        if (cancelled) return;
        setClinic(mine);
        setClinicStatus('ready');
      })
      .catch((err: unknown) => {
        console.error('Fehler beim Laden der Tierklinik:', err);
        if (!cancelled) setClinicStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateRequestFormData>({
    resolver: zodResolver(createRequestSchema) as never,
    defaultValues: {
      blood_type_needed: '',
      urgency: RequestUrgency.URGENT,
      patient_info: '',
    },
  });

  const onSubmit = async (data: CreateRequestFormData) => {
    try {
      setApiError(null);
      const created = await donationRequestService.createRequest({
        blood_type_needed: (data.blood_type_needed || undefined) as never,
        urgency: data.urgency,
        volume_ml: Number(data.volume_ml),
        needed_by_date: new Date(data.needed_by_date).toISOString(),
        patient_info: data.patient_info || undefined,
      });
      setSuccessMessage('Anfrage erstellt!');
      setTimeout(() => navigate(`/clinic/requests/${created.id}`), 800);
    } catch (err: unknown) {
      console.error('Fehler beim Erstellen der Anfrage:', err);
      setApiError(apiErrorMessage(err, 'Die Anfrage konnte nicht erstellt werden. Bitte versuchen Sie es erneut.'));
    }
  };

  const urgencyOptions = [
    { value: RequestUrgency.CRITICAL, label: `${getUrgencyMeta(RequestUrgency.CRITICAL).icon} ${getUrgencyMeta(RequestUrgency.CRITICAL).label} – sofortiger Bedarf` },
    { value: RequestUrgency.URGENT, label: `${getUrgencyMeta(RequestUrgency.URGENT).icon} ${getUrgencyMeta(RequestUrgency.URGENT).label} – innerhalb weniger Tage` },
    { value: RequestUrgency.ROUTINE, label: `${getUrgencyMeta(RequestUrgency.ROUTINE).icon} ${getUrgencyMeta(RequestUrgency.ROUTINE).label} – geplanter Termin` },
  ];

  const bloodTypeOptions = [
    { value: '', label: 'Alle Blutgruppen akzeptiert' },
    ...Object.values(BloodType)
      .filter((bt) => bt !== BloodType.UNKNOWN)
      .map((bt) => ({ value: bt, label: blutgruppeLabel(bt) })),
  ];

  if (successMessage) {
    return (
      <DashboardLayout>
        <div className="p-8 max-w-2xl mx-auto text-center py-20">
          <span className="text-6xl block mb-4">✅</span>
          <h2 className="text-2xl font-bold text-text-dark mb-2">{successMessage}</h2>
          <p className="text-text-light">Sie werden zur Anfrage weitergeleitet…</p>
        </div>
      </DashboardLayout>
    );
  }

  if (clinicStatus === 'loading') {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <LoadingState label="Klinik wird geprüft…" />
        </div>
      </DashboardLayout>
    );
  }

  if (clinicStatus === 'error') {
    return (
      <DashboardLayout>
        <div className="p-4 md:p-8 max-w-2xl mx-auto">
          <AlertBanner variant="error">
            Wir konnten Ihren Klinikstatus nicht prüfen. Bitte laden Sie die Seite neu und versuchen Sie es erneut.
          </AlertBanner>
        </div>
      </DashboardLayout>
    );
  }

  if (clinic === null) {
    return (
      <DashboardLayout>
        <div className="p-4 md:p-8 max-w-2xl mx-auto">
          <h1 className="text-3xl font-bold text-text-dark mb-4">Neue Blutspendeanfrage</h1>
          <AlertBanner variant="info">
            <p className="font-semibold">Registrieren Sie zuerst Ihre Tierklinik</p>
            <p className="text-sm">
              Sie benötigen eine registrierte Tierklinik, bevor Sie Blutspendeanfragen erstellen können.
            </p>
            <Link
              to="/clinic/profile"
              className="btn-primary min-h-[44px] inline-flex items-center justify-center text-center mt-2"
            >
              Tierklinik registrieren
            </Link>
          </AlertBanner>
        </div>
      </DashboardLayout>
    );
  }

  if (!clinic.is_approved) {
    return (
      <DashboardLayout>
        <div className="p-4 md:p-8 max-w-2xl mx-auto">
          <h1 className="text-3xl font-bold text-text-dark mb-4">Neue Blutspendeanfrage</h1>
          <AlertBanner variant="warning">
            <p className="font-semibold">Freigabe ausstehend</p>
            <p className="text-sm">
              Ein Administrator prüft derzeit noch {clinic.name}. Sobald Ihre Tierklinik freigegeben
              ist, können Sie Anfragen erstellen.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 mt-2">
              <Link
                to="/clinic"
                className="btn-secondary min-h-[44px] inline-flex items-center justify-center text-center"
              >
                Zurück zur Übersicht
              </Link>
              <Link
                to="/clinic/profile"
                className="btn-secondary min-h-[44px] inline-flex items-center justify-center text-center"
              >
                Klinikangaben prüfen
              </Link>
            </div>
          </AlertBanner>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8 max-w-2xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-dark mb-2">
            Neue Blutspendeanfrage
          </h1>
          <p className="text-text-light">
            Hundehalter:innen in der Nähe werden über passende Anfragen benachrichtigt.
          </p>
        </div>

        {apiError && (
          <AlertBanner variant="error" className="mb-6">
            {apiError}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="card space-y-4">
          <Input
            label="Benötigte Menge (ml)"
            type="number"
            min="50"
            max="500"
            placeholder="z. B. 450"
            error={errors.volume_ml?.message}
            {...register('volume_ml')}
          />

          <Select
            label="Benötigte Blutgruppe"
            options={bloodTypeOptions}
            error={errors.blood_type_needed?.message}
            {...register('blood_type_needed')}
          />

          <Select
            label="Dringlichkeit"
            options={urgencyOptions}
            error={errors.urgency?.message}
            {...register('urgency')}
          />

          <Input
            label="Benötigt bis"
            type="date"
            min={tomorrow}
            max={inThirtyDays}
            error={errors.needed_by_date?.message}
            {...register('needed_by_date')}
          />

          <Textarea
            label="Patienteninformationen (optional)"
            placeholder="Rasse, Größe, Grund für die Transfusion…"
            rows={3}
            error={errors.patient_info?.message}
            {...register('patient_info')}
          />

          <div className="flex flex-col sm:flex-row gap-4 pt-2">
            <Button type="button" variant="secondary" onClick={() => navigate('/clinic')}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={isSubmitting} fullWidth>
              {isSubmitting ? 'Wird erstellt…' : 'Anfrage erstellen'}
            </Button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
};

export default CreateRequestForm;
