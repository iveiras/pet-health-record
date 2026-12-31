import { describe, expect, it } from 'vitest';
import { appIdOf, DRIVE_SCOPE, multipart, NO_SETTINGS, parseCredentials, parseRedirect, signInUrl } from '../src/lib/drive';
import { href, parse, pickerModeOf, tabOf } from '../src/lib/router.svelte';

const ID = '123456789012-abc123def456.apps.googleusercontent.com';
const KEY = 'AIza' + 'Sy_example-0123456789abcdefghijklmn';

describe('Google Drive test', () => {
  it('finds the client ID and the key in whatever is pasted', () => {
    const both = { clientId: ID, apiKey: KEY };
    expect(parseCredentials(`${ID}\n${KEY}`)).toEqual(both);
    expect(parseCredentials(`Clave: ${KEY}, ID de cliente: ${ID}.`)).toEqual(both);
    expect(parseCredentials(ID)).toEqual({ clientId: ID, apiKey: '' });
    expect(parseCredentials('nada')).toEqual({ clientId: '', apiKey: '' });
    expect(appIdOf(ID)).toBe('123456789012');
  });

  it('asks only for the narrow permission, and only the first time which account', () => {
    const u = new URL(signInUrl({ ...NO_SETTINGS, clientId: ID }, 'https://iveiras.github.io/pet-health-record/', 'n1'));
    expect(Object.fromEntries(u.searchParams)).toEqual({ client_id: ID, redirect_uri: 'https://iveiras.github.io/pet-health-record/', response_type: 'token', scope: DRIVE_SCOPE, state: 'drive-test.n1' });
    expect(new URL(signInUrl({ ...NO_SETTINGS, clientId: ID, email: 'a@b.c' }, 'https://x/', 'n')).searchParams.get('login_hint')).toBe('a@b.c');
  });

  it("reads Google's answer in the address, only if this app asked for it", () => {
    const answer = `#state=drive-test.n1&access_token=tok&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(DRIVE_SCOPE)}`;
    expect(parseRedirect(answer, 'n1')).toEqual({ token: 'tok', seconds: 3599 });
    expect(parseRedirect(answer, 'n2')).toEqual({ error: 'state_mismatch' });
    expect(parseRedirect(answer, null)).toEqual({ error: 'state_mismatch' });
    expect(parseRedirect('#error=access_denied&state=drive-test.n1', 'n1')).toEqual({ error: 'access_denied' });
    expect(parseRedirect('#state=drive-test.n1&access_token=tok&expires_in=9&scope=other', 'n1')).toEqual({ error: 'scope_not_granted' });
    for (const h of ['', '#/', '#/settings/drive-test', '#/pet/1/health?state=drive-test']) expect(parseRedirect(h, 'n1'), h).toBeNull();
  });

  it('sends the name and folder of a new file with its content', () => {
    const parts = multipart('a.json', 'F1', '{"x":1}', 'B').split('--B');
    expect(parts).toHaveLength(4);
    expect(JSON.parse(parts[1].split('\r\n\r\n')[1])).toEqual({ name: 'a.json', parents: ['F1'], mimeType: 'application/json' });
    expect(parts[2].split('\r\n\r\n')[1].trim()).toBe('{"x":1}');
    expect(parts[3]).toBe('--');
  });

  it('is a settings screen', () => {
    const r = parse(href.driveTest);
    expect([r.name, tabOf(r), pickerModeOf(r)]).toEqual(['driveTest', 'settings', 'disabled']);
  });
});
