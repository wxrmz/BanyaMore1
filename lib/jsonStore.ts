import { mkdir, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';

/** Small JSON documents in data/ (kept across deploys by server-setup.sh). */
const dataDir = () => path.join(process.cwd(), 'data');

const globalLocks = globalThis as typeof globalThis & { __banyaMoreJsonLocks?: Map<string, Promise<unknown>> };
const locks = globalLocks.__banyaMoreJsonLocks ?? new Map<string, Promise<unknown>>();
globalLocks.__banyaMoreJsonLocks = locks;

const fileFor = (name: string) => {
  if (!/^[a-z0-9][a-z0-9._-]*\.json$/i.test(name)) throw new Error(`Invalid data file name: ${name}`);
  return path.join(dataDir(), name);
};

export async function readJson<T>(name: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(fileFor(name), 'utf8')) as T;
  } catch {
    return structuredClone(fallback);
  }
}

/** For updateJson: a missing file gives the fallback; a corrupt one is moved aside first, so it is never overwritten. */
async function readForUpdate<T>(name: string, fallback: T): Promise<T> {
  const file = fileFor(name);
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return structuredClone(fallback);
    throw error; // EACCES, EIO…: do not write over a file we could not read
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    const backup = `${file}.corrupt-${Date.now()}`;
    await rename(file, backup);
    console.error(`[jsonStore] ${name} was not valid JSON; moved to ${path.basename(backup)}`);
    return structuredClone(fallback);
  }
}

async function writeJsonAtomic(name: string, value: unknown) {
  const file = fileFor(name);
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(tmp, file);
}

/** Read-modify-write under a per-file lock; returns what mutate returned. */
export function updateJson<T, R = void>(
  name: string,
  fallback: T,
  mutate: (value: T) => R | Promise<R>,
): Promise<R> {
  const previous = locks.get(name) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(async () => {
    const value = await readForUpdate(name, fallback);
    const result = await mutate(value);
    await writeJsonAtomic(name, value);
    return result;
  });
  locks.set(name, next);
  void next.finally(() => { if (locks.get(name) === next) locks.delete(name); }).catch(() => undefined);
  return next;
}
