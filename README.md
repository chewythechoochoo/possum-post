# Possum Post

A small autobattler for the browser. You are a possum who delivers the mail: walk a 25-day route, collect stamps that change how you fight, and press **Play Dead** at the right moment.

**Play it:** https://chewythechoochoo.github.io/possum-post/

It is made for a phone held upright, and also works on a computer. Progress is saved in the browser you play in.

## Run it on your computer

Open `index.html`, or start a local server:

```bash
npm install
npm start
```

Then open http://localhost:5173.

## Update the live page

GitHub Pages serves the `main` branch as it is, including the built files in `dist/`. After a change, build before you commit:

```bash
npm run build
npm test
```

## What is where

- `src/core`, `src/data`: the rules, with no browser code
- `src/ui`, `src/audio`, `css`: screens, animation and sound
- `assets/img`: the finished images
- `docs/DESIGN.md`: how the game works
- `tests`, `tools`: automatic checks and art scripts

The full-size original art is not in this repository.
