/**
 * Google Drive from the browser, without a server, with the narrowest permission (`drive.file`): the app
 * only reaches the files it creates and the ones chosen in Google's picker, by each person on their account.
 *
 * Trial phase: used only by the "Google Drive test" screen, with files that hold no pet data. The settings
 * live in this phone's localStorage (never exported); the access token, only in memory.
 */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'application/vnd.google-apps.folder';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

/* ───────── Settings ───────── */
export type DriveItem = { id: string; name: string };
export type DriveSettings = { clientId: string; apiKey: string; email: string; folder: DriveItem | null; mine: DriveItem | null; other: DriveItem | null };
export const NO_SETTINGS: DriveSettings = { clientId: '', apiKey: '', email: '', folder: null, mine: null, other: null };
const KEY = 'drive-test';

export function loadDriveSettings(): DriveSettings {
  try {
    return { ...NO_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...NO_SETTINGS };
  }
}
export function saveDriveSettings(s: DriveSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private mode: the test still works until the app is closed.
  }
}

/** Finds the client ID and the API key in whatever was pasted, in any order and with any text around them. */
export function parseCredentials(text: string): { clientId: string; apiKey: string } {
  const clientId = text.match(/\d+-[a-z0-9]+\.apps\.googleusercontent\.com/i)?.[0] ?? '';
  const apiKey = text.replace(clientId, ' ').match(/AIza[\w-]{30,}/)?.[0] ?? '';
  return { clientId, apiKey };
}
/** The project number, which the picker needs to give the app access to what is chosen, starts the client ID. */
export const appIdOf = (clientId: string) => clientId.split('-')[0];

/* ───────── Errors ───────── */
export class DriveError extends Error {
  constructor(
    /** What Google or the browser calls it: popup_closed, 403 accessNotConfigured, 404 notFound… */
    readonly code: string,
    message = code,
  ) {
    super(message);
  }
}

/* ───────── Access token ───────── */
let token: { value: string; until: number } | null = null;
export const signedIn = () => !!token && token.until > Date.now();
export const forgetToken = () => (token = null);
const keep = (value: string, seconds: number) => (token = { value, until: Date.now() + (seconds - 60) * 1000 });

const scripts = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
  let p = scripts.get(src);
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = Object.assign(document.createElement('script'), { src, async: true });
      s.onload = () => resolve();
      s.onerror = () => {
        scripts.delete(src);
        s.remove();
        reject(new DriveError('script_blocked', src));
      };
      document.head.append(s);
    });
    scripts.set(src, p);
  }
  return p;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Google's libraries come without types.
const g = () => (window as any).google;

/** To be called before the button can be pressed: the window must open during the tap itself. */
export async function prepareSignIn() {
  if (!g()?.accounts?.oauth2) await loadScript('https://accounts.google.com/gsi/client');
}

/** Way 1: Google's window over the app. */
export function signInWithPopup(s: DriveSettings): Promise<void> {
  return new Promise((resolve, reject) => {
    g()
      .accounts.oauth2.initTokenClient({
        client_id: s.clientId,
        scope: DRIVE_SCOPE,
        login_hint: s.email || undefined,
        callback: (r: { access_token?: string; expires_in?: string | number; error?: string; error_description?: string; scope?: string }) => {
          if (!r.access_token) return reject(new DriveError(r.error ?? 'no_token', r.error_description));
          if (r.scope && !r.scope.includes(DRIVE_SCOPE)) return reject(new DriveError('scope_not_granted'));
          keep(r.access_token, Number(r.expires_in));
          resolve();
        },
        error_callback: (e: { type?: string; message?: string }) => reject(new DriveError(e.type ?? 'popup_error', e.message)),
      })
      .requestAccessToken({ prompt: '' }); // asks for consent only the first time
  });
}

const STATE = 'drive-test';
export const redirectUri = () => location.origin + location.pathname;
/** Way 2: the app itself goes to Google and comes back with the token after the #. */
export function signInUrl(s: DriveSettings, redirect: string, nonce: string) {
  const q = new URLSearchParams({ client_id: s.clientId, redirect_uri: redirect, response_type: 'token', scope: DRIVE_SCOPE, state: `${STATE}.${nonce}` });
  if (s.email) q.set('login_hint', s.email);
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}
export function signInWithRedirect(s: DriveSettings) {
  const nonce = crypto.randomUUID();
  sessionStorage.setItem(STATE, nonce);
  location.assign(signInUrl(s, redirectUri(), nonce));
}

export type RedirectResult = { token: string; seconds: number } | { error: string };
/** Reads the answer Google leaves after the # (null: it is one of the app's own addresses). */
export function parseRedirect(hash: string, nonce: string | null): RedirectResult | null {
  if (hash.startsWith('#/') || !hash.includes(`state=${STATE}`)) return null;
  const q = new URLSearchParams(hash.slice(1));
  if (!nonce || q.get('state') !== `${STATE}.${nonce}`) return { error: 'state_mismatch' };
  const value = q.get('access_token');
  if (!value) return { error: q.get('error') ?? 'no_token' };
  return q.get('scope')?.includes(DRIVE_SCOPE) ? { token: value, seconds: Number(q.get('expires_in')) } : { error: 'scope_not_granted' };
}

