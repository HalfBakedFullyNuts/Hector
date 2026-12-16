/**
 * Register Page
 * User registration page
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
const registerSchema = z
  .object({
    email: z.string().email('Bitte geben Sie eine gültige E-Mail-Adresse ein'),
    password: z
      .string()
      .min(8, 'Das Passwort muss mindestens 8 Zeichen lang sein')
      .regex(/[A-Z]/, 'Das Passwort muss mindestens einen Großbuchstaben enthalten')
      .regex(/[a-z]/, 'Das Passwort muss mindestens einen Kleinbuchstaben enthalten')
      .regex(/[0-9]/, 'Das Passwort muss mindestens eine Ziffer enthalten'),
    confirmPassword: z.string(),
    role: z.nativeEnum(UserRole),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Die Passwörter stimmen nicht überein',
    path: ['confirmPassword'],
  });

type RegisterFormData = z.infer<typeof registerSchema>;

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { register: registerUser, user } = useAuth();
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      role: UserRole.DOG_OWNER,
    },
  });

  // Redirect if already logged in
  React.useEffect(() => {
    if (user) {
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

  const onSubmit = async (data: RegisterFormData) => {
    try {
      setApiError(null);
      await registerUser({
        email: data.email,
        password: data.password,
        role: data.role,
      });
      // Navigation happens in useEffect above after auto-login
    } catch (error) {
      setApiError(
        apiErrorMessage(error, 'Die Registrierung ist fehlgeschlagen. Bitte versuchen Sie es erneut.')
      );
    }
  };

  return (
    <div className="min-h-screen bg-base-off-white flex items-center justify-center p-4">
      <div className="card max-w-md w-full">
        <div className="text-center mb-6">
          <h1 className="text-3xl font-bold text-text-dark mb-2">
            Werden Sie Teil von Hector
          </h1>
          <p className="text-text-light">
            Erstellen Sie ein Konto, um loszulegen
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
            placeholder="Sicheres Passwort erstellen"
            error={errors.password?.message}
            {...register('password')}
          />

          <Input
            label="Passwort bestätigen"
            type="password"
            placeholder="Passwort wiederholen"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />

          <div className="w-full">
            <label
              htmlFor="role"
              className="block text-sm font-medium text-text-dark mb-1.5"
            >
              Ich bin …
            </label>
            <select
              id="role"
              className="input"
              {...register('role')}
            >
              <option value={UserRole.DOG_OWNER}>Hundehalter:in</option>
              <option value={UserRole.CLINIC_STAFF}>Tierklinik / Tierarztpraxis</option>
            </select>
            {errors.role && (
              <p className="mt-1.5 text-sm text-red-600" role="alert">{errors.role.message}</p>
            )}
          </div>

          <Button type="submit" fullWidth disabled={isSubmitting}>
            {isSubmitting ? 'Konto wird erstellt …' : 'Konto erstellen'}
          </Button>
        </form>

        <div className="mt-6 text-center">
          <p className="text-text-light">
            Bereits ein Konto?{' '}
            <Link
              to="/login"
              className="text-primary-blue-text hover:text-primary-blue-dark font-medium"
            >
              Hier anmelden
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;
