/**
 * Public Layout Component
 * Layout for public pages (landing, login, register) with header
 */

import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

interface PublicLayoutProps {
  children: ReactNode;
  showHeader?: boolean;
}

export const PublicLayout: React.FC<PublicLayoutProps> = ({
  children,
  showHeader = true,
}) => {
  return (
    <div className="min-h-screen flex flex-col bg-base-white">
      {showHeader && (
        <header className="bg-white border-b border-border px-4 py-4">
          <div className="max-w-6xl mx-auto flex items-center justify-between">
            {/* Logo / Brand: blood drop with paw emblem in brand colors */}
            <Link
              to="/"
              className="flex items-center gap-2 rounded-button focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-blue"
            >
              <svg viewBox="0 0 40 40" className="w-10 h-10" aria-hidden="true" focusable="false">
                <path
                  d="M20 3.5C20 3.5 7.5 17.6 7.5 25.6a12.5 12.5 0 0 0 25 0C32.5 17.6 20 3.5 20 3.5Z"
                  fill="#A7D9EE"
                  stroke="#8BC8DE"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <ellipse cx="20" cy="27.6" rx="4.1" ry="3.3" fill="#FFFFFF" />
                <circle cx="14.2" cy="23.2" r="1.9" fill="#FFFFFF" />
                <circle cx="17.9" cy="20.6" r="2" fill="#FFFFFF" />
                <circle cx="22.1" cy="20.6" r="2" fill="#FFFFFF" />
                <circle cx="25.8" cy="23.2" r="1.9" fill="#FFFFFF" />
              </svg>
              <span className="text-xl font-bold text-text-dark">Hector</span>
            </Link>

            {/* Navigation */}
            <nav className="flex items-center gap-4">
              <Link
                to="/login"
                className="text-text-light hover:text-text-dark transition-colors"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="px-4 py-2 bg-primary-blue hover:bg-primary-blue-hover text-text-dark font-medium rounded-button transition-colors"
              >
                Register
              </Link>
            </nav>
          </div>
        </header>
      )}

      <main className="flex-1">{children}</main>
    </div>
  );
};
