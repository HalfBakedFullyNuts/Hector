/**
 * Owner Profile Page
 * Dog owners set their city (used for local match emails) and optional coordinates.
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { useAuth } from '../../hooks/useAuth';
import { authService } from '../../services/authService';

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
      setGeoMessage('Your browser cannot share its location. You can still save just your city.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        });
        setGeoMessage('Location found. Select "Save profile" to keep it.');
      },
      () => setGeoMessage('We could not read your location. Please allow access and try again.')
    );
  };

  const handleClearCoords = () => {
    setCoords(null);
    setSaved(false);
    setGeoMessage('Coordinates removed. Select "Save profile" to keep this change.');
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
      console.error('Error saving profile:', err);
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'We could not save your profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="p-4 md:p-8 max-w-2xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-text-dark mb-2">My Profile</h1>
          <p className="text-text-light">
            Tell us where you live. We use your city to email you about blood requests near you.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="card space-y-5" noValidate>
          {error && (
            <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-input text-red-700">
              <span aria-hidden="true">⚠️ </span>
              {error}
            </div>
          )}
          {saved && (
            <div role="status" className="p-4 bg-green-50 border border-green-200 rounded-input text-green-800">
              <span aria-hidden="true">✅ </span>
              Profile saved.
            </div>
          )}

          <Input
            id="owner-city"
            label="City"
            autoComplete="address-level2"
            maxLength={100}
            placeholder="e.g., Berlin"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setSaved(false);
            }}
          />

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-text-dark">Exact location (optional)</legend>
            <p className="text-sm text-text-light">
              Saving your location lets Browse Requests sort by distance.
            </p>
            <p className="text-sm text-text-dark" aria-live="polite">
              {coords
                ? `📍 Saved location: ${coords.latitude}, ${coords.longitude}`
                : 'No location saved.'}
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Button type="button" variant="secondary" className="min-h-[44px]" onClick={handleUseLocation}>
                📍 Use my current location
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="min-h-[44px]"
                onClick={handleClearCoords}
                disabled={!coords}
              >
                Clear coordinates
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
              Back to dashboard
            </Link>
            <Button type="submit" className="min-h-[44px]" disabled={saving} fullWidth>
              {saving ? 'Saving…' : 'Save profile'}
            </Button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
};

export default OwnerProfilePage;
