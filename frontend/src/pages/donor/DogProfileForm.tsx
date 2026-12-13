/**
 * Hundeprofil-Formular
 * Hundeprofil anlegen oder bearbeiten; inkl. Foto-Upload (T-1001)
 */

import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { Input } from '../../components/common/Input';
import { Select } from '../../components/common/Select';
import { Textarea } from '../../components/common/Textarea';
import { Button } from '../../components/common/Button';
import { AlertBanner } from '../../components/common/AlertBanner';
import { LoadingState } from '../../components/common/LoadingState';
import { dogService } from '../../services/dogService';
import { apiErrorMessage } from '../../utils/apiError';
import { formatBloodType, formatDogSex } from '../../utils/formatters';
import { BloodType, DogSex } from '../../types/dog';

// Validierungsschema
const dogProfileSchema = z.object({
  name: z.string().min(1, 'Bitte geben Sie den Namen Ihres Hundes an.').max(100, 'Der Name ist zu lang.'),
  breed: z.string().max(100, 'Die Rassebezeichnung ist zu lang.').optional(),
  date_of_birth: z.string().min(1, 'Bitte geben Sie das Geburtsdatum an.').refine(
    (dateStr) => {
      const date = new Date(dateStr);
      const today = new Date();
      const ageInYears = (today.getTime() - date.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
      return ageInYears >= 1;
    },
    { message: 'Ihr Hund muss mindestens 1 Jahr alt sein.' }
  ).refine(
    (dateStr) => {
      const date = new Date(dateStr);
      const today = new Date();
      const ageInYears = (today.getTime() - date.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
      return ageInYears <= 8;
    },
    { message: 'Ihr Hund muss höchstens 8 Jahre alt sein, um spendeberechtigt zu sein.' }
  ),
  weight_kg: z.coerce
    .number()
    .min(25, 'Ihr Hund muss mindestens 25 kg wiegen, um spendeberechtigt zu sein.')
    .max(100, 'Das Gewicht erscheint ungewöhnlich hoch. Bitte prüfen Sie die Angabe.'),
  sex: z.nativeEnum(DogSex),
  blood_type: z.string().optional(),
  medical_notes: z.string().max(2000, 'Die Gesundheitshinweise sind zu lang.').optional(),
});

type DogProfileFormData = z.infer<typeof dogProfileSchema>;

/** Deutsche Bezeichnung einer Blutgruppe; übernimmt formatBloodType und übersetzt Reste */
const blutgruppeLabel = (bt: string): string =>
  formatBloodType(bt).replace(/POSITIVE$/, 'positiv').replace(/NEGATIVE$/, 'negativ');

export const DogProfileForm: React.FC = () => {
  const navigate = useNavigate();
  const { dogId } = useParams<{ dogId: string }>();
  const isEditMode = !!dogId;

  const [loading, setLoading] = useState(isEditMode);
  const [apiError, setApiError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isAvailable, setIsAvailable] = useState(true);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
    watch,
  } = useForm<DogProfileFormData>({
    resolver: zodResolver(dogProfileSchema) as never,
    defaultValues: {
      name: '',
      breed: '',
      date_of_birth: '',
      weight_kg: 25,
      sex: DogSex.MALE,
      blood_type: '',
      medical_notes: '',
    },
  });

  // Geburtsdatum beobachten, um Spendetauglichkeit anzuzeigen
  const dateOfBirth = watch('date_of_birth');
  const weightKg = watch('weight_kg');

  // Spendetauglichkeit berechnen
  const eligibilityInfo = React.useMemo(() => {
    if (!dateOfBirth || !weightKg) return null;

    const birthDate = new Date(dateOfBirth);
    const today = new Date();
    const ageInYears = (today.getTime() - birthDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000);

    const issues: string[] = [];
    if (ageInYears < 1) issues.push('Zu jung (mindestens 1 Jahr)');
    if (ageInYears > 8) issues.push('Zu alt (höchstens 8 Jahre)');
    if (weightKg < 25) issues.push('Zu leicht (mindestens 25 kg)');

    return {
      ageInYears: Math.floor(ageInYears * 10) / 10,
      eligible: issues.length === 0,
      issues,
    };
  }, [dateOfBirth, weightKg]);

  const loadDogData = React.useCallback(async (id: string) => {
    try {
      setLoading(true);
      const dog = await dogService.getDogById(id);
      reset({
        name: dog.name,
        breed: dog.breed ?? '',
        date_of_birth: dog.date_of_birth,
        weight_kg: dog.weight_kg,
        sex: dog.sex,
        blood_type: dog.blood_type ?? '',
        medical_notes: dog.medical_notes ?? '',
      });
      setIsAvailable(dog.is_available_for_donation);
      setExistingPhotoUrl(dog.photo_url);
    } catch (err) {
      console.error('Fehler beim Laden des Hundeprofils:', err);
      setApiError(apiErrorMessage(err, 'Das Hundeprofil konnte nicht geladen werden. Bitte versuchen Sie es erneut.'));
    } finally {
      setLoading(false);
    }
  }, [reset]);

  useEffect(() => {
    if (isEditMode && dogId) {
      void loadDogData(dogId);
    }
  }, [isEditMode, dogId, loadDogData]);

  const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const onSubmit = async (data: DogProfileFormData) => {
    try {
      setApiError(null);
      setSuccessMessage(null);

      const submitData = {
        name: data.name,
        breed: data.breed || undefined,
        date_of_birth: data.date_of_birth,
        weight_kg: Number(data.weight_kg),
        sex: data.sex,
        blood_type: (data.blood_type || undefined) as never,
        medical_notes: data.medical_notes || undefined,
      };

      let savedDogId = dogId;
      if (isEditMode && dogId) {
        await dogService.updateDog(dogId, submitData);
        setSuccessMessage('Hundeprofil wurde erfolgreich aktualisiert!');
      } else {
        const created = await dogService.createDog(submitData);
        savedDogId = created.id;
        setSuccessMessage('Hundeprofil wurde erfolgreich angelegt!');
      }

      if (photoFile && savedDogId) {
        await dogService.uploadPhoto(savedDogId, photoFile);
      }

      // Nach kurzer Pause zur Übersicht weiterleiten
      setTimeout(() => {
        navigate('/owner');
      }, 1500);
    } catch (err: unknown) {
      console.error('Fehler beim Speichern des Hundeprofils:', err);
      setApiError(
        apiErrorMessage(err, 'Das Hundeprofil konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.')
      );
    }
  };

  const handleDelete = async () => {
    if (!dogId) return;
    setDeleting(true);
    setApiError(null);
    try {
      await dogService.deleteDog(dogId);
      navigate('/owner');
    } catch (err) {
      console.error('Fehler beim Löschen des Hundeprofils:', err);
      setApiError(apiErrorMessage(err, 'Das Hundeprofil konnte nicht gelöscht werden. Bitte versuchen Sie es erneut.'));
    } finally {
      setDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  // Blutgruppen-Optionen
  const bloodTypeOptions = [
    { value: '', label: 'Unbekannt / Nicht getestet' },
    ...Object.values(BloodType)
      .filter((bt) => bt !== BloodType.UNKNOWN)
      .map((bt) => ({ value: bt, label: blutgruppeLabel(bt) })),
  ];

  const sexOptions = [
    { value: DogSex.MALE, label: formatDogSex(DogSex.MALE) },
    { value: DogSex.FEMALE, label: formatDogSex(DogSex.FEMALE) },
  ];

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center min-h-screen">
          <LoadingState label="Hundeprofil wird geladen…" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8 max-w-3xl mx-auto">
        {/* Kopfzeile */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-text-dark mb-2">
            {isEditMode ? 'Hundeprofil bearbeiten' : 'Neuen Hund anlegen'}
          </h1>
          <p className="text-text-light">
            {isEditMode
              ? 'Aktualisieren Sie die Angaben Ihres Hundes, damit alles aktuell bleibt'
              : 'Hinterlegen Sie die Angaben Ihres Hundes und helfen Sie mit, Leben zu retten'}
          </p>
        </div>

        {/* Erfolgsmeldung */}
        {successMessage && (
          <AlertBanner variant="success" className="mb-6">
            {successMessage}
          </AlertBanner>
        )}

        {/* Fehlermeldung */}
        {apiError && (
          <AlertBanner variant="error" className="mb-6">
            {apiError}
          </AlertBanner>
        )}

        {/* Formular */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {/* Grunddaten */}
          <div className="card">
            <h2 className="text-xl font-semibold text-text-dark mb-4">
              Grunddaten
            </h2>

            <div className="space-y-4">
              <Input
                label="Name Ihres Hundes"
                placeholder="z. B. Max, Bella, Charlie"
                error={errors.name?.message}
                {...register('name')}
              />

              <Input
                label="Rasse"
                placeholder="z. B. Golden Retriever, Mischling"
                error={errors.breed?.message}
                {...register('breed')}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Geburtsdatum"
                  type="date"
                  error={errors.date_of_birth?.message}
                  {...register('date_of_birth')}
                />

                <Input
                  label="Gewicht (kg)"
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="25"
                  error={errors.weight_kg?.message}
                  {...register('weight_kg')}
                />
              </div>

              <Select
                label="Geschlecht"
                options={sexOptions}
                error={errors.sex?.message}
                {...register('sex')}
              />

              {/* Hinweis zur Spendetauglichkeit */}
              {eligibilityInfo && (
                <div
                  className={`p-3 rounded-input text-sm ${eligibilityInfo.eligible
                    ? 'bg-green-50 border border-green-200 text-green-700'
                    : 'bg-yellow-50 border border-yellow-200 text-yellow-700'
                    }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-medium">
                      {eligibilityInfo.eligible
                        ? '✅ Spendetauglich'
                        : '⚠️ Derzeit nicht spendetauglich'}
                    </span>
                    <span className="text-xs">
                      (Alter: {eligibilityInfo.ageInYears} Jahre, Gewicht: {weightKg} kg)
                    </span>
                  </div>
                  {eligibilityInfo.issues.length > 0 && (
                    <ul className="text-xs mt-2 ml-4 list-disc">
                      {eligibilityInfo.issues.map((issue, idx) => (
                        <li key={idx}>{issue}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Medizinische Angaben */}
          <div className="card">
            <h2 className="text-xl font-semibold text-text-dark mb-4">
              Medizinische Angaben
            </h2>

            <div className="space-y-4">
              <Select
                label="Blutgruppe"
                options={bloodTypeOptions}
                error={errors.blood_type?.message}
                {...register('blood_type')}
              />

              <Textarea
                label="Gesundheitshinweise (optional)"
                placeholder="Vorerkrankungen, Medikamente oder besondere Hinweise…"
                rows={4}
                error={errors.medical_notes?.message}
                {...register('medical_notes')}
              />
            </div>
          </div>

          {/* Verfügbarkeit */}
          <div className="card">
            <h2 className="text-xl font-semibold text-text-dark mb-4">
              Verfügbarkeit für Spenden
            </h2>

            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                id="is_available"
                checked={isAvailable}
                onChange={(e) => setIsAvailable(e.target.checked)}
                className="mt-1 h-4 w-4 text-primary-blue-text focus:ring-primary-blue border-gray-300 rounded"
              />
              <div>
                <label
                  htmlFor="is_available"
                  className="font-medium text-text-dark cursor-pointer"
                >
                  Für Blutspenden verfügbar
                </label>
                <p className="text-sm text-text-light mt-1">
                  Aktivieren Sie diese Option, wenn Ihr Hund derzeit Blut spenden kann.
                  Sie können die Einstellung jederzeit ändern.
                </p>
              </div>
            </div>
          </div>

          {/* Foto-Upload (T-1001) */}
          <div className="card">
            <h2 className="text-xl font-semibold text-text-dark mb-4">Foto</h2>

            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="w-32 h-32 bg-base-off-white rounded-input flex items-center justify-center overflow-hidden shrink-0">
                {photoPreview || existingPhotoUrl ? (
                  <img
                    src={photoPreview ?? existingPhotoUrl ?? ''}
                    alt="Foto Ihres Hundes"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span aria-hidden="true" className="text-5xl">📷</span>
                )}
              </div>

              <div className="flex-1 w-full">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png"
                  className="hidden"
                  aria-label="Foto Ihres Hundes auswählen"
                  onChange={handlePhotoChange}
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Foto auswählen
                </Button>
                <p className="text-xs text-text-light mt-2">
                  JPEG oder PNG, bis 5 MB, maximal 2000×2000 Pixel.
                </p>
                {photoFile && (
                  <p className="text-xs text-green-700 mt-1">
                    Ausgewählt: {photoFile.name} ({Math.round(photoFile.size / 1024)} KB)
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Löschen (nur im Bearbeiten-Modus) */}
          {isEditMode && (
            <div className="card">
              <h2 className="text-xl font-semibold text-text-dark mb-4">Hundeprofil löschen</h2>
              {showDeleteConfirm ? (
                <div className="p-4 rounded-input bg-red-50 border border-red-200">
                  <p className="text-sm text-red-700 mb-3">
                    Möchten Sie dieses Hundeprofil wirklich löschen? Dieser Schritt kann nicht rückgängig gemacht werden.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <Button type="button" onClick={() => void handleDelete()} disabled={deleting}>
                      {deleting ? 'Wird gelöscht…' : 'Ja, löschen'}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setShowDeleteConfirm(false)}
                      disabled={deleting}
                    >
                      Abbrechen
                    </Button>
                  </div>
                </div>
              ) : (
                <Button type="button" variant="secondary" onClick={() => setShowDeleteConfirm(true)}>
                  Hund löschen
                </Button>
              )}
            </div>
          )}

          {/* Formular-Aktionen */}
          <div className="flex flex-col sm:flex-row gap-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => navigate('/owner')}
              disabled={isSubmitting}
            >
              Abbrechen
            </Button>
            <Button type="submit" disabled={isSubmitting} fullWidth>
              {isSubmitting
                ? 'Speichern…'
                : isEditMode
                  ? 'Hundeprofil aktualisieren'
                  : 'Hundeprofil anlegen'}
            </Button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
};

export default DogProfileForm;
