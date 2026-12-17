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
    goalReached: '¡Meta!',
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
    more: (count: number) => `+${count}`,
    moreLabel: (count: number) => `${count} jugadores más con candado`,
    bar: 'Jugadores con candado',
  },
  toast: {
    /** "¡@pepe encontró CANCIÓN! +18": the word goes in bold between lead and tail. */
    lead: (player: string) => `¡@${player} encontró`,
    tail: (points: number) => `! +${points}`,
    fullWord: '¡PALABRA COMPLETA! ×2',
  },
  paused: 'Pausa',
  levelEnd: {
    passed: '¡Nivel superado!',
    failed: 'Fin de la partida',
    stars: (stars: number) => `${stars} de 3 estrellas`,
    words: (found: number, total: number) => `Palabras ${found}/${total}`,
    top: 'Los que más sumaron',
    points: (points: number) => `${points} pts`,
    next: (seconds: number) => `Siguiente nivel en ${seconds}…`,
    starting: 'Arrancando el siguiente nivel…',
  },
  gameOver: {
    title: 'Fin de la partida',
    reached: (level: number) => `Llegaron hasta el nivel ${level}`,
    noBoards: 'Nos quedamos sin tableros para esta región',
    top: 'Ranking de la partida',
  },
} as const;
