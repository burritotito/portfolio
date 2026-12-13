'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';

export function LockIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export default function PortfolioUnlock({ slug, onClose }: { slug: string | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const password = new FormData(event.currentTarget).get('password');
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/portfolio-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (response.ok) {
        if (slug && window.location.pathname !== '/work/' + slug) {
          // A full navigation ensures the project renders with the new session cookie.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign('/work/' + slug);
        } else {
          window.location.reload();
        }
        return;
      }

      const result = await response.json().catch(() => null);
      setError(result?.error ?? 'Unable to unlock private work.');
    } catch {
      setError('Unable to connect. Try again.');
    }
    setBusy(false);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="portfolio-unlock-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => event.stopPropagation()}
      className="fixed inset-0 m-auto w-[calc(100%-3rem)] max-w-xs border border-neutral-200 bg-background p-6 text-sm text-black backdrop:bg-white/75"
    >
      <form onSubmit={submit}>
        <div className="mb-5 flex items-center justify-between">
          <h2 id="portfolio-unlock-title">Unlock private work</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="-m-2 p-2">×</button>
        </div>
        <label htmlFor="portfolio-password" className="mb-2 block text-xs">Password</label>
        <input
          id="portfolio-password"
          name="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          maxLength={512}
          className="w-full border border-neutral-300 p-2"
          required
        />
        {error && <p role="alert" className="mt-2 text-xs">{error}</p>}
        <button type="submit" disabled={busy} className="mt-4 underline">{busy ? 'Unlocking…' : 'Unlock'}</button>
      </form>
    </dialog>
  );
}
