# Especificación general — Palabreo

Juego cooperativo de anagramas en tiempo real, completamente en español, que se juega de dos maneras: con el chat de un stream de Twitch o Kick, o online con amigos en una sala privada.

## 1. Visión del producto

Palabreo es un juego cooperativo de palabras para hispanohablantes. En pantalla aparece un conjunto de letras desordenadas y todos juntos tienen que encontrar las palabras válidas que se forman con ellas antes de que se termine el tiempo. Hay **dos maneras de jugar**, con el mismo peso en el producto, la landing y la documentación (decidido el 2026-12-19):

- **En un stream**: el streamer abre la página del juego, la muestra en su stream capturando la ventana del navegador en OBS, y su audiencia juega escribiendo palabras en el chat de **Twitch** o **Kick** (§7.13).
- **Con amigos**: alguien crea una sala, comparte el link de invitación o el código, y cada uno entra con un nombre y juega escribiendo palabras desde su navegador, en la compu o en el celular (§13).

Las reglas, los tableros, el diccionario y el motor son los mismos en las dos: solo cambia de dónde llegan las palabras y quién maneja la partida.

**Todo el producto está en español**: palabras, interfaz, textos del juego, mensajes y documentación para el usuario. El diccionario abarca el español de España y de toda Latinoamérica, y quien maneja la partida elige con qué variante regional jugar.

### Público
- **Streamer**: se loguea con su cuenta de Twitch o de Kick (OAuth), abre la página del juego, la captura en OBS, configura la partida y la arranca. El juego lee el chat de **su propio canal**, el de la cuenta con la que se logueó; no se puede elegir otro canal escribiendo su nombre.
- **Espectador**: no se registra. Juega escribiendo en el chat del canal; cualquiera que acierte pasa a ser jugador, identificado por su id de usuario en la plataforma y mostrado con su nombre visible.
- **Anfitrión de una sala**: no se registra ni necesita cuenta de ninguna plataforma. Crea la sala poniendo su nombre, comparte el link, configura la partida, la arranca y también juega (§13).
- **Invitado de una sala**: no se registra. Entra con el link o escribiendo el código de la sala, elige un nombre y juega escribiendo palabras en la sala (§13).
- Si una misma persona se loguea con Twitch y con Kick, son dos streamers distintos, cada uno con su configuración y sus partidas. No hay vinculación de cuentas. Las salas tampoco se vinculan con ninguna cuenta.

### Alcance del MVP
- Dos maneras de jugar: en un stream (Twitch y Kick) y con amigos en salas online (§13).
- Partidas cooperativas por rondas con timer, meta de palabras por nivel y progresión de niveles.
- Sistema de candados por jugador.
- Diccionario multirregional con selección de región.
- Página del juego para el streamer: el juego, los controles, la configuración y los resultados en una sola vista, que se muestra en el stream con una captura de ventana de OBS (§7.13).
- Página de la sala: el juego, un campo para escribir palabras, los jugadores y, para el anfitrión, los controles y la configuración (§13).
- Landing pública que presenta las dos maneras de jugar.

### Fuera del MVP (no implementar ahora)
- Letras ocultas (?) y letras trampa.
- Unirse a una sala escaneando un QR, salas públicas o con buscador, chat de texto dentro de la sala, cuentas de jugador e historial entre salas.
- Feedback individual a cada intento en las salas ("ya la encontraron", "no existe"): como en el chat, el tablero es la respuesta (decidido el 2026-12-19).
- YouTube y otras plataformas.
- Rankings globales o históricos entre canales.
- Monetización, suscripciones, traducción a otros idiomas.
- Múltiples instancias o escalado horizontal.

---

## 2. Reglas del juego

Las reglas son las mismas en un stream y en una sala (§13). Todos los valores marcados como *configurable* se editan desde la página del juego (§7.9) o, en una sala, desde los controles del anfitrión (§13.6), y se guardan en `settings` (§6.1). Los valores indicados son los defaults.

### Tablero
- Cada tablero tiene una **palabra semilla** de 6 a 9 letras. Las letras se muestran desordenadas.
- Las **respuestas** son todas las palabras válidas, de 3 letras o más, que se forman con esas letras (cada letra se usa como máximo la cantidad de veces que aparece en la semilla), **filtradas por la región del diccionario elegida** (§6.3).
- Un tablero es apto para una región si, después del filtro, tiene **entre 15 y 40 respuestas**.
- Las respuestas se muestran como casilleros vacíos, ordenados por longitud (ascendente) y luego alfabéticamente. El largo de cada palabra es visible desde el inicio.
- No se repite un tablero que el mismo canal (o la misma sala) haya jugado en los últimos 30 días, salvo que no queden tableros disponibles.

### Ronda
- Duración: **120 s** (*configurable*: 60 a 300 s).
- **Meta del nivel**: un porcentaje de las respuestas, redondeado hacia arriba: **60 %** (*configurable*: 30 a 100 %). Si se alcanza antes de que termine el tiempo, el nivel se supera.
- La ronda termina cuando se acaba el tiempo o cuando se encontraron todas las palabras.
- Al terminar se muestra la **pantalla de fin de nivel** durante 8 s, con las palabras no encontradas reveladas. Si el nivel se superó, arranca automáticamente el siguiente.
- **Estrellas**: 1 ★ si se llegó a la meta, 2 ★ con el 80 % de las respuestas (redondeado hacia arriba, como la meta), 3 ★ con el 100 %.
- Si no se llega a la meta: "Fin de la partida". El streamer (o el anfitrión de la sala) puede reiniciar desde el nivel 1.
- Dificultad por nivel: niveles 1–3 con semillas de 6 letras, 4–6 con 7, 7–9 con 8, y del 10 en adelante con 9.
- Si no hay ningún tablero apto para el largo del nivel y la región (incluso permitiendo repetidos), se prueba con el largo anterior (9 → 8 → 7 → 6). Si no hay ninguno en ningún largo, la partida termina y el dashboard muestra el aviso.
- **Saltar nivel**: termina la ronda sin pantalla de fin de nivel y arranca enseguida el nivel siguiente con otro tablero. El nivel saltado no da estrellas, los puntos ya ganados se mantienen y no cuenta como fin de partida.
- **Terminar**: cierra la partida y guarda sus estadísticas; no queda como "Continuar desde el nivel X", que solo se ofrece para una partida cortada por un reinicio del servidor (§12).

### Intentos
Un intento es un mensaje del chat del canal o lo que un jugador manda desde el campo de la sala (§13.5); los dos siguen exactamente las mismas reglas.
- Se toma el **primer token** del mensaje. Se ignoran los mensajes que empiezan con `!` y los que tienen menos de 3 letras o más letras que la semilla.
- El token se normaliza con la función compartida (§6.5): minúsculas, sin tildes ni diéresis, **la ñ se conserva como letra distinta de la n**, solo letras a–z más ñ.
- Un intento es **acierto** si la palabra está entre las respuestas de la ronda, no fue encontrada antes y el jugador no tiene candado.
- Los intentos inválidos o repetidos se ignoran en silencio, sin penalización.

### Candados
- Cuando un jugador acierta, recibe un **candado** y no puede volver a acertar hasta que se libere.
- El candado se libera al pasar **15 s** (*configurable*: 0 a 60 s; con 0 se desactiva el sistema) **o** cuando otros 2 jugadores distintos aciertan una palabra, lo que ocurra primero.
- Mientras un jugador tiene candado, sus mensajes se ignoran.

### Puntaje
- Cada letra tiene un valor (tabla en `packages/shared`):
  - 1 pt: A E O I S N R U L T
  - 2 pt: D G
  - 3 pt: C B M P
  - 4 pt: H F V Y
  - 5 pt: Q
  - 8 pt: J Ñ X
  - 10 pt: Z K W
- Puntos de una palabra = suma de los valores de sus letras. Si la palabra usa todas las letras de la semilla: **×2**.
- El ranking de jugadores es **por partida** y se reinicia al arrancar desde el nivel 1.

---

## 3. Stack

| Capa | Tecnología |
|---|---|
| Lenguaje | TypeScript en todo el monorepo (modo `strict`) |
| Monorepo | pnpm workspaces, un único repositorio |
| Backend | Node.js 22 LTS + Fastify |
| Tiempo real | WebSocket nativo (`@fastify/websocket`) |
| Base de datos | PostgreSQL 16 + Drizzle ORM + migraciones de Drizzle Kit |
| Validación | Zod (incluye los esquemas de eventos compartidos) |
| Frontend | React 19 + Vite + React Router |
| Estilos | CSS Modules + custom properties (design tokens de §7). Sin Tailwind |
| Animaciones | CSS (keyframes/transitions); Framer Motion solo si hace falta orquestar secuencias |
| Twitch | OAuth + EventSub WebSocket (`channel.chat.message`) |
| Kick | OAuth 2.1 con PKCE + webhooks `chat.message.sent`, con verificación de firma |
| Diccionario | Diccionarios Hunspell de RLA-ES, expandidos con `hunspell-reader`, + frecuencias de FrequencyWords + scripts offline en `packages/dictionary` |
| Tests | Vitest (unit e integración) y Playwright (smoke test de la página del juego) |
| Lint/format | ESLint + Prettier |
| Logs | pino (JSON estructurado) |
| Sesiones | Cookie firmada y cifrada (`@fastify/secure-session`), sin tabla de sesiones; las salas usan una cookie del mismo tipo por jugador (§13.4) |
| Deploy | Render (Web Service para la app + Static Site para la landing) + Neon Postgres, todo en planes gratuitos (§12) |

> Antes de implementar cada integración, el agente debe **consultar la documentación oficial vigente** de Twitch (dev.twitch.tv) y Kick (docs.kick.com), porque los scopes, endpoints y formatos de evento pueden haber cambiado.

---

## 4. Repositorio y despliegue

### Estructura
```
palabreo/
├── apps/
│   ├── server/              # Fastify: API REST, WebSocket, webhooks, motor
│   │   └── src/
│   │       ├── adapters/    # twitch/, kick/, dev/, room/  → ChatMessage normalizado
│   │       ├── engine/      # GameEngine, GameState, reglas puras, timers
│   │       ├── auth/        # OAuth Twitch y Kick, sesiones, cookies de sala
│   │       ├── realtime/    # hub de WebSocket por canal
│   │       ├── rooms/       # salas: creación, jugadores en memoria, vencimiento
│   │       ├── routes/      # REST y webhooks
│   │       └── db/          # esquema Drizzle, repositorios
│   └── web/                 # React: landing, página del juego y página de la sala
│       └── src/
│           ├── routes/      # /, /dashboard, /sala/nueva, /sala/:code
│           ├── design/      # tokens.css, componentes base (Tile, Button…)
│           └── features/    # game (tablero, hud, candados, toast, fin de nivel, sonidos), dashboard, room
├── packages/
│   ├── shared/              # tipos, esquemas Zod, normalize(), puntajes, regiones
│   └── dictionary/          # pipeline offline del diccionario y los tableros
├── docs/
└── .env.example
```

