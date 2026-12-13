/**
 * Login Page
 * User authentication page
 */

import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { AlertBanner } from '../../components/common/AlertBanner';
import { apiErrorMessage } from '../../utils/apiError';
import { UserRole } from '../../types/auth';

// Validation schema
const loginSchema = z.object({
  email: z.string().email('Bitte geben Sie eine gültige E-Mail-Adresse ein'),
  password: z.string().min(1, 'Bitte geben Sie Ihr Passwort ein'),
});

type LoginFormData = z.infer<typeof loginSchema>;

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login, user } = useAuth();
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  // Redirect if already logged in
  React.useEffect(() => {
    if (user) {
      // Redirect based on role
      switch (user.role) {
        case UserRole.ADMIN:
          navigate('/manage');
          break;
        case UserRole.CLINIC_STAFF:
          navigate('/clinic');
          break;
        case UserRole.DOG_OWNER:
          navigate('/owner');
          break;
        default:
          navigate('/');
      }
    }
  }, [user, navigate]);

  const onSubmit = async (data: LoginFormData) => {
    try {
      setApiError(null);
      await login(data);
      // Navigation happens in useEffect above
    } catch (error) {
      setApiError(
        apiErrorMessage(
          error,
          'Die Anmeldung ist fehlgeschlagen. Bitte prüfen Sie Ihre Zugangsdaten und versuchen Sie es erneut.'
        )
      );
    }
  };

  return (
    <div className="min-h-screen bg-base-off-white flex items-center justify-center p-4">
      <div className="card max-w-md w-full">
        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold text-text-dark mb-2">
            Willkommen bei Hector
          </h1>
          <p className="text-text-light">
            Melden Sie sich an, um auf Ihre Übersicht zuzugreifen
          </p>
        </div>

        {apiError && (
          <AlertBanner variant="error" className="mb-4">
            {apiError}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input
            label="E-Mail-Adresse"
            type="email"
            placeholder="ihre.email@beispiel.de"
            error={errors.email?.message}
            {...register('email')}
          />

          <Input
            label="Passwort"
            type="password"
            placeholder="Ihr Passwort eingeben"
            error={errors.password?.message}
            {...register('password')}
          />

          <div className="text-right">
            <Link
              to="/forgot-password"
              className="text-sm text-primary-blue-text hover:text-primary-blue-dark"
            >
              Passwort vergessen?
            </Link>
          </div>

          <Button type="submit" fullWidth disabled={isSubmitting}>
            {isSubmitting ? 'Anmeldung läuft …' : 'Anmelden'}
          </Button>
        </form>

        <div className="mt-6 text-center space-y-2">
          <p className="text-text-light">
            Noch kein Konto?{' '}
            <Link
              to="/register"
              className="text-primary-blue-text hover:text-primary-blue-dark font-medium"
            >
              Hier registrieren
            </Link>
          </p>
          <p>
            <Link
              to="/"
              className="text-sm text-text-placeholder hover:text-text-light"
            >
              &larr; Zurück zur Startseite
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
