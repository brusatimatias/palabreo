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
  },
} as const;
