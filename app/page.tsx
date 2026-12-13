'use client';

import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, type Variants } from 'motion/react';
import { projects } from '@/data/projects';
import Ruler from '@/components/Ruler';

const categories = ['All', ...Array.from(new Set(projects.flatMap((p) => p.categories)))];

function slugFromPath(path: string) {
  const match = path.match(/^\/work\/([^/]+)/);
  return match ? match[1] : null;
}

const fadeIn: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.3 } },
};

const galleryContainer: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.15 } },
};

const galleryItem: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  show: { opacity: 1, scale: 1, transition: { duration: 0.3, ease: 'easeOut' } },
};

export default function Home() {
  const [unlocked, setUnlocked] = useState(false);
  const [prompt, setPrompt] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch('/api/portfolio-access', { cache: 'no-store' }).then(r => r.json()).then(d => setUnlocked(d.unlocked === true)).catch(() => {});
  }, []);
  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/portfolio-access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
      const d = await r.json();
      if (!r.ok) { setError(d.error ?? 'Unable to unlock.'); return; }
      setUnlocked(true); setPrompt(false); setPassword('');
    } catch { setError('Unable to connect.'); } finally { setBusy(false); }
  }
  async function lock() {
    try {
      const r = await fetch('/api/portfolio-access', { method: 'DELETE' });
      if (r.ok) { setUnlocked(false); closeProject(); }
    } catch { setError('Unable to lock.'); }
  }
  const [active, setActive] = useState('All');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(() =>
    typeof window !== 'undefined' ? slugFromPath(window.location.pathname) : null
  );
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const onPopState = () => setSelectedSlug(slugFromPath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openProject = useCallback((slug: string, el: HTMLElement) => {
    setAnchorRect(el.getBoundingClientRect());
    window.history.pushState(null, '', `/work/${slug}`);
    setSelectedSlug(slug);
  }, []);

  const closeProject = useCallback(() => {
    window.history.pushState(null, '', '/');
    setSelectedSlug(null);
  }, []);

  useEffect(() => {
    if (!selectedSlug) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeProject();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedSlug, closeProject]);

  const selectedProject = projects.find((p) => p.slug === selectedSlug && (!p.restricted || unlocked)) ?? null;

  const expandDown = anchorRect ? anchorRect.top < window.innerHeight / 2 : true;
  const expandRight = anchorRect ? anchorRect.left < window.innerWidth / 2 : true;

  const images = selectedProject
    ? selectedProject.images && selectedProject.images.length > 0
      ? selectedProject.images
      : [selectedProject.cover]
    : [];
  const restImages = images.slice(1);

  return (
    <main className="min-h-screen bg-white text-black">
      <Ruler />

      <header className="flex flex-wrap items-baseline justify-between px-8 py-6 text-sm">
        <span className="font-medium">Your Name</span>
        {!selectedProject ? (
          <nav className="flex gap-6">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setActive(cat)}
                className={`transition-opacity ${
                  active === cat ? 'opacity-100 underline' : 'opacity-50 hover:opacity-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </nav>
        ) : (
          <button onClick={closeProject} className="opacity-50 hover:opacity-100 transition-opacity">
            ← Overview
          </button>
        )}
        <div className="flex items-center gap-4"><button onClick={() => unlocked ? void lock() : (setError(''), setPrompt(true))} className="opacity-60 hover:opacity-100">{unlocked ? 'Lock work' : 'Unlock work'}</button><span>Information</span></div>
      </header>

      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-16 gap-y-24 px-8 sm:px-12 py-16">
        {projects.map((project, i) => {
          const locked = Boolean(project.restricted && !unlocked);
          const matches = active === 'All' || project.categories.includes(active);
          const isSelected = project.slug === selectedSlug;
          const visible = matches && (!selectedProject || isSelected);

          return (
            <a
              key={project.id}
              href={locked ? '#' : `/work/${project.slug}`}
              onClick={(e) => {
                if (locked) { e.preventDefault(); setError(''); setPrompt(true); return; }
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                if (!selectedProject) openProject(project.slug, e.currentTarget);
              }}
              className={`group block ${visible ? '' : 'pointer-events-none'}`}
            >
              <motion.div animate={{ opacity: visible ? 1 : 0 }} transition={{ duration: 0.3 }}>
                <span className="block text-[10px] text-neutral-500 mb-2">
                  {String(i + 1).padStart(2, '0')}.
                </span>
                <div className="relative aspect-[3/4] w-40 bg-neutral-100 overflow-hidden">
                  {(!locked || project.preview) && <img
                    src={locked ? project.preview : project.cover}
                    alt={locked ? "Private project preview" : project.title}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[0.98]"
                  />}
                  {locked && <span className="absolute inset-0 flex items-center justify-center" aria-label="Locked project"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="bg-white/80 rounded p-0.5"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>}
                </div>
              </motion.div>
            </a>
          );
        })}
      </section>

      {prompt && <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/75 p-6" onClick={() => setPrompt(false)}>
        <form role="dialog" aria-modal="true" aria-label="Unlock private work" onClick={e => e.stopPropagation()} onSubmit={unlock} className="w-full max-w-xs bg-white border border-neutral-200 p-6 text-sm">
          <div className="flex justify-between mb-4"><h2>Unlock private work</h2><button type="button" aria-label="Close" onClick={() => setPrompt(false)}>×</button></div>
          <label htmlFor="portfolio-password" className="block text-xs mb-2">Password</label>
          <input id="portfolio-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="w-full border border-neutral-300 p-2" required />
          {error && <p role="alert" className="mt-2 text-xs">{error}</p>}
          <button type="submit" disabled={busy} className="mt-4 underline">{busy ? 'Unlocking…' : 'Unlock'}</button>
        </form>
      </div>}
      <AnimatePresence>
        {selectedProject && anchorRect && (
          <>
            <motion.div
              key="description"
              variants={fadeIn}
              initial="hidden"
              animate="show"
              exit="hidden"
              style={{
                position: 'fixed',
                left: Math.max(16, anchorRect.left),
                ...(expandDown
                  ? { top: anchorRect.bottom + 24 }
                  : { bottom: window.innerHeight - anchorRect.top + 24 }),
                maxWidth: 280,
              }}
              className="z-20"
            >
              <h1 className="text-sm font-medium">{selectedProject.title}</h1>
              {selectedProject.description && (
                <p className="mt-2 text-xs text-neutral-600 leading-relaxed">
                  {selectedProject.description}
                </p>
              )}
            </motion.div>

            {restImages.length > 0 && (
              <motion.div
                key="gallery"
                variants={galleryContainer}
                initial="hidden"
                animate="show"
                exit="hidden"
                style={{
                  position: 'fixed',
                  top: anchorRect.top,
                  ...(expandRight
                    ? { left: anchorRect.right + 24 }
                    : { right: window.innerWidth - anchorRect.left + 24 }),
                  maxWidth: expandRight
                    ? window.innerWidth - anchorRect.right - 40
                    : anchorRect.left - 40,
                }}
                className="z-20 flex gap-2 overflow-x-auto"
              >
                {restImages.map((src, i) => (
                  <motion.img
                    key={i}
                    variants={galleryItem}
                    src={src}
                    alt={`${selectedProject.title} ${i + 2}`}
                    style={{ height: anchorRect.height }}
                    className="w-auto object-cover shrink-0"
                  />
                ))}
              </motion.div>
            )}
          </>
        )}
      </AnimatePresence>
    </main>
  );
}