### Despliegue
- **La app es un único proceso** en producción: Fastify sirve la API, el WebSocket, los webhooks de Kick y el build estático de la página del juego y de las salas, bajo el mismo dominio.
- **La landing es un sitio estático aparte** (build `build:landing` de `apps/web`), para que esté siempre disponible aunque el servidor de la app esté dormido (§12).
- `packages/dictionary` **no se despliega**: se ejecuta en local para generar los datos y cargarlos en la base con un comando.
- La estructura permite, más adelante, mover el frontend a un CDN o separar el motor en otro servicio sin reorganizar el repo.

---

## 5. Arquitectura

```
 Twitch EventSub WS ─┐
 Kick Webhooks ──────┤
 Simulador (dev) ────┼─► Adaptadores ─► ChatMessage ─► GameEngine (memoria) ─► Hub WS ─┬─► Página del juego ─► captura de ventana (OBS)
 Sala (WS jugadores) ┘                                     │                           └─► Página de la sala (anfitrión e invitados)
                                                           ▼
                                              PostgreSQL (palabras, tableros, streamers, salas, configuración, estadísticas)
```

Una sala es un canal más para el motor: tiene su propio `channelId` (§6.1) y sus intentos llegan como `ChatMessage` desde el adaptador `room`. El motor, las reglas, el hub y el ciclo de vida de los canales no distinguen entre un canal de stream y una sala (§13.1).

### 5.1 Adaptadores de chat
Interfaz común:

```ts
interface ChatAdapter {
  platform: 'twitch' | 'kick' | 'dev' | 'room';
  connect(channel: ConnectedChannel): Promise<void>;
  disconnect(channelId: string): Promise<void>;
  onMessage(handler: (msg: ChatMessage) => void): void;
}

type ChatMessage = {
  platform: 'twitch' | 'kick' | 'dev' | 'room';
  channelId: string;    // id del streamer (o de la sala) en nuestra base
  userId: string;       // id del usuario en la plataforma (en una sala, el id del jugador)
  username: string;     // nombre visible
  text: string;
  receivedAt: number;   // epoch ms
};
```

- **Twitch**: una conexión EventSub WebSocket **por canal conectado**, con el token del streamer (scope `user:read:chat`) y una suscripción a `channel.chat.message`. Twitch no permite mezclar en una misma sesión suscripciones creadas con tokens de usuarios distintos, por eso no puede ser una conexión por instancia (decidido el 2026-12-17). Maneja keepalive, reconexión y `session_reconnect`. Con *shared chat*, los mensajes que vienen de otro canal (`source_broadcaster_user_id` distinto del canal) se ignoran: solo juega el chat propio (decidido el 2026-12-17).
- **Kick**: endpoint `POST /webhooks/kick`. Verifica la firma de cada request con la clave pública de Kick y rechaza las inválidas. Al conectar un canal se suscribe al evento vía API y al desconectarlo se desuscribe. Deduplica por id de mensaje. Kick da de baja sin avisar las suscripciones de una app cuyo webhook falla durante más de un día: mientras haya canales conectados, el servidor revisa cada 10 min que sus suscripciones sigan existiendo (con el token de app, `client_credentials`), y si falta una, el canal pasa a `error` y se vuelve a suscribir (§12).
- **Dev**: simulador de chat que recibe mensajes desde un panel de la página del juego. Solo existe con `NODE_ENV=development`, junto con un login de desarrollo que crea un streamer de prueba (plataforma `dev`), para usarla sin OAuth.
- **Room**: el adaptador de las salas (§13). `connect` y `disconnect` no hacen nada, porque no hay plataforma externa a la que suscribirse; `onMessage` emite los intentos que los jugadores mandan por el WebSocket de la sala, como `ChatMessage` con `platform: 'room'`, el id del jugador como `userId` y su nombre como `username`. Existe también en producción.

### 5.2 Motor del juego
- `GameEngine` mantiene un `Map<channelId, GameState>` en memoria.
- Cada partida tiene su propio timer en el servidor, que es la fuente de verdad. Los clientes solo muestran el estado que reciben.
- Al iniciar cada ronda, el motor elige un tablero apto para la región configurada y calcula el set de respuestas filtrado (§6.4). Ese set queda fijo durante la ronda.
- Las reglas se implementan como **funciones puras** (`applyGuess(state, msg, now) → { state, events }`, `tick(state, now)`, etc.), testeables sin I/O.
- Cada cambio relevante emite eventos al hub de WebSocket del canal.
- Al terminar cada partida se guardan estadísticas básicas, y al terminar cada nivel, un snapshot de la partida.
- Si el servidor se reinicia, la ronda en curso se pierde, pero la partida se puede continuar desde el último nivel guardado (ver "Tolerancia a reinicios" en §12). Mientras tanto, la página del juego muestra "Esperando que arranque la partida…".

### 5.3 Tiempo real
- Dos endpoints, con el mismo protocolo de eventos:
  - `wss://…/ws/dashboard`, el de la página del juego, autenticado con la cookie de sesión y el chequeo de origen (§8). Admite hasta 5 conexiones por canal (varias pestañas); la siguiente se cierra con `1013`. El overlay de OBS con su token de solo lectura existió hasta el paso 12 y se eliminó (§7.13).
  - `wss://…/ws/room/:code`, el de la página de la sala, autenticado con la cookie del jugador en esa sala y el mismo chequeo de origen (§13.4). Una conexión por jugador: si el mismo jugador abre otra, la anterior se cierra. Como cada jugador tiene una sola conexión, el tope es el cupo de la sala (§13.3).
- Al conectarse, el cliente recibe un `state.snapshot` completo y después eventos incrementales. El timer viaja como `endsAt` (epoch ms) junto con `serverNow`; el cliente lo anima localmente compensando el desfase de reloj.
- El snapshot incluye `soundEnabled`. Si cambia el sonido, el servidor reenvía un `state.snapshot` completo a todas las pestañas abiertas en lugar de un evento específico. En las salas el sonido es una preferencia de cada dispositivo y no viaja en el snapshot (§13.6).
- En una sala, el snapshot incluye además la lista de jugadores (§5.4).

### 5.4 Eventos servidor → cliente (esquemas Zod en `shared`)

| Evento | Payload principal |
|---|---|
| `state.snapshot` | estado completo visible, incluida la partida que se puede continuar después de un reinicio (`resumable: { nivel } \| null`, §12) |
| `round.started` | nivel, letras desordenadas, slots `{index, length}[]`, meta, `endsAt`, región |
| `letters.shuffled` | nuevo orden de las letras |
| `word.found` | índice del slot, palabra (forma visible), jugador, puntos, `isFullWord` |
| `lock.added` / `lock.released` | jugador, `releasesAt` |
| `goal.reached` | nivel |
| `round.ended` | resultado, estrellas, encontradas/total, palabras no encontradas |
| `game.over` | nivel alcanzado, top jugadores |
| `game.paused` / `game.resumed` | `endsAt` recalculado |
| `connection.status` | estado de la conexión con la plataforma de chat (en una sala, solo `restarting`, §12) |
| `room.players` | solo en salas: lista completa de jugadores `{ id, name, isHost, online }[]`, enviada cada vez que alguien entra, se conecta, se desconecta o es expulsado (§13.3) |
| `room.closed` | solo en salas, solo al jugador expulsado, justo antes de cerrar su conexión: `reason: 'kicked'` (§13.3) |

### 5.5 Comandos página del juego / sala → servidor
`game.start`, `game.pause`, `game.resume`, `game.skipLevel`, `game.restart`, `game.stop`, `letters.shuffle`. Solo los acepta el dueño autenticado del canal o, en una sala, el anfitrión.

`game.start` indica desde dónde arrancar: `from: 'new'` (nivel 1) o `from: 'saved'` ("Continuar desde el nivel X", desde el último snapshot guardado, §12).

En las salas hay además:
- `guess` (`{ text }`, hasta 30 caracteres): lo manda cualquier jugador de la sala, anfitrión incluido, y entra al motor como un intento (§2). No tiene respuesta.
- `room.kick` (`{ playerId }`): solo el anfitrión; expulsa a un invitado (§13.3).

### 5.6 API REST
- `GET /auth/twitch`, `GET /auth/twitch/callback`
- `GET /auth/kick`, `GET /auth/kick/callback`
- `POST /auth/logout`
- `GET /api/me`
- `GET /api/settings`, `PATCH /api/settings`
- `GET /api/regions` (lista de regiones y perfiles disponibles para el selector)
- `POST /api/rooms` (crea una sala con el nombre del anfitrión y devuelve su código, §13.2)
- `GET /api/rooms/:code` (si la sala existe y quién es el jugador según su cookie, o `null` si todavía no entró; para el anfitrión incluye la configuración)
- `POST /api/rooms/:code/players` (entra a la sala con un nombre, §13.3)
- `PATCH /api/rooms/:code/settings` (solo el anfitrión)
- `POST /webhooks/kick`
- `GET /health`

---

## 6. Datos y diccionario

