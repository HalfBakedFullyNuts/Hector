import { describe, it, expect } from 'vitest';
import { apiErrorMessage } from './apiError';

describe('apiErrorMessage', () => {
  it('translates known string detail into German', () => {
    const err = { response: { data: { detail: 'Invalid email or password' } } };
    expect(apiErrorMessage(err, 'Fallback')).toBe(
      'E-Mail-Adresse oder Passwort ist ungültig.'
    );
  });

  it('passes through unknown string detail cleanly', () => {
    const err = { response: { data: { detail: 'Benutzerdefinierter Hinweis' } } };
    expect(apiErrorMessage(err, 'Fallback')).toBe('Benutzerdefinierter Hinweis');
  });

  it('formats FastAPI 422 array details with German field labels', () => {
    const err = {
      response: {
        data: {
          detail: [
            { loc: ['body', 'postal_code'], msg: 'Field required' },
            { loc: ['body', 'email'], msg: 'value is not a valid email address' },
          ],
        },
      },
    };
    expect(apiErrorMessage(err, 'Fallback')).toBe(
      'Postleitzahl: Dieses Feld ist erforderlich.; E-Mail-Adresse: Bitte geben Sie eine gültige E-Mail-Adresse ein.'
    );
  });

  it('does not confuse photo "image" errors with dog eligibility "age" errors', () => {
    const err = { response: { data: { detail: 'Only JPEG or PNG images are allowed' } } };
    expect(apiErrorMessage(err, 'Fallback')).toBe(
      'Es sind nur JPEG- oder PNG-Bilder erlaubt.'
    );
    const sizeErr = { response: { data: { detail: 'Image must be at most 2000x2000' } } };
    expect(apiErrorMessage(sizeErr, 'Fallback')).toBe(
      'Das Bild darf höchstens 2000×2000 Pixel groß sein.'
    );
  });

  it('returns the fallback when detail is missing or empty', () => {
    expect(apiErrorMessage(new Error('network'), 'Fehler beim Laden.')).toBe(
      'Fehler beim Laden.'
    );
    expect(apiErrorMessage({ response: { data: { detail: [] } } }, 'Fehler beim Laden.')).toBe(
      'Fehler beim Laden.'
    );
  });
});
