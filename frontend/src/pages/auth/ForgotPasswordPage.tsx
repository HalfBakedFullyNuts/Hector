/**
 * Forgot Password Page (T-1008)
 */

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { AlertBanner } from '../../components/common/AlertBanner';
import { authService } from '../../services/authService';
import { apiErrorMessage } from '../../utils/apiError';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!email) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await authService.forgotPassword(email);
      setSent(true);
      // Log mode surfaces the token so the flow is testable without SMTP
      if (result.dev_token) setDevToken(result.dev_token);
    } catch (err) {
      console.error(err);
      setError(
        apiErrorMessage(err, 'Etwas ist schiefgelaufen. Bitte versuchen Sie es erneut.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-base-off-white">
      <div className="card w-full max-w-md p-8">
        <h1 className="text-2xl font-bold text-text-dark mb-2">Passwort vergessen?</h1>
        <p className="text-text-light mb-6">
          Geben Sie die E-Mail-Adresse Ihres Kontos ein und wir senden Ihnen einen Link
          zum Zurücksetzen.
        </p>

        {sent ? (
          <div className="space-y-4">
            <AlertBanner variant="success">
              Falls diese E-Mail-Adresse existiert, wurde ein Link zum Zurücksetzen
              gesendet. Er ist eine Stunde gültig.
            </AlertBanner>
            {devToken && (
              <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-input text-xs text-yellow-800 break-all">
                Entwicklungsmodus-Token (kein SMTP konfiguriert): <strong>{devToken}</strong>
              </div>
            )}
            <Link to="/login" className="block text-center text-primary-blue-text font-medium hover:underline">
              ← Zurück zur Anmeldung
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="E-Mail-Adresse"
              type="email"
              placeholder="ihre.email@beispiel.de"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            {error && (
              <AlertBanner variant="error">
                {error}
              </AlertBanner>
            )}
            <Button type="submit" disabled={submitting} fullWidth>
              {submitting ? 'Wird gesendet …' : 'Link zum Zurücksetzen senden'}
            </Button>
            <Link
              to="/login"
              className="block text-center text-primary-blue-text text-sm font-medium hover:underline"
            >
              ← Zurück zur Anmeldung
            </Link>
          </form>
        )}
      </div>
    </div>
  );
};

export default ForgotPasswordPage;