### 6.1 Modelo de datos (Drizzle/Postgres)
- **streamers**: `id`, `platform` (`twitch` | `kick` | `dev` | `room`), `platform_user_id`, `login`, `display_name`, `avatar_url`, `access_token` (cifrado), `refresh_token` (cifrado), `token_expires_at`, `created_at`. Único por (`platform`, `platform_user_id`). Es la tabla de los **canales** donde se juega: cada sala tiene su fila con `platform = 'room'`, el código de la sala como `platform_user_id` y `login`, el nombre del anfitrión como `display_name` y sin tokens, para que `settings`, `game_sessions` y `played_boards` funcionen igual para las salas (§13.1).
- **rooms**: `streamer_id` (PK, referencia a `streamers` con borrado en cascada), `code` (único), `created_at`, `last_active_at`. Al borrar la fila de `streamers` de una sala se borra todo lo suyo (§13.7).
- **settings**: `streamer_id`, `round_seconds` (120), `goal_percent` (60), `lock_seconds` (15), `dictionary_region` (`general`), `sound_enabled` (true). Las columnas `streamers.overlay_token` y `settings.overlay_layout` se eliminaron en el paso 12 con la migración `0003_drop_overlay` (§7.13).
- **words**: `id`, `normalized` (única), `display` (forma con tildes para mostrar), `regions` (integer, bitmask), `frequency` (número).
- **boards**: `id`, `seed` (normalizada), `display_letters` (las letras de la semilla normalizada, ordenadas; el motor las mezcla al empezar cada ronda), `length`, `answers` (jsonb: `[{ normalized, display, regions }]`). La dificultad de un tablero es el largo de su semilla (§2), así que no hay columna aparte.
- **game_sessions**: `id`, `streamer_id`, `region`, `started_at`, `ended_at`, `max_level`, `total_words`, `players_count`, `snapshot` (jsonb: nivel actual, ranking, región y configuración al terminar el último nivel; se usa para continuar después de un reinicio, §12).
- **played_boards**: `streamer_id`, `board_id`, `played_at`.

Los tokens OAuth se guardan cifrados con AES-256-GCM, usando una clave de entorno.

No hay tabla de sesiones: la sesión del streamer viaja en una cookie firmada y cifrada con su `id` (§8). Tampoco hay tabla de jugadores de sala: viven en memoria y en la cookie de cada uno (§13.4).

### 6.2 Regiones
Fuente: diccionarios Hunspell del proyecto **RLA-ES** (github.com/sbosio/rla-es), una variante por país. Licencia: LGPL-3.0+ / GPL-3.0+ / MPL-1.1, a elección. Palabreo usa la versión v2.9 bajo **LGPL-3.0 o posterior**. La atribución y la licencia deben quedar en `packages/dictionary/README.md`, en un archivo `NOTICE` del repo y en la landing.

Cada región es un bit del bitmask `regions` (definido en `shared/regions.ts`):

| Código | Región | Código | Región |
|---|---|---|---|
| `es_ES` | España | `es_HN` | Honduras |
| `es_AR` | Argentina | `es_MX` | México |
| `es_BO` | Bolivia | `es_NI` | Nicaragua |
| `es_CL` | Chile | `es_PA` | Panamá |
| `es_CO` | Colombia | `es_PE` | Perú |
| `es_CR` | Costa Rica | `es_PR` | Puerto Rico |
| `es_CU` | Cuba | `es_PY` | Paraguay |
| `es_DO` | República Dominicana | `es_SV` | El Salvador |
| `es_EC` | Ecuador | `es_US` | Estados Unidos |
| `es_GT` | Guatemala | `es_UY` | Uruguay |
| | | `es_VE` | Venezuela |

**Perfiles seleccionables** (valor de `dictionary_region`):

| Perfil | Palabras válidas |
|---|---|
| `general` (default) | válidas en **todas** las regiones (intersección) |
| `todo` | válidas en **alguna** región (unión) |
| `rioplatense` | válidas en `es_AR` o `es_UY` |
| `espana` | válidas en `es_ES` |
| `mexico` | válidas en `es_MX` |
| `es_XX` | cualquier país individual de la tabla |

Una palabra es válida para un perfil si `(word.regions & perfil.mask) != 0`. El perfil `general` es la excepción: exige todos los bits.

### 6.3 Pipeline del diccionario (`packages/dictionary`)
Pipeline offline, reproducible y con un comando por paso:

1. **Descarga** de los diccionarios `.dic`/`.aff` de cada región de RLA-ES (versión fijada en la configuración).
2. **Expansión** de cada diccionario a todas sus formas flexionadas con la librería `hunspell-reader` (proyecto cspell, MIT), que interpreta los `.aff` desde Node. Si alguna regla parece mal interpretada, se compara contra `unmunch` de Hunspell corrido en un contenedor Docker descartable.
3. **Unión**: una entrada por palabra normalizada, con el bitmask de las regiones donde aparece. Si varias formas visibles colapsan en la misma normalizada (p. ej. "papa" y "papá"), se guarda como `display` la más frecuente.
4. **Filtros**: se descartan nombres propios, siglas, palabras con caracteres fuera de `[a-zñáéíóúü]`, y palabras de menos de 3 o más de 9 letras. También las abreviaturas que RLA-ES trae sin punto y en minúscula (`pág`, `núm`, `etc`), listadas a mano en `packages/dictionary/abbreviations.txt`: es una lista de abreviaturas, no un filtro de contenido.
5. **Frecuencia**: se asigna a cada palabra su frecuencia de uso en español, tomada de **FrequencyWords** (github.com/hermitdave/FrequencyWords, subtítulos de OpenSubtitles 2018; datos bajo CC-BY-SA 4.0, con la misma atribución que RLA-ES: `NOTICE`, README del paquete y landing). Las palabras por debajo de un umbral configurable se descartan, para que el juego use palabras que la gente conoce.
6. **Agregados manuales por región**: `whitelist.<codigo>.txt` (p. ej. `whitelist.es_AR.txt`) para voseo, lunfardo y regionalismos que no estén en Hunspell o que el filtro de frecuencia haya descartado. Esas palabras se suman con el bit de su región y ignoran el umbral de frecuencia.
7. **No hay lista negra**: no se filtran palabras por ser groseras, ofensivas o vulgares. Si existen en el diccionario y en el uso, son válidas.
8. **Salida**: carga de la tabla `words` (`pnpm dictionary:load-words`), por la conexión directa `DATABASE_URL_UNPOOLED` (§12).

### 6.4 Generación de tableros
- Las **semillas** se eligen **solo entre palabras del perfil `general`**, de 6 a 9 letras, para que un mismo tablero sirva en cualquier región.
- Para cada semilla se calculan sus subanagramas (comparando multiconjuntos de letras) contra **toda** la tabla `words`, y cada respuesta se guarda con su bitmask.
- Una semilla se guarda como tablero si, para el perfil `general`, tiene entre 15 y 40 respuestas.
- Las semillas que son anagramas entre sí ("ramas"/"armas") tienen las mismas letras y las mismas respuestas: se guarda un solo tablero por conjunto de letras, con la palabra `general` más frecuente como semilla. Al regenerar, cada tablero conserva la semilla que ya tenía mientras siga siendo una palabra `general` del grupo, para no perder su id ni el historial de partidas (`played_boards`).
- En tiempo de juego, las respuestas se filtran por el perfil del canal; si un tablero queda fuera del rango 15–40 para ese perfil, se descarta y se elige otro.
- Objetivo: al menos 300 tableros por cada largo de semilla.
- Comando: `pnpm dictionary:build-boards`.

### 6.5 Normalización (única fuente de verdad, en `shared`)
1. Componer a NFC, para que una ñ escrita como `n` + tilde combinante cuente como ñ.
2. `toLocaleLowerCase('es')`.
3. Descartar el carácter que se usa como marcador si viene en el texto, y reemplazar `ñ` por ese marcador temporal.
4. NFD y eliminar marcas diacríticas (tildes y diéresis).
5. Restaurar `ñ`.
6. Eliminar todo lo que no sea `[a-zñ]`.

Tests obligatorios: `canción → cancion`, `PINGÜINO → pinguino`, `Ñandú → ñandu`, `año ≠ ano`, `¡Hola! → hola`.

---

## 7. Diseño

### 7.1 Concepto visual
"Mesa de juego de noche": fondo **azul noche** profundo, **fichas color crema** como piezas físicas, **amarillo mostaza** para lo positivo y el progreso, **coral** para la urgencia y lo que pide atención (candados, tiempo bajo, alertas). Estética de juego de mesa moderno: plana, con profundidad sutil (sombras duras hacia abajo), sin perspectiva isométrica ni neón.

### 7.2 Paleta (design tokens en `apps/web/src/design/tokens.css`)

**Azul noche — fondos y superficies**
| Token | Hex | Uso |
|---|---|---|
| `--navy-950` | `#070D1A` | fondo más profundo, viñetas |
| `--navy-900` | `#0B1426` | fondo principal |
| `--navy-800` | `#13213A` | paneles y superficies |
| `--navy-700` | `#1C2E4D` | superficies elevadas, casilleros vacíos |
| `--navy-600` | `#2A3F63` | bordes, divisores |
| `--navy-400` | `#4A6290` | bordes activos, íconos secundarios |

**Amarillo mostaza — primario, progreso y aciertos**
| Token | Hex | Uso |
|---|---|---|
| `--mustard-600` | `#B9851C` | borde y sombra de elementos mostaza |
| `--mustard-500` | `#E3A72F` | primario: botones, barra de progreso, palabra encontrada |
| `--mustard-400` | `#F0B940` | hover, brillo, nombres de jugadores |
| `--mustard-200` | `#F6D98A` | highlights suaves, contorno de estrellas vacías |

**Coral — acento, urgencia y alertas**
| Token | Hex | Uso |
|---|---|---|
| `--coral-600` | `#D94E40` | borde y sombra del coral, valor en puntos de las fichas |
| `--coral-500` | `#FF6B5B` | candados, timer bajo, errores, badges |
| `--coral-400` | `#FF8577` | hover |
| `--coral-200` | `#FFC2BA` | fondos suaves de alerta (sobre navy, con opacidad) |

**Crema y textos**
| Token | Hex | Uso |
|---|---|---|
| `--cream-100` | `#FFF4DC` | cara de las fichas |
| `--cream-300` | `#E8D9B5` | canto/sombra de las fichas |
| `--text-primary` | `#F5F1E6` | texto principal sobre navy |
| `--text-secondary` | `#A9B6CC` | texto secundario |
| `--text-muted` | `#6E7F9C` | texto deshabilitado o de ayuda |
| `--text-on-light` | `#0B1426` | texto sobre crema o mostaza |

Reglas:
- Contraste mínimo WCAG AA (4.5:1) en todo el texto. El coral sobre navy solo se usa en textos de 18 px o más, o en negrita.
  - Excepciones decorativas (decididas el 2026-12-17): el valor en puntos de las fichas (`--coral-600` sobre `--cream-100`, ~3.8:1) y las letras de las palabras reveladas (`--text-muted` sobre `--navy-800`, ~4:1). Los puntos son un detalle visual (el valor real aparece en el cartel de acierto) y las reveladas son apagadas a propósito; su texto accesible va en la etiqueta del casillero. Fuera de estos dos casos la regla no tiene excepciones.
- El coral **nunca** se usa para aciertos y el mostaza **nunca** para errores.
- No se agregan colores de marca nuevos; los estados neutros usan la escala navy.

