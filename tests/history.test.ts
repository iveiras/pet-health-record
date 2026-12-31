import { describe, expect, it } from 'vitest';
import { en } from '../src/lib/i18n/en';
import { es, type MessageKey } from '../src/lib/i18n/es';
import { currentText, itemDetail, patientLine, problemText, summaryText, whenText } from '../src/lib/historyText';
import {
  activeProblems,
  openProblems,
  cleanHistoryInput,
  completeCard,
  completeFixed,
  historyErrors,
  historyTimeline,
  HistoryEntry,
  newRecord,
  petSummary,
  planReminderSave,
  PREDEFINED_PETS,
  reminderCards,
  seedPets,
  treatmentPeriods,
  type BodyMark,
  type Completion,
  type HealthLog,
  type HistoryInput,
  type Reminder,
  type ReminderDef,
  type Tables,
} from '../src/lib/schema';

const [G1, , , P1, P2] = PREDEFINED_PETS.map((p) => p.id);
const ORDER = PREDEFINED_PETS.map((p) => p.id);
const DAY = '2026-12-15';
const translator = (dict: Record<MessageKey, string>) => (k: MessageKey, p: Record<string, string | number> = {}) =>
  dict[k].replace(/\{(\w+)\}/g, (_, n) => String(p[n]));
const tEs = translator(es);

const def = (over: Partial<ReminderDef>): ReminderDef => ({
  name: 'x',
  type: 'treatment',
  customTypeId: null,
  notes: '',
  recurrence: { unit: 'days', every: 1 },
  onLate: 'skip',
  startDate: '2026-12-10',
  endDate: null,
  endCount: null,
  time: null,
  nextDate: '2026-12-10',
  ...over,
});
const entry = (over: Partial<HistoryInput> & { deletedAt?: string }): HistoryEntry =>
  HistoryEntry.parse({
    ...newRecord(),
    petId: P1,
    date: '2026-11-14',
    endDate: null,
    type: 'consultation',
    title: 'x',
    dosage: '',
    description: '',
    clinic: '',
    documents: [],
    relevant: false,
    ...over,
  });

/** A pet's world: three treatment series (ongoing, finished, about to start), a vaccine done, some entries. */
function world() {
  const reminders: Reminder[] = [];
  const completions: Completion[] = [];
  const add = (d: ReminderDef, pets = [P1]) => {
    const rs = planReminderSave(d, pets, null, []);
    reminders.push(...rs);
    return reminderCards(rs, ORDER)[0];
  };
  const swap = (rs: Reminder[]) => rs.forEach((u) => (reminders[reminders.findIndex((r) => r.id === u.id)] = u));
  add(def({ name: 'Antibiótico', recurrence: { unit: 'hours', every: 12 }, time: '08:00', nextTime: '08:00', endDate: '2026-12-17', notes: 'Con comida' }));
  const anti = add(def({ name: 'Antiinflamatorio', startDate: '2026-11-14', nextDate: '2026-11-14', endCount: 2 }));
  const f = completeFixed(anti, [P1], ['2026-11-14', '2026-11-15'], false, '', '2026-11-15');
  swap(f.reminders);
  completions.push(...f.completions);
  add(def({ name: 'Colirio', startDate: '2026-12-20', nextDate: '2026-12-20' }));
  const vac = add(def({ name: 'Vacuna anual', type: 'vaccine', recurrence: { unit: 'years', every: 1, month: 3, day: 12 }, onLate: 'shift', startDate: '2026-03-12', nextDate: '2026-03-12' }));
  const v = completeCard(vac, [P1], '2026-03-14');
  swap(v.reminders);
  completions.push(...v.completions);
  add(def({ name: 'Pastilla de Perro 2' }), [P2]);
  const history = [
    entry({ type: 'surgery', title: 'Extracción de bulto', date: '2026-11-14', clinic: 'Clínica Sur', description: 'Bulto de 8 mm.\nSe envía a citología.', relevant: true }),
    entry({ type: 'test', title: 'Analítica completa', date: '2026-10-28' }),
    entry({ type: 'treatment', title: 'Dieta gastrointestinal', date: '2026-12-01', endDate: '2026-12-31', dosage: '2 tomas al día' }),
    entry({ title: 'Borrada', deletedAt: '2026-12-02T10:00:00.000Z' }),
    entry({ title: 'De otro', petId: P2 }),
  ];
  return { reminders, completions, history };
}

