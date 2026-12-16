/**
 * Features Section Component
 * Displays key features of the platform
 */

const features = [
  {
    title: 'Hundeprofil anlegen',
    description:
      'Erfassen Sie Name, Rasse, Blutgruppe, Gewicht und Gesundheitsdaten Ihres Hundes – die Grundlage für eine sichere Vermittlung.',
    icon: (
      <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"
        />
      </svg>
    ),
  },
  {
    title: 'Passende Spender finden',
    description:
      'Tierkliniken sehen sofort, welche Spenderhunde zur benötigten Blutgruppe passen und sich in der Nähe befinden.',
    icon: (
      <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
        />
      </svg>
    ),
  },
  {
    title: 'Direkte Klinik-Anfragen',
    description:
      'Erhalten Sie Spendeanfragen von Tierkliniken in Ihrer Region und antworten Sie mit einem Klick, wenn Ihr Hund helfen kann.',
    icon: (
      <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
        />
      </svg>
    ),
  },
  {
    title: 'Spenden im Blick behalten',
    description:
      'Behalten Sie alle Anfragen, Antworten und Spenden Ihres Hundes an einem Ort im Blick – inklusive Datum der letzten Spende.',
    icon: (
      <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
        />
      </svg>
    ),
  },
];

export const FeaturesSection: React.FC = () => {
  return (
    <section className="py-20 px-4 bg-white">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-text-dark mb-4">
            Warum Hector?
          </h2>
          <p className="text-lg text-text-light max-w-2xl mx-auto">
            Hector bringt Hundehalter:innen und Tierkliniken zusammen, wenn jede
            Minute zählt – einfach, sicher und in Ihrer Nähe.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          {features.map((feature, index) => (
            <div
              key={index}
              className="bg-base-off-white p-6 rounded-card text-center hover:shadow-lg transition-shadow"
            >
              <div className="inline-flex items-center justify-center w-20 h-20 bg-primary-blue/20 rounded-full text-primary-blue-dark mb-4">
                {feature.icon}
              </div>
              <h3 className="text-xl font-semibold text-text-dark mb-3">
                {feature.title}
              </h3>
              <p className="text-text-light">{feature.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