### 7.3 Tipografía (Google Fonts, servidas desde nuestro dominio)
- Las fuentes se sirven desde el propio dominio con los paquetes `@fontsource` (los mismos archivos de Google Fonts, solo el subconjunto `latin`, que cubre ñ, tildes, ü, ¡ y ¿): la página del juego no depende de un servidor externo mientras se transmite, la CSP queda en el mismo origen y los visitantes no le pasan su IP a Google.
- **Display, fichas y números**: `Fredoka` (600–700).
- **UI y texto**: `Nunito` (400, 600, 800).
- Timer y contadores: `Fredoka` con `font-variant-numeric: tabular-nums`.
- Escala: 12 / 14 / 16 / 20 / 24 / 32 / 48 / 64 / 96 px. En la zona del juego, los tamaños grandes (fichas, timer, contador, cartel, títulos) son fluidos: se calculan con unidades del contenedor dentro de esos topes (tokens `--game-*`, §7.6).

### 7.4 Espaciado, bordes y sombras
- Espaciado en escala de 4 px: 4, 8, 12, 16, 24, 32, 48, 64.
- Radios: `--radius-sm 6px` (casilleros), `--radius-md 10px` (fichas, botones), `--radius-lg 16px` (paneles), `--radius-full` (badges, avatares).
- **Sombra dura** de juego de mesa (sin blur) en fichas y botones: `0 4px 0 <tono-600 del elemento>`. Al presionar: desplazamiento de 2 px hacia abajo y sombra de 2 px.
- Sombra de paneles: `0 12px 32px rgba(7, 13, 26, 0.5)`.

### 7.5 Componentes clave

**Ficha de letra (`Tile`)**
- Cara `--cream-100`, letra en `--text-on-light` (Fredoka 700, mayúscula), canto inferior de 4 px `--cream-300`, `--radius-md`.
- Valor en puntos en la esquina inferior derecha, en `--coral-600`, a ~28 % del tamaño de la letra.
- Tamaños: L hasta 96 px (letras de la ronda), M 56 px (landing, pantallas intermedias), S hasta 28 px (dentro de los casilleros). En la zona del juego, L y S se achican con el espacio disponible (§7.6).
- La Ñ se muestra como Ñ. Las letras de la semilla nunca llevan tilde; las palabras encontradas o reveladas se muestran con su forma visible (`display`, con tildes).

**Casillero de respuesta (`AnswerSlot`)**
- Vacío: fila de cuadrados `--navy-700` con borde `--navy-600`, uno por letra.
- Encontrado: los cuadrados se convierten en fichas S crema con la palabra, y a la derecha aparece el nombre del jugador en `--mustard-400` (truncado a 14 caracteres con "…").
- Revelado al final sin encontrar: letras en `--text-muted` sobre `--navy-800`, sin nombre.

**HUD (barra superior)**
- Nivel: badge mostaza con texto navy.
- Timer: crema; por debajo de 15 s pasa a **coral con pulso**.
- Progreso: "12 / 18" (encontradas / total de palabras del tablero) + barra mostaza sobre `--navy-700` en la misma escala, con una marca vertical crema en la meta.
- Región: badge pequeño contorneado `--navy-400` con el nombre del perfil (p. ej. "Rioplatense").

**Barra de candados**
- Chips con 🔒 + nombre, fondo coral al 15 % de opacidad, borde `--coral-500`, y un anillo de progreso que se vacía hasta `releasesAt`.
- Máximo 6 visibles, el resto como "+N".

**Cartel de acierto (`FoundToast`)**
- "¡@usuario encontró **CANCIÓN**! +18", centrado debajo del tablero. La `@` es cosa del chat: en las salas los nombres se muestran sin `@`, en el cartel, los slots, los candados y el ranking (decidido el 2026-12-19).
- Fondo `--mustard-500`, texto `--text-on-light`, sombra dura `--mustard-600`.
- Palabra completa: borde de 3 px `--cream-100` (el coral nunca marca un acierto, §7.1; decidido el 2026-12-17) y el texto "¡PALABRA COMPLETA! ×2".
- Si llegan varios aciertos seguidos, se encolan (máximo 3 en cola; los más viejos se descartan).

**Pantalla de fin de nivel**
- Panel `--navy-800`, `--radius-lg`, en una franja ancha debajo del tablero, que sigue mostrando las palabras reveladas.
- Título: "¡Nivel superado!" (mostaza) o "Fin de la partida" (coral).
- 3 estrellas: llenas en mostaza, vacías con contorno `--mustard-200`.
- Palabras X/Y, top 3 jugadores del nivel con sus puntos y cuenta regresiva al siguiente nivel.

**Botones (página del juego y landing)**
- Primario: mostaza con texto navy. Secundario: contorno `--navy-400` con texto crema. Peligro: coral con texto navy.
- Todos con sombra dura y estados hover, active, focus-visible (anillo de 2 px `--mustard-400`) y disabled (opacidad 40 %, sin sombra).

### 7.6 Zona del juego
La parte principal de la página del juego (§7.13), la que el público mira en el stream, y también de la página de la sala (§13.6), que la reusa tal cual salvo lo que se indica ahí para el celular. Hasta el paso 12 fue un overlay de OBS aparte (`/overlay/:token`, lienzo fijo de 1920×1080 escalado); se reemplazó por esta zona fluida (decidido el 2026-12-17).

- Ocupa todo el espacio que le deja la página, sobre `--navy-900`. El tablero es un panel `--navy-800`; debajo queda una franja reservada para el cartel de acierto (así el tablero no salta cuando aparece uno), que se agranda para la pantalla de fin de nivel.
- **Tamaños fluidos**: la zona es un contenedor CSS y los tamaños grandes se calculan con sus unidades (`cqi`/`cqb`) dentro de topes (tokens `--game-*` en `tokens.css`): las fichas L hasta 96 px, el timer hasta 48 px. Los slots son su propio contenedor: la ficha S es la más grande (hasta 28 px) con la que entran todas las filas y, en cada columna, la palabra más larga del tablero más un nombre. Se lee bien capturada en 1920×1080 y en 1280×720.

```
┌──────────────────────────────────────────────────────────┐
│ [NIVEL 3]  [Rioplatense]     ⏱ 01:24      12 / 18 ▓▓▓░░  │  HUD
├──────────────────────────────────────────────────────────┤
│          [C] [A] [N] [C] [I] [O] [N]                      │  fichas L
├─────────────────────────────┬────────────────────────────┤
│ ▢▢▢   SOL      @juli        │ ▢▢▢▢▢   ▢▢▢▢▢              │  slots en columnas,
│ ▢▢▢▢  ▢▢▢▢                  │ ▢▢▢▢▢▢  CANCIÓN  @pepe     │  ordenados por largo
├─────────────────────────────┴────────────────────────────┤
│ 🔒 @juli  🔒 @pepe                                         │  candados
└──────────────────────────────────────────────────────────┘
            ┌──────────────────────────────────┐
            │ ¡@pepe encontró CANCIÓN! +18     │  toast (o fin de nivel)
            └──────────────────────────────────┘
```
- Los slots se reparten en 2 a 4 columnas según la cantidad de respuestas. Nunca hay scroll.
- Estados:
  - **Conectando**: "Conectando…" hasta que llega el primer snapshot.
  - **Esperando partida**: logo de Palabreo + "Esperando que arranque la partida…".
  - **En juego**.
  - **Pausa**: velo navy al 60 % sobre el tablero + "Pausa".
  - **Fin de nivel** y **fin de partida**.
  - **Sin conexión**: aviso coral pequeño en una esquina, sin tapar el juego; la página reintenta con backoff exponencial (1 s → 30 s).
  - **Reiniciando**: después de `connection.status: restarting` la ronda en pantalla se perdió con el servidor viejo (§12): en lugar del tablero, el panel de espera con "Reiniciando el servidor, volvemos en un toque…", sin cuenta regresiva ni el aviso de sin conexión, hasta el snapshot del servidor nuevo (decidido el 2026-12-18).

### 7.7 Animaciones
| Momento | Animación | Duración / easing |
|---|---|---|
| Inicio de ronda | las fichas entran de a una (escala 0.6→1 + fade), escalonadas cada 60 ms | 300 ms, `cubic-bezier(.34,1.56,.64,1)` |
| Mezcla de letras | las fichas intercambian posiciones (técnica FLIP) | 400 ms, ease-in-out |
| Palabra encontrada | flip en Y de cada ficha del slot (40 ms de escalonado) + destello mostaza | 350 ms |
| Toast | entra desde abajo con rebote, permanece 2.5 s, sale con fade | 250 ms / 200 ms |
| Candado | el chip entra con un "shake" corto; el anillo se vacía en forma lineal | 200 ms / lineal |
| Timer < 15 s | pulso de escala 1→1.06 cada segundo, en coral | 1 s en loop |
| Meta alcanzada | brillo en la barra de progreso + badge "¡Meta!" | 600 ms |
| Fin de nivel | el panel entra desde arriba; las estrellas aparecen con pop escalonado | 400 ms + 3×200 ms |

Con `prefers-reduced-motion`, todas las animaciones se reemplazan por fades de 150 ms.

### 7.8 Sonido (desactivable)
Efectos cortos para: acierto, palabra completa, meta alcanzada, 10 segundos finales (un tic por segundo) y fin de nivel (distinto si se superó o no). Volumen bajo por defecto; se silencian con `sound_enabled = false`. Suenan en la propia página del juego (§7.13). En las salas suenan en el dispositivo de cada jugador y cada uno los activa o silencia para sí (§13.6).
- Se sintetizan en el navegador con Web Audio (notas cortas generadas por nuestro código), así que no hay grabaciones de terceros ni licencias que documentar (decidido el 2026-12-17, paso 12).
- Salen de los eventos en vivo del servidor, nunca del snapshot: una reconexión no repite sonidos. La excepción es la cuenta regresiva, que sigue el reloj de la ronda: después de reconectar o de reanudar dentro de los últimos 10 segundos, los tics continúan desde el segundo en que va (sin recuperar los perdidos).
- Los navegadores no dejan reproducir audio hasta que el usuario toca la página; el primer clic o tecla lo habilita (en la práctica, "Iniciar"). Lo que se pida antes se descarta.

### 7.9 Página del juego: encabezado y columna lateral
Lo que acompaña a la zona del juego (§7.6) en la página del juego (§7.13). Hasta el paso 12 fue un dashboard con barra lateral y una URL por sección (Partida, Configuración, Overlay, Cuenta), con una vista previa del overlay en un iframe; se reemplazó por esta única vista (decidido el 2026-12-17).

