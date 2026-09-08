'use client';

import { useEffect } from 'react';

// One reference-counted scroll lock shared by every consumer that wants to
// stop the underlying page from scrolling while something is covering or
// overlaying it (the loading screen, an open project, the Information
// panel, ...). Each caller votes independently via `active` in
// useScrollLock below; the DOM is only ever touched on the 0->1 and 1->0
// edges of the COMBINED count, so one caller finishing never clobbers
// another's still-active lock.
//
// This replaces two independent effects (one in LoadingScreen, one in
// PortfolioGallery) that each captured and restored
// document.body.style.overflow on their own. Whichever one's cleanup ran
// last would blindly restore ITS OWN "previous" value — when the loader
// finished after a project had already locked scroll, the loader's
// cleanup restored the pre-lock value ('' ) and silently dropped the
// gallery's still-active lock, letting the overview scroll underneath a
// fixed project view.
let lockCount = 0;
let originalHtmlOverflow: string | null = null;
let originalBodyOverflow: string | null = null;

function acquire() {
  if (lockCount === 0) {
    // Locks both the root and body: depending on the page's own CSS,
    // either can be the element that actually scrolls, so only hiding
    // overflow on one of them doesn't reliably stop wheel/trackpad scroll
    // in every browser.
    originalHtmlOverflow = document.documentElement.style.overflow;
    originalBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
  }
  lockCount += 1;
}

function release() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.documentElement.style.overflow = originalHtmlOverflow ?? '';
    document.body.style.overflow = originalBodyOverflow ?? '';
    originalHtmlOverflow = null;
    originalBodyOverflow = null;
  }
}

// Votes for the shared scroll lock while `active` is true. Safe under
// React Strict Mode's dev-only mount→cleanup→mount: acquire/release always
// come in effect/cleanup pairs, so the double-invoke just does an extra
// 0->1->0->1 round trip that lands on the same final (locked) state, never
// leaking a count or restoring the wrong style.
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    acquire();
    return () => release();
  }, [active]);
}
