// Step 1 of the pipeline (§6.3): download the pinned sources into data/, verify their hashes
// and extract each country's .dic/.aff. Files already in place are reused, so later runs work
// offline; delete data/ to start over.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RegionCode } from '@palabreo/shared';
import { unzipSync } from 'fflate';
import {
  FREQUENCY_WORDS_COMMIT,
  FREQUENCY_WORDS_SOURCE,
  RLA_ES_SOURCES,
  RLA_ES_VERSION,
  type RlaEsSource,
} from './sources';

export const DATA_DIR = fileURLToPath(new URL('../data', import.meta.url));

export type HunspellFiles = { region: RegionCode; dic: string; aff: string };

export type DownloadedSources = {
  /** Extracted Hunspell files per country, in REGION_CODES order. */
  hunspell: HunspellFiles[];
  /** FrequencyWords list ("word count" per line). */
  frequencyList: string;
};

const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');

/** Writes through a temporary file, so an interrupted run never leaves a half-written file. */
async function writeAtomically(path: string, data: Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.partial`;
  await writeFile(temporary, data);
  await rename(temporary, path);
}

/** Returns the file at `path` if its hash matches, downloading it first when needed. */
export async function fetchVerified(
  url: string,
  expectedSha256: string,
  path: string,
): Promise<Uint8Array> {
  if (existsSync(path)) {
    const cached = new Uint8Array(await readFile(path));
    if (sha256(cached) === expectedSha256) return cached;
    console.warn(`  ${path} doesn't match its pinned hash: downloading it again.`);
  }

  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
  const data = new Uint8Array(await response.arrayBuffer());
  const actual = sha256(data);
  if (actual !== expectedSha256) {
    throw new Error(
      `SHA-256 mismatch for ${url}\n  expected ${expectedSha256}\n  got      ${actual}\n` +
        'The upstream file changed: review it and update the pin in src/sources.ts.',
    );
  }
  await writeAtomically(path, data);
  return data;
}

async function downloadRegion(source: RlaEsSource): Promise<HunspellFiles> {
  const dir = join(DATA_DIR, 'rla-es', RLA_ES_VERSION);
  const files = {
    region: source.region,
    dic: join(dir, `${source.region}.dic`),
    aff: join(dir, `${source.region}.aff`),
  };

  const xpi = await fetchVerified(source.url, source.sha256, join(dir, `${source.region}.xpi`));
  // Extract on every run: it's cheap, and the files always match the verified archive.
  const entries = unzipSync(xpi, {
    filter: (file) => file.name === source.dicEntry || file.name === source.affEntry,
  });
  const dic = entries[source.dicEntry];
  const aff = entries[source.affEntry];
  if (!dic || !aff) {
    throw new Error(`${source.region}.xpi lacks ${source.dicEntry} or ${source.affEntry}`);
  }
  await writeAtomically(files.dic, dic);
  await writeAtomically(files.aff, aff);
  return files;
}

/** Downloads (or reuses) every pinned source and returns where the files are. */
export async function downloadSources(): Promise<DownloadedSources> {
  console.log(
    `Sources: RLA-ES ${RLA_ES_VERSION}, FrequencyWords ${FREQUENCY_WORDS_COMMIT.slice(0, 7)}`,
  );

  const hunspell = await Promise.all(RLA_ES_SOURCES.map(downloadRegion));
  console.log(`  RLA-ES: ${hunspell.length} countries ready`);

  const frequencyList = join(DATA_DIR, 'frequency-words', 'es_full.txt');
  await fetchVerified(FREQUENCY_WORDS_SOURCE.url, FREQUENCY_WORDS_SOURCE.sha256, frequencyList);
  console.log('  FrequencyWords: ready');

  return { hunspell, frequencyList };
}
