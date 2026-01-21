import { LocalStorage } from "@raycast/api";
import { existsSync, readdirSync } from "fs";
import { execSync } from "child_process";
import { join } from "path";

export type AdobeAppVariant = "stable" | "beta";

export type AdobeApp = {
  product: string;
  title: string;
  path: string;
  variant: AdobeAppVariant;
  year?: number | null;
};

export type AdobeAppCache = {
  apps: AdobeApp[];
  scannedAt: number;
};

const CACHE_KEY = "adobe-app-cache-v1";

const PRODUCT_BUNDLE_IDS: Record<string, string[]> = {
  Photoshop: ["com.adobe.Photoshop", "com.adobe.PhotoshopBeta"],
  Illustrator: ["com.adobe.Illustrator"],
  "Premiere Pro": ["com.adobe.PremierePro"],
  "After Effects": ["com.adobe.AfterEffects"],
  InDesign: ["com.adobe.InDesign"],
  Acrobat: ["com.adobe.Acrobat"],
  Bridge: ["com.adobe.Bridge"],
};

function normalizeProductName(folder: string): string {
  let base = folder.replace(/^Adobe\s+/i, "");
  base = base.replace(/\b20\d{2}\b/g, "").replace(/\(Beta\)|beta/gi, "").trim();
  base = base.split(/\s+-|:\s+|\(|–|—/)[0].trim();
  return base;
}

function extractYear(folder: string): number | null {
  const match = folder.match(/(20\d{2})/);
  return match ? parseInt(match[1], 10) : null;
}

function detectVariant(folder: string): AdobeAppVariant {
  return /beta|\(beta\)/i.test(folder) ? "beta" : "stable";
}

function findAppPath(folderPath: string, folderName: string): string | null {
  const expected = join(folderPath, `${folderName}.app`);
  if (existsSync(expected)) return expected;
  try {
    const inner = readdirSync(folderPath, { withFileTypes: true });
    const appDir = inner.find((d) => d.isDirectory() && d.name.endsWith(".app"));
    if (appDir) return join(folderPath, appDir.name);
  } catch {
    return null;
  }
  return null;
}

function scanApplicationsFolder(): AdobeApp[] {
  const appsDir = "/Applications";
  let entries: string[] = [];
  try {
    entries = readdirSync(appsDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .filter((name) => /^Adobe\b/i.test(name));
  } catch {
    return [];
  }

  const results: AdobeApp[] = [];

  for (const folder of entries) {
    const folderPath = join(appsDir, folder);
    const appPath = findAppPath(folderPath, folder);
    if (!appPath) continue;

    const product = normalizeProductName(folder);
    const year = extractYear(folder);
    const variant = detectVariant(folder);

    results.push({
      product,
      title: folder,
      path: appPath,
      variant,
      year,
    });
  }

  return results;
}

function scanMdfind(): AdobeApp[] {
  const results: AdobeApp[] = [];
  for (const [product, bundleIds] of Object.entries(PRODUCT_BUNDLE_IDS)) {
    for (const bid of bundleIds) {
      try {
        const out = execSync(`mdfind "kMDItemCFBundleIdentifier == '${bid}'" | head -n 3`, {
          encoding: "utf8",
        });
        const lines = out
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        for (const line of lines) {
          const isBeta = /Beta/i.test(line);
          results.push({
            product,
            title: line.split("/").pop() || product,
            path: line,
            variant: isBeta ? "beta" : "stable",
            year: null,
          });
        }
      } catch {
        // ignore mdfind errors
      }
    }
  }
  return results;
}

function dedupeApps(apps: AdobeApp[]): AdobeApp[] {
  const seen = new Set<string>();
  const deduped: AdobeApp[] = [];
  for (const app of apps) {
    const key = `${app.product}::${app.variant}::${app.path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(app);
  }
  // sort: stable first, newer year first, then title
  deduped.sort((a, b) => {
    if (a.variant !== b.variant) return a.variant === "stable" ? -1 : 1;
    const ay = a.year || 0;
    const by = b.year || 0;
    if (ay !== by) return by - ay;
    return a.title.localeCompare(b.title);
  });
  return deduped;
}

export async function refreshAdobeAppCache(): Promise<AdobeAppCache> {
  const scanned = dedupeApps([...scanApplicationsFolder(), ...scanMdfind()]);
  const cache: AdobeAppCache = { apps: scanned, scannedAt: Date.now() };
  await LocalStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  return cache;
}

export async function loadAdobeApps(options?: { ttlMs?: number; forceRefresh?: boolean }): Promise<AdobeAppCache> {
  const ttlMs = options?.ttlMs ?? 5 * 60 * 1000;
  const forceRefresh = options?.forceRefresh ?? false;

  if (!forceRefresh) {
    const raw = await LocalStorage.getItem<string>(CACHE_KEY);
    if (raw) {
      try {
        const cache = JSON.parse(raw) as AdobeAppCache;
        if (Date.now() - cache.scannedAt < ttlMs) {
          return cache;
        }
      } catch {
        // ignore parse errors
      }
    }
  }

  return refreshAdobeAppCache();
}

export function findPreferredApp(
  apps: AdobeApp[],
  product: string,
  options?: { preferBeta?: boolean }
): AdobeApp | null {
  const preferBeta = options?.preferBeta ?? false;
  const matching = apps.filter((a) => a.product.toLowerCase() === product.toLowerCase());
  if (matching.length === 0) return null;

  const stable = matching.find((a) => a.variant === "stable");
  const beta = matching.find((a) => a.variant === "beta");

  if (preferBeta) return beta ?? stable ?? null;
  return stable ?? beta ?? null;
}