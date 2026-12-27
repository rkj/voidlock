/** Small helpers shared by the balance runners' command lines. */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";

/** The commit the numbers belong to; pass --commit where there is no .git. */
export function commitHash(given: string | undefined): string {
  if (given) return given;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

export function writeJson(output: unknown, out: string | undefined): void {
  const json = `${JSON.stringify(output, null, 1)}\n`;
  if (!out) {
    process.stdout.write(json);
    return;
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, json);
}

export function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8"));
}

export function parseShard(raw: string): { index: number; count: number } {
  const [index, count] = raw.split("/").map(Number);
  if (!(count > 0 && index >= 0 && index < count)) {
    throw new Error(`Invalid --shard: ${raw}`);
  }
  return { index, count };
}

export function positiveInt(
  raw: string | undefined,
  fallback: number,
  name: string,
): number {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0)
    throw new Error(`Invalid --${name}: ${raw}`);
  return n;
}

/** A comma list restricted to known values. */
export function listOf<T extends string>(
  raw: string | undefined,
  known: readonly T[],
  name: string,
): T[] {
  if (raw === undefined) return [...known];
  return raw.split(",").map((value) => {
    const found = known.find((k) => k === value);
    if (found === undefined) throw new Error(`Invalid --${name}: ${value}`);
    return found;
  });
}

/**
 * Was this runner the one started? By file name, so that a runner bundled into
 * one file with its imports does not also start the others.
 */
export function isMain(name: string): boolean {
  return (
    !!process.argv[1] &&
    basename(process.argv[1]).replace(/\.[cm]?[jt]s$/, "") === name
  );
}
