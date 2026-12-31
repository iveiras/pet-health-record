# Pet Health Record · v1 development specification

Document version: 15 Dec 2026 · Data schema: `src/lib/schema.ts` (version 4)
Reference mockup (in Spanish): https://claude.ai/artifact/XnPFPGMWi6sF1g9NK4MqF2
Spanish version of this document: `ESPECIFICACION.md`

> All code identifiers, stored values and the data model are in English. Only the interface is translated (Spanish by default).

## 1. Goal and context

A mobile-first web app that works as a digital health record for a household's pets (5 by default: 3 cats and 2 dogs, and they can be changed). It covers medical history, reminders, diet, health tracking and care by third parties (pet sitters).

- It is used by **two people, each with their own phone**. There is no server: data is stored on each phone and synced manually by exporting and importing a JSON file (for example through Google Drive).
- It is first validated as an **installable web app (PWA)** in v1 and v2. v3 packages it as an Android APK with Capacitor without rewriting the code.

## 2. Versions and scope

| v1 · web (PWA) | v2 · web (PWA) | v3 · APK |
|---|---|---|
| Overview, pet profiles and weight | Costs and insurance | Capacitor packaging |
| Reminders (list, calendar, mark as done) | Lab tests (chart, table, prompt-based import, catalogue) | Local notifications |
| Medical history (short and extended summary) | Changes and suggestions from v1 usage | |
| Diet (variants and calendar) | | |
| Health tracking: digestive, respiratory, other, lumps and wounds | | |
| Pet sitting | | |
| Export, import and merge between two phones | | |
| Interface in Spanish and English | | |
| Light, dark or system appearance | | |
| Pets: 5 by default (3 cats and 2 dogs); they can be added, edited, archived or deleted | | |

The schema already includes the cost and lab-test tables so no migration is needed later. Those screens are not built in v1.

**Default pets**: on the very first run the app creates 5 pets (Gato 1, Gato 2, Gato 3, Perro 1 and Perro 2) with **fixed ids** (`PREDEFINED_PETS` in `schema.ts`). After that the list belongs to the user (§5.1).
- They are created only once (a `firstRun` mark in `meta`), so a pet the user deleted never comes back, not even after "Replace all".
- Fixed ids keep both phones in step: if both start from the defaults, merging never duplicates them. Seed pets carry a fixed old modification date, so any real edit wins when merging.
- Pets added later get a random UUID and reach the other phone with the next backup, like any other record.

## 3. Architecture

- **Stack**: **Svelte 5** with Vite and TypeScript, as a single-page app (no SvelteKit). Dexie on top of IndexedDB, Zod for validation, `vite-plugin-pwa` for offline use and installation. Charts are small in-house SVG components (no chart library); a library is only added if a later chart needs it.
- **Why Svelte**: small, fast bundles on the phone, less boilerplate for the forms and lists this app is made of, and it works unchanged with Capacitor for the v3 APK. Vue would also have worked; what matters most is keeping the logic in `schema.ts`, independent of the framework.
- **Routing**: hash-based (`#/pet/…`), so reloading any screen works on GitHub Pages and later inside the APK.
- **Layers**: screens → domain logic (the functions in `schema.ts`) → repository (single access point to Dexie) → IndexedDB.
- **Structure**: one folder per module (`pets`, `weight`, `reminders`, `history`, `diet`, `health`, `sitting`, `backup`, `i18n`, and later `costs` and `lab`).
- **Hosting**: GitHub Pages, deployed automatically with GitHub Actions (see §10). Data never leaves the phone except when exported.
- **Persistence**: request `navigator.storage.persist()` at start-up. Warn if more than 15 days have passed since the last export.
- **Theme and photo**: each pet's colour palette (light and dark) is chosen from 8 palettes (§4) and stored in the `theme` field. The **photo is uploaded from "Edit profile"** and stored in the database (`photos` table), not in the code. That way it travels in backups to both phones and is never published in the repository. Without a photo, the species silhouette is shown.

## 4. Navigation and design

- **Bottom bar**: Overview · Reminders · **pet button** · Pet sitting · Settings. While a pet is in context, the first tab becomes that pet's **Profile** (ID-card icon, in the pet's colour); without one it is the **Overview**. The centre button is raised and always shows the pet in context, or none (a paw, "Pets"). Tapping it opens a plain picker: the active pets and, when a pet is shown, "Clear filter"; nothing else. "Clear filter" removes the pet in context: on reminders and sittings the list shows everything again, on a pet's screens it goes back to the Overview, and in Settings the first tab is the Overview again. What choosing a pet does depends on the screen:
  - **Overview and Settings**: the chosen pet's profile opens (the Overview never has a pet; Settings shows the one in context).
  - **A pet's screens** (profile, weight, history and its summary, diet and, later, the rest): shows that pet and is the active tab. Choosing another pet stays in the same section (weight → weight) and replaces the screen instead of piling up history, so the screen's own back link goes up to its parent.
  - **Reminders and Pet sitting**: it filters. Without a filter it reads "Filter"; with one, the screen takes the pet's colours and shows "Only <pet> ×". The filter is removed with that ×, with "Clear filter" or by choosing the same pet again. There is no "All" option: no pet selected means everything is shown.
  - **Forms and flows** (edit profile, new pet, weights, import): the button is disabled so unsaved changes are never lost.
  - **The pet travels with you**: visiting a pet sets it; coming to Reminders or Pet sitting from it arrives already filtered, and the first tab leads back to its profile. Only the Overview (or "Clear filter") clears it. It lives for the session only (not stored, not exported).
  - **Swipe**: sliding the centre button left or right moves to the next or previous pet (Overview order, wrapping round) and does what choosing that pet in the picker would do. Only with two or more active pets; never on forms.
  - **Actions with a filter set always let you choose the pets**: the detail screen opens with the filtered pet selected and the others available (see §5.2 and §5.6).
- **Per-pet theme**: on a pet's screens the background is pastel, the accent colour is the pet's own and the header shows its photo and name. In global views, each pet is identified by its colour and photo in tags and rows. Colour is never the only cue: the name is always shown too.