describe('treatments are the Treatment reminders, seen as periods', () => {
  it('takes every series of the pet: ongoing, finished at its last completion, about to start', () => {
    const { reminders, completions } = world();
    const ps = treatmentPeriods(reminders, completions, P1, DAY).map((p) => [p.reminder.name, p.start, p.end, p.ongoing, p.upcoming, p.done, p.skipped]);
    expect(ps).toEqual([
      ['Antibiótico', '2026-12-10', '2026-12-17', true, false, 0, 0],
      ['Antiinflamatorio', '2026-11-14', '2026-11-15', false, false, 2, 0],
      ['Colirio', '2026-12-20', null, false, true, 0, 0],
    ]);
  });

  it('mixes them with the entries, newest first, and lists what is in course', () => {
    const { reminders, completions, history } = world();
    const { timeline, current } = historyTimeline(history, reminders, completions, P1, DAY);
    const name = (i: (typeof timeline)[number]) => (i.kind === 'entry' ? i.entry.title : i.reminder.name);
    expect(timeline.map(name)).toEqual(['Antibiótico', 'Dieta gastrointestinal', 'Extracción de bulto', 'Antiinflamatorio', 'Analítica completa']);
    expect(timeline.map((i) => i.type)).toEqual(['treatment', 'treatment', 'surgery', 'treatment', 'test']);
    expect(current.map(name)).toEqual(['Dieta gastrointestinal', 'Antibiótico', 'Colirio']); // ongoing, then about to start
    expect(historyTimeline(history, reminders, completions, G1, DAY).timeline).toEqual([]);
  });
});

describe('active problems', () => {
  const base = { ...newRecord(), petId: P1 };
  const log = (over: Partial<HealthLog>): HealthLog => ({ ...base, id: crypto.randomUUID(), type: 'digestive', title: '', startDate: '2026-12-01', endDate: null, note: '', ...over });
  const mark = (over: Partial<BodyMark>): BodyMark => ({
    ...base,
    id: crypto.randomUUID(),
    kind: 'lump',
    subtype: null,
    template: 'dog-v1',
    view: 'left',
    x: 0.5,
    y: 0.5,
    detectedDate: '2026-11-03',
    initialSizeMm: null,
    description: '',
    treatment: '',
    documents: [],
    ...over,
  });

  it('are open health logs and body marks not removed or closed', () => {
    const lump = mark({ description: 'Costado izquierdo' });
    const removed = mark({ detectedDate: '2026-10-01' });
    const gone = mark({ detectedDate: '2026-10-02' });
    const benign = mark({ detectedDate: '2026-10-03', description: 'Lipoma en el pecho', initialSizeMm: 8 });
    const epilepsy = log({ type: 'neurological', title: 'Epilepsia', startDate: '2021-07-29' });
    const seizure = (date: string) => ({ ...newRecord(), healthLogId: epilepsy.id, date, time: null, subtype: 'seizure', durationSeconds: 60, note: '', documents: [] });
    const wound = mark({ kind: 'wound', subtype: 'cut', detectedDate: '2026-12-10' });
    const t = {
      healthLogs: [log({ note: 'Heces blandas' }), log({ endDate: '2026-12-05' }), log({ endDate: DAY }), log({ petId: P2 }), epilepsy],
      healthLogEvents: [seizure('2026-02-01'), seizure('2026-03-31'), { ...seizure('2026-04-01'), deletedAt: '2026-04-02T10:00:00.000Z' }],
      bodyMarks: [lump, removed, gone, benign, wound],
      bodyMarkNotes: [
        { ...newRecord(), bodyMarkId: lump.id, date: '2026-11-20', text: 'Igual', status: 'study' as const, sizeMm: 13, documents: [] },
        { ...newRecord(), bodyMarkId: removed.id, date: '2026-11-14', text: 'Fuera', status: 'removed' as const, sizeMm: null, documents: [] },
        { ...newRecord(), bodyMarkId: gone.id, date: '2026-11-14', text: 'Ya no está', status: 'gone' as const, sizeMm: null, documents: [] },
        { ...newRecord(), bodyMarkId: benign.id, date: '2026-11-14', text: 'Lipoma', status: 'benign' as const, sizeMm: null, documents: [] },
      ],
    };
    const ps = activeProblems(t, P1, DAY);
    expect(openProblems(t, P1, DAY)).toHaveLength(ps.length - 1); // without the harmless one
    expect(ps.map((p) => problemText(p, tEs, 'es-ES'))).toEqual([
      'Herida · abierta · desde el 10 dic 2026',
      'Seguimiento digestivo · Heces blandas · desde el 1 dic 2026',
      'Bulto · en estudio · Costado izquierdo · 1,3 cm · desde el 3 nov 2026',
      'Bulto · benigno · Lipoma en el pecho · 0,8 cm · desde el 3 oct 2026',
      'Epilepsia (seguimiento neurológico) · desde el 29 jul 2021 · 2 × convulsión, última vez el 31 mar 2026',
    ]);
  });
});

