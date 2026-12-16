/**
 * Hero Section Component
 * Main banner section for the landing page
 */

import { Link } from 'react-router-dom';
import heroImage from '../../assets/hero-dog.jpg';

export const HeroSection: React.FC = () => {
  return (
    <section className="bg-gradient-to-br from-primary-blue/20 to-secondary-green/20 py-20 px-4">
      <div className="max-w-6xl mx-auto flex flex-col lg:flex-row items-center gap-12">
        {/* Text Content */}
        <div className="flex-1 text-center lg:text-left">
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold text-text-dark mb-6">
            Retten Sie heute ein Hundeleben
          </h1>
          <p className="text-xl md:text-2xl text-text-light mb-8 max-w-2xl">
            Hector verbindet gesunde Spenderhunde schnell und zuverlässig mit
            Tierkliniken, die dringend Blut für einen Patienten benötigen. Gemeinsam
            können wir im Notfall Leben retten.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center lg:justify-start">
            <Link
              to="/register"
              className="btn-primary px-8 py-4 text-lg"
            >
              Als Spender oder Klinik registrieren
            </Link>
            <Link
              to="/login"
              className="btn-secondary px-8 py-4 text-lg"
            >
              Anmelden
            </Link>
          </div>
        </div>

        {/* Hero Image */}
        <div className="flex-1 flex justify-center">
          <div className="w-80 h-80 md:w-96 md:h-[28rem] overflow-hidden rounded-card shadow-xl">
            <img
              src={heroImage}
              alt="Ein schwarzer Labrador liegt entspannt auf einem Baumstamm in der Natur"
              className="w-full h-full object-cover object-center"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
