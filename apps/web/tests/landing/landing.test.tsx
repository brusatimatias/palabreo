import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copy } from '../../src/copy';
import { loginUrl } from '../../src/features/landing/appUrl';
import { Landing } from '../../src/routes/Landing';

/** jsdom can't navigate: links are clicked for their handlers only. */
const stopNavigation = (event: MouseEvent) => event.preventDefault();

beforeEach(() => document.addEventListener('click', stopNavigation));
afterEach(() => {
  document.removeEventListener('click', stopNavigation);
  cleanup();
});

describe('loginUrl', () => {
  it("points at the app's login route, relative without an app URL", () => {
    expect(loginUrl('twitch', '')).toBe('/auth/twitch/login');
    expect(loginUrl('kick', 'https://app.example')).toBe('https://app.example/auth/kick/login');
    expect(loginUrl('kick', 'https://app.example//')).toBe('https://app.example/auth/kick/login');
  });
});

describe('Landing (§7.10)', () => {
  it('opens with the title, the subtitle and both logins', () => {
    render(<Landing />);
    expect(screen.getByRole('heading', { level: 1, name: copy.landing.title })).toBeTruthy();
    expect(screen.getByText(copy.landing.subtitle)).toBeTruthy();
    const twitch = screen.getAllByRole('link', { name: copy.landing.loginTwitch });
    const kick = screen.getAllByRole('link', { name: copy.landing.loginKick });
    // The hero and the streamers' closing call.
    expect(twitch).toHaveLength(2);
    expect(kick).toHaveLength(2);
    for (const link of twitch) expect(link.getAttribute('href')).toBe(loginUrl('twitch'));
    for (const link of kick) expect(link.getAttribute('href')).toBe(loginUrl('kick'));
  });

  it('shows the waking-server notice on a login click, and clears it when the page comes back', () => {
    render(<Landing />);
    expect(screen.queryByText(copy.landing.wakingServer)).toBeNull();
    fireEvent.click(screen.getAllByRole('link', { name: copy.landing.loginKick })[0]!);
    expect(screen.getByText(copy.landing.wakingServer)).toBeTruthy();

    // Back from the platform, restored from the back-forward cache.
    const restored = new Event('pageshow') as PageTransitionEvent;
    Object.defineProperty(restored, 'persisted', { value: true });
    fireEvent(window, restored);
    expect(screen.queryByText(copy.landing.wakingServer)).toBeNull();
  });

  it('has the how-to-play blocks, the region section and the streamer steps', () => {
    render(<Landing />);
    for (const title of [copy.landing.howTo.title, copy.landing.region.title]) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeTruthy();
    }
    const howTo = screen.getByRole('region', { name: copy.landing.howTo.title });
    for (const step of Object.values(copy.landing.howTo.steps)) {
      expect(within(howTo).getByRole('heading', { level: 3, name: step.title })).toBeTruthy();
    }
    const streamers = screen.getByRole('region', { name: copy.landing.streamers.title });
    expect(within(streamers).getAllByRole('listitem')).toHaveLength(2);
  });

  it('keeps the decoration and the game pieces out of the accessibility tree', () => {
    const { container } = render(<Landing />);
    const hidden = container.querySelectorAll('[aria-hidden="true"]');
    // The floating tiles and the four illustrations.
    expect(hidden.length).toBeGreaterThanOrEqual(5);
    expect(screen.queryByRole('group', { name: copy.slots.empty(4) })).toBeNull();
  });

  it('closes with the legal links, the contact email and the dictionary credits', () => {
    render(<Landing />);
    const footer = screen.getByRole('contentinfo');
    const { footer: text } = copy.landing;
    expect(within(footer).getByRole('link', { name: text.privacy }).getAttribute('href')).toBe(
      '/privacidad/',
    );
    expect(within(footer).getByRole('link', { name: text.terms }).getAttribute('href')).toBe(
      '/terminos/',
    );
    expect(within(footer).getByRole('link', { name: text.contact }).getAttribute('href')).toBe(
      `mailto:${copy.contactEmail}`,
    );
    for (const credit of text.credits) {
      for (const [name, href] of [
        [credit.name, credit.href],
        [credit.license, credit.licenseHref],
      ] as const) {
        const link = within(footer).getByRole('link', { name });
        expect(link.getAttribute('href')).toBe(href);
        expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      }
    }
  });
});