describe('summaries for the vet', () => {
  const pet = { ...seedPets([]).find((p) => p.id === P1)!, breed: 'Labrador', birthDate: '2020-06-01', neutered: true, microchip: '941000', allergies: '' };
  const tables = () => {
    const w = world();
    const weight = (date: string, kg: number) => ({ ...newRecord(), petId: P1, date, kg, note: '' });
    return {
      ...w,
      weights: [weight('2026-10-01', 24), weight('2026-12-01', 24.5)],
      healthLogs: [],
      healthLogEvents: [],
      bodyMarks: [],
      bodyMarkNotes: [],
    } as unknown as Pick<Tables, 'weights' | 'reminders' | 'completions' | 'history' | 'healthLogs' | 'healthLogEvents' | 'bodyMarks' | 'bodyMarkNotes'>;
  };

  it('gather the profile, what is in course, the relevant milestones, the latest weight and the latest dates', () => {
    const s = petSummary(tables(), pet, DAY);
    expect(s.latestWeight?.kg).toBe(24.5);
    expect(s.milestones.map((i) => i.entry.title)).toEqual(['Extracción de bulto']);
    expect(s.lastDates).toEqual([['vaccine', '2026-03-14']]);
    expect(patientLine(pet, tEs, DAY)).toBe('Perro 1 · Perro · Labrador · 6 años · Macho esterilizado · Chip 941000');
    expect(s.current.map((i) => currentText(i, tEs, 'es-ES'))).toEqual([
      'Dieta gastrointestinal · 2 tomas al día · hasta el 31 dic 2026',
      'Antibiótico · Cada 12 horas · 08:00 y 20:00 · hasta el 17 dic 2026',
      'Colirio · Cada día · empieza el 20 dic 2026',
    ]);
  });

  it('say when each thing was, and how a treatment series went', () => {
    const { timeline } = petSummary(tables(), pet, DAY);
    expect(timeline.map((i) => whenText(i, tEs, 'es-ES'))).toEqual([
      '10 dic → 17 dic 2026',
      '1 dic → 31 dic 2026',
      '14 nov 2026',
      '14 nov → 15 nov 2026',
      '28 oct 2026',
    ]);
    expect(whenText({ kind: 'treatment', start: '2025-12-20', end: null }, tEs, 'es-ES')).toBe('desde el 20 dic 2025');
    expect(whenText({ kind: 'treatment', start: '2025-12-20', end: '2026-01-10' }, tEs, 'es-ES')).toBe('20 dic 2025 → 10 ene 2026');
    expect(itemDetail(timeline[3], tEs, 'es-ES')).toBe('Cada día · 2 hechas');
    expect(itemDetail(timeline[2], tEs, 'es-ES')).toBe('Clínica Sur');
  });

  it('are shared as plain text, short or extended, in the app language', () => {
    const s = petSummary(tables(), pet, DAY);
    const short = summaryText(s, false, tEs, 'es-ES', new Map(), DAY);
    expect(short.split('\n')).toEqual([
      'Resumen médico de Perro 1',
      'A 15 dic 2026',
      '',
      'Paciente: Perro 1 · Perro · Labrador · 6 años · Macho esterilizado · Chip 941000',
      'Alergias: —',
      'Último peso: 24,5 kg (1 dic 2026)',
      '',
      'Tratamiento actual:',
      '- Dieta gastrointestinal · 2 tomas al día · hasta el 31 dic 2026',
      '- Antibiótico · Cada 12 horas · 08:00 y 20:00 · hasta el 17 dic 2026',
      '- Colirio · Cada día · empieza el 20 dic 2026',
      '',
      'Problemas activos:',
      '—',
      '',
      'Hitos relevantes:',
      '- 14 nov 2026 · Cirugía · Extracción de bulto',
    ]);
    const ext = summaryText(s, true, tEs, 'es-ES', new Map(), DAY).split('\n');
    expect(ext).toContain('- 10 dic → 17 dic 2026 · Tratamiento · Antibiótico (En curso)');
    expect(ext).toContain('  Con comida');
    expect(ext.slice(ext.indexOf('- 14 nov 2026 · Cirugía · Extracción de bulto'), ext.indexOf('- 14 nov 2026 · Cirugía · Extracción de bulto') + 4)).toEqual([
      '- 14 nov 2026 · Cirugía · Extracción de bulto',
      '  Clínica Sur',
      '  Bulto de 8 mm.',
      '  Se envía a citología.',
    ]);
    expect(ext.slice(-2)).toEqual(['Últimas fechas (de los recordatorios):', '- Vacuna: 14 mar 2026']);
    expect(ext).not.toContain('Hitos relevantes:');
    const english = summaryText(s, false, translator(en), 'en-GB', new Map(), DAY);
    expect(english.split('\n').slice(0, 4)).toEqual(['Medical summary of Perro 1', 'As of 15 Dec 2026', '', 'Patient: Perro 1 · Dog · Labrador · 6 years · Neutered male · Chip 941000']);
  });
});

