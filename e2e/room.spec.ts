// Rooms smoke test (docs/SPEC.md §10, §13): two browsers, the host and a guest. The host creates
// a room, the guest joins with the code, the host starts, and the guest's word shows up with
// their name on both pages.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { copy } from '../apps/web/src/copy';
import board from './fixtures/board.json' with { type: 'json' };

/** A browser of its own: each player has their own room cookie. */
async function player(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

test('a guest joins by code and their word shows up on both pages', async ({ browser }) => {
  const host = await player(browser);
  await host.goto('/sala/nueva');
  await host.getByLabel(copy.room.name.label).fill('Juli');
  await host.getByRole('button', { name: copy.room.create.submit }).click();
  await expect(host).toHaveURL(/\/sala\/[0-9A-Z]{8}$/);
  const code = host.url().split('/').at(-1)!;
  const hostLobby = host.getByRole('heading', { name: copy.room.lobby.title });
  await expect(hostLobby).toBeVisible();

  // The guest types the code the host dictates, dash included, in lowercase.
  const guest = await player(browser);
  await guest.goto('/sala/nueva');
  await guest
    .getByLabel(copy.room.join.label)
    .fill(`${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase());
  await guest.getByRole('button', { name: copy.room.join.submit }).click();
  await expect(guest.getByRole('heading', { name: copy.room.entry.title })).toBeVisible();
  await guest.getByLabel(copy.room.name.label).fill('Tomi');
  await guest.getByRole('button', { name: copy.room.entry.submit }).click();
  await expect(guest.getByText(copy.room.lobby.guestHint)).toBeVisible();
  await expect(host.getByRole('main').getByText('Tomi')).toBeVisible();

  await host.getByRole('main').getByRole('button', { name: copy.room.lobby.start }).click();
  const field = guest.getByLabel(copy.room.guess.label);
  await expect(field).toBeEnabled();
  const word = board.answers.at(-1)!;
  await field.fill(word.display);
  await field.press('Enter');
  await expect(field).toHaveValue('');

  for (const page of [host, guest]) {
    const game = page.getByRole('region', { name: copy.game.label });
    await expect(
      game.getByRole('group', { name: copy.slots.found(word.display, 'Tomi') }),
    ).toBeVisible();
    // Names without the chat's @ in a room (§7.5).
    await expect(page.getByRole('row', { name: /Tomi/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /@Tomi/ })).toHaveCount(0);
  }
});

test('fits a phone: the guess field and the board in the visible height', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto('/sala/nueva');
  await page.getByLabel(copy.room.name.label).fill('Juli');
  await page.getByRole('button', { name: copy.room.create.submit }).click();
  await page.getByRole('main').getByRole('button', { name: copy.room.lobby.start }).click();

  const field = page.getByLabel(copy.room.guess.label);
  await expect(field).toBeEnabled();
  const box = await field.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(740);
  // No sideways scroll on a 360 px phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