| Palette | Light background | Light accent | Dark background | Dark accent |
|---|---|---|---|---|
| Coral (`cat1`) | `#FBE4DF` | `#9A3624` | `#2A1D1A` | `#F4A592` |
| Blue (`cat2`) | `#E3EEFB` | `#204A8C` | `#171F2B` | `#A3C4F3` |
| Lilac (`cat3`) | `#EAE3F7` | `#52358F` | `#201B2A` | `#C6B6F2` |
| Green (`dog1`) | `#DDF0E6` | `#185A3D` | `#15221C` | `#8FD3B0` |
| Amber (`dog2`) | `#FCEFD0` | `#6F4700` | `#29220F` | `#F2CC74` |
| Teal (`teal`) | `#DDF1F1` | `#1D5B5E` | `#132324` | `#86D2D3` |
| Rose (`rose`) | `#FBE3EC` | `#8E2A52` | `#2A1A21` | `#F2A6C3` |
| Slate (`slate`) | `#E6E9EE` | `#38465A` | `#1B1F26` | `#B5C3D8` |

The palette ids `cat1`…`dog2` are historical names (they were the default pets' palettes); any pet can use any palette, and two pets may share one. A new pet is offered the first palette no active pet uses.

All colours (app and per pet, light and dark) are defined in `src/lib/themes.ts`; a test checks WCAG AA contrast for every text/background pair in both modes.

- **Menus that cover part of the screen** (the Repetition list, the pet picker) have a **handle** on top: dragging it down closes the menu (a short drag springs back; a flick closes it). **Tapping outside** any overlaid menu or dialog closes it, like the back button (a confirmation is then cancelled). Escape and the back gesture close them too.
- **Going back returns to where you were** (`src/lib/viewMemory.ts`), with the phone's button or gesture, the "‹ …" links, or on leaving a form (saved or cancelled): each screen reopens at the same scroll position and with its view as it was: filters (type, pet, relevant only), the month and day of the calendars, the weight range, the short or extended summary, and in Diet the day of the card and the unfolded lists. Opening a screen in any other way (the bottom bar, a link forward, switching pet) starts it afresh, at the top. Kept for the session only, including when the phone reloads the app in the background; never stored in the database nor exported.
- **Accessibility**: touch targets of at least 44 px and text contrast of at least 4.5:1.

## 5. Modules and business rules

### 5.1 Overview, profiles and weight
- **Overview** (formerly Home): the active pets as a grid of three columns, each with its photo (or species silhouette) large and its name, nothing else, plus an "Add" tile; then the reminders of the next 7 days (§5.2), the **calendar** of every pet's reminders (the same as in Reminders, §5.2) and, from phase 5, open health tracking items.
- **Profile** back link: "Overview" (top left), which also clears the pet in context.
- **Profile**: species and age (computed from the birth date: "6 years", "1 year and 3 months", "8 months"), current weight with the change since the previous record and a sparkline of the last 6 months, the details, and links to history, reminders, health tracking, diet and, in v2, lab tests and costs.
- **Current treatment** (in the details, where "chronic medication" used to be): the pet's active reminders of the **Treatment** type, each with its name, repetition, dose times and end ("every 8 hours · 00:00, 08:00 and 16:00 · until 18 Dec", or "starts on …"); tapping one opens it. The old free-text field `chronicMedication` is no longer shown or edited (kept in the data so nothing is lost).
- **Edit profile**: name (required), species (cat or dog), breed, sex, neutered, birth date (not in the future), microchip, allergies and colour palette. Saving returns to the previous screen.
- **Add a pet** ("Add" on the Overview): the same form, with species and sex required and no default, and the first palette no active pet uses already selected. It is added at the end of the list and its profile opens (going back lands on the Overview). The photo is added afterwards from "Edit profile".
- **Changing the species** of an existing pet asks for confirmation and lists what it affects: without a photo the other silhouette is shown; the breed probably no longer applies (a checkbox clears it, unticked by default); lumps and wounds already marked keep the silhouette they were drawn on (the consistency check only warns about it); everything else is kept, with a reminder to check vaccine reminders; the change reaches the other phone with the next backup.
- **Archive** (in "Edit profile", with confirmation): the pet disappears from the Overview, the pet button and every list but keeps all its data. Archived pets are listed in Settings, where they can be opened and restored; an archived pet's profile shows a banner with "Restore". Meant for a pet that died or no longer lives at home.
- **Delete** (in "Edit profile", with confirmation that lists how many records of each kind go with it): soft-deletes the pet and, in cascade, every record that points to it (weights, photo, reminders and their completions, history, diet, supplements, tracking, marks…); it is removed from pet sittings with other pets, and a sitting left without pets is deleted. It syncs like any deletion and can only be undone by importing an earlier backup. The same cascade runs when importing, so a record the other phone added for a pet deleted here never ends up orphaned.
- **Photo** (in "Edit profile"): "Change photo" opens the phone's gallery or camera. The image is cropped square, resized to 512 px and stored as WebP (or JPEG if the browser cannot encode WebP) at quality 0.8, about 30–80 KB. There is one live photo per pet: changing it updates the same record and "Remove photo" marks it as deleted. Photo changes are saved immediately, independently of the form.
- **Weight**: per-pet history with a chart (6 months / 1 year / all; tap or arrow keys show each value and date) and the list of records with the change from the previous one, which doubles as the chart's table view. Records can be added, edited or deleted (soft delete). A **global entry form** records the weights of several pets on the same date; empty fields are skipped. It is reached with "Record several pets at once" from "New weight" (carrying the date and the weight already typed) and from each pet's weight screen.
- **Weight preview** (single and global forms alike): each empty weight field shows, greyed and in italics, the pet's last weight **before** the chosen date. Nothing is filled until the user taps the empty field: then that weight is copied in, selected and ready to adjust. So an old weight is never saved by mistake, yet it can always be previewed. A copied value the user has not edited follows the date if it changes; with no earlier weight the field shows "—".
- Weights accept a comma or a dot ("4,5" or "4.5"), up to 2 decimals and at most 200 kg. Non-blocking warnings: weight outside 0.2–120 kg, or a second weight for the same pet on the same day.

### 5.2 Reminders
- **Fields**: name, type, pets, when (a date, all day or at a time), repetition, what happens when it is not done on time, and notes. The reminders work **as in Google Calendar**: a reminder is a date that may repeat; repeating is a characteristic of the reminder, not a kind of its own.
- **Repetition** (`recurrence`): the "Repetition" row opens a list made from the reminder's date: *Does not repeat*, *Every day*, *Every week on <weekday>*, *Every month on day N*, *Every month on the <nth> <weekday>* (first to fourth, or *last* for a fifth one: "every month on the second Saturday"), *Every year on <date>*, and **Custom…**: every N hours, days, weeks, months or years; for weeks, on which weekdays (one or more); for months, on the day of the month or on the nth weekday; and **Ends**: never, on a date (`endDate`) or after N times (`endCount`). Months without day 29–31 use their last day; 29 February falls on the 28th in other years. A custom repetition shows as one more option of the list. When the date changes, a usual repetition follows it ("every week on Saturday" becomes Monday).
- **Every N hours** (doses, for medication): counted from the start time, so the reminder stops being all day. When N divides a day (24, 12, 8, 6, 4…) the doses fall at the same times every day and the form shows them ("Doses: 00:00, 08:00 and 16:00"). Each record keeps the time of its next dose (`nextTime`), and each completion the dose it was for (`scheduledTime`) and, when done in a series that shifts, the time it was done (`doneTime`).
- **If it is not done on time** (`onLate`, shown only when the reminder repeats), labels only: **Skipped** — the dates never move: one that is not marked stays pending, and is skipped when a later one is marked; or **Shifted** — the next date is counted from when it is done, so being N days late (or early) moves the whole series. A new reminder takes it from its type (Treatment: skipped; the rest: shifted) until it is chosen by hand.
- **Start and end**: the series starts on its date (in a series that is skipped, on the first date of the rule from then, shown as "First date: …") and ends on its end date or after its number of times (completions, done or skipped, counted per pet; the card says "N of M left"); without an end it repeats forever. When the last one is done or skipped, the series ends and leaves the list. Once something has been done, the start is history: the edit form shows "Started on …" and "Next: … · Change" instead.
- **Time of day** (optional, per series): "All day" by default, or a time (doses: the first dose). Cards are sorted by date and then time (for doses, that of the next dose), and the time is shown with the repetition ("Treatment · Every week on Monday and Wednesday · 09:00", "Treatment · Every 8 hours · 00:00, 08:00 and 16:00"). A reminder with a time is **overdue** as soon as that time has passed, not only the next day.
- **Several pets**: one record is created per pet, linked by `groupId`, so each pet has its own "done" state.
- **Cards**: the list shows one card per group and next date. The pets of a group start on one card and split into several when they are done on different days (e.g. Perro 1 vaccinated today, Perro 2 still pending). Reminders of archived pets are not shown.
- **Editing a card**: everything but the next date (name, type, repetition, start, end, time and notes) applies to every pet of the group; when the series is skipped (keeps its dates), the other cards of the group move to the first date of the rule from their next date, and a card whose next date is after a new end date finishes (the form says so when some of them are on another date); the next date applies to the card's pets only. Ticking a pet adds it to the group with the card's date (a pet of the group on another date moves to this one); unticking removes it.
- **Types**: vaccine, antiparasitic, **treatment** (medication or treatment; shown in the pet's profile as its current treatment), food, faecal test, check-up, lab test and **the user's own types** ("Collar", "Medication"…), kept in the `reminderTypes` table and offered as one more type in the form and the filters. "+ New type" adds one (if the name already exists, in any case, that one is used; it is created when the reminder is saved). With an own type selected, "Rename «…»" changes its name everywhere at once (no two live types share a name) and, if no reminder uses it, offers "Delete type". Reminders point to the type by id (`type: 'other'` + `customTypeId`); a deleted type keeps its name for the reminders that still show it.
- **Filters**: by pet (with the centre pet button of the bottom bar, §4) and by type, with chips for the types in use only.
- **List**: sections **Overdue** (gone by and still unresolved, "Gone by: mark them as done or skip them"; a reminder with a time is overdue once that time has passed), **Today**, This week (due within 7 days) and Later, ordered by date and time. Overdue cards are **tinted red with a red edge**; today's are **tinted with the accent and an accent edge** (a 9% tint of the app's or the pet's accent over the surface, contrast tested). Each card shows the type and repetition ("Comida · Every month on day 15"; a series that shifts leaves out the day, which moves with it: "Vacuna · Every year"), the end when there is one ("Until 28 Feb 2027" or "N of M left"), and "Mark as done", "Edit" and a smaller, quieter **"Skip"** (a text link). A series that is skipped with several dates gone by unmarked says "N not marked".
- **Mark as done** (own screen), reminders that do not repeat or that shift: the pets to apply it to, the actual date (not after today; with the time for doses), an optional note, and what it means: delay or advance and the next date ("Next: 10 Dec 2027, instead of 2 Dec 2027"). It is stored together with the scheduled date. **The next date is counted from the actual date**, so being N days late (or early) shifts the whole series by N days (`completeReminder`); with several weekdays, it is the next of them after that date. A non-repeating reminder becomes inactive and leaves the list. All pets of the card come ticked, except when the list is filtered by a pet: then only that pet is ticked and the rest stay pending unless ticked.
- **Mark as done, series that are skipped** (dates and doses that never move): no date is asked. The screen lists the **pending dates** (the next one and every later one up to today) or **pending doses** (with their time, up to now), all ticked; the user unticks those not done. **Marking a date makes the earlier pending ones skipped; later unmarked ones stay pending** (labels: "Done", "Not ticked: it will be skipped", "Not ticked: still pending"). The series continues after the last ticked date ("Next: 14 Dec. Dates are fixed: they do not move"), and the button says what will be stored ("Confirm: 1 done and 1 skipped"). In "Skip this time" mode the ticked dates are stored as skipped. Each date is stored as a completion of its own on that date (`completeFixed`); the next date can also be marked early.
- **Skip** (every reminder, same screen: "Skip this time" in its switch, or "Skip" on the card, which opens it in that mode): in a series that is skipped, the pending dates ticked are stored as skipped; in a **reminder that does not repeat**, the one is skipped and the reminder ends ("The one on 20 Dec will not be done: the reminder ends"), like when it is done, and can be undone; in a series that shifts, see next.
- **Skip this time** (series that shift): a repetition that will not be done (e.g. the winter antiparasitic collar) is skipped for the chosen pets. No date is asked; **the series keeps its rhythm**: the next date is counted from the scheduled date ("The one on 1 Dec is skipped. Next: 1 Apr 2027"). It is stored as a completion with `skipped`. Skips are decided when the repetition comes due, not planned ahead, because later delays would move a pre-marked date.
- **Past completions** are listed in the edit form, one line per day with its pets and how it went (on time, N days late or early, or skipped, shown with the scheduled date). The latest one of each pet can be **undone**: it is deleted and the reminder goes back to its previous date. Skips do not count as "last done" in the extended history.
- **Delete** (in the edit form, with confirmation): deletes the card's pets' reminders and their completions.
- **Calendar**: monthly grid (Monday first) with a dot in each pet's colour on every date, including the **expected repeats** (marked "Expected repeat" in series that shift, which move when done late; those that are skipped are certain) up to the end date or the last time; tapping a day lists its reminders (doses with their times that day). The months **slide**: the grid follows the finger sideways and settles on the previous or next month with a short animation (none with reduced motion); a short or vertical drag changes nothing. Arrows change month and "Today" goes back.
- **Add to Google Calendar** (edit form, one series at a time): a Google Calendar "add event" link (`calendar/render?action=TEMPLATE`) that on Android opens the Google Calendar app's editor filled in: title with the pets, an all-day event on the next date (or, with a time, a 30-minute event at that time in the phone's time zone, `ctz`), type, repetition and notes in the description, and the repetition as `recur=RRULE:…` (`FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE`, `FREQ=MONTHLY;BYMONTHDAY=15`, days 29–31 as `BYMONTHDAY=28,…,31;BYSETPOS=-1`, the second Saturday as `FREQ=MONTHLY;BYDAY=2SA` and the last Friday as `BYDAY=-1FR`, `FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=1`, plus `UNTIL` with an end date or `COUNT` with the times left). In a series that shifts, the rule is moved onto the next date. Google Calendar cannot repeat an event several times a day, so **doses get one link per dose time**, each a daily 30-minute series from its first dose (the doses left, when it ends after N times, shared out between them); every N hours that do not divide a day give a single event, the next dose. A web app cannot open the phone's calendar editor directly (Chrome only launches apps that accept links from the browser). The event is a copy: later delays or skips in the app do not reach it (a skip there is "delete this event only"). It will be replaced by native calendar access in the APK (v3).
- **Form**: the same form creates and edits. A new reminder starts with the filtered pet ticked when there is a filter; other pets can be added.
- **Overview**: "Next 7 days" lists the overdue reminders and those due within 7 days ("N not marked" in series that are skipped), overdue rows tinted red and today's with the accent as in the list, each with a button to mark it as done (with the time when it is today or tomorrow) and a smaller one to skip it; below, the calendar (§5.1). The pet profile has a Reminders tile with its overdue count or next date, which opens Reminders filtered by that pet.

### 5.3 Medical history
- **Entry** (`history`): type (consultation, diagnosis, treatment, vaccine, test, surgery or other), title, date (not after today), description, clinic and whether it is **relevant** (shown in the short summary; off by default). Only the Treatment type adds **Until** (optional, not before the start) and **Dosage**.
- **Documents** (`documents`, up to 20 per entry): links to the reports or results of the entry, each with an optional name ("Biochemistry"; without one it reads "Document"). The files stay in Google Drive (or any other `https://` address): the app stores only the link, so opening one needs a connection and an account with access to the file. In the timeline, an entry with documents has a button at the right end of its row: with one document it opens it; with several (their number is shown) it opens a sheet to choose. They are not part of the summaries for the vet. A treatment series has none: they belong to the entry of its diagnosis or test.
- **Treatments are one concept with two views**: a treatment with doses to give is a reminder of the **Treatment** type (§5.2), with its start, end, repetition and doses; the dosage goes in its name or notes. Reminders show it as doses to give; the history shows the same series as a **treatment period** (start → end, "3 done, 1 skipped"), **Ongoing** while it is active and "Upcoming" before it starts. Its end is the end date or, for a finished series, its last completion. Tapping it opens the reminder. An **entry** of type Treatment is for a treatment with no doses to follow (a past one, or one given at the clinic); its form says so and links to "Create a treatment reminder". It is ongoing while today is between its start and its end. Nothing is entered twice.
- **Screen** (from the pet's profile, "Medical history" tile with "N entries · N ongoing"): "Summary for the vet", **Ongoing treatments** (ongoing ones, then those about to start), and the **Timeline**, newest first (by start), with type chips (only the types in use) and "Relevant only" (entries marked as relevant). Each row: when ("14 Nov 2026", "10 Dec → 16 Dec 2026", "since …"), title, dosage and clinic or repetition and doses, type, and "Ongoing", "Relevant" or "Reminder". "+ New entry" opens the form; an entry opens its form (edit, delete with confirmation). The centre pet button switches to another pet's history.
- **Active problems** (for the summaries): health tracking items with no end (or ending later) and lumps or wounds whose latest status is not removed, gone or closed. A log gives its title, note and how many events of each kind it has, with the date of the last one; a lump or wound, its status, description and latest size.
- **Short summary**: patient (name, species, breed, age, sex and neutered, chip), allergies, latest weight, current treatment (ongoing and about to start), active problems and relevant milestones.
- **Extended summary**: the same without the milestones, plus the **full timeline with each one's description** (and each treatment's repetition, doses and notes) and the **latest date per reminder type** (`lastDatesByType`; not treatments, already in the timeline, nor food).
- **Sharing**, in the app's current language: **as text** (the system share sheet, or copied to the clipboard where there is none) and **as PDF or on paper** through the phone's print window ("Save as PDF"): the printed page has a heading with the pet and the date, light colours and no app chrome; the file is named "Summary <pet> <date>".

### 5.4 Diet
Reached from the profile's **Diet** tile, which shows what the pet eats today and how much ("Food4Joe pork · 850 g a day"). The screen has two tabs, **Diet** and **Calendar**; the centre pet button switches pet and stays in the same tab.
- **Variant**: what a pet eats. Name, **grams per day** and foods with their mix percentage, which must add up to 100 %. Each food has its package size in grams and its package price, both **optional** (prices are often added later; the costs go on with what has a price and say what is left out). **Each flavour of a food is its own variant** ("Food4Joe chicken", "Food4Joe turkey"…), so the calendar can tell which one was eaten. **Duplicate (another flavour)** opens a new variant filled in from the current one. Typing a product already used for any pet fills its package and price.
- **Meals per day**: set per pet with − / + on the Diet tab. The daily amount is split among the meals as the owners like (e.g. 850 g as 2 × 425 g or 300 + 300 + 250 g). Changing the number of meals never moves what was recorded. When the grams of a variant change, a checkbox applies the same grams to the pet's other active variants.
- **Active and inactive**: inactive variants are not offered in the calendar but keep their history and can be reactivated. A variant that was never recorded in the calendar can be deleted; one that was can only be deactivated.
- **Short label and colour**: each variant gets a colour (by creation order, eight slots that exist in light and dark mode) and a short label taken from what tells the names apart: the words every name starts with are left out, then the initials of the rest, or its first two letters ("pollo" → Po, "toro y conejo" → TC). Repeated labels get a number. The label goes with the colour everywhere, so colour is never the only cue.
- **The day card** (top of the Diet tab, today by default, ‹ › for other days): what is eaten (with its label, or meal by meal when meals differ), the grams of the day and the number of meals, and the supplements of that day grouped by meal ("Meal 1: bone broth 60 g, chondroprotector 1 tablet, Omega 3 1 capsule"; the last meal says so) and "With no set meal". "Record what it eats from this day" opens the change sheet for that day.
- **Diet tab lists**: active variants (label, grams per day, cost per day or "no price" ("€0.45 a day without counting …" when only part of the mix has one), foods, **latest meal**, `lastVariantDate`) and supplements (their takes, amount per week, cost per day, and the next day it is given when not every day); inactive ones folded below each list. Then the average-cost table for the last 30 days, with a note below saying what it leaves out.
- **Monthly calendar** (Calendar tab): each day takes the colour and label of what was eaten, split along the diagonal when its meals differ, with one band of the same area per meal, from the top left corner in meal order (two halves with 2 meals, three bands with 3), and the labels of all of them; planned future days have a dashed border; changes show a short tag; the months slide. A legend lists the variants and changes of the month. Below, the **30-day summary**: % of the recorded meals per variant and meals with changes. (Digestive events will be overlaid from phase 5, shown as a time coincidence, not a cause.)
- **Tapping a day** opens a sheet: what is recorded that day, the changes that start that day (each can be deleted), from which meal, what it eats (active variants), an optional change, until when (**the next change**, **for N meals**, or, on past days, **until today**) and a note. A change that starts at the same meal as an existing one replaces it.
- **Changes** and their tags: Other food (**Other**), Smaller amount (**−**), Easy-to-digest (**ED**). (Spanish tags: Otra, −, FD.) "Split into 3" (**3×**) is no longer offered (the meals per day replace it) but old records keep showing it.
- **Segment model** (`DietSegment`, `resolveMeals`): each entry is a segment "from day D, meal M, until day E, meal N (or until a later change)". For each meal, the segment that starts latest (tie: recorded latest) and covers it wins. When a segment ends, **the previous one applies again**, so a few days' exception never requires rewriting the usual diet. The end is stored as a meal, not as a number of meals; ending at a day's last meal is stored as meal 6 ("the whole day"), so adding a meal later still falls inside it.
- **Cost** (`totalCost`): table with rows Food, Supplements and **Total**, and columns **per day, per week and per month**. It is always worked out **with the prices known so far**: rows that leave something out carry an **asterisk**, and the note below the table lists the products of each part without price or package size (only those eaten or given in the period).
  - Food (`foodCost`): average cost per day of the variants of the resolved meals in the period, excluding "other food" meals. Variants are alternatives, so one without its price is **left out of the average** instead of counting as free: the average is that of the meals whose variant has every price or, while there is none, that of the priced foods of the others. "—" when nothing is recorded or no price is known; the note also says when nothing is recorded.
  - Supplements (`supplementsDailyCost`): daily average of what is given each day, from the first day any of them is given. One without its price adds nothing. "—" when none of those given has a price.
  - Total: food + supplements, whichever of them is known. Per week = per day × 7; per month = per day × 30.44.
- **Supplements**, with the same concept as variants:
  - **Supplement**: product, free unit (capsule, tablet, g, ml, cm, sachet…; offered as suggestions), units per package and package price (both optional), and active or inactive.
  - **Dosages** (`SupplementDosage`): each period, from and to, has one or more **takes**: a dose, **with which meal** (the first, the last, every one, or no set meal) and **which days** (every day, every N days counted from the dosage's start, or some weekdays). For example Omega 3 "1 capsule with the last meal every day" plus "1 capsule with the first meal on Mon, Wed, Fri and Sun" (11 a week), or malt "1 cm, no set meal, every 2 days". A supplement's **history** is its list of dosages.
  - Changing the takes asks "New dosage from" (today by default): the current dosage closes the day before and a new one opens (`changeDosage`); from the day the current one started, it is just replaced. Deactivating the supplement closes the current dosage today; reactivating it opens a new one today with the last takes.
  - "Edit supplement" screen: product details, the current takes, the dosage history and status.

### 5.5 Health tracking
Two kinds of things: **logs** of events (digestive, respiratory, neurological, urinary and other) and **lumps and wounds** placed on the body. The screen (from the pet's profile, "Health tracking" tile with "N open") has a **drop-down** to see everything or one kind, the open logs, the body map with its list, and the finished logs. The Overview lists the open tracking of every pet.

- **Quick note** ("Note something" in the profile, "Note" in the tracking screens): a sheet with what usually happens in each type; **one tap notes it at the current time**. It goes to the pet's open log of that type (of several, the one started last) or, when there is none, opens a new one (`noteEvent`). The confirmation says where it went and offers to add details, undo it (with the log, if it was created for it) or note something else. It first shows the type of the pet's latest event. From a log's own screen, the note goes to that log. The same sheet leads to a new lump, wound or log, and to the full form for another date.
- **Log** (`HealthLog`): type, optional **title** ("Asthma"; without one it shows its type), start, end and note. It stays open until it is finished ("Finish" sets today as its end; "Reopen" removes it); a log finished today is no longer open. Its screen shows a chart, how many events of each kind there are, and the events, newest first.
- **Event** (`HealthLogEvent`): date (not in the future), optional time, what happened (one of `EVENT_SUBTYPES` for its type, or the user's own words), optional **duration** (e.g. of a seizure), note and documents. An event outside its log's dates stretches them. An event can be moved to another log of the same type.
- **Chart of events**: per month for the last 12 months, or everything since the first event: per month up to two years, per year beyond (`eventsPerPeriod`).
- **Lumps and wounds** share a single model, the **body mark** (`BodyMark` and `BodyMarkNote`):
  - **Mark details**: type (lump or wound), location on one of 4 views (left side, right side, from above and from below), detection date, initial size, description or cause, free-text treatment and documents.
  - **Editable type**: a lump that turns out to be a wound (or the other way round) can be changed; its notes take the closest status of the new type (`statusForKind`).
  - **Wound subtypes**: cut, scratch, bite, abrasion, burn, surgical, allergic reaction, self-inflicted or other.
  - **Location**: the user taps the silhouette (dog or cat, depending on the species) to place a point, then adjusts it by dragging it (or with the arrow keys), with zoom (buttons or two fingers, up to 4×) and, when zoomed in, by moving the drawing. The views from above and below say which side is left and right. Coordinates are stored relative (0–1) to the view. The silhouettes are original drawings in `src/lib/silhouettes.ts`; one already in use is never changed: a new drawing gets a new id (`dog-v2`), and a mark keeps the one it was placed on.
  - **Notes** (`BodyMarkNote`): date (not before the detection), text ("what was done and how it looks"), status, optional **size** (to see whether it grows: the mark shows "1 cm → 1.3 cm") and documents. **The mark's status is that of its latest note** (`bodyMarkStatus`).
  - **Statuses**: for wounds, open, healing and closed. For lumps, under observation, under study (for example, cytology sent), **benign** (known to be harmless, still there), removed and **gone** (it disappeared by itself). Without notes, the initial status is "open" or "under observation".
  - **Shared colours** (`MARK_COLOURS`, light and dark), always next to the status in words: red (open / under study), amber (healing / under observation), green (benign) and grey (closed / removed / gone). On the map each mark carries its number in the list below. The ones that are over are hidden until asked for.
- **Documents**: events, marks and notes can have links to their reports and results, as history entries do (§5.3).
- **Benign lumps** count as active problems in the summaries for the vet, but not in the profile's "N open" nor on the Overview.

### 5.6 Pet sitting
- Own menu in the bottom bar, with filters by pet (centre pet button, §4) and by arrangement, split into upcoming and past. A new sitting created while filtered by a pet comes with that pet selected; others can be added.
- **Record**: pets in care, arrangement (at home, stay elsewhere, or with us), sitter's name and contact, dates, **specific instructions** and **observations during the care**.
- The detail screen has a button to copy the instructions and send them to the sitter.

### 5.7 Backups and sync between two phones
- **Export**: produces a JSON file with `app`, `schemaVersion`, `exportedAt`, `deviceId`, `hash` (SHA-256 of the canonical content) and `tables`. It is saved to Drive or shared through the system menu.
- **Import**:
  1. Read and validate (`readFile`): format, app, version (newer versions are rejected; older ones are migrated), hash and validation of every record.
  2. Merge simulation (`planMerge`). Records are matched by UUID and the one with the latest `updatedAt` date wins. If both phones changed the same record since the last sync, it is a **conflict** and is shown so the user can choose.
  3. Consistency of the final state (`checkConsistency`). Errors block the import; warnings are shown.
  4. Summary before applying (new, updated, conflicts and warnings) and a choice between **Merge** and **Replace all** (the latter asks for confirmation).
  5. Applied in a single transaction, with an **automatic prior backup** so it can be undone (`apply`).
- **Soft delete**: records are never physically deleted. They are marked `deletedAt` so the deletion also reaches the other phone.

### 5.8 Language
- **Settings › Language**: Spanish (default) or English. The change applies immediately, without reloading.
- **Per phone**: the preference is stored in `meta.language` (`readLanguage` / `saveLanguage`). It is neither exported nor merged, so each person can use their own language.
- **Translated**: all interface text, labels for fixed values (types, statuses, subtypes, diet changes…), vet summaries and the text sent to Google Calendar. The short diet-change tags too: Otra/Other, −, 3×, FD/ED.
- **Not translated**: anything the user types (names, notes, custom types). The default pets are created with Spanish names and can be renamed in the profile.
- **Language-independent data**: the database and exported files store codes (`vaccine`, `healing`…), never translated text. A file exported in one language imports identically in the other.
- **Formats**: dates, numbers and amounts use `Intl` with the current language (`es-ES` or `en-GB`; amounts always in euros).
- **Implementation**: one dictionary per language (`src/i18n/es.ts` and `en.ts`) with the same keys. TypeScript forces English to have every Spanish key, and a test checks it too. No visible text is hard-coded in components.
- **Adding a language** later means adding a dictionary and its entry in `LANGUAGES`.

### 5.9 Appearance
- **Settings › Appearance**: System (default), Light or Dark. "System" follows the phone's or browser's light/dark setting and changes with it, without reloading.
- **Per phone**, like the language: stored in `meta.appearance` (`readAppearance` / `saveAppearance`), neither exported nor merged. It is mirrored in `localStorage` only so `index.html` can apply it before the first paint, avoiding a white flash in dark mode.
- **Every screen has both palettes**: the app palette and each pet's palette exist in light and dark (§4). Dark pet screens keep the pet's identity with a dark tinted background and a light accent.
- **Implementation**: colour tokens are CSS custom properties built with `light-dark()` from `src/lib/themes.ts`; the choice only changes `color-scheme` on the root element. The browser/status bar colour (`theme-color`) follows the current screen and mode.
- **Older browsers** without `light-dark()` (Chrome < 123, Safari < 17.5) show the light palette.

### 5.10 Compatibility between versions
Everything recorded in v1 must be recoverable in v2 and v3. Rules:
- **Every exported file carries `schemaVersion`**. A newer app accepts any older version; an older app rejects newer ones with a clear message.
- **Additive changes**, such as a new table or an optional field with a default, break nothing: tables missing from an older file are treated as empty.
- **Any other change** (renaming, changing the type of a field or making it required, splitting a table…) bumps `SCHEMA_VERSION` and adds a step to `MIGRATIONS` that converts version n into n+1. **Steps are never removed**: a v1 file is migrated by chaining steps up to the current version.
- **The local database** follows the same logic with Dexie versions (`db.version(n).upgrade(...)`), so updating the app never loses stored data.
- **Field names and enum values are never reused** with a different meaning. Record and pet ids are always preserved.
- **Compatibility tests**: before each schema change, a real exported file of the previous schema is kept as a sample (`samples/schema-1.json`…). Automated tests check that all of them import and validate in the current version, and that the phone's own database upgrades to the same records.
- **Schema 2** (phase 2 adjustments): reminders' `repeat` becomes `schedule` (none → once; every N → interval), with `startDate` (the earliest date known in the group: its next dates and completions), `endDate: null` and `time: null`; the text `customType` becomes a record in `reminderTypes`, referenced by `customTypeId`. So that both phones migrate to **exactly the same records** (and merging them changes nothing), each type's id is derived from its name (a UUID v8 from a hash of the lower-case name) and its dates are a fixed 2020-01-01; reminders keep their `updatedAt`. Both phones must be updated before syncing again; files exported before the update still import.
- **Schema 3** (before phase 3): the **Treatment** type and doses (`schedule` `hourly`, `reminders.nextTime`, `completions.scheduledTime`, both null until now). Reminders of an own type whose name means it ("Medicación", "Medicamentos", "Tratamiento"…, without accents or case) become Treatment, and that own type is deleted with its own `updatedAt` as deletion date; nothing else changes its timestamps, so both phones migrate to the same records again. `samples/schema-2.json` is kept as a fixture.
- **Schema 4** (reminders as in Google Calendar): `schedule` becomes `recurrence` + `onLate`, keeping how each series behaves: once → no repetition; every N (interval) → every N of its unit, **shifted**, with its day taken from the next date (weekday, day of the month, or day and month); weekly, monthly and yearly fixed dates and doses every N hours → the same rule, **skipped**. A reminder that does not repeat gets the default of its type. The end date stays (none without repetition), `endCount` is null and completions get `doneTime: null`. Timestamps are kept, so both phones migrate to the same records again. `samples/schema-3.json` is kept as a fixture.
- **Schema 5** (phase 4, diet): variants give **grams per day** (`gramsPerDay` = the old grams per meal × the pet's meals per day); segments end at a meal (`toDate`, `toMeal`) instead of lasting N meals (`meals`), counted with the pet's meals per day; package prices and sizes may be null; a dosage's `dose` × `timesPerDay` becomes a list of `takes`: with every meal when the times were the pet's meals, otherwise one take with no set meal carrying the daily amount, every N days when it was less than once a day. Timestamps are kept, so both phones migrate to the same records. `samples/schema-4.json` is kept as a fixture (the reminders of the schema-3 sample plus diet records in schema-4 shapes, which no screen could create).
- **Schema 6** (documents of the medical history): every `history` entry gets `documents`, an empty list. Timestamps are kept. `samples/schema-5.json` is kept as a fixture (the schema-4 sample migrated, plus history entries).
- **Schema 7** (phase 5, health tracking): logs get `title` and the types neurological and urinary; events, `durationSeconds` and `documents`; marks, `documents`; notes, `sizeMm` and `documents`; lumps, the statuses `benign` and `gone`. The new fields start empty and timestamps are kept. `samples/schema-6.json` is kept as a fixture (the schema-5 sample migrated, plus tracking records in schema-6 shapes, which no screen could create).
- **Merging across versions**: both phones must run the same app version to merge. If not, the app asks to update the one that is behind.
- **Google Drive test** (temporary: Settings → "Google Drive test", `src/lib/drive.ts`): checks, before building it, whether syncing through a shared folder can work: sign-in from the installed app, writing, and reading what the other phone writes later. The plan is **one fixed file per phone**, updated on each save, with each person choosing the other's file once. It uses the narrow `drive.file` permission, so the app only reaches the files it creates and the ones chosen in Google's picker. The test uses files without pet data; its settings stay on the phone (they are not exported) and the access token is only kept in memory.

## 6. Data model

The full definition is in `schema.ts`. Table overview:

| Table | Purpose |
|---|---|
| `pets` | Profile, species, palette (`theme`), order, `archived` and meals per day |
| `weights` | Weight records |
| `reminders`, `completions` | Reminders (repetition, what happens when late, start, end date or number of times, time; next date and, for doses, next dose time) and each completion (actual and scheduled date, dose time and time done; `skipped` for a skipped repetition) |
| `reminderTypes` | The user's own reminder types (name) |
| `history` | Medical milestones and treatments with a period, with the links to their documents |
| `dietVariants`, `variantFoods` | Diet variants (one per flavour, grams per day) and their food mix (optional package size and price) |
| `dietSegments` | What was or will be eaten, as segments from a meal to a meal (or open-ended) |
| `supplements`, `supplementDosages` | Supplements (active or inactive) and their dosage history; each dosage is a list of takes (dose, meal, days) |
| `photos` | Each pet's photo (base64, 512 px) |
| `healthLogs`, `healthLogEvents` | Logs (digestive, respiratory, neurological, urinary and other) and their events |
| `bodyMarks`, `bodyMarkNotes` | Lumps and wounds, with their notes |
| `sittings` | Pet sitting (several pets per record) |
| `policies`, `policyPeriods`, `expenses` | v2 |
| `labs`, `labParameters`, `labTests`, `labResults` | v2 |
| `meta` | `deviceId`, `lastSync`, `lastExport`, `language`, `appearance` (not exported) |

**Conventions**: UUID, `createdAt`, `updatedAt` and `deletedAt` on every record. Dates `YYYY-MM-DD`, amounts in euro cents, food in grams. Nothing derived is stored.

## 7. Development phases (v1)

| Phase | Content | Done when… |
|---|---|---|
| 0 | Project, PWA, Dexie, repository, themes, navigation, languages (es/en) and appearance (system/light/dark) with their selectors in Settings, seeding of the default pets, export and import with validation, merge and prior backup, migration structure | A file exported on one phone imports on the other and a cross edit merges correctly, with no duplicated pets; the interface switches language and light/dark mode instantly |
| 1 | Profile (edit details and photo), weight (individual and global) | The 5 pets with their details, photo and weights, with chart; the photo reaches the other phone on import |
| 2 | Reminders: form, list, filters, mark as done with shifting, skip a repetition, calendar, add to Google Calendar. Swipe the centre pet button to change pet (§4). Adjustments: fixed-date series, start and end dates, time of day, own types (schema 2); Overview with large photos; first tab "Profile". Then: doses several times a day, Treatment type shown as the profile's current treatment, calendar on the Overview, sliding months (schema 3). Then: reminders as in Google Calendar, a date that may repeat (usual options and custom: every N hours, days, weeks, months or years, weekdays, nth weekday, ending on a date or after N times) and, when it repeats, skipped or shifted when late (schema 4) | Completing late shifts a series that shifts; one that is skipped keeps its dates |
| 3 | History: entries, treatments from the Treatment reminders, ongoing treatments, filters, short and extended summaries shared as text or PDF. With it, reminder adjustments: Today highlighted and overdue ones set apart, Skip on every card (one-off reminders included), menus with a handle that close by dragging down or tapping outside | The extended summary shows descriptions and latest dates |
| 4 | Diet: variants (one per flavour, grams per day), meals per day, day card, calendar, change sheet, supplements with takes per meal and day, total cost with optional prices (schema 5) | An N-meal exception reverts to the previous variant on its own, and the total cost adds food and supplements |
| 5 | Health tracking: logs with events, quick note, chart, and lumps and wounds on body silhouettes with zoom and drag (schema 7) | Marks show on the 4 views with their status colour |
| 6 | Pet sitting | Instructions can be copied to send them |

Each phase adds its texts in both languages. At the end of each phase: export a backup and test on the phone with the installed PWA. Before any schema change, keep a real export of the current schema in `samples/` (see §5.10).

## 8. Next versions

### v2 (web)
- **Costs and insurance**: coverage with three states (covered, not covered or pending) plus the reimbursed amount. If the reimbursement is lower than the amount, it is shown as "partly covered". Summary with a "this pet / all pets" selector, and a policy with periods holding the yearly cost and the covered amount calculated from expenses.
- **Lab tests**: with the complexity already defined (catalogue with aliases and unit conversions, range per laboratory, normalised view, table by parameter group, and prompt-based import with preview).
- **Changes and suggestions** arising from real v1 usage.
- Imports v1 files without loss.

### v3 (APK)
- Packaged with Capacitor from the same code, with local notifications for reminders and better file access.
- Imports v1 and v2 files without loss.

## 9. Decisions taken
- Main food in grams; supplements in any unit.
- Supplements work like variants (active or inactive) and their cost is part of the total per day, week and month.
- Pet photos are uploaded from the profile and live in the database, not in the code.
- Svelte 5 + Vite + TypeScript, with hash routing.
- Code identifiers, stored values and the data model are always in English, even though the interface shows Spanish by default.
- Interface in Spanish (default) and English, chosen in Settings and stored per phone. Data stores codes, not translated text.
- Appearance: System (default), Light or Dark, chosen in Settings and stored per phone; every palette exists in both modes.
- English project name: "Pet Health Record"; repository `pet-health-record`. The repository's reference documentation is in English.
- No alternation percentages: the calendar decides what is eaten. Each flavour is its own variant, so the calendar records which one was eaten.
- A variant gives the grams per day; the pet's meals per day say how many meals there are now, and the owners split the amount as they like.
- Prices and package sizes are optional: the cost is worked out with those known and says which are missing.
- Wound treatment is free text; its progress is followed with notes.
- Reminders have no "advance notice". They repeat as in Google Calendar; whether a late one moves the series is a separate choice per reminder (skipped or shifted, by default from its type: treatments are skipped). A time of day is optional.
- Own reminder types are records (renamable), not free text.
- Doses every N hours count from a first dose. As treatments they are skipped by default (a dose not given is skipped and the next ones keep their times), but they can shift too.
- Treatment is a built-in type and the single source for current and ongoing treatments (profile, reminders and history). History entries of type Treatment only record treatments with no doses to follow.
- Vet summaries are shared as text or printed to PDF with the phone's print window (no PDF library: the app stays small and offline).
- No severity in events and no custom tracking types; an event can be written in the user's own words, and a log can have its own title.
- No active/resolved status in the history: active problems come from open tracking items and marks.
- One insurance policy per pet.
- 5 default pets with fixed ids created on the first run; afterwards pets can be added, edited (species and palette included), archived or deleted. Deleting is a soft delete that cascades to the pet's records, also on import. Species: cat or dog.
- Exported files can be imported in any later version.
- Navigation: a raised pet button in the middle of the bottom bar switches pets keeping the section and filters reminders and sittings; Home becomes "Overview".
- MIT licence (`LICENSE`).

## 10. Deploying to GitHub Pages

### Requirements
- A GitHub account. With a free account, **GitHub Pages only publishes public repositories**. The code will be visible, but your data will not, because it lives on each phone (photos too, in the database). A private repository with Pages requires GitHub Pro.

### Steps (one time)
1. On GitHub, **New repository**: name `pet-health-record`, public, no template.
2. Push the project: `git init`, `git add .`, `git commit -m "Phase 0"`, `git branch -M main`, `git remote add origin https://github.com/<your-user>/pet-health-record.git` and `git push -u origin main`. It can also be done from the website with **Add file › Upload files**.
3. In the repository, **Settings › Pages › Build and deployment › Source: GitHub Actions**.
4. The project includes `.github/workflows/deploy.yml` (below). Every pull request is type-checked, tested and built; every `push` to `main` is also published. Progress is shown in the **Actions** tab.
5. The app is available at `https://<your-user>.github.io/pet-health-record/`.
6. On each phone: open that address in **Chrome › ⋮ menu › Add to Home screen** (or "Install app"). From then on it works offline.

### Project settings that make it work
- `vite.config.ts`: `base: '/pet-health-record/'` (the repository name).
- `vite-plugin-pwa`: relative `scope` and `start_url` (`'./'`) so the installed app works in that sub-folder.
- Hash routing, so reloading a screen never returns a 404.

### `.github/workflows/deploy.yml`
```yaml
name: Build and deploy

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages-${{ github.ref }}
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run check
      - run: npm test
      - run: npm run build
      - uses: actions/configure-pages@v5
        if: github.event_name != 'pull_request'
      - uses: actions/upload-pages-artifact@v5
        if: github.event_name != 'pull_request'
        with:
          path: dist

  deploy:
    # Pull requests are only built and tested; pushes to main are published.
    if: github.event_name != 'pull_request'
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

### Updates
Whenever a new version is published, the installed app downloads it in the background and shows a "New version available · Update" prompt (`registerType: 'prompt'` in `vite-plugin-pwa`). Data is untouched by updates: the migrations in §5.10 handle schema changes.
