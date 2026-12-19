import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { copy } from '../../src/copy';
import { AnswerSlot } from '../../src/design/AnswerSlot';
import { Badge } from '../../src/design/Badge';
import { Button } from '../../src/design/Button';
import { LockChip } from '../../src/design/LockChip';
import { Logo } from '../../src/design/Logo';
import { Panel } from '../../src/design/Panel';
import { Tile } from '../../src/design/Tile';

// CSS Modules use non-scoped class names in tests (vitest.config.ts), so the
// rendered classes are the module's own names.

afterEach(cleanup);

describe('Tile', () => {
  it('shows the uppercase letter and its point value', () => {
    const { container } = render(<Tile letter="ñ" />);
    const tile = container.firstElementChild!;
    expect(tile.querySelector('.letter')?.textContent).toBe('Ñ');
    expect(tile.querySelector('.points')?.textContent).toBe('8');
    expect(tile.querySelector('.points')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('defaults to M and applies the requested size', () => {
    const { container } = render(
      <>
        <Tile letter="a" />
        <Tile letter="a" size="l" />
        <Tile letter="a" size="s" />
      </>,
    );
    const sizes = Array.from(container.children).map((tile) => tile.getAttribute('data-size'));
    expect(sizes).toEqual(['m', 'l', 's']);
    expect(container.children[1]!.classList.contains('l')).toBe(true);
  });

  it('hides the points when asked, or when the letter has no value', () => {
    const { container } = render(
      <>
        <Tile letter="z" showPoints={false} />
        <Tile letter="?" />
      </>,
    );
    expect(container.querySelectorAll('.points')).toHaveLength(0);
  });

  it('values an accented letter like the plain one', () => {
    const { container } = render(<Tile letter="ó" />);
    expect(container.querySelector('.letter')?.textContent).toBe('Ó');
    expect(container.querySelector('.points')?.textContent).toBe('1');
  });
});

describe('AnswerSlot', () => {
  it('renders one empty box per letter', () => {
    const { container } = render(<AnswerSlot length={5} status="empty" />);
    const slot = screen.getByRole('group', { name: copy.slots.empty(5) });
    expect(slot.getAttribute('data-status')).toBe('empty');
    expect(container.querySelectorAll('.emptyBox')).toHaveLength(5);
    expect(container.querySelectorAll('.tile')).toHaveLength(0);
  });

  it('renders a found word as S tiles without points, plus the player', () => {
    const { container } = render(
      <AnswerSlot length={7} status="found" word="canción" player="juli" />,
    );
    screen.getByRole('group', { name: copy.slots.found('canción', 'juli') });
    const tiles = Array.from(container.querySelectorAll('.tile'));
    expect(tiles.map((tile) => tile.textContent)).toEqual(['C', 'A', 'N', 'C', 'I', 'Ó', 'N']);
    expect(tiles.every((tile) => tile.getAttribute('data-size') === 's')).toBe(true);
    expect(container.querySelectorAll('.points')).toHaveLength(0);
    expect(container.querySelector('.player')?.textContent).toBe('juli');
  });

  it('truncates a long player name', () => {
    const { container } = render(
      <AnswerSlot length={4} status="found" word="casa" player="un_nombre_larguisimo" />,
    );
    expect(container.querySelector('.player')?.textContent).toBe('un_nombre_lar…');
    // The accessible label keeps the full name.
    screen.getByRole('group', { name: copy.slots.found('casa', 'un_nombre_larguisimo') });
  });

  it('renders a revealed word as muted letters with no player', () => {
    const { container } = render(<AnswerSlot length={5} status="revealed" word="ñandú" />);
    screen.getByRole('group', { name: copy.slots.revealed('ñandú') });
    const letters = Array.from(container.querySelectorAll('.revealedBox'));
    expect(letters.map((box) => box.textContent)).toEqual(['Ñ', 'A', 'N', 'D', 'Ú']);
    expect(container.querySelector('.player')).toBeNull();
    expect(container.querySelectorAll('.tile')).toHaveLength(0);
  });
});

describe('Button', () => {
  it('is a primary, non-submitting button by default', () => {
    render(<Button>Iniciar</Button>);
    const button = screen.getByRole('button', { name: 'Iniciar' });
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('data-variant')).toBe('primary');
    expect(button.classList.contains('md')).toBe(true);
  });

  it('applies the variant and size', () => {
    render(
      <Button variant="danger" size="lg">
        Terminar
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Terminar' });
    expect(button.classList.contains('danger')).toBe(true);
    expect(button.classList.contains('lg')).toBe(true);
  });

  it('fires clicks, except when disabled', () => {
    const onClick = vi.fn();
    render(
      <>
        <Button onClick={onClick}>Pausar</Button>
        <Button onClick={onClick} disabled>
          Mezclar
        </Button>
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mezclar' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Mezclar' }).disabled).toBe(true);
  });

  it('passes native attributes through', () => {
    render(
      <Button type="submit" aria-describedby="help">
        Guardar
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Guardar' });
    expect(button.getAttribute('type')).toBe('submit');
    expect(button.getAttribute('aria-describedby')).toBe('help');
  });
});

describe('Badge', () => {
  it('renders each variant', () => {
    render(
      <>
        <Badge variant="level">Nivel 3</Badge>
        <Badge variant="region">Rioplatense</Badge>
        <Badge variant="alert">¡Meta!</Badge>
      </>,
    );
    expect(screen.getByText('Nivel 3').getAttribute('data-variant')).toBe('level');
    expect(screen.getByText('Rioplatense').classList.contains('region')).toBe(true);
    expect(screen.getByText('¡Meta!').classList.contains('alert')).toBe(true);
  });
});

describe('LockChip', () => {
  function dashOffset(container: HTMLElement): string {
    const ring = container.querySelector<SVGCircleElement>('.remaining')!;
    return ring.style.strokeDashoffset;
  }

  it('shows the player with the lock and an accessible label', () => {
    const { container } = render(<LockChip player="juli" progress={1} />);
    screen.getByRole('img', { name: copy.locks.locked('@juli') });
    expect(container.querySelector('.name')?.textContent).toBe(copy.locks.name('juli'));
    expect(container.textContent).toContain('🔒');
  });

  it('truncates a long name', () => {
    const { container } = render(<LockChip player="un_nombre_larguisimo" progress={1} />);
    expect(container.querySelector('.name')?.textContent).toBe('@un_nombre_lar…');
  });

  it('draws the ring from the remaining share', () => {
    const full = render(<LockChip player="a" progress={1} />);
    expect(dashOffset(full.container)).toBe('0');
    full.unmount();

    const half = render(<LockChip player="b" progress={0.5} />);
    expect(dashOffset(half.container)).toBe('0.5');
    half.unmount();

    const done = render(<LockChip player="c" progress={0} />);
    expect(dashOffset(done.container)).toBe('1');
  });

  it('clamps out-of-range and invalid progress', () => {
    const over = render(<LockChip player="a" progress={2} />);
    expect(dashOffset(over.container)).toBe('0');
    over.unmount();

    const under = render(<LockChip player="b" progress={-1} />);
    expect(dashOffset(under.container)).toBe('1');
    under.unmount();

    const invalid = render(<LockChip player="c" progress={Number.NaN} />);
    expect(dashOffset(invalid.container)).toBe('1');
  });
});

describe('Panel', () => {
  it('is solid by default and passes attributes through', () => {
    render(<Panel aria-label="ranking">contenido</Panel>);
    const panel = screen.getByLabelText('ranking');
    expect(panel.classList.contains('panel')).toBe(true);
    expect(panel.textContent).toBe('contenido');
  });
});

describe('Logo', () => {
  const brand = copy.brand.toLocaleUpperCase('es');

  it('spells the brand on tiles, the last one settling', () => {
    const { container } = render(<Logo />);
    const logo = screen.getByRole('img', { name: copy.brand });
    const tiles = Array.from(container.querySelectorAll('.tile'));
    expect(tiles.map((tile) => tile.textContent).join('')).toBe(brand);
    expect(tiles.at(-1)!.classList.contains('settling')).toBe(true);
    expect(tiles.filter((tile) => tile.classList.contains('settling'))).toHaveLength(1);
    expect(logo.classList.contains('mono')).toBe(false);
  });

  it('shows one unrotated "P" tile as the icon', () => {
    const { container } = render(<Logo variant="icon" />);
    const tiles = container.querySelectorAll('.tile');
    expect(tiles).toHaveLength(1);
    expect(tiles[0]!.textContent).toBe(brand[0]);
    expect(tiles[0]!.classList.contains('settling')).toBe(false);
  });

  it('has a monochrome variant and scales with the size', () => {
    render(<Logo variant="mono" size={64} />);
    const logo = screen.getByRole('img', { name: copy.brand });
    expect(logo.classList.contains('mono')).toBe(true);
    expect(logo.style.getPropertyValue('--logo-tile')).toBe('64px');
  });

  it('takes a CSS length as the size, for a wordmark that follows the screen', () => {
    render(<Logo size="clamp(26px, 8vw, 48px)" />);
    const logo = screen.getByRole('img', { name: copy.brand });
    expect(logo.style.getPropertyValue('--logo-tile')).toBe('clamp(26px, 8vw, 48px)');
  });
});
