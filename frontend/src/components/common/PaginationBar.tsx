/**
 * Wiederverwendbare Seitennavigation (Zurück / Weiter) mit >=44px Touch-Flächen.
 */

import React from 'react';
import { Button } from './Button';

interface PaginationBarProps {
  page: number;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  disabled?: boolean;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  disabled = false,
}) => (
  <nav
    aria-label="Seitennavigation"
    className="mt-6 flex items-center justify-between gap-4"
  >
    <Button
      type="button"
      variant="secondary"
      onClick={onPrevious}
      disabled={disabled || !hasPrevious}
      className="min-h-11"
    >
      ← Zurück
    </Button>
    <span className="text-sm text-text-light tabular-nums">Seite {page}</span>
    <Button
      type="button"
      variant="secondary"
      onClick={onNext}
      disabled={disabled || !hasNext}
      className="min-h-11"
    >
      Weiter →
    </Button>
  </nav>
);

export default PaginationBar;