describe('history entries', () => {
  const input = (over: Partial<HistoryInput> = {}): HistoryInput => ({
    petId: P1,
    date: '2026-12-01',
    endDate: '2026-12-09',
    type: 'consultation',
    title: '  Revisión  ',
    dosage: ' 1 al día ',
    description: ' Bien ',
    clinic: '',
    relevant: false,
    documents: [],
    ...over,
  });

  it('keep the end and the dosage only for treatments, trimmed', () => {
    expect(cleanHistoryInput(input())).toMatchObject({ title: 'Revisión', endDate: null, dosage: '', description: 'Bien' });
    expect(cleanHistoryInput(input({ type: 'treatment' }))).toMatchObject({ endDate: '2026-12-09', dosage: '1 al día' });
    expect(cleanHistoryInput(input({ type: 'treatment', endDate: '' as unknown as null }))).toMatchObject({ endDate: null });
  });

  it('keep the links to their documents, cleaned', () => {
    const url = 'https://drive.google.com/file/d/abc/view?usp=drive_link';
    const documents = [
      { name: ' Bioquímica ', url: ` ${url} ` },
      { name: '', url: `Informe.pdf ${url}` }, // shared from Drive with the file's name
      { name: '', url: '' },
    ];
    expect(historyErrors(input({ documents }), DAY).documents).toBe(false);
    expect(cleanHistoryInput(input({ documents })).documents).toEqual([
      { name: 'Bioquímica', url },
      { name: '', url },
    ]);
  });

  it('accept only https links, and no name without its link', () => {
    for (const url of ['drive', 'http://drive.google.com/x', 'javascript:alert(1)', 'https://', 'https:///x'])
      expect(historyErrors(input({ documents: [{ name: '', url }] }), DAY).documents, url).toBe(true);
    expect(historyErrors(input({ documents: [{ name: 'Informe', url: ' ' }] }), DAY).documents).toBe(true);
    expect(HistoryEntry.shape.documents.safeParse([{ name: '', url: 'javascript:alert(1)' }]).success).toBe(false);
  });

  it('need a title, a date not in the future and an end not before the start', () => {
    expect(historyErrors(input(), DAY)).toEqual({ title: false, date: false, end: false, documents: false });
    expect(historyErrors(input({ title: ' ', date: '2026-12-16' }), DAY)).toMatchObject({ title: true, date: true });
    expect(historyErrors(input({ type: 'treatment', endDate: '2026-11-30' }), DAY).end).toBe(true);
    expect(historyErrors(input({ type: 'treatment', endDate: '2027-01-30' }), DAY).end).toBe(false); // a treatment may end later
  });
});

describe('history in the database', async () => {
  const { deleteHistoryEntry, deletePet, getHistoryEntry, initData, saveHistoryEntry } = await import('../src/lib/data');
  const S = await import('../src/lib/schema');
  const { db } = S;

  it('creates, edits and deletes entries, and they go with their pet', async () => {
    await db.transaction('rw', db.tables, async () => {
      for (const tb of db.tables) await tb.clear();
    });
    await initData();
    const id = await saveHistoryEntry({ petId: P1, date: '2026-12-01', endDate: null, type: 'diagnosis', title: 'Otitis', dosage: '', description: '', clinic: 'Sur', relevant: true, documents: [{ name: 'Informe', url: 'https://drive.google.com/file/d/abc/view' }] });
    const first = (await getHistoryEntry(id))!;
    expect(first).toMatchObject({ title: 'Otitis', relevant: true, deletedAt: null });
    await new Promise((r) => setTimeout(r, 5));
    await saveHistoryEntry({ ...first, title: 'Otitis externa', type: 'treatment', endDate: '2026-12-10', dosage: 'Gotas' }, id);
    const edited = (await getHistoryEntry(id))!;
    expect(edited).toMatchObject({ title: 'Otitis externa', endDate: '2026-12-10', dosage: 'Gotas', createdAt: first.createdAt });
    expect(edited.updatedAt > first.updatedAt).toBe(true);
    await deleteHistoryEntry(id);
    expect(await getHistoryEntry(id)).toBeUndefined();
    expect((await db.history.get(id))!.deletedAt).not.toBeNull();

    const other = await saveHistoryEntry({ petId: P2, date: '2026-12-01', endDate: null, type: 'vaccine', title: 'Rabia', dosage: '', description: '', clinic: '', relevant: false, documents: [] });
    await deletePet(P2);
    expect(await getHistoryEntry(other)).toBeUndefined();
    expect(S.checkConsistency(await S.readAll()).filter((p) => p.level === 'error')).toEqual([]);
  });
});
