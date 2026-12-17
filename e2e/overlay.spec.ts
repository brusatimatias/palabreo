// Overlay smoke test (docs/SPEC.md §10): open the overlay with the dev streamer's token, play a
// round through the dev chat adapter and check tiles, slots, toast, locks and level end.
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { copy } from '../apps/web/src/copy';
import board from './fixtures/board.json' with { type: 'json' };
import { WEB_URL } from './env';

const ORIGIN = { origin: WEB_URL };

type DashboardWindow = typeof globalThis & { dashboardSocket?: WebSocket };

/** Logs in as the dev streamer; the cookie lands in the browser context. */
async function login(request: APIRequestContext): Promise<string> {
  expect((await request.post('/auth/dev/login', { headers: ORIGIN })).ok()).toBe(true);
  const me = (await (await request.get('/api/me')).json()) as { overlayUrl: string };
  return new URL(me.overlayUrl).pathname;
}

/** A dashboard socket in a page of the same context: it sends the session cookie and Origin. */
async function openDashboard(page: Page): Promise<(command: object) => Promise<void>> {
  await page.goto('/');
  await page.evaluate(async () => {
    const socket = new WebSocket(`ws://${location.host}/ws/dashboard`);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = reject;
    });
    (globalThis as DashboardWindow).dashboardSocket = socket;
  });
  return (command) =>
    page.evaluate((message) => {
      (globalThis as DashboardWindow).dashboardSocket?.send(JSON.stringify(message));
    }, command);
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

test('an invalid overlay URL asks for the new one instead of reconnecting', async ({ page }) => {
  await page.goto('/overlay/not-a-real-token');
  await expect(page.getByText(copy.overlay.rejected)).toBeVisible();
});

test('a round played through the dev chat shows up on the overlay', async ({ page, context }) => {
  const overlayPath = await login(context.request);
  const send = await openDashboard(await context.newPage());

  await page.goto(overlayPath);
  await expect(page.getByText(copy.overlay.waiting)).toBeVisible();

  await send({ type: 'game.start', from: 'new' });

  // Tiles and one empty slot per answer.
  const letters = page.getByRole('group', { name: copy.board.letters });
  await expect(letters.locator('[data-size="l"]')).toHaveCount(6);
  const slots = page.getByRole('list', { name: copy.board.answers }).getByRole('listitem');
  await expect(slots).toHaveCount(board.answers.length);
  await expect(page.getByRole('timer')).toBeVisible();

  // A first find: the slot fills, the toast shows it and the player gets a lock.
  const [first, ...rest] = board.answers;
  await chat(context.request, 'juli', first!.display);
  await expect(
    page.getByRole('group', { name: copy.slots.found(first!.display, 'juli') }),
  ).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: copy.toast.lead('juli') })).toContainText(
    first!.display.toLocaleUpperCase('es'),
  );
  await expect(page.getByRole('img', { name: copy.locks.locked('juli') })).toBeVisible();
  await expect(page.getByText(copy.hud.progress(1, board.answers.length))).toBeVisible();

  // Everyone else finds the rest (one word each, so no lock gets in the way): every answer
  // found ends the round at once with the level-end screen.
  for (const [index, answer] of rest.entries()) {
    await chat(context.request, `jugador${index}`, answer.display);
  }
  await expect(page.getByRole('dialog', { name: copy.levelEnd.passed })).toBeVisible();
  await expect(
    page.getByText(copy.levelEnd.words(board.answers.length, board.answers.length)),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: copy.levelEnd.stars(3) })).toBeVisible();

  await send({ type: 'game.stop' });
});
