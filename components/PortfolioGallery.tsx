'use client';

import { useState, useEffect, useLayoutEffect, useCallback, useRef, type CSSProperties } from 'react';
import { motion, AnimatePresence, useReducedMotion, type Variants } from 'motion/react';
import type { Project } from '@/data/projects';
import PortfolioUnlock, { LockIcon } from '@/components/PortfolioUnlock';
import { useScrollLock } from '@/lib/scroll-lock';

export type ProjectWithGallery = Omit<Project, 'privateMedia'> & {
  gallery: string[];
  posters: Record<string, string>;
  locked?: boolean;
  restricted?: boolean;
};

function slugFromPath(path: string) {
  const match = path.match(/^\/work\/([^/]+)/);
  return match ? match[1] : null;
}

function isVideo(src: string) {
  return /\.mp4$/i.test(src);
}

function hasNativeControls(project: ProjectWithGallery, src: string) {
  return project.videoControls?.includes(src) ?? false;
}

// Fixed order/labels for the desktop discipline filter list — independent
// of the mobile menu, which keeps deriving its list from the data
// (Array.from(new Set(...))) untouched, per the "mobile unchanged" ask.
const DESKTOP_DISCIPLINE_FILTERS = [
  'All',
  'Art Direction',
  'Graphic Design',
  'Photography',
  'Set Design',
  'Production',
];

function hasExtendedInfo(project: ProjectWithGallery) {
  return Boolean(project.longDescription?.length) || Boolean(project.credits?.length);
}

// A single stable-sized stage: outgoing/incoming media are absolutely
// positioned on top of each other and crossfaded, so switching between a
// portrait and a landscape image never changes the stage's own box (which
// would otherwise shift the carousel below it). Driven purely by `src`
// identity — no layoutId/shared-element link to the grid tile's cover
// anymore. That link used to let Motion FLIP-animate a scale/position
// transform between this element and the grid tile whenever one mounted as
// the other unmounted; on close, the grid's <section> flips from `hidden`
// to `grid` display at the same instant this panel starts its exit fade, so
// Motion would sometimes measure the tile's rect mid-layout-change and FLIP
// from a momentarily-wrong size — the visible "zoom" on returning to
// overview. Removed entirely rather than patched, per CLAUDE.md's own
// history of this being a repeatedly-flaky mechanism in this codebase; nothing
// links two different mounted locations anymore, so there's nothing to FLIP.
function MobileHeroStage({
  src,
  alt,
  poster,
  active,
  controls = false,
  reducedMotion = false,
}: {
  src: string;
  alt: string;
  poster?: string;
  active: boolean;
  controls?: boolean;
  reducedMotion?: boolean;
}) {
  const stageClassName =
    'absolute top-1/2 left-1/2 max-w-full max-h-full w-auto h-auto -translate-x-1/2 -translate-y-1/2 rounded-[2px] object-contain';

  // While inactive (this stage sits behind the extended-info crossfade,
  // invisible via the wrapper's own opacity), render plainly with no
  // crossfade machinery at all. Without this: picking a different carousel
  // item while the info panel is open changes `src` here too, and
  // AnimatePresence would start a genuine exit/enter between old and new —
  // both mid-fade and invisible only because the OUTER wrapper happens to
  // be at opacity 0 right then. The moment that wrapper fades back in, it
  // would reveal whatever this inner crossfade was still mid-flight on,
  // blending old and new media together — the exact "don't reveal the old
  // cover" bug this guards against. Swapping to the animated branch only
  // once genuinely active means AnimatePresence cold-starts on whatever
  // `src` already is, with nothing left over to exit.
  if (!active) {
    return isVideo(src) ? (
      <video src={src} poster={poster} muted loop playsInline preload="metadata" className={stageClassName} />
    ) : (
      <img src={src} alt={alt} className={stageClassName} />
    );
  }

  return (
    <AnimatePresence initial={false}>
      {isVideo(src) ? (
        <motion.video
          key={src}
          src={src}
          poster={poster}
          controls={controls}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.25 }}
          className={stageClassName}
        />
      ) : (
        <motion.img
          key={src}
          src={src}
          alt={alt}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.25 }}
          className={stageClassName}
        />
      )}
    </AnimatePresence>
  );
}

const fadeIn: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.6 } },
};

// Children always animate in array order 0..N (Motion's default stagger
// direction). Which end that corresponds to visually — nearest vs. farthest
// from the cover — is a placement concern, handled by flex-row-reverse on
// the right-anchored gallery container, not by flipping stagger direction.
const galleryContainer: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      duration: 0.15,
      delayChildren: 0.1,
      staggerChildren: 0.12,
    },
  },
};

const galleryItem: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.5 } },
};

// Mobile-carousel-only variant of galleryItem (desktop's gallery strip
// keeps using the plain one above, untouched) — a dynamic/function variant
// so the "show" target opacity can depend on whether this thumbnail is the
// currently-active one, driven entirely through the `custom` prop rather
// than a Tailwind class: Motion applies opacity 1 via an inline style once
// the entrance stagger finishes, which sits at a higher specificity than
// any CSS class and would permanently mask a class-based active/inactive
// distinction. Re-evaluates (and animates to the new target) whenever
// `custom` changes after mount, which is exactly what driving the active
// thumbnail from mobileHeroIndex needs.
const mobileGalleryItem: Variants = {
  hidden: { opacity: 0 },
  show: ({ isActive, reducedMotion }: { isActive: boolean; reducedMotion: boolean }) => ({
    opacity: isActive ? 1 : 0.5,
    transition: { duration: reducedMotion ? 0 : 0.3 },
  }),
};

// Flat cap (not viewport-derived) for the scrollable extended-info
// sub-region in the desktop description box — generous enough that a
// single paragraph or a short credit list never needs to scroll, small
// enough that a long multi-paragraph + long-credit-list project reliably
// does. descriptionMaxHeight (viewport-derived, see below) is the real
// safety net for unusually short viewports; this is just the everyday size.
const EXTENDED_PANEL_MAX_HEIGHT = 260;

// Duration used by both the page-level (project<->overview) and the
// media<->text mobile transitions, kept as one constant so the CSS class
// (duration-[220ms]) and the JS fallback timers below can never drift out
// of sync with each other.
const MOBILE_TRANSITION_MS = 220;

// Fixed width of the desktop description/info column. Must stay CONSTANT
// rather than shrinking to dodge the focused hero — per the "reduce the
// hero's dimensions, not the text column's" requirement, it's the media
// column that gives way. Also used directly as the description box's own
// maxWidth (a single source of truth) rather than a duplicated magic
// number, so the two can never drift out of sync.
const DESCRIPTION_COLUMN_WIDTH = 280;
// Minimum guaranteed clearance between the description column's own right
// edge and wherever the media column (supporting-image strip + focused
// hero) is allowed to begin.
const DESCRIPTION_MEDIA_GAP = 24;
// Existing gap kept between the cover itself and the gallery/hero column.
const COVER_MEDIA_GAP = 8;
// Never let the focused hero (or the description box) shrink below this
// on either axis, even on a very constrained viewport.
const MIN_HERO_DIMENSION = 120;

const experience = [
  {
    company: 'Monopo Tokyo',
    roles: [
      {
        title: 'Designer & Art Direction Assistant',
        period: '2025',
        skills: 'graphic design, art direction, image research, set design',
      },
    ],
  },
  {
    company: 'Shokupan Inc.',
    roles: [
      {
        title: 'Art Direction Assistant',
        period: '2025',
        skills: 'art direction, image research, set design, graphic design',
      },
    ],
  },
  {
    company: '100%',
    roles: [
      {
        title: 'Art Direction & Design Assistant',
        period: '2024',
        skills: 'art direction, graphic design, treatment design, image research',
      },
    ],
  },
  {
    company: 'Boomerang FT',
    roles: [
      {
        title: 'Creative',
        period: '2022–2025',
        skills: 'art direction, (social) strategy, graphic design, concepting',
      },
    ],
  },
  {
    company: 'G-Rollz Amsterdam',
    roles: [
      {
        title: 'Brand/Content Strategist',
        period: '2022–2023',
        skills: 'brand strategy, social media, design, packaging, DTP, catalogs, branding',
      },
    ],
  },
];

const education = [{ school: 'Willem De Kooning Academie', program: 'Advertising & Beyond' }];

// Keeps a horizontally-overflowing scroll strip aligned so `edgeChild` stays
// flush against the strip's trailing (end/right) edge while content is still
// settling — e.g. gallery images establishing their real intrinsic width as
// they load, which can grow scrollWidth well after mount. Uses
// scrollIntoView rather than computing a scrollLeft value directly: for a
// flex-row-reverse strip (the desktop right-anchored gallery), overflow is
// scrolled in the negative direction in at least some engines, so a
// `scrollWidth - clientWidth` style computation would assume the wrong sign.
// scrollIntoView lets the browser resolve the actual direction instead of
// this code guessing it. Re-runs on every child resize rather than measuring
// once, so it stays correct regardless of load order or item count; stops
// permanently the instant the user takes over scrolling by hand, so it never
// yanks the view out from under them. `resetKey` re-arms this for a
// freshly-mounted strip (e.g. a newly-opened project).
function usePinScrollEnd(active: boolean, resetKey: unknown, edgeChild: 'first' | 'last' = 'last') {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;

    let userScrolled = false;
    const pin = () => {
      if (userScrolled) return;
      const target = edgeChild === 'first' ? el.firstElementChild : el.lastElementChild;
      target?.scrollIntoView({ block: 'nearest', inline: 'end' });
    };
    const stop = () => {
      userScrolled = true;
    };

    pin();
    // Observing `el` itself wouldn't catch images loading in: overflow-x-auto
    // means children overflow rather than resizing the container, so el's
    // own box never changes as scrollWidth grows. Each child's own box does
    // change, from ~0 to its natural size as it loads, so observe those.
    const ro = new ResizeObserver(pin);
    for (const child of el.children) ro.observe(child);
    el.addEventListener('pointerdown', stop, { once: true });
    el.addEventListener('wheel', stop, { once: true });

    return () => {
      ro.disconnect();
      el.removeEventListener('pointerdown', stop);
      el.removeEventListener('wheel', stop);
    };
  }, [active, resetKey, edgeChild]);

  return ref;
}