- **Sin sesión**, `/dashboard` muestra la pantalla de ingreso: los botones de Twitch y Kick (cada uno avisa "no disponible" si el servidor no tiene configurada esa app) y, solo en desarrollo, el login de desarrollo (decidido el 2026-12-17).
- Los botones de login (acá, en la landing y "Reconectar <plataforma>") llevan el logo de su plataforma en un solo color, el del texto del botón (decidido el 2026-12-19).
- **Layout**: encabezado `--navy-800` arriba; abajo, la zona del juego y una columna lateral de 300–420 px que scrollea sola. En ventanas de menos de 900 px de ancho, el juego va arriba y el resto debajo. Las URLs viejas de secciones (`/dashboard/configuracion`, etc.) redirigen a `/dashboard`.
- **Encabezado**: logo y, a la derecha, la cuenta en formato compacto: avatar, nombre, plataforma y "Cerrar sesión", que lleva a la página de inicio (`/`), donde arrancan las dos maneras de jugar (decidido el 2026-12-19).
- **Partida**: estado de la conexión con el chat (punto mostaza = conectado, coral = error, con texto; con `authError`, el botón "Reconectar <plataforma>", §8), fase, nivel, progreso y tiempo, y botones grandes Iniciar / Pausar / Reanudar / Mezclar / Saltar nivel / Terminar.
- **Ranking de la partida**.
- **Configuración**:
  - Duración de la ronda (slider, 60–300 s).
  - Meta (slider, 30–100 %).
  - Segundos de candado (slider, 0–60 s; 0 = desactivado).
  - **Región del diccionario**: selector con los perfiles primero (General, Todo el español, Rioplatense, España, México) y después los países en orden alfabético, sin España ni México, que ya están como perfil (`es_ES` y `es_MX` siguen siendo valores válidos). Cada opción muestra una línea de ayuda (p. ej. "Solo palabras que se usan en todos los países").
  - Sonido (on/off).
  - Los cambios se guardan solos, con una confirmación visual ("Guardado ✓"). La región y la duración no se pueden cambiar con una ronda en curso: el control queda deshabilitado con el texto "Se aplica en la próxima partida".
- **Cómo mostrarlo en el stream**: capturar esta ventana en el programa de stream, sin nombrar ninguno en particular (OBS, Streamlabs u otro; decidido el 2026-12-21), no minimizarla (taparla con otra está bien) y recordar que todo lo que se ve sale en el stream.
- **Simulador de chat** (solo en desarrollo): input para mandar mensajes como un usuario ficticio, con un selector de nombre.

### 7.10 Landing
Presenta las **dos maneras de jugar con el mismo peso** (§1): ninguna aparece como secundaria ni como un agregado de la otra (decidido el 2026-12-19). Conserva el estilo de explicación actual, con un componente real del juego en cada bloque; lo que cambia es el enfoque, que deja de ser solo para streamers.

- **Hero**: logo de Palabreo, un título que nombre las dos maneras (p. ej. "Jugá a encontrar palabras con tu chat o con tus amigos"), un subtítulo corto (p. ej. "Un juego cooperativo de anagramas para tu stream de Twitch o Kick, o para jugar online con quien quieras") y los CTA en dos grupos del mismo tamaño, uno al lado del otro (uno arriba del otro en celular): **"En tu stream"** con "Entrar con Twitch" y "Entrar con Kick", y **"Con amigos"** con "Crear una sala" y, debajo, "¿Te pasaron un código?" con el campo para unirse (§13.2). Debajo del título de cada grupo, una línea corta dice quién juega y cómo, para que quede claro que con Twitch o Kick entra solo el streamer y que sus viewers juegan escribiendo en el chat, sin entrar a ningún lado: "Para streamers: tu chat juega escribiendo palabras, sin entrar a ningún lado." y "Cada uno juega desde su navegador, sin cuentas." (decidido el 2026-12-21). Fondo navy con fichas crema flotando sutilmente.
- **Cómo se juega**: 4 bloques (Letras, Palabras escondidas, Candados, Niveles), cada uno ilustrado con un componente real del juego en miniatura. Los textos hablan de "los jugadores" o "todos", no de "tu chat": las reglas valen igual en el chat y en una sala (p. ej. "Quien acierta descansa unos segundos, o hasta que acierten otros dos. Así juegan todos, no solo el más rápido").
- **Tu español, tus palabras**: bloque que explica la selección de región.
- **Cómo arrancar**: reemplaza a "Para streamers". Dos columnas del mismo tamaño (una arriba de la otra en celular):
  - **En tu stream**: 2 pasos (conectá tu cuenta → capturá la ventana en tu programa de stream y arrancá) y los botones de Twitch y Kick.
  - **Con amigos**: 3 pasos (creá la sala con tu nombre → pasales el link o el código → cada uno pone su nombre y arrancás la partida), sin cuentas ni nada que instalar, el botón "Crear una sala" y el campo para unirse con un código.
- **Footer**: contacto, privacidad, términos y créditos del diccionario (RLA-ES y FrequencyWords, con sus licencias).
  - Contacto: el email del autor, con un link `mailto:`. También dice que Palabreo no está afiliado a Twitch ni a Kick.
  - **Privacidad** (`/privacidad/`) y **Términos** (`/terminos/`): páginas propias y breves, fieles a lo que la app guarda y hace (decidido el 2026-12-18). Están en el build de la landing y también en la app, porque la app muestra la landing en `/`. Cubren las dos maneras de jugar: para las salas, qué se guarda (el código, el nombre del anfitrión y las estadísticas y el ranking de sus partidas, con los nombres de los jugadores), que se borra solo cuando la sala vence (§13.7), y que no se pide cuenta, email ni ningún otro dato.
- Los botones de login son links comunes a `https://<app>/auth/<plataforma>/login` y "Crear una sala" es un link a `https://<app>/sala/nueva`. El campo del código no consulta a la app (la landing es estática): valida el formato en el navegador y navega a `https://<app>/sala/<CÓDIGO>` (§13.2). Al tocar cualquiera de estos aparece el aviso de "despertando el servidor" (§12) mientras el navegador espera a la app.
- Responsive mobile first: sin scroll horizontal desde 320 px y zonas táctiles de al menos 44 px en los links sueltos.

### 7.11 Logo
Wordmark "PALABREO" en Fredoka 700, con cada letra sobre una ficha crema; la "O" final ligeramente rotada, como si se estuviera acomodando. Versiones: completa, ícono (una ficha con la "P") y monocromática crema.

### 7.12 Tono de los textos
Español rioplatense, cercano y con humor liviano, siempre claro. Ejemplos: "¡Bien ahí, @juli!", "Faltan 3 para la meta", "Se terminó el tiempo", "Tu chat la rompió: ¡nivel superado!", "¡La rompieron: nivel superado!" (en una sala), "Te invitaron a jugar a Palabreo". Los textos compartidos por las dos maneras de jugar (reglas, landing, legales) no dan por hecho que hay un stream. Toda la UI en español (excepto nombres propios como Twitch, Kick y OBS). Los textos viven centralizados en `apps/web/src/copy.ts` para poder editarlos sin tocar los componentes.

### 7.13 Página del juego (decidido el 2026-12-17; implementada en el paso 12)
Reemplazó al overlay de OBS y al dashboard por secciones, siguiendo el modelo de la referencia (wos.gg). El detalle está en §7.6 (zona del juego) y §7.9 (encabezado y columna lateral).

- **Idea**: el streamer entra con su cuenta y tiene una sola página con la configuración, el juego y los resultados en vivo. La muestra en el stream capturando la ventana del navegador en OBS (captura de ventana o de pantalla). Los viewers no tienen ningún link: ven el juego en el stream y juegan desde el chat de la plataforma.
- **Ruta**: `/dashboard`, una sola vista, sin barra lateral ni subrutas. Sin sesión sigue mostrando la pantalla de ingreso.
- **Todo se ve en el stream, a propósito**: la configuración queda a la vista para que el público sepa qué se puede ajustar y lo pida por el chat. Por eso la página nunca muestra secretos (tokens, cookies, URLs privadas).
- **Contenido**:
  - **Juego**, en la zona principal: HUD, fichas, slots ordenados por largo, candados, toasts, pausa, fin de nivel y fin de partida, con los componentes de §7.5 y las animaciones de §7.7. La zona del juego nunca scrollea.
  - **Controles**: Iniciar / Pausar / Reanudar / Mezclar / Saltar nivel / Terminar y el estado de la conexión con el chat (§7.9).
  - **Configuración**: guardado automático con "Guardado ✓", región y duración bloqueadas durante la ronda (§7.9).
  - **Resultados**: los aciertos (toast y slot con el autor) y el ranking de la partida. No se muestran los intentos fallidos del chat.
  - **Cuenta**: avatar, nombre y plataforma, "Cerrar sesión" y el aviso de reconectar (§8), en formato compacto.
  - **Simulador de chat**: solo en desarrollo.
  - **Ayuda breve** "Cómo mostrarlo en el stream": capturar la ventana del navegador en el programa de stream y no minimizarla (el navegador deja de dibujar las ventanas minimizadas; el timer se resincroniza solo porque viaja como `endsAt`).
- **Tamaño**: funciona en una ventana normal de navegador de escritorio, con un layout fluido (no un lienzo fijo escalado), y se lee bien capturada en 1920×1080 y en 1280×720.
- **Sonido**: suena en la propia página y sale por la salida de audio del navegador; llega al stream solo si el streamer captura ese audio. Se puede desactivar con `sound_enabled` (§7.8).
- **Se descartó**, porque no había nada en producción: la ruta `/overlay/:token`, `/ws/overlay`, `POST /api/overlay-token/rotate`, los códigos de cierre `4001`/`4004`, el ajuste `overlay_layout`, la sección Overlay, la vista previa en iframe y la excepción de `frame-ancestors` para `/overlay/*` (pasa a `'none'` en todo el sitio). Las columnas `streamers.overlay_token` y `settings.overlay_layout` se eliminaron con una migración de Drizzle (`0003_drop_overlay`), sin vaciar la base de desarrollo.
- **Tests**: el smoke test E2E (§10) abre la página del juego con el login de desarrollo y juega una ronda con el adaptador `dev`.
- La página de la sala (§13.6) es una vista aparte con sus propias reglas: no se captura para un stream, sí muestra el link de invitación y tiene un campo para escribir palabras.

---

