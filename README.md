# Portfolio

Ezra Maätoke's single-page portfolio/gallery site — a numbered project index that opens into a per-project detail view without a full page navigation.

## Stack

- [Next.js](https://nextjs.org) 16 (App Router)
- React 19
- Tailwind CSS v4
- [Motion](https://motion.dev) (`motion/react`) for animation

This project pins a Next.js version newer than most LLM training data. If you're using an AI coding assistant here, see `AGENTS.md` — it points at `node_modules/next/dist/docs/` for the current App Router conventions.

## Local setup

```bash
npm install
npm run dev      # start the dev server at localhost:3000
npm run build    # production build
npm run start    # serve the production build
```

## Project media

Each project's supporting images/video live under `public/work/<slug>/` as flat numbered files: `01.jpg`, `02.png`, `03.mp4`, etc. (matching `/^(\d+)\.(jpe?g|png|mp4)$/i`). They're discovered automatically at request time by `lib/discover-images.ts` — sorted numerically, with the project's `cover` (set in `data/projects.ts`) excluded from the supporting-media list. There is no manual per-project image list to maintain: add, rename, or remove a file in the folder and the site picks it up on the next request.

A video's poster frame, if one exists, is looked up by convention as `<filename>.png` next to the source file (e.g. `03.mp4` → `03.mp4.png`) and is optional — a video without one just has no poster.

`create-folders.sh` creates the `public/work/<slug>/` folder for every project slug listed in `data/projects.ts` (including any currently commented-out). Safe to rerun.

## Checks

```bash
npm run lint       # ESLint (flat config, eslint-config-next core-web-vitals + typescript)
npx tsc --noEmit   # TypeScript
npm run build      # production build (also type-checks)
```

No test suite is configured.

## Deployment

Pushes to `main` deploy to Vercel automatically.