// Resets a horizontally-scrolling container's scroll position back to its
// natural left-to-right start (scrollLeft: 0) whenever resetKey changes —
// e.g. a freshly-opened project. Needed because the mobile project panel
// persists across a project change rather than remounting, which would
// otherwise leave a long carousel scrolled wherever the previous project's
// view left it. Unlike usePinScrollEnd (used only for the desktop gallery's
// directional reveal), this never re-runs on child resize — position 0
// doesn't drift as later content loads in, so a single reset per resetKey is
// enough — and is a plain scrollLeft assignment rather than scrollIntoView,
// since a normal LTR strip's start is unambiguously 0 with no row-reverse/
// RTL direction to resolve.
function useResetScrollLeft(resetKey: unknown) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollLeft = 0;
  }, [resetKey]);

  return ref;
}

// Tracks whether a given image URL is actually decoded and ready to paint —
// or already cached, the common case, since the same URL was very likely
// already requested by a grid thumbnail or carousel item — so the mobile
// media/description crossfade can hold off revealing the media layer until
// there's real pixel content rather than a blank frame popping in mid-fade.
// Uses HTMLImageElement.decode() (the same technique LoadingScreen.tsx
// already uses for its cover-image preload) rather than the older
// onload/.complete dance: decode() resolves once the browser has actually
// rasterized the image, not just downloaded its bytes, and uniformly
// handles the already-cached case without a separate synchronous check.
// useLayoutEffect (not useEffect) so an already-cached image resolves
// before paint, with no visible flash even for a project's very first cover
// on open. Pass null for "nothing to gate on" (e.g. a video with no
// generated poster) — resolves ready immediately rather than blocking
// forever on something this isn't trying to check.
function useImageReady(src: string | null) {
  const [ready, setReady] = useState(() => !src);

  useLayoutEffect(() => {
    if (!src) {
      // Deferred a tick rather than calling setState directly in the effect
      // body (react-hooks/set-state-in-effect) — a microtask queued from a
      // layout effect still flushes before the browser's next paint.
      queueMicrotask(() => setReady(true));
      return;
    }
    let cancelled = false;
    // Reset to "not ready" for the new src first — this hook instance
    // persists across src changes (it isn't remounted), so without this,
    // switching from an already-ready image to a not-yet-ready one would
    // leave `ready` stuck at its stale true value from the previous src
    // until the new decode() resolves, defeating the entire "wait for
    // media" gate this hook exists for. Queued (not called directly) for
    // the same react-hooks/set-state-in-effect reason as above; still
    // queued before decode() starts, so it's ordered ahead of decode()'s
    // own eventual .then/.catch in the microtask queue.
    queueMicrotask(() => {
      if (!cancelled) setReady(false);
    });
    const img = new Image();
    img.src = src;
    img
      .decode()
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch(() => {
        // decode() rejects if src changes again before it resolves, or for
        // a genuinely broken image — either way, don't block forever.
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [src]);

  return ready;
}

// Mirrors `value` into a ref on every render it changes, for effects that
// need to call the LATEST version of a plain (non-memoized) function
// without depending on it directly — depending on it directly would tear
// the effect down and re-run it every render, since a plain function
// declared in a component body gets a new identity each time. A generic
// hook (rather than inlining this pattern at each call site) specifically
// so the mirroring effect lives in its OWN function scope: eslint's
// exhaustive-deps rule suggests wrapping a dependency in useCallback when
// it can see the effect and the function's declaration in the same
// scope, which isn't a fix available here (see navigateMedia's own
// comment for why it can't be a useCallback) — from inside this hook,
// `value` is just a generic parameter, the same reason
// useSwipeNavigation's own onSwipeRef mirror (the pattern this
// generalizes) was never flagged either.
function useLatestRef<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}

// Detects a left/right swipe confined to whichever element `ref` points at
// — the mobile main-media stage, and nothing else (the thumbnail carousel
// and extended-info panel are separate elements this is never attached
// to, so a gesture starting on either of those can never be misread as
// gallery navigation). Uses native addEventListener rather than React's
// onTouchMove prop: React's synthetic touch listeners are registered
// passive by default, so a preventDefault() inside one is silently
// ignored — a non-passive listener is the only way to actually suppress
// scroll/rubber-banding once a horizontal swipe is confirmed.
//
// Mirrors how a native photo viewer disambiguates the gesture: track the
// touch, but don't commit to "this is a swipe" until movement on one axis
// clearly outpaces the other (AXIS_LOCK_PX) — an ordinary vertical scroll
// is left completely alone, never even calling preventDefault. Touches
// starting within EDGE_GUARD_PX of the screen edge are ignored outright,
// so Safari's own edge-swipe-to-go-back gesture is never contested.
function useSwipeNavigation(
  ref: React.RefObject<HTMLElement | null>,
  onSwipe: (direction: 'left' | 'right') => void,
  active: boolean
) {
  // Mirrors the latest onSwipe on every render without making the effect
  // below re-subscribe its listeners every time (it only needs to do that
  // when `active` — the stage's own mount lifetime — changes). Written from
  // its own effect, not directly in the render body — refs are only safe
  // to mutate outside render (event handlers/effects).
  const onSwipeRef = useRef(onSwipe);
  useEffect(() => {
    onSwipeRef.current = onSwipe;
  }, [onSwipe]);

  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return;

    const EDGE_GUARD_PX = 24;
    const AXIS_LOCK_PX = 10;
    const DISTANCE_THRESHOLD_PX = 50;
    const VELOCITY_THRESHOLD = 0.3; // px/ms

    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let orientation: 'horizontal' | 'vertical' | null = null;
    let ignore = false;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        ignore = true;
        return;
      }
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      startTime = e.timeStamp;
      orientation = null;
      ignore = startX < EDGE_GUARD_PX || startX > window.innerWidth - EDGE_GUARD_PX;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (ignore || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (orientation === null) {
        if (Math.abs(dx) < AXIS_LOCK_PX && Math.abs(dy) < AXIS_LOCK_PX) return;
        orientation = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
        if (orientation === 'vertical') {
          ignore = true;
          return;
        }
      }
      // Only reached once orientation is confirmed horizontal — suppresses
      // scroll/rubber-banding for the rest of this gesture without ever
      // having blocked an ambiguous or vertical one.
      e.preventDefault();
    };

    const onTouchEnd = (e: TouchEvent) => {
      const wasHorizontal = !ignore && orientation === 'horizontal';
      ignore = false;
      orientation = null;
      if (!wasHorizontal) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - startX;
      const dt = Math.max(1, e.timeStamp - startTime);
      const velocity = Math.abs(dx) / dt;
      if (Math.abs(dx) < DISTANCE_THRESHOLD_PX && velocity < VELOCITY_THRESHOLD) return;
      onSwipeRef.current(dx < 0 ? 'left' : 'right');
    };

    const onTouchCancel = () => {
      ignore = false;
      orientation = null;
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [ref, active]);
}

type MobileView = 'overview' | 'project';

// Drives the mobile-only project<->overview transition as a real sequential
// state machine rather than two Motion crossfades layered on top of each
// other. The same project image exists at two very different sizes (a
// small grid thumbnail and a large detail image); overlapping those two
// complete layouts at partial opacity reads as the page zooming even with
// zero scale transforms involved, because human perception treats "same
// content, two sizes, both partially visible" as a resize. So instead:
// fade the CURRENT layout out, wait for that fade to actually finish
// (transitionend, with a short fallback timer for cases it can't fire —
// reduced motion collapses the transition to zero duration, so opacity
// never really "transitions"), swap which layout is rendered, paint the
// new one at opacity 0, then — a frame later, so that 0 state is genuinely
// painted first rather than collapsed into the same commit — fade it in.
// The two layouts are never both on screen at partial opacity together.
function useMobilePageTransition(initialView: MobileView) {
  const [view, setView] = useState<MobileView>(initialView);
  const [opaque, setOpaque] = useState(true);
  const [busy, setBusy] = useState(false);
  const stageRef = useRef<HTMLElement | null>(null);
  const subPhaseRef = useRef<'exiting' | 'entering' | null>(null);
  const pendingTargetRef = useRef<MobileView | null>(null);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shouldReduceMotion = useReducedMotion();

  const clearFallback = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  const beginEnter = useCallback(() => {
    subPhaseRef.current = 'entering';
    // Double rAF: a single frame can still land before the browser has
    // actually painted the freshly-mounted opacity-0 state in some engines,
    // which would collapse this into an instant jump instead of a fade.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setOpaque(true);
        clearFallback();
        fallbackTimerRef.current = setTimeout(() => {
          subPhaseRef.current = null;
          setBusy(false);
        }, MOBILE_TRANSITION_MS + 200);
      });
    });
  }, [clearFallback]);

  const performSwap = useCallback(() => {
    clearFallback();
    const target = pendingTargetRef.current;
    pendingTargetRef.current = null;
    if (target === null) return;
    setView(target);
    setOpaque(false);
    beginEnter();
  }, [clearFallback, beginEnter]);

  const navigate = useCallback(
    (target: MobileView) => {
      // Busy or already-there: ignore rather than queue or cancel, so rapid
      // taps can never start two overlapping navigation transitions.
      if (busy || target === view) return;
      if (shouldReduceMotion) {
        setView(target);
        setOpaque(true);
        return;
      }
      setBusy(true);
      pendingTargetRef.current = target;
      subPhaseRef.current = 'exiting';
      setOpaque(false);
      clearFallback();
      fallbackTimerRef.current = setTimeout(performSwap, MOBILE_TRANSITION_MS + 200);
    },
    [busy, view, shouldReduceMotion, clearFallback, performSwap]
  );

  // Hard-reset with no transition at all — for when a different, already-
  // opaque overlay (the Information panel) is about to cover this whole
  // area anyway, so no fade is visible or needed; just get the underlying
  // view correct for whenever that overlay closes again, and clear any
  // in-flight state so a later navigate() can't act on stale timers.
  const hardSet = useCallback(
    (target: MobileView) => {
      clearFallback();
      subPhaseRef.current = null;
      pendingTargetRef.current = null;
      setBusy(false);
      setView(target);
      setOpaque(true);
    },
    [clearFallback]
  );

  // Exposed as a ref *callback* rather than the raw ref object — the
  // mutation of stageRef.current has to happen inside this hook (a plain
  // ref object handed back to the caller and mutated from outside it is
  // treated as reaching into the hook's internals).
  const setStage = useCallback((el: HTMLElement | null) => {
    stageRef.current = el;
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onEnd = (e: TransitionEvent) => {
      if (e.target !== el || e.propertyName !== 'opacity') return;
      if (subPhaseRef.current === 'exiting') {
        performSwap();
      } else if (subPhaseRef.current === 'entering') {
        subPhaseRef.current = null;
        clearFallback();
        setBusy(false);
      }
    };
    el.addEventListener('transitionend', onEnd);
    return () => el.removeEventListener('transitionend', onEnd);
  }, [view, performSwap, clearFallback]);

  useEffect(() => () => clearFallback(), [clearFallback]);

  return { view, opaque, busy, navigate, hardSet, setStage };
}

