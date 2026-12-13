/**
 * How It Works Section Component
 * Shows the 3-step process for using the platform
 */

const steps = [
  {
    number: '1',
    title: 'Registrieren & Profil anlegen',
    description:
      'Erstellen Sie ein Konto als Hundehalter:in oder Tierklinik und legen Sie das Profil Ihres Hundes mit Blutgruppe und Gesundheitsdaten an.',
  },
  {
    number: '2',
    title: 'Passende Anfragen erhalten',
    description:
      'Wir zeigen Ihnen passende Spendeanfragen von Tierkliniken in Ihrer Nähe – abgestimmt auf die Blutgruppe Ihres Hundes.',
  },
  {
    number: '3',
    title: 'Termin mit der Tierklinik vereinbaren',
    description:
      'Stimmen Sie sich direkt mit der Tierklinik ab und vereinbaren Sie einen Termin, an dem Ihr Hund Blut spendet.',
  },
];

export const HowItWorksSection: React.FC = () => {
  return (
    <section className="py-20 px-4 bg-base-off-white">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-text-dark mb-4">
            So funktioniert es
          </h2>
          <p className="text-lg text-text-light max-w-2xl mx-auto">
            Der Einstieg ist einfach und dauert nur wenige Minuten.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {steps.map((step, index) => (
            <div key={index} className="relative">
              {/* Connector line */}
              {index < steps.length - 1 && (
                <div className="hidden md:block absolute top-12 left-1/2 w-full h-0.5 bg-primary-blue/30" />
              )}

              <div className="bg-white p-8 rounded-card text-center relative z-10">
                {/* Step number */}
                <div className="inline-flex items-center justify-center w-16 h-16 bg-primary-blue text-text-dark text-2xl font-bold rounded-full mb-6">
                  {step.number}
                </div>

                <h3 className="text-xl font-semibold text-text-dark mb-3">
                  {step.title}
                </h3>
                <p className="text-text-light">{step.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
