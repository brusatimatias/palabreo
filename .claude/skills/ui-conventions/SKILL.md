---
name: ui-conventions
description: Visual, animation and React conventions for palabreo's web app (overlay, dashboard, landing) — design tokens, the "night game table" look, Tile/AnswerSlot/HUD/lock chips/FoundToast/level-end components, the 1920×1080 overlay canvas, motion and reduced-motion, sounds and copy. Use this whenever creating or modifying anything under apps/web/src (components, CSS Modules, routes, animations, copy), even for small visual tweaks.
effort: low
---

# palabreo UI conventions

`docs/SPEC.md` §7 is the design spec: read the subsection of the component you touch (§7.5 components, §7.6 overlay, §7.7 animations, §7.9 dashboard, §7.10 landing). This skill holds how to apply it in code and the rules that are easy to break.

## Styling

- **CSS Modules + custom properties only.** Every color, font, size, spacing, radius, shadow and easing comes from `apps/web/src/design/tokens.css` (`var(--mustard-500)`, `var(--space-4)`…). No hex values, font stacks or magic shadows in component CSS, no inline style colors, no Tailwind. A value the spec needs that isn't a token yet goes into `tokens.css` first.
- Translucent token colors (e.g. panels at 92 %, coral chips at 15 %) use `color-mix(in srgb, var(--navy-900) 92%, transparent)`, so the hex stays in one place.
- **Color semantics are fixed:** mustard = success/progress/primary, coral = urgency/locks/errors/low time. Coral never marks a success, mustard never an error. Neutral states use the navy scale; no new brand colors.
- **Contrast:** WCAG AA (4.5:1) for all text; coral text on navy only at ≥ 18 px or bold. The only exceptions (§7.2) are decorative: tile point values and revealed answer letters.
- **Hard board-game shadows** on tiles and buttons: `0 4px 0 <element's -600 tone>` (no blur); pressed = `translateY(2px)` + 2 px shadow. Panels use `var(--shadow-panel)`.
- Fonts: `var(--font-display)` (Fredoka 600–700) for tiles, numbers, titles and the timer (with `font-variant-numeric: tabular-nums` on numbers that change); `var(--font-ui)` (Nunito) for everything else. Both are self-hosted through `@fontsource` (latin subset) in `src/design/fonts.ts`; never link Google Fonts or another font CDN.

## Components

- Reusable pieces live in `src/design/` (`Tile`, `Button`, badges…); game features in `src/features/<feature>/` (board, hud, locks, toast, level-end). Build features out of the design components instead of restyling from scratch.
- `Tile`: sizes L 96 / M 56 / S 28 px; letter uppercase; point value bottom-right in `--coral-600` at ~28 % of the letter size; Ñ shown as Ñ. Seed letters never carry accents; found/revealed words use the word's `display` form (with accents).
- `AnswerSlot`: empty / found (S tiles + player name in `--mustard-400`, truncated to 14 chars with "…") / revealed (muted text on `--navy-800`, no name).
- Point values come from the scoring table in `@palabreo/shared`; never duplicate it in the web.
- Buttons: primary mustard, secondary navy-400 outline, danger coral; all with hover, active, `:focus-visible` (2 px `--mustard-400` ring) and disabled (40 % opacity, no shadow).

## Overlay (§7.6)

- Fixed **1920×1080 design canvas** scaled as a whole (`transform: scale()` from the viewport size) — design everything in canvas pixels, never in `vw`/`vh` or media queries. It must look right at 1920×1080 and 1280×720 and survive stream compression (big, high-contrast text; avoid thin strokes and fine gradients).
- Transparent page background; panels on navy-900 at 92 %. Never scroll: answer slots split into 2–4 columns by answer count.
- Layout variants `full` and `compact` (640 px column) come from settings.
- States: waiting, playing, paused (navy veil 60 % + "Pausa"), level end / game over, offline (small coral notice in a corner that doesn't cover the game).
- The overlay renders server state only. The timer animates locally from `endsAt` corrected by the `serverNow` offset; the client never decides when a round ends.

## Motion (§7.7)

- CSS keyframes/transitions by default; Framer Motion only to orchestrate sequences CSS can't express well.
- Use the spec's durations and easings (`var(--ease-bounce)` for entrances). Staggers via a CSS custom property per item (`style={{ '--i': index }}` + `animation-delay: calc(var(--i) * 60ms)`).
- Letter shuffles use FLIP (measure → reorder → invert → play).
- **Every animation needs its `prefers-reduced-motion: reduce` version: a 150 ms fade.** `global.css` has a safety net that shortens durations, but write the fade explicitly in the component.
- Toast queue: at most 3 queued, oldest dropped.

## Copy and sound

- All UI text lives in `src/copy.ts` (rioplatense Spanish, voseo, light humor, always clear: "¡Bien ahí, @juli!"). Components never hardcode strings; functions in `copy.ts` build texts with values.
- Product names (Twitch, Kick, OBS) stay as they are; everything else in Spanish.
- Sounds only for the events in §7.8, low default volume, muted when `sound_enabled` is false, royalty-free with the license documented.

## React

- Function components, named exports, one component per file with its `*.module.css` beside it.
- Protocol data is parsed with the Zod schemas from `@palabreo/shared` at the WebSocket boundary; components receive typed state, never raw JSON.
