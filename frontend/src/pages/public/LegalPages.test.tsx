import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ImpressumPage } from './ImpressumPage';
import { DatenschutzPage } from './DatenschutzPage';
import { Footer } from '../../components/landing/Footer';

describe('Legal pages & Footer links', () => {
  it('renders the German Impressum page with operator placeholder notice', () => {
    render(
      <MemoryRouter>
        <ImpressumPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: 'Impressum' })).toBeInTheDocument();
    expect(screen.getByText(/§ 5 DDG/i)).toBeInTheDocument();
    expect(screen.getByText(/Hinweis zur medizinischen Verantwortung/i)).toBeInTheDocument();
  });

  it('renders the German Datenschutz page covering GDPR data processing', () => {
    render(
      <MemoryRouter>
        <DatenschutzPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { name: 'Datenschutzerklärung' })).toBeInTheDocument();
    expect(screen.getByText(/Art\. 13 DSGVO/i)).toBeInTheDocument();
    expect(screen.getByText(/Keine externen Tracker/i)).toBeInTheDocument();
  });

  it('links to /impressum and /datenschutz from the footer', () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: 'Impressum' })).toHaveAttribute('href', '/impressum');
    expect(screen.getByRole('link', { name: 'Datenschutz' })).toHaveAttribute(
      'href',
      '/datenschutz'
    );
  });
});
