/**
 * CTA (Call to Action) Section Component
 * Final call to action before footer
 */

import { Link } from 'react-router-dom';

export const CTASection: React.FC = () => {
  return (
    <section className="py-20 px-4 bg-primary-blue">
      <div className="max-w-4xl mx-auto text-center">
        <h2 className="text-3xl md:text-4xl font-bold text-text-dark mb-4">
          Bereit, gemeinsam Leben zu retten?
        </h2>
        <p className="text-lg text-text-dark/80 mb-8 max-w-2xl mx-auto">
          Ob Hundehalter:in oder Tierklinik: Registrieren Sie sich jetzt und helfen
          Sie mit, dass kein Hund im Notfall auf eine Blutspende verzichten muss.
        </p>
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <Link
            to="/register"
            className="btn-primary px-8 py-4 text-lg"
          >
            Jetzt registrieren
          </Link>
          <Link
            to="/login"
            className="btn-secondary px-8 py-4 text-lg"
          >
            Anmelden
          </Link>
        </div>
      </div>
    </section>
  );
};
