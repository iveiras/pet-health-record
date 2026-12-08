import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { en } from '../src/lib/i18n/en';
import { es } from '../src/lib/i18n/es';
import { SCHEMAS } from '../src/lib/schema';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('dictionaries', () => {
  it('have the same keys', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
  });
  it('have the same placeholders in every message', () => {
    for (const k of Object.keys(es) as (keyof typeof es)[]) expect(placeholders(en[k]), k).toEqual(placeholders(es[k]));
  });
  it('have no empty messages', () => {
    for (const [k, v] of [...Object.entries(es), ...Object.entries(en)]) expect(v.trim(), k).not.toBe('');
  });
  it('translate every message key used by the schema', () => {
    const src = readFileSync(new URL('../src/lib/schema.ts', import.meta.url), 'utf8');
    const used = new Set([...src.matchAll(/'((?:check|import)\.[a-zA-Z]+)'/g)].map((m) => m[1]));
    expect(used.size).toBeGreaterThan(10);
    for (const k of used) expect(es, k).toHaveProperty([k]);
  });
  it('name every table', () => {
    for (const t of Object.keys(SCHEMAS)) expect(es, t).toHaveProperty([`table.${t}`]);
  });
});
