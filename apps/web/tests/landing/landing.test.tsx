import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../../src/copy';
import { loginUrl, newRoomUrl, roomUrl } from '../../src/features/landing/appUrl';
import { RoomButtons } from '../../src/features/landing/RoomButtons';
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

describe('room URLs (§13.2)', () => {
  it("point at the app's room pages, relative without an app URL", () => {
    expect(newRoomUrl('')).toBe('/sala/nueva');
    expect(newRoomUrl('https://app.example/')).toBe('https://app.example/sala/nueva');
    expect(roomUrl('K7Q2M9XD', 'https://app.example')).toBe('https://app.example/sala/K7Q2M9XD');
  });
});

describe('Landing (§7.10)', () => {
  it('opens with both ways to play, in two groups of the same weight (§1, §7.10)', () => {
    render(<Landing />);
    expect(screen.getByRole('heading', { level: 1, name: copy.landing.title })).toBeTruthy();
    expect(screen.getByText(copy.landing.subtitle)).toBeTruthy();
    const stream = screen.getByRole('group', { name: copy.landing.ways.stream });
    const friends = screen.getByRole('group', { name: copy.landing.ways.friends });
    expect(within(stream).getByRole('link', { name: copy.landing.loginTwitch })).toBeTruthy();
    expect(within(stream).getByRole('link', { name: copy.landing.loginKick })).toBeTruthy();
    expect(
      within(stream).getByRole('link', { name: copy.landing.loginTwitch }).querySelector('svg')
        ?.dataset.platform,
    ).toBe('twitch');
    expect(
      within(stream).getByRole('link', { name: copy.landing.loginKick }).querySelector('svg')
        ?.dataset.platform,
    ).toBe('kick');
    expect(within(friends).getByRole('link', { name: copy.landing.ways.createRoom })).toBeTruthy();
    expect(within(friends).getByLabelText(copy.room.join.label)).toBeTruthy();
    // Each group says who plays and how: only the streamer logs in, the chat just types (§7.10).
    expect(within(stream).getByText(copy.landing.ways.streamNote)).toBeTruthy();
    expect(within(friends).getByText(copy.landing.ways.friendsNote)).toBeTruthy();
    expect(stream.getAttribute('aria-describedby')).toBe(
      within(stream).getByText(copy.landing.ways.streamNote).id,
    );

    // The hero and "Cómo arrancar" both carry every button.
    const twitch = screen.getAllByRole('link', { name: copy.landing.loginTwitch });
    const kick = screen.getAllByRole('link', { name: copy.landing.loginKick });
    const create = screen.getAllByRole('link', { name: copy.landing.ways.createRoom });
    expect([twitch.length, kick.length, create.length]).toEqual([2, 2, 2]);
    for (const link of twitch) expect(link.getAttribute('href')).toBe(loginUrl('twitch'));
    for (const link of kick) expect(link.getAttribute('href')).toBe(loginUrl('kick'));
    for (const link of create) expect(link.getAttribute('href')).toBe(newRoomUrl());
    expect(screen.getAllByLabelText(copy.room.join.label)).toHaveLength(2);
  });

  it('shows the waking notice when creating a room too', () => {
    render(<Landing />);
    fireEvent.click(screen.getAllByRole('link', { name: copy.landing.ways.createRoom })[0]!);
    expect(screen.getByText(copy.landing.wakingServer)).toBeTruthy();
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

  it('has the how-to-play blocks, the region section and how to start both ways', () => {
    render(<Landing />);
    for (const title of [copy.landing.howTo.title, copy.landing.region.title]) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeTruthy();
    }
    const howTo = screen.getByRole('region', { name: copy.landing.howTo.title });
    for (const step of Object.values(copy.landing.howTo.steps)) {
      expect(within(howTo).getByRole('heading', { level: 3, name: step.title })).toBeTruthy();
    }
    // The rules talk about the players, not a chat (§7.10).
    expect(howTo.textContent).not.toMatch(/tu chat/i);

    const start = screen.getByRole('region', { name: copy.landing.start.title });
    for (const way of [copy.landing.start.stream, copy.landing.start.friends]) {
      const column = within(start).getByRole('heading', {
        level: 3,
        name: way.title,
      }).parentElement!;
      expect(within(column).getAllByRole('listitem')).toHaveLength(way.steps.length);
    }
    expect(screen.queryByRole('region', { name: 'Para streamers' })).toBeNull();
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

describe('RoomButtons on the landing (§13.2)', () => {
  it('checks the code here and goes to the room page in the app', () => {
    const onLeave = vi.fn();
    const goTo = vi.fn();
    render(<RoomButtons onLeave={onLeave} goTo={goTo} />);
    const field = screen.getByLabelText(copy.room.join.label);
    // Submitted as a form: this file cancels every click so that jsdom never navigates.
    const join = () => fireEvent.submit(field.closest('form')!);

    fireEvent.change(field, { target: { value: 'k7q2' } });
    join();
    expect(screen.getByRole('alert').textContent).toBe(copy.room.join.invalid);
    expect(goTo).not.toHaveBeenCalled();
    expect(onLeave).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: 'k7q2-m9xd' } });
    join();
    expect(goTo).toHaveBeenCalledWith(roomUrl('K7Q2M9XD'));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it('takes a pasted invite link', () => {
    const goTo = vi.fn();
    render(<RoomButtons onLeave={vi.fn()} goTo={goTo} />);
    const field = screen.getByLabelText(copy.room.join.label);
    fireEvent.change(field, { target: { value: 'https://palabreo.app/sala/K7Q2M9XD' } });
    fireEvent.submit(field.closest('form')!);
    expect(goTo).toHaveBeenCalledWith(roomUrl('K7Q2M9XD'));
  });
});
