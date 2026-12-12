/**
 * Clinic Profile Page
 * Staff register their veterinary clinic (POST /clinics) or update it (PUT /clinics/{id}).
 * Shows a clear approval status once a clinic exists.
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { clinicService } from '../../services/clinicService';
import type { Clinic, ClinicCreate } from '../../types/clinic';

const coordinate = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .refine(
      (v) => v === '' || (!Number.isNaN(Number(v)) && Number(v) >= min && Number(v) <= max),
      { message: `${label} must be a number between ${min} and ${max}` }
    );

const clinicSchema = z
  .object({
    name: z.string().trim().min(2, 'Clinic name is required').max(255, 'Clinic name is too long'),
    address: z.string().trim().min(3, 'Street address is required').max(500, 'Address is too long'),
    city: z.string().trim().min(2, 'City is required').max(100, 'City is too long'),
    postal_code: z.string().trim().min(3, 'Postal code is required').max(20, 'Postal code is too long'),
    phone: z.string().trim().min(5, 'Enter a valid phone number').max(30, 'Phone number is too long'),
    email: z.email('Enter a valid email address'),
    latitude: coordinate(-90, 90, 'Latitude'),
    longitude: coordinate(-180, 180, 'Longitude'),
  })
  .superRefine((data, ctx) => {
    if ((data.latitude === '') !== (data.longitude === '')) {
      ctx.addIssue({
        code: 'custom',
        path: [data.latitude === '' ? 'latitude' : 'longitude'],
        message: 'Enter both latitude and longitude, or leave both empty',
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

function apiErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
}

const StatusBanner: React.FC<{ approved: boolean }> = ({ approved }) =>
  approved ? (
    <div
      role="status"
      className="mb-6 flex items-start gap-3 p-4 rounded-input border border-green-300 bg-green-50 text-green-900"
    >
      <span aria-hidden="true" className="text-2xl">✅</span>
      <div>
        <p className="font-semibold">Approved &amp; Active</p>
        <p className="text-sm">
          Your clinic is approved. You can post blood donation requests and dog owners will see them.
        </p>
      </div>
    </div>
  ) : (
    <div
      role="status"
      className="mb-6 flex items-start gap-3 p-4 rounded-input border border-amber-300 bg-amber-50 text-amber-900"
    >
      <span aria-hidden="true" className="text-2xl">⏳</span>
      <div>
        <p className="font-semibold">Pending Admin Approval</p>
        <p className="text-sm">
          An administrator checks every clinic before it can post requests. This keeps dog owners
          safe. You can still correct your details below. You will be able to post requests as soon
          as your clinic is approved.
        </p>
      </div>
    </div>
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
      console.error('Error saving clinic:', err);
      setApiError(
        apiErrorMessage(err, 'We could not save your clinic. Please check the details and try again.')
      );
    }
  };

  const fillCurrentCoordinates = () => {
    setGeoMessage(null);
    if (!navigator.geolocation) {
      setGeoMessage('Your browser cannot share its location. Please enter the coordinates by hand.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValue('latitude', pos.coords.latitude.toFixed(6), { shouldValidate: true });
        setValue('longitude', pos.coords.longitude.toFixed(6), { shouldValidate: true });
        setGeoMessage('Coordinates filled in from your current location.');
      },
      () => setGeoMessage('We could not read your location. Please allow access or enter it by hand.')
    );
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="card space-y-4" noValidate>
      {apiError && (
        <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-input text-red-700">
          <span aria-hidden="true">⚠️ </span>
          {apiError}
        </div>
      )}
      {saved && clinic && (
        <div role="status" className="p-4 bg-green-50 border border-green-200 rounded-input text-green-800">
          <span aria-hidden="true">✅ </span>
          Clinic details saved.
        </div>
      )}

      <Input id="clinic-name" label="Clinic name" autoComplete="organization"
        error={errors.name?.message} {...register('name')} />
      <Input id="clinic-address" label="Street address" autoComplete="street-address"
        error={errors.address?.message} {...register('address')} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input id="clinic-city" label="City" autoComplete="address-level2"
          error={errors.city?.message} {...register('city')} />
        <Input id="clinic-postal-code" label="Postal code" autoComplete="postal-code"
          error={errors.postal_code?.message} {...register('postal_code')} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input id="clinic-phone" label="Phone" type="tel" autoComplete="tel"
          error={errors.phone?.message} {...register('phone')} />
        <Input id="clinic-email" label="Clinic email" type="email" autoComplete="email"
          error={errors.email?.message} {...register('email')} />
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-text-dark">Location on the map (optional)</legend>
        <p className="text-sm text-text-light">
          Coordinates help dog owners find requests close to them.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input id="clinic-latitude" label="Latitude" inputMode="decimal" placeholder="e.g., 52.520008"
            error={errors.latitude?.message} {...register('latitude')} />
          <Input id="clinic-longitude" label="Longitude" inputMode="decimal" placeholder="e.g., 13.404954"
            error={errors.longitude?.message} {...register('longitude')} />
        </div>
        <Button type="button" variant="secondary" className="min-h-[44px]" onClick={fillCurrentCoordinates}>
          📍 Use current clinic coordinates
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
          Back to dashboard
        </Link>
        <Button type="submit" className="min-h-[44px]" disabled={isSubmitting} fullWidth>
          {isSubmitting ? 'Saving…' : clinic ? 'Save changes' : 'Register clinic'}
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
        console.error('Error loading clinic profile:', err);
        if (!cancelled) setLoadError('We could not load your clinic. Please refresh the page.');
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
          <div className="flex items-center justify-center py-20" role="status">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary-blue border-r-transparent" aria-hidden="true"></div>
            <p className="ml-4 text-text-light">Loading clinic profile...</p>
          </div>
        ) : loadError ? (
          <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-input text-red-700">
            <span aria-hidden="true">⚠️ </span>
            {loadError}
          </div>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="text-3xl font-bold text-text-dark mb-2">
                {clinic ? 'Clinic Profile' : 'Register Your Veterinary Clinic'}
              </h1>
              <p className="text-text-light">
                {clinic
                  ? 'Review and update how your clinic appears to dog owners.'
                  : 'Tell us about your clinic. An administrator will review it before you can post blood donation requests.'}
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
