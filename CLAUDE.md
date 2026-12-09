# Pet Health Record — notes for contributors and coding agents

Read `docs/SPECIFICATION.md` before changing behaviour; it is the source of truth (Spanish copy in `docs/ESPECIFICACION.md` — keep both in sync).

## Conventions
- **English everywhere in code and data**: identifiers, stored values, enums, comments. Only the UI is translated.
- **No hard-coded colours**: use the CSS variables generated from `src/lib/themes.ts` (light and dark values via `light-dark()`); `tests/themes.test.ts` checks contrast.
- **No hard-coded UI text**: every visible string goes through `t()` with keys in `src/lib/i18n/es.ts` (source of truth) and `en.ts`. Tests enforce identical keys and placeholders.
- **Data model** lives in `src/lib/schema.ts` (Zod schemas → types, Dexie stores, domain rules, export/import/merge). Screens never touch Dexie directly: read through `src/lib/data.ts`, write through functions there or in `backup.ts`.
- **Every record** has `id` (UUID), `createdAt`, `updatedAt`, `deletedAt`. Always `touch()` on edit; delete by setting `deletedAt` (soft delete), never physically.
- **Derived values are computed, never stored** (costs, statuses, "ongoing", out-of-range…).
- **Compatibility**: any non-additive schema change bumps `SCHEMA_VERSION`, adds a step to `MIGRATIONS` and a Dexie `db.version(n).upgrade()`. Never remove steps; never reuse field names or enum values. Old export files must keep importing (`samples/` fixtures from v1 onwards).
- **Svelte 5 runes**. Do not pass `$state` proxies into IndexedDB: use `$state.raw`, `$state.snapshot()` or a JSON copy.
- Hash routing (`#/…`) only; the app is served from `/pet-health-record/` on GitHub Pages.

## Working with the maintainer
- **Always talk to the maintainer in Spanish (castellano).** Code, data, commits and English docs stay in English; keep `docs/ESPECIFICACION.md` in sync.
- **Every message must say clearly what the maintainer needs to test, use or do** (e.g. a final "Qué necesito que hagas" section with concrete steps).
- One pull request per phase; the maintainer merges it after trying it on the phone.

## Commands
```bash
npm run dev     # development server
npm run check   # svelte-check + TypeScript (warnings fail)
npm test        # Vitest (fake-indexeddb)
npm run build   # production build + service worker
```
CI runs check, test and build on every pull request; pushes to `main` deploy to GitHub Pages.
