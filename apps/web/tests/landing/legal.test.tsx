import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { copy } from '../../src/copy';
import { LegalPage, type LegalPageKind } from '../../src/features/landing/LegalPage';

afterEach(cleanup);

describe.each<LegalPageKind>(['privacy', 'terms'])('LegalPage %s', (kind) => {
  const page = copy.legal[kind];

  it('shows its title, date and every section', () => {
    render(<LegalPage kind={kind} />);
    expect(screen.getByRole('heading', { level: 1, name: page.title })).toBeTruthy();
    expect(screen.getByText(copy.legal.updated)).toBeTruthy();
    for (const section of page.sections) {
      expect(screen.getByRole('heading', { level: 2, name: section.title })).toBeTruthy();
    }
  });

  it('turns {email} into a link to the contact email', () => {
    const { container } = render(<LegalPage kind={kind} />);
    expect(container.textContent).not.toContain('{email}');
    const mail = screen.getAllByRole('link', { name: copy.contactEmail });
    expect(mail.length).toBeGreaterThan(0);
    for (const link of mail) expect(link.getAttribute('href')).toBe(`mailto:${copy.contactEmail}`);
  });

  it('links back home and keeps the footer', () => {
    render(<LegalPage kind={kind} />);
    const back = screen.getAllByRole('link', { name: new RegExp(copy.legal.back) });
    for (const link of back) expect(link.getAttribute('href')).toBe('/');
    expect(screen.getByRole('contentinfo')).toBeTruthy();
  });
});

describe('legal pages cover rooms (§7.10, §13.7)', () => {
  const titles = (kind: LegalPageKind) => copy.legal[kind].sections.map((section) => section.title);

  it('says what a room stores, and that it goes when the room expires', () => {
    render(<LegalPage kind="privacy" />);
    expect(titles('privacy')).toContain('Si jugás en una sala');
    const room = copy.legal.privacy.sections.find(
      (section) => section.title === 'Si jugás en una sala',
    )!;
    const text = room.paragraphs.join(' ');
    expect(text).toMatch(/código/);
    expect(text).toMatch(/24 horas/);
    expect(text).toMatch(/email/);
  });

  it('gives the host the terms of their room', () => {
    expect(titles('terms')).toContain('Tu sala');
  });
});
