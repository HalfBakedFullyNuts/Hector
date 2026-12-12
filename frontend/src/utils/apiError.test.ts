import { describe, expect, it } from 'vitest';
import { apiErrorMessage } from './apiError';

const errWith = (detail: unknown) => ({ response: { data: { detail } } });

describe('apiErrorMessage', () => {
  it('returns string detail as-is', () => {
    expect(apiErrorMessage(errWith('Clinic not approved'), 'fallback')).toBe('Clinic not approved');
  });

  it('formats FastAPI 422 array detail with readable field names', () => {
    const detail = [
      { loc: ['body', 'postal_code'], msg: 'String should have at least 4 characters', type: 'x' },
      { loc: ['body', 'email'], msg: 'value is not a valid email address', type: 'y' },
    ];
    expect(apiErrorMessage(errWith(detail), 'fallback')).toBe(
      'postal code: String should have at least 4 characters; email: value is not a valid email address'
    );
  });

  it('falls back when there is no usable detail', () => {
    expect(apiErrorMessage(errWith([]), 'fallback')).toBe('fallback');
    expect(apiErrorMessage(new Error('boom'), 'fallback')).toBe('fallback');
    expect(apiErrorMessage(undefined, 'fallback')).toBe('fallback');
  });
});
