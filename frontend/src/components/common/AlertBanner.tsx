/**
 * Einheitliche Hinweis- und Fehlermeldungen mit Icon + Text (WCAG 2.2 AA).
 */

import React from 'react';

type AlertVariant = 'error' | 'success' | 'warning' | 'info';

interface AlertBannerProps {
  variant?: AlertVariant;
  children: React.ReactNode;
  className?: string;
}

const VARIANT_STYLES: Record<AlertVariant, { box: string; icon: string; role: 'alert' | 'status' }> = {
  error: {
    box: 'bg-red-50 border-red-200 text-red-800',
    icon: '⚠️',
    role: 'alert',
  },
  success: {
    box: 'bg-green-50 border-green-200 text-green-800',
    icon: '✓',
    role: 'status',
  },
  warning: {
    box: 'bg-amber-50 border-amber-200 text-amber-900',
    icon: '⏳',
    role: 'status',
  },
  info: {
    box: 'bg-blue-50 border-blue-200 text-blue-900',
    icon: 'ℹ️',
    role: 'status',
  },
};

export const AlertBanner: React.FC<AlertBannerProps> = ({
  variant = 'error',
  children,
  className = '',
}) => {
  const style = VARIANT_STYLES[variant];
  return (
    <div
      role={style.role}
      className={`p-4 border rounded-input text-sm flex items-start gap-2.5 ${style.box} ${className}`}
    >
      <span aria-hidden="true" className="shrink-0 leading-5">
        {style.icon}
      </span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
};

export default AlertBanner;
