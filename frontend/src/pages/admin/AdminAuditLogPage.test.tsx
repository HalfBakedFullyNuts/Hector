/**
 * AdminAuditLogPage-Tests: Neueste-zuerst-Liste, Badges, Seitennavigation, Zustände
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { render, screen, within } from '@testing-library/react';

import userEvent from '@testing-library/user-event';

import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  getAuditLog: vi.fn(),
}));

vi.mock('../../services/adminService', () => ({
  adminService: {
    getAuditLog: mocks.getAuditLog,
  },
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', email: 'admin@hector.test', role: 'admin' },
    loading: false,
    logout: vi.fn(),
  }),
}));

import { AdminAuditLogPage } from './AdminAuditLogPage';

import type { AuditLogEntry } from '../../types/admin';

function makeEntry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    id: 'e1',
    actor_user_id: 'admin-1',
    action: 'clinic.approve',
    target_type: 'clinic',
    target_id: 'c1',
    details: { note: 'verified' },
    created_at: '2026-12-10T12:00:00Z',
    ...overrides,
  };
}

function makeEntries(count: number): AuditLogEntry[] {
  return Array.from({ length: count }, (_, i) =>
    makeEntry({ id: `e${i}`, target_id: `t${i}`, created_at: `2026-12-1${i % 10}T12:00:00Z` })
  );
}

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminAuditLogPage />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AdminAuditLogPage', () => {
  it('rendert privilegierte Aktionen neueste-zuerst mit Badges, Ziel, Akteur und Details', async () => {
    mocks.getAuditLog.mockResolvedValue([
      makeEntry({ id: 'n1', action: 'user.delete', target_type: 'user', target_id: 'u9', details: { reason: 'spam' }, created_at: '2026-12-12T09:00:00Z' }),
      makeEntry({ id: 'n2', action: 'clinic.reject', target_type: 'clinic', target_id: 'c7', details: { rejection_reason: 'unverified' }, created_at: '2026-12-11T09:00:00Z' }),
      makeEntry({ id: 'n3', action: 'user.toggle_active', target_type: 'user', target_id: 'u3', details: null, created_at: '2026-12-10T09:00:00Z' }),
      makeEntry({ id: 'n4', action: 'clinic.approve', target_type: 'clinic', target_id: 'c1', details: { note: 'ok' }, created_at: '2026-12-09T09:00:00Z' }),
    ]);

    renderPage();

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1); // Kopfzeile überspringen
    const order = rows.map((r) => r.textContent ?? '');
    expect(order[0]).toContain('Konto gelöscht');
    expect(order[1]).toContain('Klinik abgelehnt');
    expect(order[2]).toContain('Konto umgeschaltet');
    expect(order[3]).toContain('Klinik freigegeben');

    expect(within(table).getByText('u9')).toBeInTheDocument();
    expect(within(table).getAllByText('admin-1').length).toBeGreaterThan(0);
    expect(within(table).getByText(/Grund: spam/)).toBeInTheDocument();
    expect(within(table).getByText(/Ablehnungsgrund: unverified/)).toBeInTheDocument();

    // Parameter des newest-first-Abrufs
    expect(mocks.getAuditLog).toHaveBeenCalledWith(25, 0);
  });

  it('navigiert seitenweise mit Zurück/Weiter bei Limit 25', async () => {
    mocks.getAuditLog
      .mockResolvedValueOnce(makeEntries(25))
      .mockResolvedValueOnce(makeEntries(3));
    const user = userEvent.setup();
    renderPage();

    const next = await screen.findByRole('button', { name: /weiter/i });
    expect(next).toBeEnabled();
    expect(screen.getByRole('button', { name: /zurück/i })).toBeDisabled();

    await user.click(next);

    expect(mocks.getAuditLog).toHaveBeenLastCalledWith(25, 25);
    expect(await screen.findByText('Seite 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /weiter/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /zurück/i }));
    expect(mocks.getAuditLog).toHaveBeenLastCalledWith(25, 0);
  });

  it('hält Zurück verfügbar, wenn eine spätere Seite leer zurückkommt', async () => {
    mocks.getAuditLog
      .mockResolvedValueOnce(makeEntries(25))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(makeEntries(25));
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('button', { name: /weiter/i }));

    expect(await screen.findByText('Keine weiteren Einträge auf dieser Seite.')).toBeInTheDocument();
    expect(screen.getByText('Seite 2')).toBeInTheDocument();
    const previous = screen.getByRole('button', { name: /zurück/i });
    expect(previous).toBeEnabled();
    expect(screen.getByRole('button', { name: /weiter/i })).toBeDisabled();

    await user.click(previous);
    expect(mocks.getAuditLog).toHaveBeenLastCalledWith(25, 0);
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('zeigt einen Leerzustand, wenn es keine Einträge gibt', async () => {
    mocks.getAuditLog.mockResolvedValue([]);
    renderPage();

    expect(
      await screen.findByText(/Noch keine Einträge\. Privilegierte Aktionen erscheinen hier\./)
    ).toBeInTheDocument();
  });

  it('zeigt einen Fehlerzustand mit erneutem Versuch, wenn das Laden fehlschlägt', async () => {
    mocks.getAuditLog.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Das Prüfprotokoll konnte nicht geladen werden.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
    expect(mocks.getAuditLog).toHaveBeenCalledTimes(2);
  });
});