let returned: 'ok' | string | null = null;
/** At startup, before the router reads the address: keeps the token and removes it from the address bar. */
export function captureRedirect() {
  const r = parseRedirect(location.hash, sessionStorage.getItem(STATE));
  if (!r) return;
  sessionStorage.removeItem(STATE);
  if ('token' in r) keep(r.token, r.seconds);
  returned = 'error' in r ? r.error : 'ok';
  history.replaceState(null, '', '#/settings/drive-test');
}
/** How the last trip to Google ended ('ok' or an error), once. */
export function takeRedirectOutcome() {
  const r = returned;
  returned = null;
  return r;
}

/* ───────── Drive API ───────── */
async function call(url: string, init: RequestInit = {}): Promise<Response> {
  if (!signedIn()) throw new DriveError('signed_out');
  let r: Response;
  try {
    r = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token!.value}` } });
  } catch (e) {
    throw new DriveError('network', (e as Error).message);
  }
  if (r.ok) return r;
  if (r.status === 401) forgetToken();
  const body = await r.json().catch(() => null);
  throw new DriveError(`${r.status} ${body?.error?.errors?.[0]?.reason ?? ''}`.trim(), body?.error?.message);
}
const ALL = 'supportsAllDrives=true';

export const accountEmail = async (): Promise<string> => (await (await call(`${API}/about?fields=user(emailAddress)`)).json()).user?.emailAddress ?? '';

export const canWriteIn = async (folderId: string): Promise<boolean> =>
  !!(await (await call(`${API}/files/${folderId}?fields=capabilities(canAddChildren)&${ALL}`)).json()).capabilities?.canAddChildren;

/** The files of the folder this app can see on this account. */
export async function listFolder(folderId: string): Promise<DriveItem[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  return (await (await call(`${API}/files?q=${q}&fields=files(id,name)&includeItemsFromAllDrives=true&${ALL}`)).json()).files ?? [];
}

export function multipart(name: string, folderId: string, content: string, boundary: string) {
  const part = (type: string, body: string) => `--${boundary}\r\nContent-Type: ${type}; charset=UTF-8\r\n\r\n${body}\r\n`;
  return part('application/json', JSON.stringify({ name, parents: [folderId], mimeType: 'application/json' })) + part('application/json', content) + `--${boundary}--`;
}
export async function createFile(name: string, folderId: string, content: string): Promise<DriveItem> {
  const boundary = `phr-${crypto.randomUUID()}`;
  const r = await call(`${UPLOAD}?uploadType=multipart&fields=id,name&${ALL}`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart(name, folderId, content, boundary),
  });
  return r.json();
}
export async function updateFile(id: string, content: string): Promise<DriveItem> {
  const r = await call(`${UPLOAD}/${id}?uploadType=media&fields=id,name&${ALL}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: content });
  return r.json();
}
export const readFile = async (id: string): Promise<string> => (await call(`${API}/files/${id}?alt=media&${ALL}`, { cache: 'no-store' })).text();

/* ───────── Google's picker ───────── */
async function preparePicker() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  if (g()?.picker) return;
  await loadScript('https://apis.google.com/js/api.js');
  await new Promise<void>((resolve, reject) => w.gapi.load('picker', { callback: resolve, onerror: () => reject(new DriveError('picker_blocked')) }));
}

/** Lets the person choose a folder, or a JSON file (starting in `folderId`). Null when they cancel. */
export async function pick(s: DriveSettings, what: 'folder' | 'file', locale: string): Promise<DriveItem | null> {
  if (!signedIn()) throw new DriveError('signed_out');
  await preparePicker();
  const p = g().picker;
  const view = () => {
    const v = new p.DocsView(what === 'folder' ? p.ViewId.FOLDERS : p.ViewId.DOCS).setIncludeFolders(true).setMode(p.DocsViewMode.LIST);
    return what === 'folder' ? v.setSelectFolderEnabled(true).setMimeTypes(FOLDER) : v.setMimeTypes('application/json');
  };
  return new Promise((resolve, reject) => {
    const b = new p.PickerBuilder()
      .setOAuthToken(token!.value)
      .setAppId(appIdOf(s.clientId))
      .setOrigin(location.origin)
      .setLocale(locale.slice(0, 2))
      .setSize(Math.min(innerWidth, 1051), Math.min(innerHeight, 650))
      .addView(what === 'file' && s.folder ? view().setParent(s.folder.id) : view())
      .addView(view().setOwnedByMe(false)) // shared with me
      .setCallback((d: { action: string; docs?: DriveItem[] }) => {
        if (d.action === p.Action.PICKED && d.docs?.[0]) resolve({ id: d.docs[0].id, name: d.docs[0].name });
        else if (d.action === p.Action.CANCEL) resolve(null);
        else if (d.action === 'error') reject(new DriveError('picker_error'));
      });
    if (s.apiKey) b.setDeveloperKey(s.apiKey);
    b.build().setVisible(true);
  });
}
