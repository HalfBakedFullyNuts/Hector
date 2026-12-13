/**
 * Impressum (§ 5 DDG)
 * Enthält klar gekennzeichnete Platzhalter für Betreiberangaben vor dem öffentlichen Start.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { AlertBanner } from '../../components/common/AlertBanner';

export const ImpressumPage: React.FC = () => {
  return (
    <div className="bg-base-off-white py-12 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="mb-6">
          <Link
            to="/"
            className="text-sm font-medium text-primary-blue-text hover:text-primary-blue-dark"
          >
            ← Zurück zur Startseite
          </Link>
        </div>

        <article className="card space-y-6">
          <div>
            <h1 className="text-3xl font-bold text-text-dark mb-2">Impressum</h1>
            <p className="text-sm text-text-light">Angaben gemäß § 5 DDG</p>
          </div>

          <AlertBanner variant="info">
            Hinweis vor dem öffentlichen Start: Bitte ersetzen Sie die gekennzeichneten
            Platzhalter durch Ihre vollständigen Betreiberangaben.
          </AlertBanner>

          <section className="space-y-1">
            <h2 className="text-xl font-semibold text-text-dark">Anbieter</h2>
            <p className="text-text-dark">[Vor- und Nachname / Name des Unternehmens oder Vereins]</p>
            <p className="text-text-dark">[Straße und Hausnummer]</p>
            <p className="text-text-dark">[PLZ Ort, Deutschland]</p>
          </section>

          <section className="space-y-1">
            <h2 className="text-xl font-semibold text-text-dark">Kontakt</h2>
            <p className="text-text-dark">Telefon: [Telefonnummer]</p>
            <p className="text-text-dark">E-Mail: [kontakt@ihre-domain.de]</p>
          </section>

          <section className="space-y-1">
            <h2 className="text-xl font-semibold text-text-dark">
              Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV
            </h2>
            <p className="text-text-dark">[Vor- und Nachname]</p>
            <p className="text-text-dark">[Anschrift wie oben]</p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold text-text-dark">
              Hinweis zur medizinischen Verantwortung
            </h2>
            <p className="text-text-dark leading-relaxed">
              Hector ist eine Vermittlungsplattform, die Hundehalter:innen und Tierkliniken bei
              der Koordination von Hundeblutspenden unterstützt. Hector erbringt selbst keine
              tierärztlichen Leistungen. Sämtliche medizinischen Voruntersuchungen,
              Blutgruppenbestimmungen, Eignungsprüfungen und Transfusionen liegen ausschließlich
              in der Verantwortung der behandelnden, approbierten Tierärzt:innen.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold text-text-dark">
              Verbraucherstreitbeilegung
            </h2>
            <p className="text-text-dark leading-relaxed">
              Wir sind nicht bereit oder verpflichtet, an Streitbeilegungsverfahren vor einer
              Verbraucherschlichtungsstelle teilzunehmen.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
};

export default ImpressumPage;
