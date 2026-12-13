# Private portfolio setup

No existing projects are marked private by this change. Before adding NDA work, make the GitHub repository private and verify Vercel can still deploy. Never commit original NDA assets to public Git history.

1. Set PORTFOLIO_PASSWORD (long, random shared password) and PORTFOLIO_SESSION_SECRET (independent random secret, at least 32 characters) in Vercel environment variables. Redeploy.
2. Place original numbered images in private-work/<slug>/, NOT public/work. Commit only to a private repo. For each restricted project set restricted: true, cover: '/api/private-work/<slug>/01.jpg', and images to the corresponding protected URLs.
3. Optionally add an irreversibly blurred, flattened preview in public/previews/ and set preview to its URL. Without a preview the tile displays a neutral background and lock. Do not use the original file as preview.
4. Keep titles/descriptions nonconfidential: data/projects.ts is client-visible. For genuinely confidential metadata, a server-only data design is additionally required.
5. Verify unauthenticated direct media requests return 401, correct password reveals images, wrong password fails, logout revokes browser access, and direct project URLs do not expose originals. No automated rate limiting is included; use a high-entropy password and configure Vercel firewall rate limiting before sharing.
6. Previously public assets may remain in Git history, caches and old deployments. Removing a current public file does not erase those copies. Only share material with permission under your NDA.

Session expires after eight hours. Password or session-secret changes invalidate existing cookies.
