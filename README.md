# Pet Health Record

A mobile-first, offline web app (PWA) to keep the health record of the pets you live with: medical history, reminders, diet, health tracking and pet sitting. It syncs between two phones without any server, by exporting and importing a single JSON file.

> **Status:** v1 in development. Done: Phase 0 (project, offline PWA, database, default pets, navigation, Spanish/English, light/dark mode, export / import / merge with undo) and Phase 1 (profile editing, photo, weights with chart and global entry), plus customisable pets (add, change species or colour, archive, delete) and a pet button in the bottom bar to switch pets (also by swiping) or filter by pet, and Phase 2 (reminders: list, calendar, mark as done with shifting, skip a repetition, undo, add to Google Calendar; start and end dates, time of day, your own reminder types, doses several times a day and the Treatment type shown in each pet's profile; calendar with sliding months, also on the Overview; repetitions as in Google Calendar, skipped or shifted when late; today's reminders highlighted and overdue ones set apart, and a Skip on every card) Phase 3 (medical history with treatments taken from the reminders, links to the documents of each entry, and short and extended vet summaries shared as text or PDF) and Phase 4 (diet: one variant per flavour with its grams per day, meals per day, today's card with the supplements of each meal, a calendar of what each pet ate or will eat, supplements given with a meal on chosen days, and the average cost with optional prices) and Phase 5 (health tracking: logs with events and a quick note, a chart, and lumps and wounds on body silhouettes with their notes, sizes and documents). Next: Phase 6 (pet sitting).

## Features (v1)

- **Pets and weight**: starts with 3 cats and 2 dogs, which can be renamed, changed, archived or deleted, and new pets added. Profile with photo, weight chart, and a global form to weigh every pet at once.
- **Reminders**: vaccines, antiparasitics, food purchases, check-ups, treatments and your own types, for one or several pets. They work as in Google Calendar: a date (all day or at a time) that may repeat — every day, every week on some weekdays, every month on a day or on the second Saturday, every year, or every N hours, days, weeks, months or years — and end on a date or after a number of times. When a repeating reminder is not done on time it is either skipped (the dates never move, as for medication doses) or shifted (the next date counts from when it is done). Treatments show in each pet's profile as its current treatment. List and calendar views, and each series can be added to Google Calendar.
- **Medical history**: consultations, diagnoses, tests, vaccines and surgeries in a timeline together with each treatment (taken from the Treatment reminders, with its doses done and skipped, shown as *ongoing* while it lasts), links to each entry's reports and results in Google Drive, and short and extended summaries to share with a new vet as text or PDF.
- **Diet**: food variants (one per flavour) with their grams per day, mix and cost, a calendar of what each pet ate or will eat (with exceptions such as smaller portions or easy-to-digest meals), supplements given with the first, last or every meal on chosen days, with their dosage history, and the total cost per day, week and month.
- **Health tracking**: digestive, respiratory, neurological and urinary events noted with one tap, plus lumps and wounds marked on dog or cat body silhouettes (4 views), each with a log of notes and a colour-coded status.
- **Pet sitting**: who looks after which pets, when and how, with instructions to share and observations during the stay.
- **Backups and sync**: export and import with validation, a preview of the merge, conflict resolution and automatic undo.
- **Languages**: Spanish (default) and English, selectable in Settings on each phone.
- **Light and dark mode**: follows the phone by default, or can be fixed to light or dark in Settings.

## Roadmap

| Version | Platform | Scope |
|---|---|---|
| v1 | Web (PWA) | Everything above |
| v2 | Web (PWA) | Costs and insurance, lab tests with charts and range comparison across laboratories, improvements from real use |
| v3 | Android APK (Capacitor) | Local notifications |

Files exported from any version can always be imported in later versions.

## Tech stack

- [Svelte 5](https://svelte.dev/) + [Vite](https://vite.dev/) + TypeScript
- [Dexie](https://dexie.org/) on IndexedDB for local storage
- [Zod](https://zod.dev/) for data validation
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) for offline use and installation
- In-house SVG charts (no chart library)
- GitHub Pages + GitHub Actions for hosting

## Getting started

Requires Node.js 22 or later.

```bash
npm install        # install dependencies
npm run dev        # start the development server
npm run check      # type-check Svelte and TypeScript
npm test           # run the tests
npm run build      # production build in dist/
npm run preview    # serve the production build locally
```

## Deployment

Every push to `main` is built and published to GitHub Pages by `.github/workflows/deploy.yml`. One-time setup: **Settings › Pages › Source: GitHub Actions**. The app is then available at `https://<your-user>.github.io/pet-health-record/` and can be installed on Android from Chrome with **Add to Home screen**. See section 10 of the specification for details.

## Data and privacy

- All data stays **on the phone**, in the browser's IndexedDB. There is no server, account or analytics.
- Pet photos are stored in that same local database, never in this repository.
- Syncing between two phones works by exporting a JSON file (for example to Google Drive) and importing it on the other phone. Each file carries a schema version and a SHA-256 hash, and is validated before anything changes.
- Records are soft-deleted so deletions also reach the other phone.

## Project structure

```
src/
  lib/
    schema.ts      data model, domain rules, export/import, merge, migrations
    data.ts        repository (the only access to the database from screens)
    backup.ts      export, import preview, apply and undo
    i18n/          es.ts (source of truth) and en.ts
    components/    shared UI
  screens/         one Svelte component per screen
tests/             Vitest (in-memory IndexedDB)
docs/              specification (English and Spanish)
```

## Documentation

- [`docs/SPECIFICATION.md`](docs/SPECIFICATION.md): full v1 specification (scope, architecture, business rules, data model, phases, deployment).
- [`docs/ESPECIFICACION.md`](docs/ESPECIFICACION.md): the same specification in Spanish.
- [`src/lib/schema.ts`](src/lib/schema.ts): data schema, domain rules, export/import, merge and migrations.
- [`CLAUDE.md`](CLAUDE.md): conventions for contributors and coding agents.
- [Interface mockup](https://claude.ai/artifact/XnPFPGMWi6sF1g9NK4MqF2) (in Spanish; only visible to its owner).

## Licence

[MIT](LICENSE). The app is a personal tool with no medical or veterinary claims: it records information, it does not give advice.
