/**
 * Einheitlicher Ladezustand für Seiten und Listen.
 */

import React from 'react';

interface LoadingStateProps {
  label?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  label = 'Wird geladen…',
}) => (
  <div role="status" className="flex items-center justify-center py-20">
    <div
      aria-hidden="true"
      className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary-blue-text border-r-transparent"
    />
    <p className="ml-4 text-text-light">{label}</p>
  </div>
);

export default LoadingState;
