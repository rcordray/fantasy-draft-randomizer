# Fantasy Football Draft Randomizer

A browser-based draft lottery for fantasy football leagues, styled after the NBA draft lottery reveal. Enter team names, randomize the order with a cryptographically random shuffle, then reveal picks one at a time — drumroll, sign reveal, and confetti for the #1 pick.

## Features

- Add teams one at a time, or paste a whole list (one per line)
- Unbiased shuffle using the browser's `crypto` API
- Suspenseful reveal flow: pick number teaser → drumroll → name flip-in
- Keyboard controls (Space / Enter / → / PageDown) for advancing picks, so it works with a presentation clicker
- Generated drumroll and crash sound effects (no audio files), with a mute toggle
- Confetti celebration for the #1 pick
- Full-screen mode for presenting on a shared screen
- Copy final draft order to clipboard
- Accessible: screen reader announcements, focus management, and `prefers-reduced-motion` support
- Team list persists in `localStorage` between visits

## Usage

This is a static site with no build step or dependencies. Just open `index.html` in a browser, or serve the folder with any static file server (e.g. the VS Code Live Server extension).

## License

MIT — see [LICENSE](LICENSE).
