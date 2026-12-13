# Private portfolio projects

The portfolio shows an already blurred teaser and a lock for restricted projects. One password unlocks all restricted work for eight hours in the visitor's browser. The Unlock work control appears once the first restricted project has been added.

1. In Vercel, connect a **private** Blob store to this project. Configure its `BLOB_READ_WRITE_TOKEN`, a random `PORTFOLIO_PASSWORD` of at least 24 characters, and a separate random `PORTFOLIO_SESSION_SECRET` of at least 32 characters. Redeploy after setting these variables. Give reviewers the shared password and keep the session secret private. Rotating either password or secret invalidates existing sessions.
2. Upload original media to the private store under `private-work/<slug>/` with its exact numbered filenames. Supported extensions are JPG, JPEG, PNG, WebP and MP4. Put only a flattened, irreversibly blurred image approved for public viewing in `public/previews/`. The tile shows a lock on a neutral background when a teaser is omitted.
3. Add a project record with a public-safe slug and categories in `data/projects.ts`. For example, set `cover: '01.jpg'` and `privateMedia: { preview: '/previews/project-preview.webp', gallery: ['02.jpg', '03.mp4'] }`. The original cover and gallery stay in private storage. The locked view and its page payload omit the project title, description, credits and original media paths. Keep confidential text out of a public GitHub repository as well.
4. Verify the preview signed out and open a project with the password before sharing. Add a rate-limit rule for POST requests to `/api/portfolio-access` if your Vercel plan supports it.

Keep original NDA files out of `public/` and Git. The app rejects restricted slugs that still have a folder under `public/work/`. Previously public files may remain in Git history, caches or prior deployments. A password restricts access on the portfolio and cannot prevent an authorized reviewer from saving what they can see.
