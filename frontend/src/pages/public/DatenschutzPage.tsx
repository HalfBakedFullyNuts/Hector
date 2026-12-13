/**
 * Datenschutzerklärung (DSGVO / Art. 13 DSGVO)
 * Beschreibt die tatsächliche Datenverarbeitung von Hector ohne Drittanbieter-Tracker.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { AlertBanner } from '../../components/common/AlertBanner';

export const DatenschutzPage: React.FC = () => {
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
            <h1 className="text-3xl font-bold text-text-dark mb-2">Datenschutzerklärung</h1>
            <p className="text-sm text-text-light">
              Informationen zur Verarbeitung personenbezogener Daten gemäß Art. 13 DSGVO
            </p>
          </div>

          <AlertBanner variant="info">
            Hinweis vor dem öffentlichen Start: Bitte tragen Sie die Kontaktdaten der
            verantwortlichen Stelle sowie ggf. Ihres Hosting- und E-Mail-Anbieters ein.
          </AlertBanner>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold text-text-dark">1. Verantwortliche Stelle</h2>
            <p className="text-text-dark leading-relaxed">
              [Vor- und Nachname / Name des Unternehmens oder Vereins], [Straße und Hausnummer],
              [PLZ Ort], E-Mail: [datenschutz@ihre-domain.de].
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold text-text-dark">
              2. Welche Daten wir verarbeiten und zu welchem Zweck
            </h2>
            <ul className="list-disc pl-6 space-y-2 text-text-dark leading-relaxed">
              <li>
                <strong>Benutzerkonten (Art. 6 Abs. 1 lit. b DSGVO):</strong> E-Mail-Adresse,
                verschlüsseltes Passwort (bcrypt), Rolle (Hundehalter:in oder Tierklinik) sowie
                optional Stadt und geografische Koordinaten zur Umkreissuche.
              </li>
              <li>
                <strong>Hundeprofile &amp; Fotos (Art. 6 Abs. 1 lit. b DSGVO):</strong> Angaben
                zum Spenderhund (Name, Rasse, Geburtsdatum, Gewicht, Geschlecht, Blutgruppe,
                Datum der letzten Spende, Gesundheitshinweise, Verfügbarkeit sowie optional
                hochgeladene Fotos).
              </li>
              <li>
                <strong>Tierklinik-Daten (Art. 6 Abs. 1 lit. b DSGVO):</strong> Klinikname,
                Anschrift, Telefonnummer, E-Mail-Adresse, optionale Koordinaten sowie
                Freigabestatus und veröffentlichte Blutspendeanfragen.
              </li>
              <li>
                <strong>Spendezusagen &amp; Benachrichtigungen (Art. 6 Abs. 1 lit. b DSGVO):</strong>{' '}
                Wenn Sie auf eine Anfrage einer Tierklinik antworten, wird Ihre E-Mail-Adresse
                zusammen mit den Angaben Ihres ausgewählten Hundes und Ihrer Nachricht der
                anfragenden Tierklinik angezeigt, damit diese einen Termin vereinbaren kann.
              </li>
              <li>
                <strong>Sicherheit &amp; Protokollierung (Art. 6 Abs. 1 lit. f DSGVO):</strong>{' '}
                Zur Abwehr von Missbrauch (Login-Ratenbegrenzung, Abmelde-Sperrliste für
                Sitzungstoken) und zur Nachvollziehbarkeit von Klinik-Freigaben führt das System
                ein internes Prüfprotokoll sowie ein Versandprotokoll für System-E-Mails.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold text-text-dark">
              3. Keine externen Tracker oder Schriftarten
            </h2>
            <p className="text-text-dark leading-relaxed">
              Hector bindet keine externen Analyse-Dienste, Werbenetzwerke oder externe
              Schriftarten (wie Google Fonts) ein. Sitzungsdaten werden ausschließlich technisch
              erforderlich im lokalen Speicher Ihres Browsers gehalten, um Ihre Anmeldung
              aufrechtzuerhalten.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold text-text-dark">
              4. Hosting, E-Mail-Versand und Speicherdauer
            </h2>
            <p className="text-text-dark leading-relaxed">
              Der Betrieb erfolgt auf Servern in der Europäischen Union ([z. B. Hetzner Online
              GmbH, Deutschland]). System-E-Mails (Passwort zurücksetzen, Spendeanfragen,
              Klinik-Freigaben) werden über den konfigurierten E-Mail-Dienst versendet. Sie
              können Ihre optionalen Standortkoordinaten jederzeit in Ihrem Profil löschen.
              Benutzerkonten und Hundeprofile werden auf Anfrage deaktiviert bzw. gelöscht,
              sofern keine gesetzlichen Aufbewahrungspflichten entgegenstehen.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-xl font-semibold text-text-dark">5. Ihre Rechte</h2>
            <p className="text-text-dark leading-relaxed">
              Sie haben jederzeit das Recht auf Auskunft (Art. 15 DSGVO), Berichtigung (Art. 16
              DSGVO), Löschung (Art. 17 DSGVO), Einschränkung der Verarbeitung (Art. 18 DSGVO),
              Datenübertragbarkeit (Art. 20 DSGVO) sowie Widerspruch gegen die Verarbeitung
              (Art. 21 DSGVO). Zudem steht Ihnen ein Beschwerderecht bei einer
              Datenschutz-Aufsichtsbehörde zu (Art. 77 DSGVO).
            </p>
          </section>
        </article>
      </div>
    </div>
  );
};

export default DatenschutzPage;
