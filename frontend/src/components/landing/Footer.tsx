/**
 * Footer Component
 * Site footer with audience links, contact, and veterinary disclaimer
 */

import { Link } from 'react-router-dom';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-text-dark text-white py-12 px-4">
      <div className="max-w-6xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
          {/* Brand */}
          <div className="md:col-span-2">
            <h3 className="text-2xl font-bold mb-4">Hector</h3>
            <p className="text-gray-400 max-w-md">
              Hector verbindet Spenderhunde mit Tierkliniken, die dringend Blut
              benötigen. Finden Sie in wenigen Minuten einen passenden Spender in
              Ihrer Nähe.
            </p>
          </div>

          {/* Dog Owners */}
          <nav aria-label="Für Hundehalter:innen">
            <h4 className="font-semibold mb-4">Für Hundehalter:innen</h4>
            <ul className="space-y-2">
              <li>
                <Link to="/register" className="text-gray-400 hover:text-white transition-colors">
                  Hund registrieren
                </Link>
              </li>
              <li>
                <Link
                  to="/owner/requests"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  Anfragen durchsuchen
                </Link>
              </li>
              <li>
                <Link
                  to="/owner/responses"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  Meine Antworten
                </Link>
              </li>
            </ul>
          </nav>

          {/* Veterinary Clinics */}
          <nav aria-label="Für Tierkliniken">
            <h4 className="font-semibold mb-4">Für Tierkliniken</h4>
            <ul className="space-y-2">
              <li>
                <Link to="/register" className="text-gray-400 hover:text-white transition-colors">
                  Tierklinik registrieren
                </Link>
              </li>
              <li>
                <Link to="/clinic" className="text-gray-400 hover:text-white transition-colors">
                  Klinik-Übersicht
                </Link>
              </li>
              <li>
                <Link
                  to="/clinic/requests/new"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  Anfrage stellen
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-gray-700 pt-8 text-center text-gray-400">
          <nav
            aria-label="Rechtliches"
            className="flex flex-wrap items-center justify-center gap-6 text-sm mb-4"
          >
            <Link to="/impressum" className="text-gray-300 hover:text-white transition-colors">
              Impressum
            </Link>
            <Link to="/datenschutz" className="text-gray-300 hover:text-white transition-colors">
              Datenschutz
            </Link>
          </nav>
          <p className="max-w-3xl mx-auto text-sm mb-4">
            Hector vermittelt Kontakte zwischen Hundehalter:innen und Tierkliniken zur
            Koordination von Blutspenden. Sämtliche medizinischen Voruntersuchungen
            und Transfusionen erfolgen ausschließlich durch approbierte
            Tierärzt:innen.
          </p>
          <p>&copy; 2026 Hector – Hundeblutspende-Plattform</p>
        </div>
      </div>
    </footer>
  );
};
