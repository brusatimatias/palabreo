// Every UI text lives here (docs/SPEC.md §7.12): rioplatense Spanish, close and
// lightly funny, always clear. Components never hardcode copy.
export const copy = {
  brand: 'Palabreo',
  landing: {
    title: 'Jugá con tu chat a encontrar palabras',
    subtitle: 'Un juego cooperativo de anagramas para tu stream de Twitch o Kick.',
    loginTwitch: 'Entrar con Twitch',
    loginKick: 'Entrar con Kick',
    wakingServer: 'Estamos despertando el servidor, puede tardar hasta un minuto 😴',
  },
  dashboard: {
    title: 'Tu partida',
    connecting: 'Conectando…',
  },
  overlay: {
    waiting: 'Esperando que arranque la partida…',
    offline: 'Sin conexión, reconectando…',
    rejected: 'Esta URL del overlay ya no sirve: copiá la nueva desde el dashboard.',
  },
  hud: {
    level: (level: number) => `Nivel ${level}`,
    timeLeft: 'Tiempo restante',
    progress: (found: number, total: number) => `${found} / ${total}`,
    progressLabel: (goal: number) => `Palabras encontradas (meta: ${goal})`,
  },
  board: {
    letters: 'Letras de la ronda',
    answers: 'Palabras escondidas',
  },
  slots: {
    empty: (length: number) => `Palabra de ${length} letras sin encontrar`,
    found: (word: string, player: string) => `${word}, la encontró ${player}`,
    revealed: (word: string) => `${word}, nadie la encontró`,
  },
  locks: {
    name: (player: string) => `@${player}`,
    locked: (player: string) => `@${player} tiene candado`,
  },
} as const;
