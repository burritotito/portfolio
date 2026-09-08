# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

- `npm run dev` — start dev server (localhost:3000)
- `npm run build` — production build
- `npm run start` — serve production build
- `npm run lint` — ESLint (flat config, `eslint-config-next` core-web-vitals + typescript)
- `npx tsc --noEmit` — TypeScript check

No test suite is configured. Lint and `tsc` are currently clean (lint's one expected warning is `@next/next/no-img-element` — intentional, see "Known gotchas").

## Next.js version note

This project pins `next@16.3.1`, which is newer than most training data and has breaking changes vs. the Next.js you may know. Per `AGENTS.md`, consult `node_modules/next/dist/docs/` before writing App Router code — e.g. the `LayoutProps<"/">` / `PageProps<"/work/[slug]">` generated types used in `app/layout.tsx` and `app/work/[slug]/page.tsx`.

## Architecture

Both routes render the same client component, `components/PortfolioGallery.tsx`, which owns all grid/overlay/interaction logic:

- **`app/page.tsx`** (overview) and **`app/work/[slug]/page.tsx`** (direct project entry — reads `params.slug` and passes it as `initialSlug`) are both thin Server Components. Each calls `getProjectsWithGallery()` (`lib/get-projects.ts`), which maps `data/projects.ts` through `lib/discover-images.ts` to attach each project's real supporting-media list, then renders `LoadingScreen` + `PortfolioGallery`. `/work/[slug]` is a real, working entry point — landing there (fresh load or browser back/forward) opens that project directly; it is not an orphan or a near-duplicate of the homepage.
- **`data/projects.ts`** is the single source of truth for content: an array of `Project` objects (`id`, `slug`, `title`, `categories`, `cover`, optional `description`/`longDescription`/`credits`/`year`/`role`/`videoControls`). Category filter pills are derived from this array (`Array.from(new Set(projects.flatMap(p => p.categories)))`). Many entries are commented out — that's the mechanism for hiding a project without deleting its data; `create-folders.sh` lists every project slug (including hidden ones) and creates its `public/work/<slug>/` image folder — keep both lists in sync when adding/removing a project.
- **Media discovery**: images/video under `public/work/<slug>/` are flat numbered files (`01.jpg`, `02.png`, `03.mp4`, ...), auto-discovered by `lib/discover-images.ts` (matches `/^(\d+)\.(jpe?g|png|mp4)$/i`, sorted numerically, cover excluded from the rest). There is no manual per-project image list anywhere in the codebase — `Project` has no `images` field. Just add/rename/remove files in the folder; no code or data changes needed. A video's poster frame, if present, is looked up by convention as `<filename>.png` next to the source (e.g. `03.mp4` → `03.mp4.png`) and is optional.
- **`lib/scroll-lock.ts`** is a small reference-counted scroll lock (`useScrollLock(active)`) shared by `LoadingScreen` and `PortfolioGallery` so an open project and the loading screen can't clobber each other's `overflow: hidden` on exit — see the file's own comment for why two independent effects doing this directly was a real bug.
- Styling is Tailwind v4 (via `@tailwindcss/postcss`, `@theme inline` in `app/globals.css`) with a minimal light-only palette (`color-scheme: light`); components use small hand-rolled Motion (`motion/react`) variants for fades/stagger rather than a shared animation utility. Body font is Helvetica Neue served via Adobe Fonts (Typekit kit `xzz5zjj`) — a single `<link rel="stylesheet" href="https://use.typekit.net/xzz5zjj.css" precedence="default">` in `app/layout.tsx` (the `precedence` prop is required for React 19 to hoist/dedupe it into `<head>` as a managed stylesheet resource; without it the tag just renders wherever it sits in the tree). Not self-hosted — Adobe serves the font files at request time. `body`'s `font-family` in `globals.css` is `"helvetica-neue-lt-pro", "Helvetica Neue", Helvetica, Arial, sans-serif` — `helvetica-neue-lt-pro` is the exact kit-declared family name (verified from the kit's own CSS, not guessed); the kit only declares weights 400 and 700 (each normal + italic), so an in-between requested weight (e.g. Tailwind's `font-medium`) falls back to the browser's normal nearest-weight matching. Geist Sans is not loaded or used. `Geist_Mono` (`font-mono`) is now used in exactly one place: `components/LoadingScreen.tsx`'s canvas, which draws the ASCII-art tower character-by-character into a fixed grid sized off the computed font (`ctx.font` read from `getComputedStyle(canvas).fontFamily`) — a proportional font like the Adobe one would misalign that grid, so it deliberately stays monospace. The Information panel previously also used `font-mono` (a "typewriter resume" look) but was switched to the Adobe sans font along with the rest of the site; nothing else needs monospace.

## Design constraints (durable)

- **Stack:** Next.js App Router, Tailwind, and the existing `motion` package's established import pattern. Do not add `framer-motion` as a second dependency.
- **Aesthetic:** minimal, whitespace-driven, editorial — small, restrained thumbnails with generous surrounding space is the point; anything that makes images bigger or busier is moving away from the brief.
- **Header:** name / category-nav-or-back-link / "Information", full-width, outside the centered content frame. The wrapping div is `sticky top-0 z-30 bg-transparent` — deliberately transparent so scrolling thumbnails stay visible through it. `z-30` keeps header links clickable above the `z-20` project overlays. There is intentionally no ruler/tick-bar element in the live header — the earlier `repeating-linear-gradient` tick bar was deliberately removed (along with its `components/Ruler.tsx` component, since deleted as dead code). Do not reintroduce it.
- **Grid (desktop, `lg:` and up):** centered frame `lg:w-[min(68vw,1280px)] lg:max-w-[calc(100vw-48px)]`, `grid-cols-4` at natural track width, fixed `300px` rows (`[grid-template-rows:repeat(var(--rows),300px)]`, zero row gap) — rows can exceed one viewport and the page scrolls. Within a cell: the number is `lg:absolute lg:left-0 lg:top-0`; the thumbnail is independently `lg:absolute lg:left-1/2 lg:top-[42px] lg:-translate-x-1/2` — two independently-positioned elements, not a centered stack. Thumbnails render at natural aspect ratio, `lg:max-w-/max-h-[clamp(110px,10vw,180px)]`, no crop/`object-cover`. Below `lg`, layout is `grid-cols-2 sm:grid-cols-3` with the number in normal block flow above the thumbnail (`clamp(80px,24vw,115px)`) — a separate, simpler layout, not scaled-down desktop. Any future edit to the desktop cell model must stay inside `lg:`-prefixed classes only.
- **Category filtering:** non-matching projects fade to `opacity: 0` with pointer-events disabled; never removed from the DOM/layout, so positions/numbers never reflow on filter change.
- **No visible focus indicator anywhere on the site.** `app/globals.css` has a global `*:focus, *:focus-visible { outline: none; box-shadow: none; }` rule — a deliberate choice, not an accessibility oversight to "fix." Keyboard focus itself still moves normally (Tab order, `focus()` calls, the open-project focus-management in `PortfolioGallery.tsx`); only the visual ring is suppressed, everywhere, including links/buttons/filters/project tiles. Don't reintroduce `:focus-visible` outlines on any subset of elements without being asked.
- **No invented project content.** Several projects intentionally have no description yet; don't fill them in speculatively. Edit `data/projects.ts` narrowly for a specific reason — don't reformat or reorder wholesale.

## Interaction model (current)

Three states, sharing `selectedSlug` / `anchorRect` / `focusedIndex`, all in `PortfolioGallery.tsx`:

1. **Overview** — the grid.
2. **Open** — clicking a project (or landing on `/work/[slug]`) sets `selectedSlug` and reveals the cover (pixel-identical to its grid position/size via `anchorRect`), description, and a horizontal carousel of supporting media. On a genuine click, `anchorRect` is captured synchronously from the tile's `getBoundingClientRect()`. On direct entry or a `popstate` that lands straight on a project (no click available), an effect scrolls the matching tile into view and uses a `ResizeObserver` (1500ms failsafe) to wait for a real, on-screen, non-zero rect before setting `anchorRect` — plain immediate measurement isn't safe because an unscrolled lower-row tile can be off-screen and an unloaded `<img>`/`<video>` reports a zero-size rect.
3. **Focused** — clicking the cover or any carousel item sets `focusedIndex`. Desktop shows an additional enlarged panel next to the still-visible cover/description/carousel (the carousel never moves or rebuilds). Mobile has no separate cover/hero — `mobileHeroIndex` (`= focusedIndex ?? 0`) drives one `MobileHeroStage` that crossfades in place; tapping a carousel thumbnail swaps it. Both `ArrowLeft`/`ArrowRight` (unmodified) and swipe drive the same shared `navigateMedia(nextIndex)` function on both mobile and desktop — it preloads/decodes the destination before committing so nothing flashes a not-yet-painted frame; navigating past either end of the media list is a silent no-op (no wrap).

Escape steps back one level at a time (un-focus first, then close); "← Overview" always closes directly in one step. `history.pushState` to `/work/[slug]` happens on open (and `/` on close/goHome) for shareable/back-forward URLs — the click path itself never does a real navigation. `infoOpen` (the Information panel) is mutually exclusive with an open project.

Grid tiles are plain `<a href="/work/<slug>">` elements with `onClick` doing `preventDefault()` + client-side state changes (modifier-clicks/middle-click still open a new tab natively).

## Known gotchas

- **Extension mismatches are silent.** `.jpg` in `data/projects.ts` vs. an actual `.png`/`.jpeg` file produces a broken image with no build/type error. Always verify the real file extension.
- **Turbopack can lose track of new files.** Adding/moving files mid-session can produce false "module not found" errors. Fix: restart the dev server, and in stubborn cases delete `.next` first.
- **`next/image`'s optimizer was unreliable in this environment** (persistent broken/blank thumbnails). The app uses plain `<img>`/`<video>` tags instead — the resulting `@next/next/no-img-element` lint warning is expected, not a bug to fix by reintroducing `next/image`.
- **A plain `<a href>`, even wrapped in `motion.a`, forces a full page reload** — Motion's wrapper doesn't grant client-side routing. This codebase avoids that by handling the click itself (`preventDefault()` + state change) rather than relying on `next/link`.
- **`react-hooks/refs` lint rule** flags reading `ref.current.getBoundingClientRect()` directly in a render body — do it inside an effect or event handler and store the result in state.
- **Motion (`motion/react`) wraps every `ref` in its own stable internal callback**, invoked only on true DOM mount/unmount — not on a conditional `ref={cond ? myRef : undefined}` prop merely changing value between renders. Attach refs unconditionally (e.g. into a `Map` keyed by id) if a value needs to be looked up on demand later.
- **`layoutId` on a *persisting* element does not reliably animate its own size changes** — verified empirically, `transform` stays a barely-visible wobble regardless of `transition` duration. It *does* correctly animate the cross-component case (one element unmounting while a different element with the same `layoutId` mounts elsewhere). This codebase no longer uses `layoutId` anywhere (removed along with the old focused-state redesign — see "Rejected approaches"); don't reintroduce it without a concrete cross-location-morph use case.
- **Don't independently mutate `document.body.style.overflow` / `document.documentElement.style.overflow`.** Use `useScrollLock` from `lib/scroll-lock.ts` — two independent effects each capturing/restoring their own "previous" value is what caused scroll to silently unlock underneath an open project in the past.
- **`scrollWidth`/`clientWidth` (or any size read) on a container of unloaded `<img>`/`<video>` is unreliable even from a post-mount `useLayoutEffect`** — an image with no `width` attribute and an unresolved `src` hasn't established intrinsic size yet. A count-based size estimate is not a safe substitute (two projects with the same media count can have very different real overflow, purely from differing aspect ratios).

## Rejected approaches — do not reintroduce

- Real page navigation (a separate route reached via normal link clicks) as the primary click-through experience.
- React's native View Transitions API (`<ViewTransition>`) for a shared-element morph — implemented correctly, never visibly animated, cause undiagnosed. Superseded by Motion within a single component tree (and Motion's own `layoutId` was later removed too — see below).
- A full-screen overlay that grew the clicked image into a larger box repositioned elsewhere on screen — the key image must stay in the same spot it had in the grid.
- The cover resizing at all on open — it stays pixel-identical, whether or not it's also shown enlarged via the focused-state panel.
- A three-state model with the carousel hiding/relocating into a vertical-sidebar-plus-hero layout on focus, connected via Motion `layoutId` FLIP. Worked, but the relocation itself felt like "too many steps"; superseded by the current always-visible-carousel-with-swap-in-place model. `layoutId` was removed from this component entirely along with it.
- Filtering that removes non-matching projects from the rendered array — caused reflow/renumbering. Replaced with opacity/pointer-events toggling on a permanently-rendered full list.
- Computing thumbnail size by dividing available space by row/column count to force everything onto one screen — produced oversized, inelegant thumbnails.
- Treating the overview grid's number + thumbnail as one flex-centered unit — they're two independently-positioned elements in a shared cell, not a stack.
- A row-track height shrinking to fit exactly one viewport (`minmax(0,1fr)` rows) — replaced by fixed `300px` rows with page-level scroll for additional rows.
