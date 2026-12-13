/**
 * Klinikprofil
 * Tierkliniken registrieren sich (POST /clinics) oder aktualisieren ihre Daten (PUT /clinics/{id}).
 * Zeigt den Freigabe-Status an, sobald eine Klinik existiert.
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { clinicService } from '../../services/clinicService';
import { apiErrorMessage } from '../../utils/apiError';
import type { Clinic, ClinicCreate } from '../../types/clinic';

const coordinate = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .refine(
      (v) => v === '' || (!Number.isNaN(Number(v)) && Number(v) >= min && Number(v) <= max),
      { message: `${label} muss eine Zahl zwischen ${min} und ${max} sein.` }
    );

const clinicSchema = z
  .object({
    name: z.string().trim().min(2, 'Bitte geben Sie den Namen Ihrer Tierklinik an.').max(255, 'Der Name der Tierklinik ist zu lang.'),
    address: z.string().trim().min(3, 'Bitte geben Sie Straße und Hausnummer an.').max(500, 'Die Adresse ist zu lang.'),
    city: z.string().trim().min(2, 'Bitte geben Sie die Stadt an.').max(100, 'Der Stadtname ist zu lang.'),
    postal_code: z.string().trim().min(3, 'Bitte geben Sie die Postleitzahl an.').max(20, 'Die Postleitzahl ist zu lang.'),
    phone: z.string().trim().min(5, 'Bitte geben Sie eine gültige Telefonnummer an.').max(30, 'Die Telefonnummer ist zu lang.'),
    email: z.email('Bitte geben Sie eine gültige E-Mail-Adresse ein.'),
    latitude: coordinate(-90, 90, 'Der Breitengrad'),
    longitude: coordinate(-180, 180, 'Der Längengrad'),
  })
  .superRefine((data, ctx) => {
    if ((data.latitude === '') !== (data.longitude === '')) {
      ctx.addIssue({
        code: 'custom',
        path: [data.latitude === '' ? 'latitude' : 'longitude'],
        message: 'Bitte geben Sie Breitengrad und Längengrad gemeinsam an oder lassen Sie beide Felder leer.',
      });
    }
  });

type ClinicFormData = z.infer<typeof clinicSchema>;

function toFormData(clinic: Clinic | null): ClinicFormData {
  return {
    name: clinic?.name ?? '',
    address: clinic?.address ?? '',
    city: clinic?.city ?? '',
    postal_code: clinic?.postal_code ?? '',
    phone: clinic?.phone ?? '',
    email: clinic?.email ?? '',
    latitude: clinic?.latitude != null ? String(clinic.latitude) : '',
    longitude: clinic?.longitude != null ? String(clinic.longitude) : '',
  };
}

function toPayload(data: ClinicFormData): ClinicCreate {
  return {
    name: data.name.trim(),
    address: data.address.trim(),
    city: data.city.trim(),
    postal_code: data.postal_code.trim(),
    phone: data.phone.trim(),
    email: data.email.trim(),
    latitude: data.latitude === '' ? null : Number(data.latitude),
    longitude: data.longitude === '' ? null : Number(data.longitude),
  };
}


const StatusBanner: React.FC<{ approved: boolean }> = ({ approved }) =>
  approved ? (
    <AlertBanner variant="success" className="mb-6">
      <p className="font-semibold">Freigegeben &amp; aktiv</p>
      <p className="text-sm">
        Ihre Tierklinik ist freigegeben. Sie können Blutspendeanfragen erstellen – Hundehalter:innen
        sehen diese dann.
      </p>
    </AlertBanner>
  ) : (
    <AlertBanner variant="warning" className="mb-6">
      <p className="font-semibold">Freigabe ausstehend</p>
      <p className="text-sm">
        Ein Administrator prüft jede Tierklinik, bevor sie Anfragen erstellen kann. Das schützt
        Hundehalter:innen. Sie können Ihre Angaben unten jederzeit korrigieren. Sobald Ihre
        Tierklinik freigegeben ist, können Sie Anfragen erstellen.
      </p>
    </AlertBanner>
  );

interface ClinicFormProps {
  clinic: Clinic | null;
  onSaved: (clinic: Clinic) => void;
}

const ClinicForm: React.FC<ClinicFormProps> = ({ clinic, onSaved }) => {
  const [apiError, setApiError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ClinicFormData>({
    resolver: zodResolver(clinicSchema),
    defaultValues: toFormData(clinic),
  });

  const onSubmit = async (data: ClinicFormData) => {
    setApiError(null);
    setSaved(false);
    try {
      const payload = toPayload(data);
      const result = clinic
        ? await clinicService.updateClinic(clinic.id, payload)
        : await clinicService.createClinic(payload);
      setSaved(true);
      onSaved(result);
    } catch (err) {
      console.error('Fehler beim Speichern der Tierklinik:', err);
      setApiError(
        apiErrorMessage(err, 'Ihre Klinikdaten konnten nicht gespeichert werden. Bitte prüfen Sie die Angaben und versuchen Sie es erneut.')
      );
    }
  };

  const fillCurrentCoordinates = () => {
    setGeoMessage(null);
    if (!navigator.geolocation) {
      setGeoMessage('Ihr Browser kann den Standort nicht teilen. Bitte geben Sie die Koordinaten von Hand ein.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValue('latitude', pos.coords.latitude.toFixed(6), { shouldValidate: true });
        setValue('longitude', pos.coords.longitude.toFixed(6), { shouldValidate: true });
        setGeoMessage('Die Koordinaten wurden von Ihrem aktuellen Standort übernommen.');
      },
      () => setGeoMessage('Wir konnten Ihren Standort nicht ermitteln. Bitte erlauben Sie den Zugriff oder geben Sie ihn von Hand ein.')
    );
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="card space-y-4" noValidate>
      {apiError && (
        <AlertBanner variant="error">{apiError}</AlertBanner>
      )}
      {saved && clinic && (
        <AlertBanner variant="success">Klinikdaten gespeichert.</AlertBanner>
      )}

      <Input id="clinic-name" label="Klinikname" autoComplete="organization"
        error={errors.name?.message} {...register('name')} />
      <Input id="clinic-address" label="Straße & Hausnummer" autoComplete="street-address"
        error={errors.address?.message} {...register('address')} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input id="clinic-city" label="Stadt" autoComplete="address-level2"
          error={errors.city?.message} {...register('city')} />
        <Input id="clinic-postal-code" label="Postleitzahl" autoComplete="postal-code"
          error={errors.postal_code?.message} {...register('postal_code')} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input id="clinic-phone" label="Telefonnummer" type="tel" autoComplete="tel"
          error={errors.phone?.message} {...register('phone')} />
        <Input id="clinic-email" label="E-Mail-Adresse" type="email" autoComplete="email"
          error={errors.email?.message} {...register('email')} />
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-text-dark">Standort auf der Karte (optional)</legend>
        <p className="text-sm text-text-light">
          Koordinaten helfen Hundehalter:innen, Anfragen in ihrer Nähe zu finden.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input id="clinic-latitude" label="Breitengrad" inputMode="decimal" placeholder="z. B. 52.520008"
            error={errors.latitude?.message} {...register('latitude')} />
          <Input id="clinic-longitude" label="Längengrad" inputMode="decimal" placeholder="z. B. 13.404954"
            error={errors.longitude?.message} {...register('longitude')} />
        </div>
        <Button type="button" variant="secondary" className="min-h-[44px]" onClick={fillCurrentCoordinates}>
          📍 Aktuelle Klinik-Koordinaten verwenden
        </Button>
        {geoMessage && (
          <p role="status" className="text-sm text-text-light">{geoMessage}</p>
        )}
      </fieldset>

      <div className="flex flex-col sm:flex-row gap-4 pt-2">
        <Link
          to="/clinic"
          className="btn-secondary min-h-[44px] inline-flex items-center justify-center text-center"
        >
          Zurück zur Übersicht
        </Link>
        <Button type="submit" className="min-h-[44px]" disabled={isSubmitting} fullWidth>
          {isSubmitting ? 'Speichern…' : clinic ? 'Änderungen speichern' : 'Tierklinik registrieren'}
        </Button>
      </div>
    </form>
  );
};

export const ClinicProfilePage: React.FC = () => {
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const mine = await clinicService.getMyClinic();
        if (!cancelled) setClinic(mine);
      } catch (err) {
        console.error('Fehler beim Laden des Klinikprofils:', err);
        if (!cancelled) setLoadError('Ihre Klinikdaten konnten nicht geladen werden. Bitte laden Sie die Seite neu.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8 max-w-2xl mx-auto">
        {loading ? (
          <LoadingState label="Klinikprofil wird geladen…" />
        ) : loadError ? (
          <AlertBanner variant="error">{loadError}</AlertBanner>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="text-3xl font-bold text-text-dark mb-2">
                {clinic ? 'Klinikprofil verwalten' : 'Tierklinik registrieren'}
              </h1>
              <p className="text-text-light">
                {clinic
                  ? 'Prüfen und aktualisieren Sie, wie Ihre Tierklinik für Hundehalter:innen sichtbar ist.'
                  : 'Erzählen Sie uns von Ihrer Tierklinik. Ein Administrator prüft sie, bevor Sie Blutspendeanfragen erstellen können.'}
              </p>
            </div>
            {clinic && <StatusBanner approved={clinic.is_approved} />}
            <ClinicForm key={clinic?.id ?? 'new'} clinic={clinic} onSaved={setClinic} />
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default ClinicProfilePage;
