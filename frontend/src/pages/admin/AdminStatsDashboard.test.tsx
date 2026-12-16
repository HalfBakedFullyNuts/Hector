/**
 * AdminStatsDashboard-Tests: KPI-Darstellung + Datumsbereichs-Presets (T-703/T-910)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { render, screen, fireEvent } from '@testing-library/react';

import userEvent from '@testing-library/user-event';

import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  getStats: vi.fn(),
}));

vi.mock('../../services/adminService', () => ({
  adminService: {
    getStats: mocks.getStats,
  },
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', email: 'admin@hector.test', role: 'admin' },
    loading: false,
    logout: vi.fn(),
  }),
}));

import { AdminStatsDashboard } from './AdminStatsDashboard';

import type { PlatformStatistics } from '../../types/admin';

const stats: PlatformStatistics = {
  total_users: 42,
  users_by_role: { dog_owner: 30, clinic_staff: 10, admin: 2 },
  total_dogs: 25,
  total_clinics: 12,
  approved_clinics: 9,
  pending_clinics: 3,
  total_requests: 17,
  requests_by_status: { open: 5, fulfilled: 12 },
  total_responses: 33,
  responses_by_status: { accepted: 20, declined: 13 },
  successful_donations_this_month: 6,
};

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminStatsDashboard />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getStats.mockResolvedValue(stats);
});

describe('AdminStatsDashboard', () => {
  it('rendert KPI-Karten und Aufschlüsselungen aus getStats', async () => {
    renderPage();

    expect(await screen.findByLabelText('Benutzer gesamt: 42')).toBeInTheDocument();
    expect(screen.getByLabelText('Spenderhunde: 25')).toBeInTheDocument();
    expect(screen.getByLabelText('Tierkliniken: 12')).toBeInTheDocument();
    expect(screen.getByLabelText('Erfolgreiche Spenden: 6')).toBeInTheDocument();
    expect(screen.getByText('9 freigegeben · 3 ausstehend')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Hundehalter:in: 30' })).toBeInTheDocument();
    expect(mocks.getStats).toHaveBeenCalledWith({});
  });

  it('wendet das Preset "Letzte 7 Tage" mit sauberen ISO-Parametern an', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByLabelText('Benutzer gesamt: 42');
    mocks.getStats.mockClear();

    await user.click(screen.getByRole('button', { name: 'Letzte 7 Tage' }));

    expect(mocks.getStats).toHaveBeenCalledTimes(1);
    const arg = mocks.getStats.mock.calls[0][0] as { start_date?: string; end_date?: string };
    const start = new Date(arg.start_date ?? '');
    const end = new Date(arg.end_date ?? '');
    expect(Number.isNaN(start.getTime())).toBe(false);
    expect(Number.isNaN(end.getTime())).toBe(false);
    expect(end.getTime()).toBeGreaterThan(start.getTime());
    const span = end.getTime() - start.getTime();
    expect(span).toBeLessThanOrEqual(7 * 24 * 60 * 60 * 1000);
    expect(span).toBeGreaterThan(7 * 24 * 60 * 60 * 1000 - 60_000);
    expect(screen.getByRole('button', { name: 'Letzte 7 Tage' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('"Dieser Monat" beginnt am ersten Tag des aktuellen Monats', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByLabelText('Benutzer gesamt: 42');
    mocks.getStats.mockClear();

    await user.click(screen.getByRole('button', { name: 'Dieser Monat' }));

    const arg = mocks.getStats.mock.calls[0][0] as { start_date?: string };
    const start = new Date(arg.start_date ?? '');
    const now = new Date();
    expect(start.getFullYear()).toBe(now.getFullYear());
    expect(start.getMonth()).toBe(now.getMonth());
    expect(start.getDate()).toBe(1);
  });

  it('wendet einen individuellen Datumsbereich als saubere ISO-Zeitstempel an', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByLabelText('Benutzer gesamt: 42');
    mocks.getStats.mockClear();

    fireEvent.change(screen.getByLabelText('Von'), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-11-30' } });
    await user.click(screen.getByRole('button', { name: 'Zeitraum anwenden' }));

    expect(mocks.getStats).toHaveBeenCalledWith({
      start_date: new Date('2026-11-01T00:00:00').toISOString(),
      end_date: new Date('2026-11-30T23:59:59.999').toISOString(),
    });
  });

  it('lehnt einen invertierten individuellen Bereich ab, ohne getStats aufzurufen', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByLabelText('Benutzer gesamt: 42');
    mocks.getStats.mockClear();

    fireEvent.change(screen.getByLabelText('Von'), { target: { value: '2026-12-31' } });
    fireEvent.change(screen.getByLabelText('Bis'), { target: { value: '2026-01-01' } });
    await user.click(screen.getByRole('button', { name: 'Zeitraum anwenden' }));

    expect(
      await screen.findByText('Das Startdatum muss vor dem Enddatum liegen.')
    ).toBeInTheDocument();
    expect(mocks.getStats).not.toHaveBeenCalled();
  });

  it('"Gesamter Zeitraum" löscht die Bereichsparameter', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByLabelText('Benutzer gesamt: 42');

    await user.click(screen.getByRole('button', { name: 'Letzte 30 Tage' }));
    mocks.getStats.mockClear();
    await user.click(screen.getByRole('button', { name: 'Gesamter Zeitraum' }));

    expect(mocks.getStats).toHaveBeenCalledWith({
      start_date: undefined,
      end_date: undefined,
    });
    expect(screen.getByText('Gesamter Zeitraum wird angezeigt')).toBeInTheDocument();
  });

  it('zeigt einen Fehlerzustand, wenn die Statistiken nicht geladen werden können', async () => {
    mocks.getStats.mockRejectedValue(new Error('down'));
    renderPage();

    expect(
      await screen.findByText('Die Plattform-Statistiken konnten nicht geladen werden.')
    ).toBeInTheDocument();
  });
});
