# Studio

The web workspace for the harness: references on the left, the blockout and scenes in the middle, the agent on the right.

## Run it

With the backend (`docker compose up` or `python run.py serve` in the folder above), open <http://localhost:8000>. The
backend serves the built app from `studio/dist`, so there is nothing else to start.

To work on the app itself (Node 20.19 or newer):

```bash
npm install
npm run dev        # http://localhost:5173, talks to the backend on port 8000
```

Without a backend, Blender or keys:

```bash
npm run mock       # a stand-in for the whole API on port 8787, kept in memory
npm run dev:mock   # the app, pointed at it
```

`MOCK_AGENT=0 npm run mock` acts like a backend with no Anthropic key.

## Inside the docs site

The docs site serves the same app at `<site>/studio/`, under the site's own top bar:

```bash
npm run build:site                                      # writes ../docs/studio, which is committed
npx vite preview --outDir ../docs --port 5190           # the whole site; the Studio is at /studio/
```

The colours, sizes and typefaces come from `docs/assets/style.css`: `build:site` copies its custom properties into
`src/site-tokens.css`, `src/index.css` maps them to the shadcn variables, and both builds use them. The site's top bar is
in `src/site.css`. Rebuild and commit after changing the app or the site's style. `python -m http.server` works too, but it can't seek in videos, so
thumbnails show the first frame there.

- **Without a backend** it opens a saved, read-only project. `src/lib/example.ts` implements the same `Api` type as
  `createApi`, from `src/example/malenia.json` and the media in `docs/assets`. Anything it can't do throws
  `NeedsBackendError`, and `useAction` answers that with the connect dialog.
- **With a backend** it goes live. The page keeps looking at the saved address, `http://localhost:8000` by default, and
  switches by itself. In Chrome a public page needs permission for that, so there it waits for the first click on Connect.
- The backend always allows pages on localhost and the official site, <https://director-harness.priyanshusah.com>. If you host
  your own copy, add it to the backend's `.env`: `STUDIO_ORIGINS=https://your.site`.

`npm run build` leaves the example and the site bar out. That is the build the backend serves.

## Build and check

```bash
npm run build      # writes dist/
npm run lint
npm test           # unit tests
npm run test:e2e   # Playwright against its own mock, and the site build; first time: npx playwright install chromium
```

The mock shows small placeholders from `mock/fixtures`. Files in `mock/media` (git-ignored) are shown instead when they
have the same name, such as `mock/media/shots/s01.mp4`.

## Deploy to Vercel

For the Studio on its own, without the docs site and the example. Only the page is hosted. Rendering, keys and files stay on the visitor's machine, in their own backend.

1. Import the repo and set **Root Directory** to `studio`. Vercel detects Vite: build `npm run build`, output `dist`.
2. The page looks for a backend on `http://localhost:8000`. Set `VITE_BACKEND_URL` at build time for another default;
   each visitor can also change the address in Settings.
3. The backend only answers pages it knows. Add your site to the `.env` next to `docker-compose.yml`, then restart it:
   `STUDIO_ORIGINS=https://studio.example.com`. The page shows this line if it is refused.

Chrome and Edge may ask for permission to reach the local network. Safari blocks an https page from calling
`http://localhost`; use <http://localhost:8000> there.

## Where things are

- `src/lib/api.ts`: every backend call and its types.
- `src/lib/kinds.ts`: the kinds of reference and clip. To add one, such as audio, add an entry here.
- `src/features/`: the panels. `src/components/ui` (shadcn/ui) and `src/components/assistant-ui` (assistant-ui) are
  library code, copied in by the shadcn CLI. The few local edits to it are in the chat thread, tool row and toaster.
- `mock/server.mjs`: the API contract as a runnable example.