export default function PortfolioGallery({
  projects,
  initialSlug = null,
}: {
  projects: ProjectWithGallery[];
  initialSlug?: string | null;
}) {
  const hasPrivateWork = projects.some((project) => project.restricted);
  const privateWorkUnlocked = projects.some((project) => project.restricted && !project.locked);
  const lockedInitialSlug = projects.find((project) => project.slug === initialSlug && project.locked)?.slug;
  const [unlockPrompt, setUnlockPrompt] = useState<{ slug: string | null } | null>(
    lockedInitialSlug ? { slug: lockedInitialSlug } : null,
  );
  const [lockBusy, setLockBusy] = useState(false);
  const [lockError, setLockError] = useState('');
  const categories = ['All', ...Array.from(new Set(projects.flatMap((p) => p.categories)))];
  const rows = Math.ceil(projects.length / 4);

  const headerRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const update = () => setHeaderHeight(el.getBoundingClientRect().height);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [active, setActive] = useState('All');
  // Derived from the route's own params (identical on server and client),
  // not window.location — reading window here would only match the server's
  // render for the "/" route and mismatch on "/work/[slug]", since the
  // server has no window to read from.
  const [selectedSlug, setSelectedSlug] = useState<string | null>(lockedInitialSlug ? null : initialSlug);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Local to whichever project is currently selected, not persisted
  // per-project — reset any time the selection changes (openProject,
  // popstate) or the selected media changes (focusMedia), per "returning to
  // a project does not need to remember it was previously open."
  const [extendedOpen, setExtendedOpen] = useState(false);
  // Used to zero out the mobile hero crossfade duration and the
  // active-thumbnail scroll-into-view animation on swipe navigation, and to
  // pass an already-instant transition to MobileHeroStage.
  const shouldReduceMotion = useReducedMotion();
  // Captured at the moment a project opens, restored once the mobile
  // overview is genuinely showing again — see the useLayoutEffect below.
  const scrollYRef = useRef(0);

  // Drives the mobile project<->overview transition (see the hook's own
  // comment). Desktop's own selectedProject-driven rendering further down
  // is completely independent of this and untouched by it. Destructured
  // immediately into plain locals (rather than kept as one object accessed
  // via mobileNav.x throughout) since setStage internally touches a ref,
  // and the react-hooks/refs rule treats property reads off an object that
  // also carries a ref-touching function as ref access even for the
  // unrelated plain-state properties alongside it.
  const {
    view: mobileView,
    opaque: mobileOpaque,
    busy: mobileBusy,
    navigate: navigateMobile,
    hardSet: hardSetMobile,
    setStage: setMobileStage,
  } = useMobilePageTransition(initialSlug && !lockedInitialSlug ? 'project' : 'overview');

  // The overview grid <section> itself, kept regardless of mobileView (it
  // never actually unmounts — only class-toggled hidden/grid — unlike
  // setMobileStage's own conditional attachment above, which intentionally
  // tracks only whichever panel is the "current stage" for the mobile
  // transition machine). Used below to re-measure the selected tile's rect
  // on resize; wrapped in useCallback keyed on the same deps as the
  // conditional setMobileStage call so this ref's identity only changes
  // when that attachment itself needs to move between elements, not on
  // every unrelated re-render.
  const gridSectionRef = useRef<HTMLElement | null>(null);
  const setGridSectionRef = useCallback(
    (el: HTMLElement | null) => {
      gridSectionRef.current = el;
      if (mobileView === 'overview') setMobileStage(el);
    },
    [mobileView, setMobileStage]
  );

  useEffect(() => {
    const onPopState = () => {
      const slug = slugFromPath(window.location.pathname);
      const locked = projects.some((project) => project.slug === slug && project.locked);
      setUnlockPrompt(locked ? { slug } : null);
      setSelectedSlug(locked ? null : slug);
      // Popstate never has a click to derive anchorRect from — landing
      // directly on a project this way (e.g. back-back past an
      // intermediate '/' onto a different /work/[slug]) has exactly the
      // same "no click rect available" problem as a fresh direct entry.
      // Resetting to null here re-arms the direct-entry effect below
      // (keyed on selectedSlug && !anchorRect) instead of leaving it
      // skipped by a stale rect measured for whichever project was open
      // before. Harmless when popstate is just closing back to '/' or
      // re-landing on the project that was already open — the exiting
      // AnimatePresence elements keep the last rect they rendered with,
      // and the direct-entry effect re-measures a fresh, safe one either
      // way.
      setAnchorRect(null);
      setFocusedIndex(null);
      setExtendedOpen(false);
      navigateMobile(slug && !locked ? 'project' : 'overview');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // navigateMobile is a real dependency, not an oversight: it's a new
    // function identity every time the transition's own busy/view state
    // changes, and its OWN guard logic (`if (busy || target === view)
    // return`) closes over whatever busy/view were at the time THIS
    // effect last ran. With an empty dep array this listener would
    // permanently hold the very-first-render closure — on the browser
    // back button (popstate, as opposed to the in-app link, which always
    // calls the current-render's navigateMobile directly) it would call a
    // navigateMobile that still thinks view is its initial value, so its
    // target === view guard would silently no-op forever, leaving
    // mobileView stuck and the page blank. Re-subscribing here on every
    // navigateMobile change is cheap (one listener, swapped synchronously).
  }, [navigateMobile, projects]);

  useEffect(() => {
    if (!privateWorkUnlocked) return;
    const recheckAccess = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', recheckAccess);
    return () => window.removeEventListener('pageshow', recheckAccess);
  }, [privateWorkUnlocked]);

  // A project can be selected with no click to derive anchorRect from —
  // landing directly on /work/[slug] (initialSlug), or popstate landing
  // straight on a project (see the popstate handler above, which resets
  // anchorRect to null for exactly this reason). Desktop's description/
  // gallery/bigImage all require a real, on-screen, non-zero anchorRect.
  // Simply measuring the matching grid tile immediately, as this used to,
  // isn't safe: on a fresh unscrolled page load a lower-row project's tile
  // can sit far outside the viewport (confirmed live at `top: 1374px` in a
  // 936px-tall viewport), and an unloaded <img>/<video> with no width/
  // height attributes reports a zero-size rect until it has real intrinsic
  // dimensions. Every anchor-relative position downstream would silently
  // inherit whichever of those two problems applied.
  //
  // Runs only while selectedSlug is set and anchorRect is still null — a
  // genuine click (openProject) always sets anchorRect synchronously in
  // the same event handler, so this condition is never true for a
  // click-driven open; it's specifically the "no click available" signal,
  // and this whole effect is a no-op for that path — openProject's
  // click-captured rect is never touched or re-measured here.
  //
  // useLayoutEffect so the scrollIntoView below runs before the browser's
  // first paint of this frame (no visible pre-jump flash), even though the
  // eventual setAnchorRect is necessarily async (ResizeObserver callbacks
  // are never synchronous) — mobile doesn't read anchorRect at all, so
  // this is inert there either way (see the zero-size guard below).
  useLayoutEffect(() => {
    if (!selectedSlug || anchorRect) return;

    const el = document.querySelector(
      `[data-project-slug="${selectedSlug}"] img, [data-project-slug="${selectedSlug}"] video`
    );
    // Invalid slug (no matching project) or a tile that isn't in the DOM
    // at all — fail safe rather than retry forever. Every anchor-dependent
    // panel already guards on `anchorRect &&`, so this just means those
    // panels stay unrendered, not a crash or an infinite measurement loop.
    if (!el) return;

    let cancelled = false;
    let ro: ResizeObserver | null = null;
    let failsafeTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      ro?.disconnect();
      ro = null;
      if (failsafeTimer !== null) {
        clearTimeout(failsafeTimer);
        failsafeTimer = null;
      }
    };

    const isSafeRect = (rect: DOMRect) =>
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < window.innerHeight &&
      rect.left < window.innerWidth;

    // Route-driven entry never had a click to position from, so — unlike
    // openProject, which trusts the tile exactly where the user's cursor
    // already was — this deliberately moves the viewport first: an
    // instant (not smooth/animated) scroll, so the very next measurement
    // reflects the final position synchronously with nothing to race.
    el.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'nearest' });

    // Waits for the element's own rendered size rather than trusting a
    // measurement taken right after the scroll above — an unloaded image
    // has no intrinsic size yet regardless of where it's scrolled to.
    // ResizeObserver fires once on observe() even for an element whose
    // size never subsequently changes, so an already-cached/loaded image
    // (the common case — this exact URL is very likely already in the
    // browser cache from being used as a grid thumbnail) resolves on the
    // very first callback.
    ro = new ResizeObserver(() => {
      if (cancelled) return;
      const rect = el.getBoundingClientRect();
      if (!isSafeRect(rect)) return;
      cancelled = true;
      cleanup();
      setAnchorRect(rect);
    });
    ro.observe(el);

    // Belt-and-suspenders for "missing media must fail safely": a
    // genuinely broken/missing cover would otherwise leave this waiting
    // forever with no visible consequence but a permanently-unresolved
    // observer. Gives up quietly, leaving anchorRect null.
    failsafeTimer = setTimeout(() => {
      if (cancelled) return;
      cancelled = true;
      cleanup();
    }, 1500);

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [selectedSlug, anchorRect]);

  // Keeps anchorRect correct while a project stays open across a viewport
  // resize (e.g. dragging the Safari window edge) — the tile's own
  // on-screen rect moves/resizes as the responsive grid frame
  // (`min(68vw,1280px)`) reflows, and everything anchored off anchorRect
  // (description, supporting-media strip, focused/big image below) would
  // otherwise stay stuck using whatever rect was true at click time. This
  // re-measures the SAME already-selected tile (never a different one —
  // keyed only on selectedSlug, nothing about a click) and, by pushing a
  // fresh anchorRect through a real re-render, also refreshes every other
  // position/size in this component that reads window.innerWidth/
  // innerHeight, since those are plain consts recomputed on every render
  // rather than cached.
  useEffect(() => {
    if (!selectedSlug) return;

    let rafId: number | null = null;
    const measure = () => {
      rafId = null;
      const el = document.querySelector(
        `[data-project-slug="${selectedSlug}"] img, [data-project-slug="${selectedSlug}"] video`
      );
      if (!el) return;
      const rect = el.getBoundingClientRect();
      // Below the mobile breakpoint the grid (and its tiles) render
      // display:none, so the tile measures as a zero-size rect — skip
      // rather than clobber anchorRect with it. Everything that reads
      // anchorRect stays `hidden lg:*`/`hidden xl:*` at that width
      // regardless, so nothing visible depends on the stale value until
      // the width crosses back over lg and a real rect comes through.
      if (rect.width === 0 && rect.height === 0) return;
      setAnchorRect(rect);
    };
    // Coalesces however many resize/ResizeObserver notifications land in a
    // single frame (dragging a window edge fires many) into one
    // measurement right before that frame paints — the "debounce with
    // requestAnimationFrame" / "measure before the corrected layout
    // paints" asks — and drops any measurement still in flight the instant
    // this effect's cleanup runs (selectedSlug changes or the project
    // closes), so a stale frame can never apply geometry for a project
    // that's no longer the one open.
    const schedule = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(measure);
    };

    schedule();
    window.addEventListener('resize', schedule);
    // Observes both the viewport (documentElement) and the actual grid
    // frame whose own width is what determines the tile's position
    // (`min(68vw, 1280px)`) — covers layout shifts that don't cleanly fire
    // a window 'resize' event.
    const ro = new ResizeObserver(schedule);
    ro.observe(document.documentElement);
    if (gridSectionRef.current) ro.observe(gridSectionRef.current);

    return () => {
      window.removeEventListener('resize', schedule);
      ro.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [selectedSlug]);

  // On mobile the grid goes display:none while the project page is showing
  // (desktop's lg:grid override means it never does), which collapses the
  // document's scrollable height — if the page was scrolled down, the
  // browser clamps window.scrollY back to 0 right then. Nothing then puts
  // it back on its own, so restore it explicitly once the overview is the
  // genuinely-rendered mobile view again (mobileView, not selectedSlug —
  // selectedSlug can flip to null well before the mobile swap actually
  // happens, while the grid is still hidden mid-exit-fade, which would
  // restore scroll onto a still-collapsed document and just get reclamped).
  useLayoutEffect(() => {
    if (mobileView === 'overview') {
      window.scrollTo(0, scrollYRef.current);
    }
  }, [mobileView]);

  // Focus management for the open-project view. The underlying grid tile
  // (a real <a>) naturally keeps browser focus after the click that opens
  // it — harmless while the mouse was the input modality (no visible ring),
  // but the moment ArrowLeft/ArrowRight is pressed to navigate media,
  // :focus-visible activates on that still-focused tile and draws a blue
  // rectangle around the whole (large, mostly-whitespace) grid cell behind
  // the open project. desktopFocusRef / mobileFocusRef point at the two
  // (breakpoint-exclusive) project-view containers focus moves to instead;
  // focusMovedRef ensures that move happens once per open, not on every
  // anchorRect/focusedIndex update. On close, focus is handed to `main`
  // (mainFocusRef, tabIndex={-1}, outline suppressed) rather than back to
  // the originating tile — restoring focus to a real, tabbable `<a>`
  // re-triggers :focus-visible on it the instant Escape (a keydown) is
  // what closed the project, reproducing the exact bug this all exists to
  // avoid, just one step later.
  const desktopFocusRef = useRef<HTMLDivElement | null>(null);
  const mobileFocusRef = useRef<HTMLDivElement | null>(null);
  const mainFocusRef = useRef<HTMLElement | null>(null);
  const focusMovedRef = useRef(false);

  useEffect(() => {
    if (!selectedSlug) {
      focusMovedRef.current = false;
      return;
    }
    if (focusMovedRef.current || !anchorRect) return;
    // Try the mobile stage first, then the desktop description panel — only
    // one is ever actually rendered/visible at a given breakpoint (the
    // other is `display:none` via its `lg:`/no-`lg:` classes), and .focus()
    // on a non-rendered element is a silent no-op, so this is a safe,
    // breakpoint-agnostic way to land on whichever one is real right now.
    // On mobile the stage itself only mounts once useMobilePageTransition's
    // own animated swap finishes (mobileView flips to 'project') — this can
    // run before that and fail silently, which is why it's a dependency
    // here too: it just re-fires, and focusMovedRef is only set once a
    // focus() call has actually landed on one of the two containers.
    mobileFocusRef.current?.focus({ preventScroll: true });
    if (document.activeElement !== mobileFocusRef.current) {
      desktopFocusRef.current?.focus({ preventScroll: true });
    }
    if (document.activeElement === mobileFocusRef.current || document.activeElement === desktopFocusRef.current) {
      focusMovedRef.current = true;
    }
  }, [selectedSlug, anchorRect, mobileView]);

  const openProject = useCallback(
    (slug: string, el: Element) => {
      // window.location.pathname (unlike selectedSlug) updates synchronously
      // the instant pushState runs, so this guard actually catches rapid
      // repeat taps on the same tile — React's own state hasn't necessarily
      // re-rendered (and thus hasn't made !selectedProject false) between
      // them yet, so without this each one would independently call
      // openProject and push a redundant duplicate history entry, even
      // though the mobile transition itself already correctly ignores the
      // repeats via its own busy guard.
      if (window.location.pathname === `/work/${slug}`) return;
      scrollYRef.current = window.scrollY;
      setAnchorRect(el.getBoundingClientRect());
      window.history.pushState(null, '', `/work/${slug}`);
      setSelectedSlug(slug);
      setFocusedIndex(null);
      setInfoOpen(false);
      setMenuOpen(false);
      setExtendedOpen(false);
      navigateMobile('project');
    },
    [navigateMobile]
  );

  const closeProject = useCallback(() => {
    if (window.location.pathname === '/') return;
    window.history.pushState(null, '', '/');
    setSelectedSlug(null);
    setFocusedIndex(null);
    setExtendedOpen(false);
    navigateMobile('overview');
    // Hand focus to the neutral `main` container rather than back to
    // whichever tile opened this project — main has no visible outline
    // (see its className below), so this can never itself produce a blue
    // ring, unlike focusing a real tabbable <a>. Safe even for direct
    // entry (initialSlug, or a popstate landing straight on a project),
    // which never had an originating tile to begin with.
    mainFocusRef.current?.focus({ preventScroll: true });
  }, [navigateMobile]);

  const goHome = useCallback(() => {
    if (selectedSlug && window.location.pathname !== '/') {
      window.history.pushState(null, '', '/');
      setSelectedSlug(null);
      setFocusedIndex(null);
      navigateMobile('overview');
    }
    setInfoOpen(false);
  }, [selectedSlug, navigateMobile]);

  const focusMedia = useCallback((index: number) => {
    setFocusedIndex(index);
    setExtendedOpen(false);
  }, []);

  const toggleInfo = useCallback(() => {
    setInfoOpen((open) => !open);
    setMenuOpen(false);
    if (selectedSlug) {
      window.history.pushState(null, '', '/');
      setSelectedSlug(null);
      setFocusedIndex(null);
      // The Information panel is its own full-viewport, opaque overlay with
      // its own existing crossfade (unchanged) — it already visually masks
      // the overview underneath exactly like the mobile project panel used
      // to, so the sequential fade-through-white this hook exists for isn't
      // needed here. hardSet just keeps mobileView correct for whenever
      // Information closes again, with no visible transition of its own.
      hardSetMobile('overview');
    }
  }, [selectedSlug, hardSetMobile]);

  // Escape steps back one level at a time — focused hero first (just
  // un-focus, landing back on the still-open cover/description/gallery),
  // only closing the project entirely on a second press once nothing is
  // focused. The "← Overview" link is unaffected by this and keeps
  // returning directly to overview in one step regardless of focus state.
  useEffect(() => {
    if (!selectedSlug && !infoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedSlug) {
        if (focusedIndex !== null) setFocusedIndex(null);
        else closeProject();
      } else {
        setInfoOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedSlug, infoOpen, focusedIndex, closeProject]);

  // Shares one reference-counted lock with LoadingScreen (see
  // lib/scroll-lock) instead of independently capturing/restoring
  // document.body.style.overflow — two independent effects doing that let
  // whichever finished last stomp the other's still-active lock (the
  // loader exiting after a direct-entry project had already locked scroll
  // would restore the pre-lock '' value and silently unlock the overview).
  useScrollLock(Boolean(selectedSlug) || infoOpen);

  const selectedProject = projects.find((p) => p.slug === selectedSlug) ?? null;

  const expandDown = anchorRect ? anchorRect.top < window.innerHeight / 2 : true;
  const expandRight = anchorRect ? anchorRect.left < window.innerWidth / 2 : true;
  const mobileHeroIndex = focusedIndex ?? 0;

  // The x-coordinate where the FOCUSED HERO (only — not the compact
  // supporting-image strip, see the strip's own comment for why it stays
  // cover-relative) is allowed to begin when the project expands to the
  // right of its cover. Guarantees DESCRIPTION_MEDIA_GAP of clearance past
  // the description's own FULL-width column (anchored at anchorRect.left,
  // DESCRIPTION_COLUMN_WIDTH wide) — not just past the cover. A grid
  // thumbnail can render far narrower than that column (a portrait photo
  // clamped by height can end up well under 150px wide), so anchoring the
  // hero off the cover alone would start it INSIDE the description's own
  // box for most portrait covers — exactly the "hero covers the text" bug
  // this exists to prevent. The hero shares this vertical band with the
  // description (both sit below/above the cover), which is exactly why it
  // — unlike the strip, which sits in the cover's own row — needs this
  // guard at all. The mirrored (!expandRight) case needs no such guard:
  // there the hero column sits entirely left of anchorRect.left, and the
  // description column only ever grows rightward from anchorRect.left, so
  // the two can never share an x-range regardless of anchorRect's width.
  const heroColumnLeft = anchorRect
    ? Math.max(
        anchorRect.right + COVER_MEDIA_GAP,
        anchorRect.left + DESCRIPTION_COLUMN_WIDTH + DESCRIPTION_MEDIA_GAP
      )
    : 0;

  const bigImageMaxHeight = anchorRect
    ? Math.min(
        480,
        Math.max(
          MIN_HERO_DIMENSION,
          expandDown
            ? window.innerHeight - anchorRect.bottom - 16 - 24
            : anchorRect.top - headerHeight - 16 - 24
        )
      )
    : 480;

  // Companion to bigImageMaxHeight, applied directly to the img/video
  // itself (not just its wrapper) — see the element's own comment for why
  // that distinction matters. Anchored off heroColumnLeft rather than the
  // cover directly, so a narrow cover can never let the hero's available
  // width reach back into the description column; when space is tight the
  // hero's box genuinely shrinks (Math.max floor at MIN_HERO_DIMENSION)
  // instead of overflowing into text.
  const bigImageMaxWidth = anchorRect
    ? Math.max(
        MIN_HERO_DIMENSION,
        expandRight ? window.innerWidth - heroColumnLeft - 40 : anchorRect.left - 40
      )
    : 480;

  // Same anchor-relative math as bigImageMaxHeight, for the description box
  // that sits directly below/above the cover — see the box's own layout
  // comment further down for why it must stay anchor-relative and never be
  // computed from the gallery. Caps the box so it can never run past the
  // viewport edge; EXTENDED_PANEL_MAX_HEIGHT (a smaller flat constant) is
  // what actually governs day-to-day scrolling inside it.
  const descriptionMaxHeight = anchorRect
    ? Math.min(
        520,
        Math.max(
          160,
          expandDown
            ? window.innerHeight - anchorRect.bottom - 24 - 24
            : anchorRect.top - headerHeight - 24 - 24
        )
      )
    : 520;

  const supportingImages = selectedProject?.gallery ?? [];
  const allMedia = selectedProject ? [selectedProject.cover, ...selectedProject.gallery] : [];

  // Desktop gallery: when the cover is anchored on the right (!expandRight),
  // the strip is laid out flex-row-reverse (see below) so the first
  // supporting item sits flush against the cover instead of at the far end
  // of an overflowing row; pinned to that trailing edge as images load in.
  const desktopGalleryRef = usePinScrollEnd(!expandRight, selectedSlug, 'first');
  // Mobile carousel: always opens scrolled to the first (leftmost) item, in
  // the media's normal numeric order — deliberately overriding an earlier
  // version of this feature that opened scrolled to the tail end instead.
  const mobileCarouselRef = useResetScrollLeft(selectedSlug);

  const currentHeroSrc = allMedia[mobileHeroIndex];
  // For video, gate on the poster (a plain image) being ready, not the
  // video itself — video decode readiness is a different, heavier problem
  // this isn't trying to solve. No poster to check (a video without a
  // generated one) resolves ready immediately rather than blocking forever.
  const heroReadyCheckSrc =
    currentHeroSrc && isVideo(currentHeroSrc)
      ? (selectedProject?.posters[currentHeroSrc] ?? null)
      : (currentHeroSrc ?? null);
  const heroReady = useImageReady(heroReadyCheckSrc);
  // Gating mediaVisible on heroReady unconditionally would also gate
  // ordinary hero-to-hero browsing (info never opened at all): rapidly
  // tapping through carousel items on a slow connection could leave
  // heroReady false for a stretch with extendedOpen already false the
  // whole time, which would incorrectly reveal the text layer even though
  // the user never asked for it. So heroReady is only actually consulted
  // while "awaiting a reveal" — a state that turns on exactly when
  // extendedOpen transitions true->false (leaving the info panel) and
  // clears again once heroReady catches up — so ordinary browsing (where
  // extendedOpen was already false) is never gated by it at all.
  const prevExtendedOpenRef = useRef(extendedOpen);
  const [awaitingReveal, setAwaitingReveal] = useState(false);
  useLayoutEffect(() => {
    const justClosedInfo = prevExtendedOpenRef.current && !extendedOpen;
    prevExtendedOpenRef.current = extendedOpen;
    if (justClosedInfo) {
      queueMicrotask(() => setAwaitingReveal(true));
    }
  }, [extendedOpen]);
  useLayoutEffect(() => {
    if (heroReady) {
      queueMicrotask(() => setAwaitingReveal(false));
    }
  }, [heroReady]);
  // The single source of truth for the mobile media<->text crossfade: which
  // of the two layers should currently be the visible one.
  const mediaVisible = !extendedOpen && (!awaitingReveal || heroReady);

  // Mirrors mobilePageTransition's own "wait for the real transition to
  // finish, then finalize" approach for the media<->text crossfade: while
  // mid-crossfade both layers stay fully interactive/visible-to-hit-testing
  // (opacity + pointer-events only); only once the transition has genuinely
  // settled does the now-inactive layer additionally get `invisible`
  // (visibility:hidden), keeping it out of the accessibility tree and
  // compositing without ever unmounting it or flipping display:none mid-fade.
  const [crossfadeSettled, setCrossfadeSettled] = useState(true);
  const mediaLayerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Deferred a tick rather than calling setState directly in the effect
    // body (react-hooks/set-state-in-effect).
    queueMicrotask(() => setCrossfadeSettled(false));
    const el = mediaLayerRef.current;
    if (!el) return;
    const onEnd = (e: TransitionEvent) => {
      if (e.target !== el || e.propertyName !== 'opacity') return;
      setCrossfadeSettled(true);
    };
    el.addEventListener('transitionend', onEnd);
    // Fallback for when transitionend can't fire (prefers-reduced-motion
    // collapses the transition to zero duration).
    const fallback = setTimeout(() => setCrossfadeSettled(true), MOBILE_TRANSITION_MS + 150);
    return () => {
      el.removeEventListener('transitionend', onEnd);
      clearTimeout(fallback);
    };
  }, [mediaVisible]);

  // Guards the preload step against rapid repeated navigation: each call
  // gets a fresh token, and if a NEWER navigation (swipe or keyboard) is
  // dispatched — or the open project changes — before an in-flight one's
  // decode()/fallback-timer resolves, the older one's result is simply
  // dropped rather than landing on a stale index after a fresher one
  // already superseded it.
  const mediaNavTokenRef = useRef(0);
  useEffect(() => {
    mediaNavTokenRef.current++;
  }, [selectedSlug]);

  // The one shared media-navigation function behind both mobile swipe and
  // desktop/keyboard arrow-key input (see handleSwipe and the ArrowLeft/
  // ArrowRight effect below) — advances to `nextIndex` in allMedia, never
  // wrapping (out-of-range is a silent no-op, so navigating past either
  // end just does nothing, matching mobile swipe's own behavior). Holds
  // the CURRENT media on screen while decoding the destination image (or,
  // for a video, committing immediately — decode() isn't the bottleneck
  // there, and the poster already covers the same "no blank frame" need
  // a tap already relies on) so MobileHeroStage's own crossfade never has
  // to fade in a not-yet-painted frame; the same preload-before-commit
  // behavior now also benefits desktop's focused-hero crossfade and
  // keyboard navigation for free, since all three funnel through here.
  // `commit` can end up called twice (both decode() settling and the
  // fallback timer firing) — harmless, since a second identical
  // setFocusedIndex is a no-op; the token check is what actually protects
  // correctness, not call-once-ness. Deliberately a plain function (not
  // useCallback) — `selectedProject` is a `.find()` result, and the React
  // Compiler can't prove that reference stays stable, so wrapping this in
  // manual memoization keyed on it just gets the memoization discarded;
  // useSwipeNavigation's own onSwipeRef mirror already decouples its
  // listeners from this identity changing every render, so there's
  // nothing to gain from memoizing it anyway.
  function navigateMedia(nextIndex: number) {
    if (!selectedProject || nextIndex < 0 || nextIndex >= allMedia.length) return;
    const token = ++mediaNavTokenRef.current;
    const nextSrc = allMedia[nextIndex];

    const commit = () => {
      // A later navigation (or a project change) already superseded this
      // one, so applying this stale result now would flash the wrong
      // media back into view.
      if (mediaNavTokenRef.current !== token) return;
      setFocusedIndex(nextIndex);
      setExtendedOpen(false);
    };

    if (isVideo(nextSrc)) {
      commit();
      return;
    }
    const img = new Image();
    img.src = nextSrc;
    img.decode().then(commit, commit);
    // Races the real decode so a slow/broken image can never leave the
    // navigation feeling stuck.
    setTimeout(commit, 400);
  }

  function handleSwipe(direction: 'left' | 'right') {
    navigateMedia(direction === 'left' ? mobileHeroIndex + 1 : mobileHeroIndex - 1);
  }

  // Only attached while the mobile project stage actually exists in the
  // DOM (it never unmounts for the life of an open project, only the
  // grid does that) — see useSwipeNavigation's own comment for why this
  // listens on mediaLayerRef specifically rather than anything page-level.
  // No separate `mediaVisible` gate is needed here: that div already
  // carries pointer-events-none while the extended-info panel is showing
  // (mediaVisible false), which keeps native touch hit-testing off it too.
  useSwipeNavigation(mediaLayerRef, handleSwipe, mobileView === 'project' && Boolean(selectedProject));

  // navigateMedia is a plain (non-memoized) function that changes
  // identity every render (see its own comment for why it can't be a
  // useCallback), so the keyboard effect below reads it through this ref
  // instead of depending on it directly, which would otherwise tear the
  // window listener down and re-attach it on every unrelated re-render.
  const navigateMediaRef = useLatestRef(navigateMedia);

  // Keyboard equivalent of the swipe gesture above, reusing the exact same
  // navigateMedia function — ArrowRight/ArrowLeft step through
  // [cover, ...gallery] without wrapping, on both mobile and desktop
  // (desktop's focused hero is driven by this same focusedIndex state).
  // Ignores modified chords (Alt/Meta/Ctrl+Arrow — browser/OS history and
  // window-management shortcuts on various platforms) rather than
  // hijacking them. preventDefault is called only once navigateMedia is
  // actually about to do something — at either end of allMedia this
  // returns first, leaving ordinary browser behavior for the key alone.
  // A separate effect/listener from the Escape handler below: the two
  // have different active-conditions (this one only cares whether a
  // project is open, not the Information panel) and mixing them would
  // just tangle two unrelated concerns into one branch.
  useEffect(() => {
    if (!selectedProject) return;
    const onArrowKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const nextIndex = mobileHeroIndex + (e.key === 'ArrowRight' ? 1 : -1);
      if (nextIndex < 0 || nextIndex >= allMedia.length) return;
      e.preventDefault();
      navigateMediaRef.current(nextIndex);
    };
    window.addEventListener('keydown', onArrowKey);
    return () => window.removeEventListener('keydown', onArrowKey);
    // allMedia.length (not allMedia itself) — allMedia is a fresh array
    // literal every render, which would otherwise tear down and
    // re-attach this listener on every unrelated re-render for no reason;
    // only its length is actually read here. navigateMediaRef is included
    // for exhaustive-deps correctness even though, as a ref, it's always
    // the same stable object and never actually causes a re-run.
  }, [selectedProject, mobileHeroIndex, allMedia.length, navigateMediaRef]);

  // Keeps the active thumbnail scrolled into view as mobileHeroIndex
  // changes for any reason (swipe, tap, or the reset-to-cover on
  // open/close) — a swipe in particular can easily land on a thumbnail
  // that's currently scrolled out of the strip.
  useEffect(() => {
    if (mobileView !== 'project') return;
    const container = mobileCarouselRef.current;
    const activeEl = container?.children[mobileHeroIndex];
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({
        behavior: shouldReduceMotion ? 'auto' : 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [mobileHeroIndex, mobileView, shouldReduceMotion, mobileCarouselRef]);

  // Scrolls the mobile extended-info text panel back to its top every time
  // it opens, so a previous scroll position (from this project or a
  // different one) never carries over into a freshly-opened panel.
  const mobileInfoScrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (extendedOpen && mobileInfoScrollRef.current) {
      mobileInfoScrollRef.current.scrollTop = 0;
    }
  }, [extendedOpen]);

  async function togglePrivateWork() {
    setMenuOpen(false);
    if (!privateWorkUnlocked) {
      setUnlockPrompt({ slug: null });
      return;
    }
    setLockBusy(true);
    setLockError('');
    try {
      const response = await fetch('/api/portfolio-access', { method: 'DELETE' });
      if (response.ok) {
        if (selectedProject?.restricted) window.location.replace('/');
        else window.location.reload();
        return;
      }
    } catch {
      // A retry is available from the same control.
    }
    setLockError('Unable to lock private work. Try again.');
    setLockBusy(false);
  }

  const privateWorkControl = hasPrivateWork && (
    <button
      type="button"
      onClick={togglePrivateWork}
      disabled={lockBusy}
      className="inline-flex items-center gap-1 opacity-50 transition-opacity hover:opacity-100"
    >
      <LockIcon />
      {privateWorkUnlocked ? 'Lock work' : 'Unlock work'}
    </button>
  );

  return (
    <main
      ref={mainFocusRef}
      tabIndex={-1}
      className="min-h-screen overflow-x-hidden bg-background text-black outline-none"
      onClick={() => {
        if (selectedProject) closeProject();
        if (infoOpen) setInfoOpen(false);
      }}
    >
      <div ref={headerRef} className="sticky top-0 z-30 bg-transparent">
        <header
          onClick={(e) => e.stopPropagation()}
          className="flex flex-wrap items-baseline justify-between px-6 sm:px-8 py-6 text-sm"
        >
          <button
            type="button"
            onClick={goHome}
            className="-m-2 p-2 font-medium opacity-100 transition-opacity hover:opacity-60 active:opacity-60"
          >
            Ezra Maätoke
          </button>

          <div className="hidden xl:flex xl:items-baseline xl:gap-6">
            {!selectedProject && !infoOpen ? (
              <nav aria-label="Filter by discipline" className="flex items-baseline gap-6">
                {DESKTOP_DISCIPLINE_FILTERS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active === cat}
                    onClick={() => setActive(cat)}
                    className={`-m-2 p-2 transition-opacity ${
                      active === cat ? 'opacity-100 underline' : 'opacity-50 hover:opacity-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </nav>
            ) : (
              <button
                onClick={selectedProject ? closeProject : () => setInfoOpen(false)}
                className="opacity-50 hover:opacity-100 transition-opacity"
              >
                ← Overview
              </button>
            )}
            {privateWorkControl}
            <button
              onClick={toggleInfo}
              className={`transition-opacity ${infoOpen ? 'opacity-100 underline' : 'opacity-50 hover:opacity-100'}`}
            >
              Information
            </button>
          </div>

          <div className="flex items-baseline gap-4 xl:hidden">
            {privateWorkControl}
            {selectedProject || infoOpen ? (
              <button
                type="button"
                onClick={selectedProject ? closeProject : () => setInfoOpen(false)}
                className="-m-2 p-2 opacity-50 active:opacity-100"
              >
                ← Overview
              </button>
            ) : (
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-controls="mobile-menu-panel"
                onClick={() => setMenuOpen((open) => !open)}
                className={`-m-2 p-2 ${menuOpen ? 'opacity-100 underline' : 'opacity-50 active:opacity-100'}`}
              >
                Menu
              </button>
            )}
          </div>
        </header>
        {lockError && <p role="alert" className="px-6 pb-2 text-xs">{lockError}</p>}

        <AnimatePresence>
          {menuOpen && !selectedProject && !infoOpen && (
            <motion.div
              key="mobile-menu"
              id="mobile-menu-panel"
              variants={fadeIn}
              initial="hidden"
              animate="show"
              exit="hidden"
              onClick={(e) => e.stopPropagation()}
              className="xl:hidden px-6 pb-6 text-xs"
            >
              <nav className="flex flex-wrap gap-x-4 gap-y-2">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setActive(cat);
                      setMenuOpen(false);
                    }}
                    className={`-m-2 p-2 ${active === cat ? 'opacity-100 underline' : 'opacity-50 active:opacity-100'}`}
                  >
                    {cat}
                  </button>
                ))}
              </nav>
              <button
                type="button"
                onClick={toggleInfo}
                className="-mx-2 -mb-2 mt-2 block px-2 py-2 opacity-50 active:opacity-100"
              >
                Information
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile overview: display driven by mobileView (never selectedSlug
          directly — see useMobilePageTransition), opacity by mobileOpaque.
          lg:grid + lg:opacity-100 unconditionally force desktop to its own
          always-visible behavior regardless of either. */}
      <section
        ref={setGridSectionRef}
        style={
          {
            '--rows': rows,
          } as CSSProperties
        }
        className={`${mobileView === 'project' ? 'hidden' : 'grid'} ${
          mobileOpaque ? 'opacity-100' : 'opacity-0'
        } lg:grid lg:opacity-100 transition-opacity duration-[220ms] ease-out motion-reduce:transition-none ${
          mobileBusy ? 'pointer-events-none lg:pointer-events-auto' : ''
        } grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-8 sm:gap-x-16 gap-y-12 sm:gap-y-24 lg:gap-y-0 px-6 sm:px-12 py-10 sm:py-16 lg:mx-auto lg:w-[min(68vw,1280px)] lg:max-w-[calc(100vw-48px)] lg:[grid-template-rows:repeat(var(--rows),300px)]`}
      >
        {projects.map((project, i) => {
          const matches = active === 'All' || project.categories.includes(active);
          const isSelected = project.slug === selectedSlug;
          const visible = matches && (!selectedProject || isSelected);

          return (
            <a
              key={project.id}
              href={`/work/${project.slug}`}
              data-project-slug={project.slug}
              // Untabbable while its own project is open — it's still
              // visible (it IS the pixel-identical "cover") and clickable,
              // but Tab shouldn't be able to land back on it while the
              // open-project view is what's keyboard-focused; see the
              // focus-management effect above for where focus actually goes
              // on open instead.
              tabIndex={isSelected ? -1 : undefined}
              aria-label={project.locked ? 'Unlock private project ' + String(i + 1).padStart(2, '0') : undefined}
              onClick={(e) => {
                e.stopPropagation();
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                if (project.locked) {
                  setUnlockPrompt({ slug: project.slug });
                  return;
                }
                if (!selectedProject) {
                  const media = e.currentTarget.querySelector('img, video');
                  if (media) openProject(project.slug, media);
                } else if (isSelected) {
                  focusMedia(0);
                }
              }}
              className={`group block ${visible ? '' : 'pointer-events-none'}`}
            >
              <motion.div
                animate={{ opacity: visible ? 1 : 0 }}
                transition={{ duration: 0.3 }}
                className="relative lg:h-full lg:w-full"
              >
                <span className="block text-[10px] text-neutral-500 mb-2 lg:absolute lg:left-0 lg:top-0 lg:mb-0">
                  {String(i + 1).padStart(2, '0')}.
                </span>
                <div className="flex justify-center lg:absolute lg:left-1/2 lg:top-[42px] lg:-translate-x-1/2">
                  {project.locked ? (
                    <div className="relative grid min-h-20 min-w-20 place-items-center overflow-hidden rounded-[2px] bg-neutral-100">
                      {project.cover && (
                        <motion.img
                          src={project.cover}
                          alt=""
                          className="h-auto w-auto max-w-[clamp(80px,24vw,115px)] max-h-[clamp(80px,24vw,115px)] scale-110 blur-sm lg:max-w-[clamp(110px,10vw,180px)] lg:max-h-[clamp(110px,10vw,180px)]"
                        />
                      )}
                      <span className="absolute grid size-6 place-items-center rounded-full bg-white/85">
                        <LockIcon />
                      </span>
                    </div>
                  ) : isVideo(project.cover) ? (
                    <motion.video
                      src={project.cover}
                      poster={project.posters[project.cover]}
                      muted
                      loop
                      playsInline
                      preload="metadata"
                      className="h-auto w-auto max-w-[clamp(80px,24vw,115px)] max-h-[clamp(80px,24vw,115px)] rounded-[2px] transition-transform duration-300 group-hover:scale-[0.98] lg:max-w-[clamp(110px,10vw,180px)] lg:max-h-[clamp(110px,10vw,180px)]"
                    />
                  ) : (
                    <motion.img
                      src={project.cover}
                      alt={project.title}
                      className="h-auto w-auto max-w-[clamp(80px,24vw,115px)] max-h-[clamp(80px,24vw,115px)] rounded-[2px] transition-transform duration-300 group-hover:scale-[0.98] lg:max-w-[clamp(110px,10vw,180px)] lg:max-h-[clamp(110px,10vw,180px)]"
                    />
                  )}
                </div>
              </motion.div>
            </a>
          );
        })}
      </section>

      {unlockPrompt && (
        <PortfolioUnlock slug={unlockPrompt.slug} onClose={() => setUnlockPrompt(null)} />
      )}

      {/* Mobile project page: mounted only while mobileView === 'project'
          (never both this and the overview at once), plain CSS opacity —
          not Motion/AnimatePresence — driven by mobileOpaque, so the
          transition state machine above can listen for its own real
          transitionend rather than guessing at a duration. */}
      {mobileView === 'project' && selectedProject && (
        <div
          ref={(el) => {
            setMobileStage(el);
            mobileFocusRef.current = el;
          }}
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            setFocusedIndex(null);
          }}
          style={{ paddingTop: headerHeight }}
          className={`lg:hidden fixed inset-0 z-20 flex flex-col bg-background outline-none transition-opacity duration-[220ms] ease-out motion-reduce:transition-none ${
            mobileOpaque ? 'opacity-100' : 'opacity-0'
          } ${mobileBusy ? 'pointer-events-none' : ''}`}
        >
          {/* landscape:max-h + overflow-y-auto: on a short (landscape
              phone) viewport, a long title/description would otherwise
              just push the media stage below it down to near-nothing
              (flex-1 only gets whatever this shrink-0 sibling doesn't
              claim) — this caps how much of that scarce height the text
              can claim and lets IT scroll internally instead, so the
              media stage's own min-h floor below stays honored. Portrait
              is untouched (ample height there, this cap is never reached
              in practice) and un-prefixed classes are unchanged either
              way. */}
          <div
            className="shrink-0 pl-[max(env(safe-area-inset-left),1.5rem)] pr-[max(env(safe-area-inset-right),1.5rem)] pt-2 landscape:max-h-[26dvh] landscape:overflow-y-auto landscape:subtle-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            <h1 className="text-sm font-medium">{selectedProject.title}</h1>
            {(selectedProject.year || selectedProject.role) && (
              <p className="mt-1 text-[11px] text-neutral-400">
                {[selectedProject.year, selectedProject.role].filter(Boolean).join(' · ')}
              </p>
            )}
            {selectedProject.description && (
              <p className="mt-2 text-xs text-neutral-600 leading-relaxed">{selectedProject.description}</p>
            )}
            {hasExtendedInfo(selectedProject) && !extendedOpen && (
              <button
                type="button"
                onClick={() => setExtendedOpen(true)}
                aria-expanded={false}
                aria-label="Show more about this project"
                className="-m-2 mt-4 landscape:mt-2 block p-2 text-neutral-400 active:text-neutral-700"
              >
                ⌄
              </button>
            )}
          </div>

          {/* min-h-[35dvh]: a floor under the media stage's own flex-1
              share — dvh (not vh) so it tracks Safari's actual visible
              viewport as its toolbar shows/hides, with no JS involved.
              Applied unconditionally rather than landscape-gated: in
              portrait there's already far more than 35dvh of room so this
              never visibly changes anything there, but it also covers any
              other short-viewport case (a small phone, a split-screen
              window) beyond literally matching `orientation: landscape`.
              This is what actually fixes "hero disappears in landscape" —
              the sibling text block above and the carousel below are the
              ones that compact/scroll instead, never this. */}
          <div className="min-h-[35dvh] flex-1 pl-[max(env(safe-area-inset-left),1.5rem)] pr-[max(env(safe-area-inset-right),1.5rem)] pt-6 pb-2">
            <div className="relative h-full w-full" onClick={(e) => e.stopPropagation()}>
              {/* Both layers stay mounted the whole time and cross the
                  opposite way on opacity, in the same fixed frame (absolute
                  inset-0 within this shared relative parent) — never
                  sequential, never resized, never unmounted mid-fade. */}
              <div
                ref={mediaLayerRef}
                inert={!mediaVisible && crossfadeSettled ? true : undefined}
                aria-hidden={!mediaVisible}
                className={`absolute inset-0 transition-opacity duration-[220ms] ease-out motion-reduce:transition-none ${
                  mediaVisible ? 'opacity-100' : 'opacity-0'
                } ${!mediaVisible ? 'pointer-events-none' : ''} ${
                  !mediaVisible && crossfadeSettled ? 'invisible' : ''
                }`}
              >
                <MobileHeroStage
                  src={allMedia[mobileHeroIndex]}
                  alt={selectedProject.title}
                  poster={selectedProject.posters[allMedia[mobileHeroIndex]]}
                  active={mediaVisible}
                  controls={hasNativeControls(selectedProject, allMedia[mobileHeroIndex])}
                  reducedMotion={shouldReduceMotion ?? false}
                />
              </div>

              {hasExtendedInfo(selectedProject) && (
                <div
                  inert={mediaVisible && crossfadeSettled ? true : undefined}
                  aria-hidden={mediaVisible}
                  className={`absolute inset-0 flex flex-col bg-background transition-opacity duration-[220ms] ease-out motion-reduce:transition-none ${
                    !mediaVisible ? 'opacity-100' : 'opacity-0'
                  } ${mediaVisible ? 'pointer-events-none' : ''} ${
                    mediaVisible && crossfadeSettled ? 'invisible' : ''
                  }`}
                >
                  <div
                    ref={mobileInfoScrollRef}
                    className="min-h-0 flex-1 overflow-y-auto subtle-scrollbar pb-3 pr-1 text-xs text-neutral-600 leading-relaxed space-y-4"
                  >
                    {selectedProject.longDescription?.map((paragraph, i) => (
                      <p key={`${i}-${paragraph}`}>{paragraph}</p>
                    ))}
                    {selectedProject.credits && selectedProject.credits.length > 0 && (
                      <div>
                        <p className="mb-2 text-[10px] uppercase tracking-wider text-neutral-400">Credits</p>
                        <div className="space-y-1">
                          {selectedProject.credits.map((line, i) => (
                            <p key={`${i}-${line}`}>{line}</p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setExtendedOpen(false)}
                    aria-expanded={true}
                    aria-label="Show less about this project"
                    className="-m-2 mt-3 shrink-0 self-center p-2 text-neutral-400 active:text-neutral-700"
                  >
                    ⌃
                  </button>
                </div>
              )}
            </div>
          </div>

          <div
            className="shrink-0 pl-[max(env(safe-area-inset-left),1.5rem)] pr-[max(env(safe-area-inset-right),1.5rem)] pt-8 landscape:pt-3"
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 16px)' }}
          >
            <motion.div
              ref={mobileCarouselRef}
              variants={galleryContainer}
              initial="hidden"
              animate="show"
              onClick={(e) => e.stopPropagation()}
              className="flex gap-2 overflow-x-auto snap-x snap-mandatory no-scrollbar"
            >
              {allMedia.map((src, i) =>
                isVideo(src) ? (
                  <motion.video
                    key={src}
                    variants={mobileGalleryItem}
                    custom={{ isActive: i === mobileHeroIndex, reducedMotion: shouldReduceMotion ?? false }}
                    src={src}
                    poster={selectedProject.posters[src]}
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    onClick={() => focusMedia(i)}
                    className="h-20 landscape:h-14 w-auto shrink-0 snap-start rounded-[2px] cursor-pointer object-cover"
                  />
                ) : (
                  <motion.img
                    key={src}
                    variants={mobileGalleryItem}
                    custom={{ isActive: i === mobileHeroIndex, reducedMotion: shouldReduceMotion ?? false }}
                    src={src}
                    alt={`${selectedProject.title} ${i + 1}`}
                    onClick={() => focusMedia(i)}
                    className="h-20 landscape:h-14 w-auto shrink-0 snap-start rounded-[2px] cursor-pointer object-cover"
                  />
                )
              )}
            </motion.div>
          </div>
        </div>
      )}

      <AnimatePresence>
        {selectedProject && anchorRect && (
          <motion.div
            key="description"
            ref={desktopFocusRef}
            tabIndex={-1}
            variants={fadeIn}
            initial="hidden"
            animate="show"
            exit="hidden"
            onClick={(e) => e.stopPropagation()}
            // Anchored purely off anchorRect (the key image's own measured
            // rect) — directly below it when the cover is in the top half,
            // directly above when it's in the bottom half, left edge
            // matched to the cover's left edge. Deliberately NOT computed
            // from the gallery strip's width/edges or from remaining
            // horizontal space: this box sits in its own row below/above
            // the cover, not beside it, and must stay put (same anchorRect,
            // same maxWidth) regardless of extendedOpen so opening/closing
            // extended info never moves or resizes the cover or the
            // supporting-image gallery next to it.
            style={{
              position: 'fixed',
              left: Math.max(16, anchorRect.left),
              ...(expandDown
                ? { top: anchorRect.bottom + 24 }
                : { bottom: window.innerHeight - anchorRect.top + 24 }),
              maxWidth: DESCRIPTION_COLUMN_WIDTH,
              maxHeight: descriptionMaxHeight,
            }}
            // break-words: a defensive floor under the maxWidth column
            // itself — a long unbroken string (a URL, a credit name with
            // no spaces) would otherwise widen this box past
            // DESCRIPTION_COLUMN_WIDTH rather than wrapping, which is the
            // one thing heroColumnLeft's clearance math assumes never
            // happens.
            className="hidden lg:flex lg:flex-col z-20 break-words outline-none"
          >
            <div className="shrink-0">
              <h1 className="text-sm font-medium">{selectedProject.title}</h1>
              {(selectedProject.year || selectedProject.role) && (
                <p className="mt-1 text-[11px] text-neutral-400">
                  {[selectedProject.year, selectedProject.role].filter(Boolean).join(' · ')}
                </p>
              )}
              {selectedProject.description && (
                <p className="mt-2 text-xs text-neutral-600 leading-relaxed">
                  {selectedProject.description}
                </p>
              )}
            </div>

            {hasExtendedInfo(selectedProject) && (
              <>
                <div
                  inert={!extendedOpen ? true : undefined}
                  aria-hidden={!extendedOpen}
                  style={{ maxHeight: extendedOpen ? EXTENDED_PANEL_MAX_HEIGHT : 0 }}
                  className={`shrink-0 overflow-y-auto subtle-scrollbar overflow-x-hidden transition-[max-height,opacity] duration-300 ease-out motion-reduce:transition-none ${
                    extendedOpen ? 'mt-3 opacity-100' : 'mt-0 opacity-0'
                  }`}
                >
                  <div className="space-y-4 pb-3 pr-1 text-xs text-neutral-600 leading-relaxed">
                    {selectedProject.longDescription?.map((paragraph, i) => (
                      <p key={`${i}-${paragraph}`}>{paragraph}</p>
                    ))}
                    {selectedProject.credits && selectedProject.credits.length > 0 && (
                      <div>
                        <p className="mb-2 text-[10px] uppercase tracking-wider text-neutral-400">Credits</p>
                        <div className="space-y-1">
                          {selectedProject.credits.map((line, i) => (
                            <p key={`${i}-${line}`}>{line}</p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setExtendedOpen((open) => !open)}
                  aria-expanded={extendedOpen}
                  aria-label={extendedOpen ? 'Show less about this project' : 'Show more about this project'}
                  className="-m-2 mt-3 shrink-0 self-start p-2 text-neutral-400 transition-colors hover:text-neutral-700"
                >
                  {extendedOpen ? '⌃' : '⌄'}
                </button>
              </>
            )}
          </motion.div>
        )}

        {selectedProject && anchorRect && supportingImages.length > 0 && (
          <motion.div
            key="gallery"
            ref={desktopGalleryRef}
            variants={galleryContainer}
            initial="hidden"
            animate="show"
            exit="hidden"
            onClick={(e) => e.stopPropagation()}
            // Deliberately cover-relative (anchorRect.right/left + the
            // plain COVER_MEDIA_GAP), NOT heroColumnLeft — this strip sits
            // in the cover's own row (top: anchorRect.top), not below/
            // above it, so it never shares a vertical band with the
            // description and needs no clearance from its width. Using
            // heroColumnLeft here (as an earlier version of this fix did)
            // pulled the whole strip away from the cover to make room for
            // a description column it can never actually collide with,
            // opening up a large, unintended empty gap between the cover
            // and its own supporting-image sequence.
            style={{
              position: 'fixed',
              top: anchorRect.top,
              ...(expandRight
                ? { left: anchorRect.right + COVER_MEDIA_GAP }
                : { right: window.innerWidth - anchorRect.left + COVER_MEDIA_GAP }),
              maxWidth: expandRight
                ? window.innerWidth - anchorRect.right - 40
                : anchorRect.left - 40,
            }}
            className={`hidden lg:flex z-20 gap-2 overflow-x-auto no-scrollbar ${expandRight ? '' : 'flex-row-reverse'}`}
          >
            {supportingImages.map((src, i) => {
              const mediaIndex = i + 1;
              if (isVideo(src)) {
                return (
                  <motion.video
                    key={src}
                    variants={galleryItem}
                    src={src}
                    poster={selectedProject.posters[src]}
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    onClick={() => focusMedia(mediaIndex)}
                    style={{ height: anchorRect.height }}
                    className="w-auto object-cover shrink-0 cursor-pointer rounded-[2px]"
                  />
                );
              }
              return (
                <motion.img
                  key={src}
                  variants={galleryItem}
                  src={src}
                  alt={`${selectedProject.title} ${i + 2}`}
                  onClick={() => focusMedia(mediaIndex)}
                  style={{ height: anchorRect.height }}
                  className="w-auto object-cover shrink-0 cursor-pointer rounded-[2px]"
                />
              );
            })}
          </motion.div>
        )}

        {selectedProject && anchorRect && focusedIndex !== null && (
          <motion.div
            key="bigImage"
            variants={fadeIn}
            initial="hidden"
            animate="show"
            exit="hidden"
            onClick={(e) => e.stopPropagation()}
            // The wrapper's own maxWidth/maxHeight bound the *available
            // media region*; the actual img/video below repeats both as
            // its own inline max-width/max-height (not just width:'auto')
            // so the element is genuinely contained rather than relying on
            // the wrapper alone — a wrapper's maxWidth doesn't shrink an
            // auto-sized child, it just gets overflowed by it (invisibly,
            // since neither had overflow-hidden), which is exactly how a
            // landscape image on a narrow window used to spill out past
            // this box and into the description column next to it.
            style={{
              position: 'fixed',
              // heroColumnLeft (NOT the gallery strip's cover-relative
              // anchorRect.right + gap) — the hero sits in the same
              // vertical band as the description, so unlike the strip
              // above it, it genuinely needs clearance from the
              // description's own width. See heroColumnLeft's comment.
              ...(expandRight
                ? { left: heroColumnLeft, maxWidth: bigImageMaxWidth }
                : { right: window.innerWidth - anchorRect.left + 8, maxWidth: bigImageMaxWidth }),
              ...(expandDown
                ? { top: anchorRect.bottom + 16 }
                : { bottom: window.innerHeight - anchorRect.top + 16 }),
              maxHeight: bigImageMaxHeight,
            }}
            className="hidden lg:block z-20"
          >
            {isVideo(allMedia[focusedIndex]) ? (
              <motion.video
                key={allMedia[focusedIndex]}
                src={allMedia[focusedIndex]}
                poster={selectedProject.posters[allMedia[focusedIndex]]}
                controls={hasNativeControls(selectedProject, allMedia[focusedIndex])}
                autoPlay
                muted
                loop
                playsInline
                preload="auto"
                style={{ maxHeight: bigImageMaxHeight, maxWidth: bigImageMaxWidth, width: 'auto', height: 'auto' }}
                className="rounded-[2px]"
              />
            ) : (
              <motion.img
                key={allMedia[focusedIndex]}
                src={allMedia[focusedIndex]}
                alt={selectedProject.title}
                style={{ maxHeight: bigImageMaxHeight, maxWidth: bigImageMaxWidth, width: 'auto', height: 'auto' }}
                className="rounded-[2px]"
              />
            )}
          </motion.div>
        )}

        {infoOpen && (
          <motion.div
            key="info"
            variants={fadeIn}
            initial="hidden"
            animate="show"
            exit="hidden"
            className="fixed inset-0 z-20 bg-background overflow-y-auto"
          >
            <div className="px-8 sm:px-12 pt-24 sm:pt-32 pb-24">
              <div
                onClick={(e) => e.stopPropagation()}
                className="mx-auto w-full max-w-md text-xs text-neutral-700 leading-relaxed"
              >
                <p className="text-center text-sm text-black mb-20">Ezra Maätoke</p>

                <div className="space-y-16">
                  <section>
                    <p className="uppercase tracking-wider text-neutral-400 mb-4">Contact</p>
                    <div className="space-y-2">
                      <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                        <span className="text-neutral-500">Email:</span>
                        <a
                          href="mailto:maatokeezra@gmail.com"
                          className="text-neutral-700 hover:text-black transition-colors"
                        >
                          maatokeezra@gmail.com
                        </a>
                      </div>
                      <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                        <span className="text-neutral-500">Instagram:</span>
                        <a
                          href="https://instagram.com/gevoelig"
                          target="_blank"
                          rel="noreferrer"
                          className="text-neutral-700 hover:text-black transition-colors"
                        >
                          @gevoelig
                        </a>
                      </div>
                    </div>
                  </section>

                  <section>
                    <p className="uppercase tracking-wider text-neutral-400 mb-4">Education</p>
                    <div className="space-y-4">
                      {education.map((entry) => (
                        <div key={entry.school}>
                          <p className="text-black">{entry.school}</p>
                          <p className="text-neutral-500 mt-1">{entry.program}</p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section>
                    <p className="uppercase tracking-wider text-neutral-400 mb-4">Experience</p>
                    <div className="space-y-8">
                      {experience.map((entry) => (
                        <div key={entry.company}>
                          <p className="text-black">{entry.company}</p>
                          <div className="mt-2 space-y-4">
                            {entry.roles.map((role) => (
                              <div key={role.title}>
                                <div className="flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
                                  <span className="text-neutral-600">{role.title}</span>
                                  <span className="text-neutral-500 sm:shrink-0">{role.period}</span>
                                </div>
                                <p className="text-neutral-500 mt-1">{role.skills}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
