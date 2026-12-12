/**
 * Input accessibility: aria-invalid, generated id, error linked via aria-describedby
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Input } from './Input';

describe('Input', () => {
  it('links label, generated id and no error state by default', () => {
    render(<Input label="Email" />);
    const input = screen.getByLabelText('Email');
    expect(input.id).toBeTruthy();
    expect(input).toHaveAttribute('aria-invalid', 'false');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('marks the field invalid and links the error message with aria-describedby', () => {
    render(<Input label="Email" error="Enter a valid email" />);
    const input = screen.getByLabelText('Email');
    const alert = screen.getByRole('alert');

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(alert).toHaveTextContent('Enter a valid email');
    expect(alert.id).toBe(`${input.id}-error`);
    expect(input).toHaveAttribute('aria-describedby', alert.id);
  });

  it('keeps a caller-supplied id and merges existing aria-describedby', () => {
    render(<Input id="city" label="City" error="Required" aria-describedby="city-hint" />);
    const input = screen.getByLabelText('City');
    expect(input.id).toBe('city');
    expect(input.getAttribute('aria-describedby')).toBe('city-hint city-error');
    expect(document.getElementById('city-error')).toHaveTextContent('Required');
  });
});
