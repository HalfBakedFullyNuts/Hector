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
              Connecting dog blood donors with recipients in need. Find a donation match near
              you in minutes.
            </p>
          </div>

          {/* Dog Owners */}
          <nav aria-label="Dog owners">
            <h4 className="font-semibold mb-4">Dog Owners</h4>
            <ul className="space-y-2">
              <li>
                <Link to="/register" className="text-gray-400 hover:text-white transition-colors">
                  Register your dog
                </Link>
              </li>
              <li>
                <Link
                  to="/owner/requests"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  Browse requests
                </Link>
              </li>
              <li>
                <Link
                  to="/owner/responses"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  My responses
                </Link>
              </li>
            </ul>
          </nav>

          {/* Veterinary Clinics */}
          <nav aria-label="Veterinary clinics">
            <h4 className="font-semibold mb-4">Veterinary Clinics</h4>
            <ul className="space-y-2">
              <li>
                <Link to="/register" className="text-gray-400 hover:text-white transition-colors">
                  Register your clinic
                </Link>
              </li>
              <li>
                <Link to="/clinic" className="text-gray-400 hover:text-white transition-colors">
                  Clinic dashboard
                </Link>
              </li>
              <li>
                <Link
                  to="/clinic/requests/new"
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  Post a request
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-gray-700 pt-8 text-center text-gray-400">
          <p className="max-w-3xl mx-auto text-sm mb-4">
            Hector connects dog owners and veterinary clinics to coordinate blood donations.
            All medical screening and transfusions are performed solely by licensed
            veterinarians.
          </p>
          <p>&copy; {new Date().getFullYear()} Hector. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
};
