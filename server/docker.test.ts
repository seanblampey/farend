// The guide has people make backups in this folder, and Docker takes a copy of the folder before it builds anything.
import { readFileSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';
import { expect, it } from 'vitest';

const read = (file: string): string => readFileSync(join(import.meta.dirname, '..', file), 'utf8');

it('is never sent the data, or a backup of it', () => {
  const left = read('.dockerignore').split('\n').filter((line) => line && !line.startsWith('#'));
  const made = read('docs/RUNNING.md').match(/[\w-]+\.tar(\.gz)?\b/g) ?? [];
  expect(made).toContain('farend-backup.tar.gz');
  expect(['data', 'data-old', ...made].filter((name) => !left.some((pattern) => matchesGlob(name, pattern)))).toEqual([]);
});