## 8. Seguridad y robustez
- Verificación de firma en todos los webhooks de Kick y deduplicación de eventos. La firma se verifica antes que cualquier otra cosa, sobre el body crudo, con la clave pública que Kick publica (se descarga en runtime porque puede rotar); sin clave disponible se responde `503` para que Kick reintente. Los eventos con más de 10 minutos de antigüedad (o más de 1 minuto en el futuro) se descartan, lo que también acota la repetición de un request capturado. Como Kick firma los eventos de todas las apps con la misma clave, una firma válida no alcanza: solo se aceptan mensajes de canales conectados en este servidor (decidido el 2026-12-17).
- Validación con Zod de todo input externo (webhooks, eventos de Twitch, comandos y configuración de la página del juego).
- Tokens OAuth cifrados en la base, con refresco automático antes de que venzan. Los tokens de Twitch en uso se validan al conectar y cada hora, como exige Twitch. Si el refresco falla, la conexión pasa a `connection.status: authError` y la página del juego avisa que hay que reconectar la cuenta, con un botón que vuelve a iniciar el login de la plataforma (decidido el 2026-12-17).
- Sesión en una cookie firmada y cifrada (`SESSION_SECRET`) con el id del streamer, sin tabla de sesiones, para no consultar la base en cada request: dura 30 días desde la última vez que se abre la página del juego (cada `GET /api/me` la vuelve a emitir con la fecha renovada; decidido el 2026-12-21), `httpOnly`, `secure`, `sameSite=lax`, y protección CSRF en las rutas que modifican estado: el header `Origin` tiene que coincidir con `PUBLIC_BASE_URL` (también al abrir el WebSocket de la página del juego).
- Rate limit por usuario de chat (se ignoran más de 5 mensajes por segundo de un mismo usuario) y por canal (se ignoran más de 30 mensajes por segundo de un mismo canal), en silencio. En las salas vale lo mismo: el jugador es el usuario y la sala es el canal.
- Rate limit por IP en `/auth/*` (login, callback y logout: 20 por minuto entre todas), en los intentos de abrir un WebSocket `/ws/*` (60 por minuto), en la creación de salas (`POST /api/rooms`: 10 por hora) y en la entrada a salas (`POST /api/rooms/:code/players`: 30 por minuto), que responde `429`. Cubre los abusos anónimos antes de que haya sesión. `/health` y `/webhooks/*` quedan afuera. La IP del cliente sale de `X-Forwarded-For` confiando solo en los `TRUST_PROXY_HOPS` proxies más cercanos al servidor, porque Render agrega su entrada a la que manda el cliente y las primeras se pueden falsificar (decidido el 2026-12-17).
- **La página del juego sale en el stream** (§7.13): nunca muestra tokens, cookies, URLs privadas ni nada que dé acceso a la cuenta. El único acceso al estado del juego de un canal de stream es la sesión del streamer; no hay links públicos ni de solo lectura (el overlay token se eliminó en el paso 12).
- **Salas** (§13.4): el link de invitación es el único acceso a una sala y solo sirve para entrar a jugar en ella: no da acceso a ninguna cuenta ni a otras salas. El código es aleatorio y difícil de adivinar. Cada jugador se identifica con una cookie firmada y cifrada propia de esa sala; los comandos del anfitrión y su configuración solo se aceptan con la cookie del anfitrión. Los nombres se validan con Zod y la entrada y el WebSocket de la sala tienen el mismo chequeo de `Origin` que el resto.
- Ninguna página se puede mostrar dentro de un frame: `frame-ancestors 'none'` y `X-Frame-Options: DENY` en todo el sitio, y `frame-src 'none'`.
- Logs estructurados sin tokens ni datos sensibles.

## 9. Variables de entorno
`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `PUBLIC_BASE_URL`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `KICK_CLIENT_ID`, `KICK_CLIENT_SECRET`, `NODE_ENV`, `LOG_LEVEL`, `PORT`, `TRUST_PROXY_HOPS` (proxies de confianza delante de la app; `0` en local). Solo para desarrollo local: `TEST_DATABASE_URL` y `DB_PORT`. Todas documentadas en `.env.example`.

## 10. Testing
- **Unit** (Vitest): normalización, puntajes, bitmask y perfiles de región, cálculo de subanagramas, filtrado de respuestas por región, y todas las reglas del motor: acierto, repetido, candado, liberación por tiempo y por aciertos ajenos, meta, fin de ronda, estrellas, progresión de dificultad y pausa/reanudación.
- **Diccionario**: tests sobre un mini-diccionario fixture con 3 regiones para verificar la unión, los bitmasks, los whitelists y la selección de `display`.
- **Integración**: adaptador `dev` → motor → hub WS → un cliente de prueba que recibe los eventos esperados. Verificación de firma de Kick con fixtures válidos e inválidos. Salas: normalización y validación del código (unit, en `shared`: minúsculas, guion, espacios, O/I/L, link pegado, formatos inválidos), crear, entrar (nombre repetido, inválido, sala llena, vencida o inexistente), un `guess` que llega al motor por el adaptador `room`, comandos y configuración rechazados para un invitado, expulsión, una conexión por jugador, vencimiento y borrado de salas.
- **E2E smoke** (Playwright): entrar a la página del juego con el login de desarrollo, simular una ronda con el adaptador `dev` y comprobar que se renderizan las fichas, los slots, el toast, los candados y la pantalla de fin de nivel. Otro smoke test para las salas: un anfitrión crea una sala y un segundo contexto del navegador entra con el link; el anfitrión arranca la partida, el invitado escribe una palabra y los dos ven el acierto con su nombre.
- CI (GitHub Actions): lint, formato, typecheck, tests, smoke test E2E y build en cada pull request y en cada push a `main` y `develop`.

## 11. Criterios de aceptación del MVP
1. Un streamer puede loguearse con Twitch o con Kick, ver la página del juego con "Esperando que arranque la partida…" y mostrarla en OBS con una captura de ventana.
2. Al apretar Iniciar arranca una ronda; los mensajes reales del chat de su canal se validan y los aciertos aparecen en la página del juego en menos de 1 s.
3. Las palabras con y sin tilde se aceptan igual, y la ñ se distingue de la n.
4. Candados, meta, estrellas, progresión de niveles y fin de partida funcionan según §2, con todos los valores configurables desde la página del juego.
5. Cambiar la región del diccionario modifica las respuestas válidas desde la siguiente partida (p. ej. una forma con voseo como "querés" es válida en Rioplatense y no en España). El ejemplo no puede ser una forma cuya versión sin tildes sea otra palabra válida en España: "tenés" se normaliza a "tenes", plural de "ten", y por eso es válida en todas las regiones.
6. No hay ningún filtro de palabras por contenido: toda palabra presente en el diccionario de la región es válida.
7. La página del juego respeta la paleta, la tipografía, los componentes y las animaciones de §7, se lee bien capturada en 1920×1080 y en 1280×720, y aguanta la compresión del stream.
8. Los créditos y las licencias de RLA-ES y FrequencyWords figuran en el repo y en la landing.
9. Todos los tests pasan en CI.

Los criterios del modo con amigos están en §13.9.

## 12. Infraestructura y despliegue (costo cero)

### Principio
Todo corre en planes gratuitos y **solo consume recursos mientras alguien está usando Palabreo**. Cuando no hay streamers conectados, salas con gente ni partidas activas, el servidor y la base se apagan solos. No se usan cron jobs ni pings externos para mantenerlos despiertos.

### Servicios
| Componente | Plataforma (plan gratuito) | Comportamiento |
|---|---|---|
| Landing (`apps/web`, build estático solo de la landing) | Render Static Site | siempre disponible, sin apagado |
| App: API + WebSocket + webhooks + página del juego (`apps/server` sirviendo el build de la web) | Render Web Service (Free) | se apaga tras 15 min sin tráfico entrante; despierta en ~1 min con el siguiente request |
| Base de datos | Neon Postgres (Free) | se suspende tras 5 min sin consultas; despierta en milisegundos |

- Dominios: `palabreo.onrender.com` (landing) y `palabreo-app.onrender.com` (app) mientras no haya dominio propio. Con dominio propio: `palabreo.gg` y `app.palabreo.gg`.
- La página del juego y la de la sala se sirven desde el **mismo origen** que la API (no hace falta CORS ni cookies entre dominios). La landing solo enlaza a `https://<app>/auth/twitch`, `https://<app>/auth/kick`, `https://<app>/sala/nueva` y `https://<app>/sala/<CÓDIGO>` (unirse con un código).
- Una sola instancia del servidor (el estado de las partidas y los jugadores de las salas están en memoria).

### Ciclo de vida del servidor
1. **Despertar**: cualquier request al dominio de la app (login, página del juego, crear o abrir una sala) despierta el servidor.
2. **Mantener despierto mientras se usa**: la página del juego y la de la sala envían un mensaje `ping` por WebSocket cada 60 s; el servidor responde `pong`. Esto cuenta como tráfico entrante.
3. **Suscripción al chat bajo demanda**:
   - El servidor se suscribe al chat del canal (EventSub de Twitch / webhooks de Kick) cuando el streamer abre la página del juego o inicia una partida.
   - Se desuscribe cuando se cumplen las dos condiciones: no hay partida en curso y no hay ninguna página del juego conectada para ese canal durante 5 min. La cuenta arranca cuando se cierra la última página o termina la partida, y se cancela si alguna de las dos vuelve. Al desuscribirse, el servidor también descarta la partida en memoria del canal (si no está en curso) y su estado de conexión; la próxima página los reconstruye desde la base.
   - Las salas siguen el mismo ciclo con el adaptador `room`, que no se suscribe a nada: una página de sala conectada cuenta como una página del juego abierta, y a los 5 min sin páginas ni partida en curso el servidor descarta de memoria la partida y los jugadores de la sala. La sala sigue existiendo en la base hasta que vence (§13.7).
   - Si la conexión con el chat falla (`connection.status: error`), el servidor reintenta solo mientras el canal siga activo: a los 5, 15 y 30 s y después cada 60 s. Con `authError` no reintenta: solo lo arregla un login nuevo (§8). Iniciar una partida también reintenta en el momento (decidido el 2026-12-18).
   - Al arrancar, el servidor elimina las suscripciones huérfanas de Kick que hayan quedado de una ejecución anterior: las lista y las borra con el token de app de Kick (`client_credentials`), en segundo plano; los canales que se conectan mientras tanto esperan a que termine, para no reusar una suscripción que se está borrando. Solo corre en producción, porque borra todas las suscripciones de la app de Kick y un servidor local con las mismas credenciales dejaría mudo al de producción. Durante un deploy, si la instancia vieja sigue viva, sus canales de Kick quedan sin chat hasta su siguiente revisión (como máximo 10 min) y se vuelven a suscribir solos.
