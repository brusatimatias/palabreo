import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { copy } from '../src/copy';
import { routes } from '../src/router';

function renderAt(path: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

describe('routes', () => {
  afterEach(cleanup);

  it('renders the landing at /', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { name: copy.landing.title })).toBeTruthy();
  });

  it.each(['/privacidad/', '/privacidad', '/terminos/'])('renders the legal page at %s', (path) => {
    renderAt(path);
    const title = path.startsWith('/privacidad')
      ? copy.legal.privacy.title
      : copy.legal.terms.title;
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
  });

  it('serves the design preview in development', async () => {
    renderAt('/dev/design');
    expect(await screen.findByRole('heading', { name: 'Design system' })).toBeTruthy();
  });
});
