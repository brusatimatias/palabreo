// Every UI text lives here (docs/SPEC.md §7.12): rioplatense Spanish, close and
// lightly funny, always clear. Components never hardcode copy.
export const copy = {
  brand: 'Palabreo',
  landing: {
    title: 'Jugá a encontrar palabras con tu chat o con tus amigos',
    subtitle:
      'Un juego cooperativo de anagramas para tu stream de Twitch o Kick, o para jugar online con quien quieras.',
    loginTwitch: 'Entrar con Twitch',
    loginKick: 'Entrar con Kick',
    /** The two ways to play, side by side with the same weight (§1, §7.10). */
    ways: {
      stream: 'En tu stream',
      /** Who logs in and how the chat plays: viewers never log in (§7.10). */
      streamNote: 'Para streamers: tu chat juega escribiendo palabras, sin entrar a ningún lado.',
      friends: 'Con amigos',
      friendsNote: 'Cada uno juega desde su navegador, sin cuentas.',
      createRoom: 'Crear una sala',
    },
    wakingServer: 'Estamos despertando el servidor, puede tardar hasta un minuto 😴',
    /** "Cómo se juega": one block per idea, each with a real piece of the game (§7.10). */
    howTo: {
      title: 'Cómo se juega',
      lead: 'Las mismas reglas en tu stream o en una sala: todos escriben palabras y juegan juntos.',
      steps: {
        letters: {
          title: 'Letras',
          text: 'Aparecen unas letras mezcladas. Los jugadores escriben palabras de 3 letras o más que se puedan armar con ellas.',
        },
        hidden: {
          title: 'Palabras escondidas',
          text: 'Cada casillero es una palabra escondida y se ve cuántas letras tiene. La primera persona que la escribe se la lleva, con su nombre en el tablero.',
        },
        locks: {
          title: 'Candados',
          text: 'Quien acierta descansa unos segundos, o hasta que acierten otros dos. Así juegan todos, no solo el más rápido.',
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
    /** "Cómo arrancar" (§7.10): the two ways, in two columns of the same size. */
    start: {
      title: 'Cómo arrancar',
      stream: {
        title: 'En tu stream',
        steps: [
          {
            title: 'Conectá tu cuenta',
            text: 'Entrá con Twitch o Kick. No hay nada que instalar ni bots que sumar a tu chat.',
          },
          {
            title: 'Capturá la ventana y arrancá',
            text: 'En OBS, agregá una "Captura de ventana" con la página del juego y tocá Iniciar. Tus viewers juegan escribiendo las palabras en tu chat.',
          },
        ],
      },
      friends: {
        title: 'Con amigos',
        steps: [
          {
            title: 'Creá la sala',
            text: 'Poné tu nombre y listo: sin cuentas ni nada que instalar.',
          },
          {
            title: 'Pasales el link o el código',
            text: 'Mandá el link por donde quieras o dictá el código de 8 letras y números.',
          },
          {
            title: 'Cada uno pone su nombre y arrancás',
            text: 'Desde la compu o el celular. Cuando estén todos, tocá Iniciar y a escribir palabras.',
          },
        ],
      },
    },
    footer: {
      nav: 'Enlaces',
      privacy: 'Privacidad',
      terms: 'Términos',
      contact: 'Contacto',
      notAffiliated: 'Palabreo no está afiliado a Twitch ni a Kick.',
      creditsTitle: 'Créditos del diccionario',
      /** Each credit: what it is, its link and its license (§6.2, NOTICE). */
      credits: [
        {
          before: 'Palabras de ',
          name: 'RLA-ES',
          href: 'https://github.com/sbosio/rla-es',
          after: ' (Recursos Lingüísticos Abiertos del Español), bajo licencia ',
          license: 'LGPL-3.0 o posterior',
          licenseHref: 'https://www.gnu.org/licenses/lgpl-3.0.html',
        },
        {
          before: 'Frecuencias de uso de ',
          name: 'FrequencyWords',
          href: 'https://github.com/hermitdave/FrequencyWords',
          after: ' de Hermit Dave (subtítulos de OpenSubtitles 2018), bajo licencia ',
          license: 'CC BY-SA 4.0',
          licenseHref: 'https://creativecommons.org/licenses/by-sa/4.0/',
        },
      ],
    },
  },
  /** Where people write to us: shown in the footer and the legal pages. */
  contactEmail: 'mformento8@gmail.com',
  /**
   * Privacy and terms (§7.10): short, plain and true to what the app does. `{email}` in a
   * paragraph becomes a link to the contact email.
   */
  legal: {
    updated: 'Última actualización: 19 de diciembre de 2026',
    back: 'Volver al inicio',
    privacy: {
      title: 'Privacidad',
      intro:
        'Palabreo es un juego gratuito para jugar en tu stream o con amigos en una sala. Acá te contamos qué datos usa, para qué y cómo pedir que los borremos. Es corta porque guardamos poco.',
      sections: [
        {
          title: 'Si sos streamer',
          paragraphs: [
            'Cuando entrás con Twitch o Kick guardamos tu id y tu nombre de usuario en esa plataforma, tu nombre visible y la dirección de tu avatar.',
            'También guardamos los permisos (tokens) que la plataforma nos da para leer el chat de tu canal, cifrados. Solo se usan para escuchar tu chat mientras jugás.',
            'Además guardamos tu configuración del juego, las estadísticas de tus partidas (nivel alcanzado, palabras encontradas, cantidad de jugadores) y qué tableros jugaste, para no repetírtelos.',
          ],
        },
        {
          title: 'Si jugás desde el chat',
          paragraphs: [
            'El juego lee los mensajes del chat mientras hay una partida, pero no los guarda.',
            'De quienes aciertan palabras guardamos su id y su nombre de usuario en la plataforma, con sus puntos y cuántas palabras acertaron, como parte del ranking de la partida. Así una partida que se corta por un reinicio del servidor puede seguir.',
            'Las partidas quedan guardadas mientras exista la cuenta del streamer.',
          ],
        },
        {
          title: 'Si jugás en una sala',
          paragraphs: [
            'Para jugar con amigos no hace falta cuenta: no te pedimos email ni ningún otro dato, solo un nombre para la sala.',
            'De cada sala guardamos su código, el nombre de quien la creó y las estadísticas y el ranking de sus partidas, con los nombres de los jugadores y sus puntos. Las palabras que escribís no se guardan.',
            'Todo eso se borra solo cuando la sala vence, 24 horas después de la última vez que se usó.',
          ],
        },
        {
          title: 'Cookies y registros',
          paragraphs: [
            'Si sos streamer, usamos una cookie de sesión, que se crea cuando tocás "Entrar con Twitch" o "Entrar con Kick" y dura 30 días desde la última vez que abrís la página del juego.',
            'Si jugás en una sala, usamos una cookie por sala, cifrada, que recuerda quién sos en ella (tu nombre y si sos quien la creó) para que puedas volver con el mismo nombre. Dura 24 horas.',
            'No usamos cookies de publicidad ni de analítica, ni herramientas de seguimiento.',
            'El servidor anota registros técnicos de cada pedido (por ejemplo, la dirección IP) para funcionar y protegerse de abusos. Nunca anota tus tokens ni tus cookies.',
          ],
        },
        {
          title: 'Con quién se comparten',
          paragraphs: [
            'No vendemos ni compartimos tus datos. El servidor corre en Render y la base de datos en Neon, que los alojan por nosotros. Twitch y Kick tienen sus propias políticas sobre lo que pasa en sus plataformas.',
          ],
        },
        {
          title: 'Borrar tus datos',
          paragraphs: [
            'Escribinos a {email} y borramos tu cuenta con todo lo asociado. Si jugaste desde el chat y querés que saquemos tu nombre de los rankings, también.',
            'Las salas no hace falta pedirlas: se borran solas cuando vencen. Si querés que borremos una antes, escribinos con su código.',
            'Podés quitarle el acceso a Palabreo cuando quieras desde las conexiones de tu cuenta de Twitch o Kick.',
          ],
        },
        {
          title: 'Cambios',
          paragraphs: ['Si cambiamos algo importante, lo vas a ver acá con una fecha nueva.'],
        },
      ],
    },
    terms: {
      title: 'Términos',
      intro: 'Al usar Palabreo aceptás estos términos. Son cortos y sin vueltas.',
      sections: [
        {
          title: 'El servicio',
          paragraphs: [
            'Palabreo es gratuito y se ofrece tal cual está. Hacemos lo posible para que funcione bien, pero puede tener errores, cortes o cambios, y podemos modificarlo o dejar de ofrecerlo en cualquier momento.',
          ],
        },
        {
          title: 'Tu stream, tu chat',
          paragraphs: [
            'Sos responsable de lo que pasa en tu stream y en tu chat, y de cumplir los términos de Twitch o Kick. Los nombres que aparecen en el juego vienen de tu chat tal cual.',
          ],
        },
        {
          title: 'Tu sala',
          paragraphs: [
            'Si creás una sala, vos elegís a quién invitar con el link o el código, y podés sacar a quien moleste. Cada jugador elige su nombre: no los revisamos, así que usá el sentido común.',
          ],
        },
        {
          title: 'Las palabras',
          paragraphs: [
            'Las palabras salen de diccionarios abiertos del español (RLA-ES) y de listas de frecuencia de uso (FrequencyWords). Puede aparecer alguna que no te guste: es un diccionario, no una opinión.',
          ],
        },
        {
          title: 'Uso justo',
          paragraphs: [
            'No uses Palabreo para molestar a otras personas, ni intentes romperlo, saturarlo o entrar a cuentas ajenas. Podemos cortarle el acceso a quien lo haga.',
          ],
        },
        {
          title: 'Responsabilidad',
          paragraphs: [
            'En la medida en que la ley lo permita, no nos hacemos responsables por daños que surjan del uso del juego, incluidos los cortes durante un stream o una partida en una sala.',
          ],
        },
        {
          title: 'Contacto',
          paragraphs: ['Dudas, ideas o reclamos: {email}.'],
        },
      ],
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
      subtitle:
        'Conectá tu cuenta de streamer: tu chat juega escribiendo palabras en el chat de tu canal.',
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
    /** `name` comes already shown: `@juli` on the game page, `juli` in a room (§7.5). */
    locked: (name: string) => `${name} tiene candado`,
    more: (count: number) => `+${count}`,
    moreLabel: (count: number) => `${count} jugadores más con candado`,
    bar: 'Jugadores con candado',
  },
  toast: {
    /**
     * "¡@pepe encontró CANCIÓN! +18": the word goes in bold between lead and tail. `name` comes
     * already shown (`@pepe`, or `pepe` in a room, §7.5).
     */
    lead: (name: string) => `¡${name} encontró`,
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
  /** Online rooms (§13): creating, joining and the room page. */
  room: {
    /** `/sala/nueva` (§13.2). */
    create: {
      title: 'Creá tu sala',
      lead: 'Poné tu nombre, creá la sala y pasales el link o el código a tus amigos.',
      submit: 'Crear sala',
      busy: 'Creando la sala…',
    },
    name: {
      label: 'Tu nombre',
      placeholder: 'Cómo te van a ver los demás',
      invalid: 'Ese nombre no va: usá de 2 a 16 letras, números, espacios, _, - o .',
      taken: 'Ese nombre ya está en la sala. Probá con otro.',
    },
    /** The join-by-code field (§13.2), here and on the landing. */
    join: {
      title: '¿Te pasaron un código?',
      label: 'Código de la sala',
      placeholder: 'K7Q2-M9XD',
      submit: 'Unirme',
      invalid: 'Ese código no parece de una sala: son 8 letras y números',
    },
    /** `/sala/:code` without a valid cookie (§13.6). */
    entry: {
      title: 'Te invitaron a jugar a Palabreo',
      howTo: [
        'Aparecen unas letras mezcladas.',
        'Escribí palabras de 3 letras o más que se armen con ellas: la primera persona que acierta se la lleva.',
        'Quien acierta descansa unos segundos con candado, así juegan todos.',
      ],
      submit: 'Entrar',
      busy: 'Entrando…',
      full: 'La sala está llena: ya hay 20 jugadores adentro.',
    },
    notFound: {
      title: 'Esta sala no existe o ya venció',
      text: 'Las salas vencen a las 24 horas sin jugar. Podés crear una nueva en un toque.',
      create: 'Crear una sala',
    },
    loading: 'Buscando la sala…',
    rateLimited: 'Demasiados intentos seguidos. Esperá un ratito y probá de nuevo.',
    failed: 'Algo salió mal. Probá de nuevo en un rato.',
    /** The room code as shown everywhere: `K7Q2-M9XD` (§13.2). */
    codeLabel: (code: string) => `Sala ${code}`,
    /** The room page's header (§13.6). */
    header: {
      code: 'Código de la sala',
      copyLink: 'Copiar link',
      copied: '¡Copiado!',
      copyFailed: 'No se pudo copiar',
      share: 'Compartir',
      shareTitle: 'Jugá a Palabreo conmigo',
      shareText: (code: string) => `Entrá a mi sala de Palabreo con el código ${code}:`,
      sound: 'Sonido',
      soundOn: 'Sonido activado',
      soundOff: 'Sonido apagado',
    },
    /** The waiting room, in the game area before a game (§13.6). */
    lobby: {
      title: 'Sala de espera',
      again: 'Esperando otra partida',
      dictate: 'Entrá en palabreo y poné este código',
      hostHint: 'Cuando estén todos, tocá Iniciar',
      guestHint: 'Esperando que el anfitrión arranque la partida…',
      start: 'Iniciar',
      startAgain: 'Otra partida',
      resume: (level: number) => `Continuar desde el nivel ${level}`,
    },
    /** The field to send words (§13.5). */
    guess: {
      label: 'Tu palabra',
      placeholder: 'Escribí una palabra',
      send: 'Mandar',
      waiting: 'Esperando que arranque la partida',
      paused: 'Pausa',
      ended: 'Esperando el siguiente nivel',
      offline: 'Sin conexión',
    },
    players: {
      title: 'Jugadores',
      host: 'Anfitrión',
      online: 'Conectado',
      offline: 'Desconectado',
      you: '(vos)',
      kick: 'Sacar',
      kickLabel: (name: string) => `Sacar a ${name} de la sala`,
      kickAsk: (name: string) => `¿Sacar a ${name}?`,
      kickYes: 'Sí, sacar',
      kickNo: 'No',
    },
    /** The room page left for good (§13.3, §13.6). */
    closed: {
      kickedTitle: 'Te sacaron de la sala',
      kickedText:
        'El anfitrión te sacó de esta sala. Si fue sin querer, pedile el código y entrá con otro nombre.',
      replacedTitle: 'Abriste la sala en otro lado',
      replacedText:
        'Esta sala quedó abierta en otra pestaña o dispositivo, y se juega desde uno a la vez.',
      playHere: 'Jugar acá',
      home: 'Ir al inicio',
    },
  },
  gameOver: {
    title: 'Fin de la partida',
    reached: (level: number) => `Llegaron hasta el nivel ${level}`,
    noBoards: 'Nos quedamos sin tableros para esta región',
    top: 'Ranking de la partida',
  },
} as const;