4. **Dormir**: sin clientes conectados ni suscripciones activas, el servidor no recibe tráfico y Render lo apaga a los 15 min. Neon se suspende solo.

### Experiencia mientras el servidor despierta
- La landing muestra, al tocar "Entrar con Twitch/Kick", "Crear una sala" o "Unirme" con un código, un aviso: "Estamos despertando el servidor, puede tardar hasta un minuto 😴". Un invitado que abre un link de sala con el servidor dormido espera esa misma carga en el navegador, sin aviso propio, porque el link apunta directo a la app.
- La página del juego muestra "Conectando…" hasta recibir el `state.snapshot`; si pierde la conexión, reintenta con backoff exponencial (1 s → 30 s máximo) y se recupera sola. OBS captura la ventana, así que no hay un orden de apertura que respetar.

### Tolerancia a reinicios
- Render puede reiniciar el servicio gratuito en cualquier momento.
- Al terminar cada nivel se guarda en `game_sessions` un snapshot de la partida: nivel actual, ranking, región y configuración.
- Si el servidor se reinicia con una partida en curso, la página del juego ofrece "Continuar desde el nivel X" o "Empezar de nuevo". La ronda interrumpida se pierde. En las salas pasa lo mismo, y el anfitrión es quien elige: como la sala está en la base y cada jugador lleva su identidad en la cookie, todos vuelven a la misma sala, con su nombre y su lugar en el ranking, en cuanto su página se reconecta (§13.4).
- Ante `SIGTERM`: avisar a los clientes (`connection.status: restarting`), guardar los snapshots pendientes y cerrar en menos de 10 s. En orden: se dejan de programar desuscripciones y reintentos, las páginas reciben `restarting` y se cierran sus sockets, se frenan los timers del motor y el chat, y se esperan los comandos y escrituras en curso (snapshots de nivel, cierres de partida) antes de cerrar la base. Las suscripciones de Kick no se borran al apagar: las borra el arranque siguiente.

### Base de datos (Neon)
- Proyecto de Neon con **Postgres 16**, igual que en desarrollo.
- Dos URLs, ambas con SSL: `DATABASE_URL` es el endpoint **con pooling** (PgBouncer en modo transacción) y la usa la app; `DATABASE_URL_UNPOOLED` es el endpoint **directo** y la usan las migraciones y el pipeline del diccionario, porque necesitan una sesión real (locks y transacciones largas).
- El servidor tolera la primera consulta lenta después de la suspensión (timeout de conexión de 10 s y un reintento).
- Las consultas a la base se concentran en momentos puntuales (login, configuración, inicio y fin de ronda, creación de una sala y entrada de un jugador); nunca en cada mensaje del chat ni en cada palabra que se manda en una sala.
- Las tablas `words` y `boards` deben entrar holgadas en el límite de 1 GB del plan. El pipeline del diccionario informa el tamaño final.

### Límites del plan gratuito a vigilar
- Render: 750 horas de instancia por mes por workspace (alcanza para un servicio aunque estuviera encendido todo el mes).
- Neon: 100 CU-hours por proyecto por mes y 1 GB de almacenamiento. Si se alcanza un límite, Neon suspende el cómputo hasta el mes siguiente.
- Kick y Twitch: respetar los límites de suscripciones y de requests de sus APIs.

### Build y arranque (Render)
- Landing (Static Site): `pnpm install --frozen-lockfile && pnpm --filter web build:landing`, publicando `apps/web/dist-landing`. Necesita la variable `VITE_APP_URL` con el origen de la app (por ejemplo `https://palabreo-app.onrender.com`), a donde apuntan los botones de login; sin ella el build falla. Genera `index.html`, `privacidad/index.html` y `terminos/index.html`. En la configuración del Static Site: una regla de redirección de `/privacidad` y `/terminos` a sus versiones con barra final si Render no las resuelve solo (verificarlo en el primer deploy), y los headers `X-Content-Type-Options: nosniff` y `X-Frame-Options: DENY`, porque el sitio estático no pasa por los headers de seguridad del servidor (§8).
- App (Web Service): build con `pnpm install --frozen-lockfile && pnpm build && pnpm --filter server db:migrate`; start con `pnpm start` (que fija `NODE_ENV=production`); health check en `GET /health`.
  - Las migraciones corren al final del build porque el pre-deploy command de Render es solo para planes pagos. Si el build falla, no se migra nada.
  - `NODE_ENV` **no** se define en Render: durante el build haría que pnpm omita las devDependencies que el build necesita.
  - `TRUST_PROXY_HOPS` se fija en Render con la cantidad de proxies que agrega a `X-Forwarded-For`, verificada en el primer deploy (§8).
  - Las migraciones se aplican antes de que el código nuevo esté activo, así que los cambios destructivos de esquema se hacen en dos deploys (expand/contract).
- Ramas: `main` es la rama de despliegue y `develop` la de integración; cada paso del plan (`docs/PLAN.md`) es una rama que sale de `develop` y entra por PR.
- Despliegue automático desde `main` cuando pasa CI (GitHub Actions: lint, formato, typecheck, tests, build y smoke test).

### Datos del diccionario en producción
Los comandos `dictionary:load-words` y `dictionary:build-boards` se ejecutan en local contra la base de Neon (vía `DATABASE_URL_UNPOOLED`), después de que el primer deploy creó las tablas. No corren en cada deploy.

### Desarrollo local
- Esquema mixto: **solo Postgres corre en Docker** (`docker-compose.yml`, Postgres 16 en el puerto 5433 del host, configurable con `DB_PORT`); server y web corren directo en la máquina. La app no se dockeriza, porque producción tampoco usa Docker.
- Al crear el volumen se crea también la base `palabreo_test` para los tests de integración (`TEST_DATABASE_URL`).
- `pnpm dev` levanta server y web con recarga automática; Vite hace de proxy de `/api`, `/auth`, `/ws`, `/webhooks` y `/health`.
- Webhooks de Kick en local: túnel HTTPS (`cloudflared` o `ngrok`) al puerto de Vite, con una app OAuth de Kick de desarrollo. `PUBLIC_BASE_URL` pasa a ser la URL del túnel: el server arma con ella los callbacks y el chequeo de `Origin`, y Vite habilita ese host (`server.allowedHosts`). Fuera de localhost el login de desarrollo y el simulador quedan apagados.
- Simulador de chat (adaptador `dev`) para desarrollar sin plataformas.

### Monitoreo
- Logs estructurados (pino) en el panel de Render.
- Errores no manejados a Sentry (plan gratuito), sin datos sensibles.

### Costo
0 USD/mes. El único gasto opcional es un dominio propio.

---

## 13. Modo con amigos: salas online (decidido el 2026-12-19)

### 13.1 Idea y principio
- Alguien crea una **sala** poniendo su nombre, sin cuenta de ninguna plataforma, y pasa a ser su **anfitrión**. Comparte el link de invitación por donde quiera (WhatsApp, Discord…) o dicta el código de la sala. Cada invitado abre el link o escribe el código, elige un nombre y entra. El anfitrión configura y arranca la partida, y todos, anfitrión incluido, juegan escribiendo palabras desde su navegador.
- Es la misma partida cooperativa de §2, con las mismas reglas, tableros, candados, puntaje, niveles y ranking. No hay feedback individual a cada intento: como en el chat, el tablero es la respuesta (§1).
- **Se suma sin cambiar lo que ya existe**: una sala es un canal más. Tiene su fila en `streamers` con `platform = 'room'` (§6.1), así que `settings`, `game_sessions`, `played_boards`, el `GameEngine`, el hub y el ciclo de vida de los canales (§12) funcionan igual. Los intentos llegan por el adaptador `room` (§5.1) como cualquier `ChatMessage`. Lo nuevo es la creación y la entrada a la sala, los jugadores, su WebSocket y la página de la sala.

### 13.2 Crear una sala o unirse
- Desde la landing ("Crear una sala", §7.10) o entrando directo a `/sala/nueva`: una pantalla con el logo, "Creá tu sala", el campo de nombre (§13.3) y el botón "Crear sala". Debajo, separado, "¿Te pasaron un código?" con el campo para unirse.
- `POST /api/rooms` con el nombre: crea en una transacción la fila de `streamers` (`platform = 'room'`, el código como `platform_user_id` y `login`, el nombre del anfitrión como `display_name`, sin tokens), la de `rooms` y la de `settings` con los valores por defecto; deja la cookie del anfitrión (§13.4) y devuelve el código. La página pasa a `/sala/:code`.
- **Código**: 8 caracteres del alfabeto Base32 de Crockford (dígitos y mayúsculas sin I, L, O ni U), unos 40 bits al azar: no se puede adivinar ni recorrer, menos con el rate limit (§8). No distingue mayúsculas de minúsculas. Para que sea fácil de dictar y copiar a mano, se **muestra** en mayúsculas y en dos grupos de 4 (`K7Q2-M9XD`); en el link va sin guion. Si sale uno repetido, se genera otro.
- **Dos maneras de unirse** (decidido el 2026-12-19):
  - **Con el link de invitación**: `https://<app>/sala/<CÓDIGO>`, que lleva directo a la pantalla de entrada (§13.6).
  - **Con el código**: un campo "Código de la sala" con el botón "Unirme", en la landing (§7.10) y en `/sala/nueva`. El campo acepta mayúsculas o minúsculas, con o sin guion o espacios, corrige las confusiones del alfabeto de Crockford (O → 0, I y L → 1) y también acepta pegar el link completo, del que saca el código. La normalización y la validación del formato son una función compartida en `shared`. Si el formato no es válido, avisa junto al campo ("Ese código no parece de una sala: son 8 letras y números") sin salir de la página; si es válido, navega a `/sala/<CÓDIGO>`, donde se ve si la sala existe (§13.6). El campo usa `autocapitalize="characters"`, sin corrector, y muestra el guion a medida que se escribe.
- El link y el código dan exactamente el mismo acceso: los dos terminan en la misma pantalla de entrada, con el mismo nombre, cupo y validaciones.

