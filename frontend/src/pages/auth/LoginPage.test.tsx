/**
 * LoginPage tests: form validation, submit wiring, API error display (T-900)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    login: mocks.login,
    user: null,
    loading: false,
  }),
}));

import { LoginPage } from './LoginPage';

const renderPage = () =>
  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe('LoginPage', () => {
  it('renders email/password fields, sign-in button and helper links', () => {
    renderPage();

    expect(screen.getByLabelText('E-Mail-Adresse')).toBeInTheDocument();
    expect(screen.getByLabelText('Passwort')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anmelden' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Passwort vergessen?' })).toHaveAttribute(
      'href',
      '/forgot-password'
    );
    expect(screen.getByRole('link', { name: 'Hier registrieren' })).toHaveAttribute(
      'href',
      '/register'
    );
  });

  it('shows validation errors and does not call login on empty submit', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole('button', { name: 'Anmelden' }));

    expect(
      await screen.findByText('Bitte geben Sie eine gültige E-Mail-Adresse ein')
    ).toBeInTheDocument();
    expect(await screen.findByText('Bitte geben Sie Ihr Passwort ein')).toBeInTheDocument();
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it('submits credentials to login() with a valid form', async () => {
    mocks.login.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('E-Mail-Adresse'), 'owner@example.com');
    await user.type(screen.getByLabelText('Passwort'), 'secret123');
    await user.click(screen.getByRole('button', { name: 'Anmelden' }));

    expect(mocks.login).toHaveBeenCalledWith({
      email: 'owner@example.com',
      password: 'secret123',
    });
  });

  it('displays the translated API error message when login fails', async () => {
    mocks.login.mockRejectedValue({
      response: { data: { detail: 'Invalid email or password' } },
    });
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('E-Mail-Adresse'), 'owner@example.com');
    await user.type(screen.getByLabelText('Passwort'), 'wrong-pass');
    await user.click(screen.getByRole('button', { name: 'Anmelden' }));

    expect(
      await screen.findByText('E-Mail-Adresse oder Passwort ist ungültig.')
    ).toBeInTheDocument();
  });
});
