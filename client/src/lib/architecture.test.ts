/* Guard: code-organization rules of client/ (skill `frontend-architecture`, ADR 0002).
   No ESLint / dependency-cruiser here on purpose: this scans import statements with plain regexes,
   so it runs in `pnpm test` and CI with zero extra dependencies. Rules:
     1. Import direction between zones: app → components → lib → vendor (never backwards).
     2. A route imports only its own and its ancestors' private folders, never a sibling/child route.
     3. Across zones (and between shared component folders) import via `@/…`, not `../`.
     4. No `export *` in index files (named re-exports only), except listed aggregating barrels.
     5. No default exports outside files whose framework requires them. */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const SRC = join(__dirname, "..");

/** Zone rank: a file may import only zones with a rank >= its own. `test/` may import anything. */
const RANK: Record<string, number> = { app: 0, components: 1, lib: 2, i18n: 2, vendor: 3 };

/** Aggregating barrels that predate the rule. Don't add new ones. */
const EXPORT_STAR_ALLOWED = new Set(["lib/hooks/index.ts"]);

/** Files that must default-export: Next.js special files and next-intl's request config. */
const DEFAULT_EXPORT_FILE =
  /(^|\/)(page|layout|template|loading|error|global-error|not-found|default)\.tsx?$|^i18n\/request\.ts$/;

interface Import {
  file: string; // relative to src, posix
  spec: string;
  target: string | null; // relative to src, posix; null for packages
}

const posix = (p: string) => p.split(sep).join("/");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

const FILES = walk(SRC).map((abs) => posix(relative(SRC, abs)));
const OWN = FILES.filter((f) => !f.startsWith("vendor/") && f !== "lib/architecture.test.ts");

function importsOf(file: string): Import[] {
  const text = readFileSync(join(SRC, file), "utf8");
  const out: Import[] = [];
  const re = /(?:\bfrom\s+|\bimport\s+|\bimport\(\s*|vi\.mock\(\s*)["']([^"']+)["']/g;
  for (const m of text.matchAll(re)) {
    const spec = m[1] ?? "";
    let target: string | null = null;
    if (spec.startsWith("@/")) target = spec.slice(2);
    else if (spec.startsWith("@devdigest/ui")) target = "vendor/ui";
    else if (spec.startsWith("@devdigest/shared")) target = "vendor/shared";
    else if (spec.startsWith(".")) target = posix(relative(SRC, resolve(dirname(join(SRC, file)), spec)));
    out.push({ file, spec, target });
  }
  return out;
}

const zoneOf = (p: string): string => p.split("/")[0] ?? "";

/** Route directory of a path in app/: everything before the first private (`_x`) segment. */
function routeDir(p: string): string {
  const parts = p.split("/");
  const i = parts.findIndex((s) => s.startsWith("_"));
  return (i === -1 ? parts.slice(0, -1) : parts.slice(0, i)).join("/");
}

/** Folder key used for the alias rule: shared component folders count as separate units. */
function unitOf(p: string): string {
  const parts = p.split("/");
  return parts[0] === "components" && parts.length > 2 ? `components/${parts[1]}` : (parts[0] ?? "");
}

const ALL_IMPORTS = OWN.flatMap(importsOf);
const fmt = (i: Import) => `${i.file} → ${i.spec}`;

describe("client architecture", () => {
  it("imports flow app → components → lib → vendor", () => {
    const bad = ALL_IMPORTS.filter((i) => {
      if (!i.target) return false;
      const from = RANK[zoneOf(i.file)];
      const to = RANK[zoneOf(i.target)];
      return from !== undefined && to !== undefined && to < from;
    });
    expect(bad.map(fmt)).toEqual([]);
  });

  it("vendor/ never imports app code", () => {
    const vendorFiles = FILES.filter((f) => f.startsWith("vendor/"));
    const bad = vendorFiles.flatMap(importsOf).filter((i) => i.spec.startsWith("@/"));
    expect(bad.map(fmt)).toEqual([]);
  });

  it("routes import only their own and their ancestors' private folders", () => {
    const bad = ALL_IMPORTS.filter((i) => {
      if (!i.target || zoneOf(i.file) !== "app" || zoneOf(i.target) !== "app") return false;
      const from = routeDir(i.file);
      const to = routeDir(i.target);
      return !(from === to || from.startsWith(to + "/"));
    });
    expect(bad.map(fmt)).toEqual([]);
  });

  it("cross-folder imports use the @/ alias, not ../", () => {
    const bad = ALL_IMPORTS.filter(
      (i) =>
        i.spec.startsWith(".") &&
        i.target !== null &&
        !i.target.startsWith("../") && // outside src/ (e.g. ../messages/en/*.json in tests)
        unitOf(i.target) !== unitOf(i.file),
    );
    expect(bad.map(fmt)).toEqual([]);
  });

  it("index files re-export by name (no export *)", () => {
    const bad = OWN.filter(
      (f) =>
        /(^|\/)index\.tsx?$/.test(f) &&
        !EXPORT_STAR_ALLOWED.has(f) &&
        /^\s*export\s+\*/m.test(readFileSync(join(SRC, f), "utf8")),
    );
    expect(bad).toEqual([]);
  });

  it("only framework entry files use default exports", () => {
    const bad = OWN.filter(
      (f) =>
        !/\.test\.tsx?$/.test(f) &&
        !DEFAULT_EXPORT_FILE.test(f) &&
        /^\s*export\s+(default\b|\{[^}]*\bdefault\b[^}]*\})/m.test(readFileSync(join(SRC, f), "utf8")),
    );
    expect(bad).toEqual([]);
  });
});
