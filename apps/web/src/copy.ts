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
    /** "Cómo se juega": one block per idea, each with a real piece of the game (§7.10). */
    howTo: {
      title: 'Cómo se juega',
      lead: 'Vos ponés el juego en tu stream; tu chat juega escribiendo palabras.',
      steps: {
        letters: {
          title: 'Letras',
          text: 'Aparecen unas letras mezcladas. Tu chat escribe palabras de 3 letras o más que se puedan armar con ellas.',
        },
        hidden: {
          title: 'Palabras escondidas',
          text: 'Cada casillero es una palabra escondida y se ve cuántas letras tiene. La primera persona que la escribe se la lleva, con su nombre en el tablero.',
        },
        locks: {
          title: 'Candados',
          text: 'Quien acierta descansa unos segundos, o hasta que acierten otros dos. Así juega todo el chat, no solo el más rápido.',
        },
        levels: {
          title: 'Niveles',
          text: 'Lleguen a la meta antes de que se acabe el tiempo para pasar de nivel, con hasta 3 estrellas. Cada nivel trae palabras más largas.',
        },
      },
      /** The example player of the illustrations. */
      examplePlayer: 'juli',
      otherPlayer: 'tomi',
      exampleLevel: 'Nivel 4',
    },
    region: {
      title: 'Tu español, tus palabras',
      text: 'Elegí qué español se juega. Con General entran solo las palabras que se usan en todos los países; también podés jugar con el rioplatense, el de España, el de México, todo el español junto o el de cualquiera de los 21 países.',
      profiles: ['General', 'Rioplatense', 'España', 'México', 'Todo el español'],
      countries: '+ 21 países',
    },
    streamers: {
      title: 'Para streamers',
      steps: [
        {
          title: 'Conectá tu cuenta',
          text: 'Entrá con Twitch o Kick. No hay nada que instalar ni bots que sumar a tu chat.',
        },
        {
          title: 'Capturá la ventana y arrancá',
          text: 'En OBS, agregá una "Captura de ventana" con la página del juego y tocá Iniciar. Tu chat juega escribiendo en el chat.',
        },
      ],
      cta: '¿Arrancamos?',
    },
  },
  dashboard: {
    connecting: 'Conectando…',
    offline: 'Se cortó la conexión con el juego, reconectando…',
    /** Titles of the side column's blocks (§7.13). */
    sections: {
      controls: 'Partida',
      settings: 'Configuración',
      help: 'Cómo mostrarlo en el stream',
    },
    help: [
      'En OBS, agregá una fuente "Captura de ventana" y elegí esta ventana del navegador.',
      'No la minimices: el navegador deja de dibujar las ventanas minimizadas. Taparla con otra está bien.',
      'Todo lo que ves acá sale en el stream: tu chat ve la configuración y puede pedirte cambios.',
    ],
    login: {
      title: 'Entrá a tu dashboard',
      subtitle: 'Conectá tu cuenta y jugá con tu chat.',
      twitch: 'Entrar con Twitch',
      kick: 'Entrar con Kick',
      dev: 'Entrar como streamer de prueba',
      devHint: 'Solo en desarrollo',
      failed: 'No pudimos iniciar sesión. Probá de nuevo.',
      /** Why a platform login came back without a session (`/dashboard?login=…`). */
      failure: {
        denied: 'Cancelaste el ingreso. Cuando quieras, probá de nuevo.',
        failed: 'No pudimos completar el ingreso. Probá de nuevo.',
        unavailable: 'El ingreso con esa plataforma no está configurado en este servidor.',
      },
    },
    unavailable: {
      text: 'No pudimos conectar con el servidor. Puede estar despertándose 😴',
      retry: 'Reintentar',
    },
    game: {
      chat: {
        connecting: 'Conectando con el chat…',
        connected: 'Chat conectado',
        disconnected: 'Chat desconectado',
        error: 'No pudimos conectarnos al chat',
        restarting: 'Reiniciando el servidor…',
        authError: 'Tu cuenta se desconectó: volvé a conectarla para que tu chat juegue',
      },
      reconnect: (platform: string) => `Reconectar ${platform}`,
      phase: {
        idle: 'Sin partida',
        playing: 'En juego',
        paused: 'En pausa',
        levelEnd: 'Fin del nivel',
        gameOver: 'Partida terminada',
      },
      level: (level: number) => `Nivel ${level}`,
      progress: (found: number, total: number, goal: number) =>
        `${found}/${total} palabras (meta: ${goal})`,
      noBoards: 'Nos quedamos sin tableros para esta región. Probá con otra en Configuración.',
      controlsLabel: 'Controles de la partida',
      controls: {
        start: 'Iniciar',
        continue: (level: number) => `Continuar desde el nivel ${level}`,
        startOver: 'Empezar de nuevo',
        pause: 'Pausar',
        resume: 'Reanudar',
        shuffle: 'Mezclar',
        skip: 'Saltar nivel',
        stop: 'Terminar',
        playAgain: 'Jugar de nuevo',
      },
      rejected: {
        noSavedGame: 'No hay ninguna partida guardada para continuar.',
        gameRunning: 'Ya hay una partida en curso.',
        internal: 'Algo salió mal. Probá de nuevo.',
      },
      ranking: {
        title: 'Ranking de la partida',
        empty: 'Todavía nadie sumó puntos.',
        player: 'Jugador',
        words: 'Palabras',
        points: 'Puntos',
      },
      simulator: {
        title: 'Simulador de chat',
        hint: 'Solo en desarrollo',
        user: 'Usuario',
        message: 'Mensaje',
        placeholder: 'Escribí una palabra…',
        send: 'Mandar',
        notConnected: 'El chat todavía no está conectado.',
        failed: 'No se pudo mandar el mensaje.',
      },
    },
    settings: {
      loadFailed: 'No pudimos traer tu configuración.',
      retry: 'Reintentar',
      status: {
        idle: '',
        saving: 'Guardando…',
        saved: 'Guardado ✓',
        error: 'No pudimos guardar los cambios.',
        locked: 'Hay una partida en curso: la región y la duración quedan como estaban.',
      },
      round: 'Ronda',
      roundSeconds: 'Duración de la ronda',
      roundSecondsValue: (seconds: number) =>
        `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} min`,
      goalPercent: 'Meta',
      goalPercentValue: (percent: number) => `${percent} % de las palabras`,
      lockSeconds: 'Segundos de candado',
      lockSecondsValue: (seconds: number) => (seconds === 0 ? 'Sin candado' : `${seconds} s`),
      lockSecondsHelp:
        'Después de acertar, cada jugador espera este tiempo (o a que acierten otros 2) para volver a sumar. Con 0 no hay candados.',
      nextGame: 'Se aplica en la próxima partida',
      region: 'Región del diccionario',
      regionProfiles: 'Perfiles',
      regionCountries: 'Países',
      soundTitle: 'Sonido',
      sound: 'Sonidos del juego',
    },
    account: {
      title: 'Cuenta',
      platform: { twitch: 'Twitch', kick: 'Kick', dev: 'Desarrollo' },
      connectedWith: (platform: string) => `Conectado con ${platform}`,
      logOut: 'Cerrar sesión',
      logOutFailed: 'No pudimos cerrar la sesión. Probá de nuevo.',
    },
  },
  game: {
    label: 'Juego',
    waiting: 'Esperando que arranque la partida…',
    /** The server announced a restart: the round on screen is lost (§12). */
    restarting: 'Reiniciando el servidor, volvemos en un toque…',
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
