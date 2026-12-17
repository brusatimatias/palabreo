# Palabreo

Juego cooperativo de anagramas en tiempo real para el chat de Twitch y Kick, completamente en
español. El streamer agrega un overlay en OBS y su audiencia juega escribiendo palabras en el chat.

La especificación completa está en [`docs/SPEC.md`](docs/SPEC.md).

## Requisitos

- Node.js 22 LTS (`.nvmrc`)
- pnpm 10 (`npm i -g pnpm@10` o `corepack enable`)
- Docker (para Postgres en local)

## Desarrollo local

```sh
pnpm install
cp .env.example .env    # completar los valores
pnpm db:up              # Postgres 16 en docker
pnpm dev                # server en :3000 + web en :5173
```

Abrí http://localhost:5173. Vite hace de proxy de `/api`, `/auth`, `/ws` y `/webhooks` hacia el
server.

## Scripts

| Comando                        | Qué hace                                  |
| ------------------------------ | ----------------------------------------- |
| `pnpm dev`                     | server y web con recarga automática       |
| `pnpm lint`                    | ESLint                                    |
| `pnpm format`                  | Prettier                                  |
| `pnpm typecheck`               | TypeScript en todos los paquetes          |
| `pnpm test`                    | Vitest                                    |
| `pnpm build`                   | build de web y server                     |
| `pnpm start`                   | arranca el build de producción            |
| `pnpm dictionary:load-words`   | carga el diccionario en la base (offline) |
| `pnpm dictionary:build-boards` | genera los tableros (offline)             |

## Estructura

```
apps/server         Fastify: API REST, WebSocket, webhooks y motor del juego
apps/web            React: landing, dashboard y overlay
packages/shared     tipos, esquemas Zod, normalización, puntajes y regiones
packages/dictionary pipeline offline del diccionario y los tableros
```

## Créditos

El diccionario se construye a partir de [RLA-ES](https://github.com/sbosio/rla-es) (LGPL-3.0+ /
GPL-3.0+ / MPL-1.1). Ver [`NOTICE`](NOTICE).
