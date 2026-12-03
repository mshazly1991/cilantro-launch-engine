/**
 * Reads the source snapshots from data/sources/ (server-only). Re-read when a file changes, so a refreshed
 * snapshot is picked up without a restart. A missing or unreadable file means "not connected".
 */
import fs from "node:fs";
import path from "node:path";
import type { PersonaFile, SkuFile, Sources, ZakiSnapshot } from "@/lib/sources/types";

const dir = () => path.join(process.cwd(), "data", "sources");

const cache = new Map<string, { mtimeMs: number; value: unknown }>();

function readJson<T>(file: string, valid: (x: unknown) => x is T): T | undefined {
  const full = path.join(dir(), file);
  try {
    const { mtimeMs } = fs.statSync(full);
    const hit = cache.get(full);
    if (hit && hit.mtimeMs === mtimeMs) return hit.value as T | undefined;
    const parsed: unknown = JSON.parse(fs.readFileSync(full, "utf8"));
    const value = valid(parsed) ? parsed : undefined;
    cache.set(full, { mtimeMs, value });
    return value;
  } catch {
    return undefined;
  }
}

const isZaki = (x: unknown): x is ZakiSnapshot =>
  !!x && typeof x === "object" && Array.isArray((x as ZakiSnapshot).categories) && Array.isArray((x as ZakiSnapshot).products) && typeof (x as ZakiSnapshot).pulledAt === "string";

const isPersonas = (x: unknown): x is PersonaFile =>
  !!x && typeof x === "object" && Array.isArray((x as PersonaFile).personas) && typeof (x as PersonaFile).source === "string";

const isSkus = (x: unknown): x is SkuFile =>
  !!x && typeof x === "object" && Array.isArray((x as SkuFile).skus) && Array.isArray((x as SkuFile).recipes) && typeof (x as SkuFile).source === "string";

export function loadSources(): Sources {
  return { sales: readJson("zaki-snapshot.json", isZaki), personas: readJson("personas.json", isPersonas), skus: readJson("skus.json", isSkus) };
}
