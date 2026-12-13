/**
 * Reset Password Page (T-1008)
 */

import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { AlertBanner } from '../../components/common/AlertBanner';
import { authService } from '../../services/authService';
import { apiErrorMessage } from '../../utils/apiError';

export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const passwordValid =
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /\d/.test(password);

  const mismatch = confirm.length > 0 && confirm !== password;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || !passwordValid || mismatch) return;
    setSubmitting(true);
    setError(null);
    try {
      await authService.resetPassword(token, password);
      navigate('/login', { state: { resetSuccess: true } });
    } catch (err: unknown) {
      console.error(err);
      setError(
        apiErrorMessage(
          err,
          'Das Passwort konnte nicht zurückgesetzt werden. Der Link ist möglicherweise abgelaufen.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-base-off-white">
      <div className="card w-full max-w-md p-8">
        <h1 className="text-2xl font-bold text-text-dark mb-2">Neues Passwort festlegen</h1>
        <p className="text-text-light mb-6">
          Fügen Sie Ihr Zurücksetz-Token ein und wählen Sie ein neues Passwort.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Zurücksetz-Token"
            placeholder="Aus Ihrer E-Mail"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            required
          />
          <Input
            label="Neues Passwort"
            type="password"
            placeholder="Mind. 8 Zeichen, Groß- und Kleinbuchstaben, Ziffer"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={
              password.length > 0 && !passwordValid
                ? 'Mindestens 8 Zeichen mit Groß- und Kleinbuchstaben sowie einer Ziffer'
                : undefined
            }
            required
          />
          <Input
            label="Neues Passwort bestätigen"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={mismatch ? 'Die Passwörter stimmen nicht überein' : undefined}
            required
          />

          {error && (
            <AlertBanner variant="error">
              {error}
            </AlertBanner>
          )}

          <Button
            type="submit"
            disabled={submitting || !token || !passwordValid || Boolean(mismatch)}
            fullWidth
          >
            {submitting ? 'Wird aktualisiert …' : 'Passwort aktualisieren'}
          </Button>

          <Link
            to="/login"
            className="block text-center text-primary-blue-text text-sm font-medium hover:underline"
          >
            ← Zurück zur Anmeldung
          </Link>
        </form>
      </div>
    </div>
  );
};

export default ResetPasswordPage;
