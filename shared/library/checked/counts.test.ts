// Double entry: every line in this folder was typed in from the maker's own page, without looking at the drawing. A slip in either shows up here.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Template } from '../../schema.ts';
import { GENERIC } from '../generic.ts';
import { LIBRARY } from '../index.ts';
import { sumUp } from './sum.ts';

const files = readdirSync(import.meta.dirname).filter((f) => f.endsWith('.ts') && f !== 'sum.ts' && !f.endsWith('.test.ts'));
const tables = await Promise.all(files.map(async (f) => [f, ((await import(/* @vite-ignore */ join(import.meta.dirname, f))) as { COUNTED: Record<string, string> }).COUNTED] as const));
const models = new Map(LIBRARY.map((t): [string, Template] => [t.id, t]));

describe.each(tables)('what the maker’s pages say is on them, %s', (_, counted) => {
  it.each(Object.entries(counted))('%s', (id, said) => expect(sumUp(models.get(id)!)).toBe(said));
});

it('has one line for every model with a maker, and none for anything else', () => {
  const said = tables.flatMap(([, counted]) => Object.keys(counted));
  expect(said.toSorted()).toEqual(LIBRARY.slice(GENERIC.length).map((t) => t.id).toSorted());
});
