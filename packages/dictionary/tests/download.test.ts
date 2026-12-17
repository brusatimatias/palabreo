import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchVerified } from '../src/download';

const body = new TextEncoder().encode('pinned file contents');
const hash = createHash('sha256').update(body).digest('hex');

describe('fetchVerified', () => {
  let dir: string;
  const fetchMock = vi.fn();

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'palabreo-download-'));
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true, force: true });
  });

  it('downloads, verifies and stores a file', async () => {
    fetchMock.mockResolvedValue(new Response(body));
    const path = join(dir, 'nested', 'file.txt');

    expect(await fetchVerified('https://example.test/file', hash, path)).toEqual(body);
    expect(new Uint8Array(await readFile(path))).toEqual(body);
  });

  it('reuses a stored file whose hash matches, without the network', async () => {
    const path = join(dir, 'file.txt');
    await writeFile(path, body);

    expect(await fetchVerified('https://example.test/file', hash, path)).toEqual(body);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('downloads again when the stored file is corrupt', async () => {
    const path = join(dir, 'file.txt');
    await writeFile(path, 'corrupt');
    fetchMock.mockResolvedValue(new Response(body));

    expect(await fetchVerified('https://example.test/file', hash, path)).toEqual(body);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('refuses a download whose hash does not match, and stores nothing', async () => {
    fetchMock.mockResolvedValue(new Response('tampered contents'));
    const path = join(dir, 'file.txt');

    await expect(fetchVerified('https://example.test/file', hash, path)).rejects.toThrow(
      'SHA-256 mismatch',
    );
    await expect(readFile(path)).rejects.toThrow();
  });

  it('fails on an HTTP error', async () => {
    fetchMock.mockResolvedValue(new Response('missing', { status: 404 }));
    await expect(fetchVerified('https://example.test/file', hash, join(dir, 'f'))).rejects.toThrow(
      '404',
    );
  });
});