### 13.3 Entrar, jugadores y expulsión
- **Nombre** (el del anfitrión y el de cada invitado), validado con Zod en `shared`: se recortan los espacios de los extremos y se juntan los repetidos; de 2 a 16 caracteres; letras (con tildes, ñ y ü), dígitos, espacios, `_`, `-` y `.`, con al menos una letra o dígito. No puede repetirse dentro de la sala, comparado sin mayúsculas ni tildes. No hay filtro de contenido (como en §6.3); el anfitrión puede expulsar.
- `POST /api/rooms/:code/players` con el nombre: si la sala existe, no venció, tiene lugar y el nombre está libre, crea el jugador con un id al azar, deja su cookie y actualiza `last_active_at`. Errores: `404` (la sala no existe o venció), `409 ROOM_FULL`, `409 NAME_TAKEN`, `400` (nombre inválido), en mayúsculas como el resto de los códigos de error de la API.
- **Cupo**: 20 jugadores por sala, anfitrión incluido (decidido el 2026-12-19). Un jugador ocupa su lugar mientras la sala esté en memoria, aunque esté desconectado, para poder volver con su nombre.
- **Jugadores en memoria**: por sala, `{ id, name, isHost, online }`. No se guardan en la base (§12: nada de escrituras por jugador más allá de `last_active_at`). Los nombres sí quedan en la base dentro del ranking del snapshot de `game_sessions`, como pasa con los nombres del chat, y se borran con la sala (§13.7).
- Todos reciben la lista completa con `room.players` (§5.4) cada vez que cambia, y en el snapshot al conectarse.
- **Expulsar**: el anfitrión manda `room.kick` con el id de un invitado (al anfitrión no se lo puede expulsar). El servidor le manda `room.closed` (`reason: 'kicked'`), cierra su conexión, lo saca de la lista y deja de aceptar su cookie mientras la sala esté en memoria. Puede volver a entrar con otro nombre: entre amigos alcanza, y si alguien insiste se crea otra sala.
- **Si el anfitrión se va**, la partida en curso sigue hasta terminar, y la sala queda esperando hasta que vuelva (su cookie le devuelve el control). No hay traspaso de anfitrión; si pierde su cookie (otro navegador, cookies borradas), tiene que crear otra sala.

### 13.4 Identidad: la cookie de cada jugador
- Cada jugador lleva su identidad en una cookie **por sala**, firmada y cifrada con `SESSION_SECRET` como la sesión del streamer (§8): `httpOnly`, `secure`, `sameSite=lax`, válida por 24 h y renovada cada vez que se abre la sala. Contiene el id de la sala (el de su fila en `streamers`), el id del jugador, su nombre y si es el anfitrión.
- Con ella, `GET /api/rooms/:code` dice quién es el jugador, y el WebSocket `/ws/room/:code` lo identifica al conectarse (más el chequeo de `Origin` contra `PUBLIC_BASE_URL`, como el resto). Sin cookie válida para esa sala, la página muestra la pantalla de entrada y el WebSocket se rechaza.
- **Recargar o volver** con la cookie lleva directo a la sala, con el mismo nombre. Como la cookie se basta sola, **sobrevive a un reinicio del servidor**: al reconectarse, el jugador vuelve a la lista con su nombre aunque la memoria se haya vaciado, y el anfitrión recupera sus controles. Si mientras tanto entró alguien con el mismo nombre, se respeta igual el de la cookie. La lista de expulsados se pierde con el reinicio.
- La sesión de streamer y las cookies de sala son independientes: alguien logueado con Twitch puede crear o unirse a una sala, y lo que pase en la sala no toca su canal.

### 13.5 Jugar
- Cada jugador escribe en un campo de la página de la sala y manda con Enter o con el botón "Mandar": viaja como `guess` por el WebSocket y entra al motor por el adaptador `room`, con las reglas de §2 (primer token, normalización, candados, rate limit de §8). No hay respuesta individual: si acertó, aparece en el tablero con su nombre, como a todos.
- El campo se vacía al mandar y conserva el foco para seguir escribiendo. Sin corrector ni mayúscula automática (`autocomplete`, `autocorrect` y `autocapitalize` apagados, `spellcheck="false"`), con `enterkeyhint="send"` y hasta 30 caracteres. Fuera de una ronda en curso queda deshabilitado, con un texto que dice por qué ("Esperando que arranque la partida", "Pausa").
- Mientras un jugador tiene candado, puede seguir escribiendo; sus intentos se ignoran como en el chat. Su chip en la barra de candados (§7.5) es la señal.

### 13.6 Página de la sala (`/sala/:code`)
Una sola vista para todos; el anfitrión ve además los controles. Reusa la zona del juego (§7.6) y los componentes de §7.5 sin cambios, salvo lo que se indica para el celular. No está pensada para capturarse en un stream: muestra el link de invitación, que da acceso a la sala.

- **Pantalla de entrada** (sin cookie válida): logo, "Te invitaron a jugar a Palabreo", un "cómo se juega" de tres líneas (las letras, escribir palabras de 3 letras o más, los candados), el campo de nombre y "Entrar". Los invitados no pasaron por la landing, así que esta pantalla tiene que alcanzar para entender el juego. Con la sala llena o el nombre repetido, el aviso va junto al campo. Si la sala no existe o venció: "Esta sala no existe o ya venció", con el botón "Crear una sala".
- **Encabezado**: logo, código de la sala (`K7Q2-M9XD`, §13.2), botón "Copiar link" (con confirmación "¡Copiado!"; en el celular usa el menú de compartir del sistema si está disponible) y el botón de sonido.
- **Esperando partida** (la "sala de espera"): en la zona del juego, el panel de espera con la lista de jugadores, el código bien grande (para dictarlo, "Entrá en palabreo y poné este código"), el link para copiar y, para el anfitrión, "Cuando estén todos, tocá Iniciar" con el botón Iniciar ahí mismo; para los invitados, "Esperando que el anfitrión arranque la partida…". Después de un fin de partida, lo mismo con "otra partida".
- **En juego**: la zona del juego de §7.6 y, debajo, la barra con el campo para escribir (§13.5).
- **Columna lateral** (debajo del juego en ventanas de menos de 900 px, como en §7.9):
  - **Jugadores**: nombre, punto de conectado, "Anfitrión" en el del anfitrión y, solo para el anfitrión, un botón para expulsar a cada invitado (con confirmación).
  - **Ranking de la partida**.
  - **Solo el anfitrión**: los controles de partida (Iniciar / Pausar / Reanudar / Mezclar / Saltar nivel / Terminar, "Continuar desde el nivel X" después de un reinicio) y la configuración de §7.9 (duración, meta, candado, región, con las mismas reglas de guardado y bloqueo durante la ronda), sin el sonido y sin el estado de conexión con el chat, que en una sala no existe. Se guarda con `PATCH /api/rooms/:code/settings`.
- **Sonido**: los mismos efectos de §7.8, en el dispositivo de cada jugador. Cada uno los activa o silencia con el botón del encabezado; la preferencia se guarda en el navegador (`localStorage`), no en `settings`, y arranca activada. El toque en "Entrar" o "Crear sala" habilita el audio.
- **Celular** (mobile first, desde 320 px de ancho, en vertical):
  - La zona del juego ocupa el alto visible menos la barra del campo, que queda fija abajo y visible con el teclado abierto (se ajusta al `visualViewport`).
  - Excepción a "nunca hay scroll" de §7.6, solo en las salas: si con todas las respuestas la ficha S quedaría por debajo de 16 px, la lista de slots scrollea dentro de su panel; el HUD, las letras, los candados y el campo quedan fijos. La regla de §7.6 existe por la captura de OBS, que en una sala no hay.
  - Zonas táctiles de al menos 44 px.
- **Estados**: los de §7.6 (conectando, en juego, pausa, fin de nivel y de partida, sin conexión, reiniciando) más la sala de espera y "Te sacaron de la sala" (después de `room.closed`), sin reconexión automática.
- Nombres sin `@` (§7.5) y textos en `copy.ts` con el tono de §7.12.

### 13.7 Vencimiento y borrado
- Una sala **vence 24 h después de su última actividad** (`last_active_at`), que se actualiza en los momentos que ya escriben en la base: creación, entrada de un jugador, inicio de partida y fin de nivel. Una sala vencida responde `404` en todo, como si no existiera.
- **Borrado sin timers ni cron jobs** (§12): cada `POST /api/rooms` borra hasta 100 salas vencidas, y abrir una sala vencida la borra en el momento. Se borra la fila de `streamers` y la cascada se lleva `rooms`, `settings`, `game_sessions` y `played_boards` de la sala. Nunca se borra una sala con una partida o páginas conectadas en memoria.
- No hace falta una tarea de limpieza aparte: si nadie crea salas, las vencidas no molestan (no se pueden abrir) y ocupan muy poco.

### 13.8 Lo que no cambia
- El motor y sus reglas, el puntaje, el diccionario, los tableros, OAuth, los webhooks y la página del juego del streamer (§7.13), que no suma nada de las salas.
- El protocolo de eventos de §5.4: las salas solo agregan `room.players` y `room.closed`, y los comandos `guess` y `room.kick`.
- No hay variables de entorno nuevas: el cupo, el largo del código y el vencimiento son constantes del código.

### 13.9 Criterios de aceptación
1. Sin cuenta, alguien crea una sala desde la landing con su nombre y obtiene un link para copiar o compartir y un código para dictar.
2. Otra persona abre el link, o escribe el código en la landing (en minúsculas, sin guion o pegando el link entero), en otro dispositivo, entiende de qué se trata desde la pantalla de entrada, elige su nombre y aparece en la lista de jugadores de todos en menos de 1 s.
3. El anfitrión configura y arranca la partida; todos ven la misma ronda y los aciertos de cualquiera aparecen con su nombre en todas las pantallas en menos de 1 s, con las reglas de §2.
4. Solo el anfitrión ve y usa los controles y la configuración; el servidor rechaza los comandos y los cambios de configuración de un invitado.
5. Nombre repetido o inválido, sala llena, vencida o inexistente: cada caso tiene su mensaje claro.
6. El anfitrión expulsa a un invitado: desaparece de la lista de todos y su página muestra que lo sacaron.
7. Se juega cómodo en un celular en vertical: el campo queda visible con el teclado abierto y el tablero se lee.
8. Al recargar, cada jugador vuelve a la sala con su nombre sin escribirlo de nuevo; después de un reinicio del servidor, todos vuelven y el anfitrión puede continuar desde el último nivel guardado.
9. La landing presenta las dos maneras de jugar con el mismo peso, y privacidad y términos cubren las salas.
10. Los tests de §10 de las salas pasan en CI, incluido el smoke test con dos navegadores.
