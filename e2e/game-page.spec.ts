// Game page smoke test (docs/SPEC.md §10, §7.13): log in as the dev streamer, start a game with
// the page's own controls, play a round through the dev chat adapter and check tiles, slots,
// toast, locks, ranking and level end, all on the one page OBS captures.
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { copy } from '../apps/web/src/copy';
import board from './fixtures/board.json' with { type: 'json' };
import { WEB_URL } from './env';

const ORIGIN = { origin: WEB_URL };

/** Logs in as the dev streamer through the login screen; the cookie lands in the context. */
async function login(page: Page): Promise<void> {
  await page.goto('/dashboard');
  await page.getByRole('button', { name: copy.dashboard.login.dev }).click();
  await expect(
    page.getByRole('heading', { name: copy.dashboard.sections.controls, exact: true }),
  ).toBeVisible();
}

/** Sends a chat message through the dev simulator, once the channel's chat is connected. */
async function chat(request: APIRequestContext, username: string, text: string): Promise<void> {
  await expect
    .poll(async () => {
      const response = await request.post('/api/dev/chat', {
        headers: ORIGIN,
        data: { username, text },
      });
      return response.status();
    })
    .toBe(202);
}

test('a round played through the dev chat shows up on the game page', async ({ page, context }) => {
  await login(page);
  const game = page.getByRole('region', { name: copy.game.label });
  await expect(game.getByText(copy.game.waiting)).toBeVisible();
  // The page is on stream: no embedded frames and nothing secret in it (§7.13).
  await expect(page.locator('iframe')).toHaveCount(0);

  const controls = page.getByRole('group', { name: copy.dashboard.game.controlsLabel });
  await controls.getByRole('button', { name: copy.dashboard.game.controls.start }).click();

  // Tiles and one empty slot per answer.
  const letters = game.getByRole('group', { name: copy.board.letters });
  await expect(letters.locator('[data-size="l"]')).toHaveCount(6);
  const slots = game.getByRole('list', { name: copy.board.answers }).getByRole('listitem');
  await expect(slots).toHaveCount(board.answers.length);
  await expect(game.getByRole('timer')).toBeVisible();

  // A first find: the slot fills, the toast shows it, the player gets a lock and a ranking row.
  const [first, ...rest] = board.answers;
  await chat(context.request, 'juli', first!.display);
  await expect(
    game.getByRole('group', { name: copy.slots.found(first!.display, 'juli') }),
  ).toBeVisible();
  await expect(
    game.getByRole('status').filter({ hasText: copy.toast.lead('@juli') }),
  ).toContainText(first!.display.toLocaleUpperCase('es'));
  await expect(game.getByRole('img', { name: copy.locks.locked('@juli') })).toBeVisible();
  await expect(game.getByText(copy.hud.progress(1, board.answers.length))).toBeVisible();
  await expect(page.getByRole('row', { name: /@juli/ })).toBeVisible();

  // Everyone else finds the rest (one word each, so no lock gets in the way): every answer
  // found ends the round at once with the level-end screen under the board.
  for (const [index, answer] of rest.entries()) {
    await chat(context.request, `jugador${index}`, answer.display);
  }
  await expect(game.getByRole('dialog', { name: copy.levelEnd.passed })).toBeVisible();
  await expect(
    game.getByText(copy.levelEnd.words(board.answers.length, board.answers.length)),
  ).toBeVisible();
  await expect(game.getByRole('img', { name: copy.levelEnd.stars(3) })).toBeVisible();

  // The game area never scrolls, even with the whole board revealed.
  const scrolls = await game.evaluate((element) => element.scrollHeight > element.clientHeight);
  expect(scrolls).toBe(false);

  await controls.getByRole('button', { name: copy.dashboard.game.controls.stop }).click();
  await expect(game.getByText(copy.game.waiting)).toBeVisible();
});

test('fits the game area in a 1280×720 window without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await login(page);
  const game = page.getByRole('region', { name: copy.game.label });
  await page
    .getByRole('group', { name: copy.dashboard.game.controlsLabel })
    .getByRole('button', { name: copy.dashboard.game.controls.start })
    .click();
  await expect(game.getByRole('timer')).toBeVisible();
  const slotList = game.getByRole('list', { name: copy.board.answers });
  const fits = await slotList.evaluate((element) => element.scrollHeight <= element.clientHeight);
  expect(fits).toBe(true);
  expect(await game.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(false);
  await page
    .getByRole('group', { name: copy.dashboard.game.controlsLabel })
    .getByRole('button', { name: copy.dashboard.game.controls.stop })
    .click();
});
