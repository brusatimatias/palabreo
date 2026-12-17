// Self-hosted fonts (docs/SPEC.md §7.3): the same Google Fonts files, served from
// our own origin so the OBS overlay never depends on a third-party host and the
// CSP can stay same-origin. Only the latin subset is loaded: it covers ñ, á–ú, ü,
// ¡ and ¿, everything Spanish needs.
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-800.css';
