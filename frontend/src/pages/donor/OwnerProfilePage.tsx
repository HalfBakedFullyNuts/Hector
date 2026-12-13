/**
 * Standort & Profil (Hundehalter:in)
 * Hundehalter:innen hinterlegen ihre Stadt (für lokale Benachrichtigungs-E-Mails)
 * und optional Koordinaten.
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { AlertBanner } from '../../components/common/AlertBanner';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { useAuth } from '../../hooks/useAuth';
import { authService } from '../../services/authService';
import { apiErrorMessage } from '../../utils/apiError';

type Coords = { latitude: number; longitude: number } | null;

export const OwnerProfilePage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const [city, setCity] = useState(user?.city ?? '');
  const [coords, setCoords] = useState<Coords>(
    typeof user?.latitude === 'number' && typeof user?.longitude === 'number'
      ? { latitude: user.latitude, longitude: user.longitude }
      : null
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  const handleUseLocation = () => {
    setGeoMessage(null);
    setSaved(false);
    if (!navigator.geolocation) {
      setGeoMessage('Ihr Browser kann den Standort nicht teilen. Sie können auch nur Ihre Stadt speichern.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        });
        setGeoMessage('Standort gefunden. Wählen Sie „Profil speichern“, um ihn zu übernehmen.');
      },
      () => setGeoMessage('Wir konnten Ihren Standort nicht ermitteln. Bitte erlauben Sie den Zugriff und versuchen Sie es erneut.')
    );
  };

  const handleClearCoords = () => {
    setCoords(null);
    setSaved(false);
    setGeoMessage('Koordinaten entfernt. Wählen Sie „Profil speichern“, um die Änderung zu übernehmen.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await authService.updateProfile({
        city: city.trim() || null,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
      });
      await refreshUser?.();
      setSaved(true);
    } catch (err) {
      console.error('Fehler beim Speichern des Profils:', err);
      setError(apiErrorMessage(err, 'Ihr Profil konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8 max-w-2xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-text-dark mb-2">Standort &amp; Profil</h1>
          <p className="text-text-light">
            Hinterlegen Sie Ihre Stadt. Wir informieren Sie per E-Mail über Blutspendeanfragen in Ihrer Nähe.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="card space-y-5" noValidate>
          {error && (
            <AlertBanner variant="error">{error}</AlertBanner>
          )}
          {saved && (
            <AlertBanner variant="success">Profil gespeichert.</AlertBanner>
          )}

          <Input
            id="owner-city"
            label="Stadt"
            autoComplete="address-level2"
            maxLength={100}
            placeholder="z. B. Berlin"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setSaved(false);
            }}
          />

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-text-dark">Genauer Standort (optional)</legend>
            <p className="text-sm text-text-light">
              Mit Ihrem Standort kann die Anfragen-Suche nach Entfernung sortieren.
            </p>
            <p className="text-sm text-text-dark" aria-live="polite">
              {coords
                ? `📍 Gespeicherter Standort: ${coords.latitude}, ${coords.longitude}`
                : 'Kein Standort gespeichert.'}
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Button type="button" variant="secondary" className="min-h-[44px]" onClick={handleUseLocation}>
                📍 Aktuellen Standort verwenden
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="min-h-[44px]"
                onClick={handleClearCoords}
                disabled={!coords}
              >
                Koordinaten löschen
              </Button>
            </div>
            {geoMessage && (
              <p role="status" className="text-sm text-text-light">{geoMessage}</p>
            )}
          </fieldset>

          <div className="flex flex-col sm:flex-row gap-4 pt-2">
            <Link
              to="/owner"
              className="btn-secondary min-h-[44px] inline-flex items-center justify-center text-center"
            >
              Zurück zur Übersicht
            </Link>
            <Button type="submit" className="min-h-[44px]" disabled={saving} fullWidth>
              {saving ? 'Speichern…' : 'Profil speichern'}
            </Button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
};

export default OwnerProfilePage;
