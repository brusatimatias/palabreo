import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseWhitelist, readWhitelists } from '../src/whitelists';

describe('parseWhitelist', () => {
  it('reads one word per line, skipping blanks and comments', () => {
    const text = '# Lunfardo\npibe\n\n  laburo  # work\nquerés\n';
    expect(parseWhitelist('es_AR', text)).toEqual({
      region: 'es_AR',
      forms: ['pibe', 'laburo', 'querés'],
    });
  });

  it.each([
    ['uppercase', 'Pibe'],
    ['too short', 'ya'],
    ['two words', 'mate cocido'],
  ])('rejects a %s line, naming the file and line', (_case, word) => {
    expect(() => parseWhitelist('es_AR', `pibe\n${word}`)).toThrow(`whitelist.es_AR.txt:2`);
  });
});

describe('readWhitelists', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'palabreo-whitelists-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('reads the files that exist, in region order', async () => {
    await writeFile(join(dir, 'whitelist.es_MX.txt'), 'ahorita\n');
    await writeFile(join(dir, 'whitelist.es_AR.txt'), 'pibe\n');
    await writeFile(join(dir, 'README.md'), '# not a whitelist');

    expect(await readWhitelists(dir)).toEqual([
      { region: 'es_AR', forms: ['pibe'] },
      { region: 'es_MX', forms: ['ahorita'] },
    ]);
  });

  it('rejects a file for an unknown region', async () => {
    await writeFile(join(dir, 'whitelist.es_XX.txt'), 'algo\n');
    await expect(readWhitelists(dir)).rejects.toThrow('whitelist.es_XX.txt');
  });

  it('returns nothing when the folder does not exist', async () => {
    expect(await readWhitelists(join(dir, 'missing'))).toEqual([]);
  });
});
