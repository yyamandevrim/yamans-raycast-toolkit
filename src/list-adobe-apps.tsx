import { ActionPanel, Action, Icon, List, showToast, Toast } from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { execSync } from "child_process";
import { AdobeApp, loadAdobeApps, refreshAdobeAppCache } from "./lib/adobe-app-cache";

type AppEntry = AdobeApp & {
  variantLabel: "Latest" | "Old" | "Beta";
};

const QUICK_PRODUCTS = ["Photoshop", "Illustrator", "Premiere Pro", "After Effects"];

const CATEGORIES = {
  quick: "Quick Links",
  all: "All",
  design: "Design",
  singles: "Singles",
  video: "Video Editing",
};

const DESIGN_PRODUCTS = ["Photoshop", "Illustrator", "InDesign"];
const VIDEO_PRODUCTS = ["Premiere Pro", "After Effects", "Media Encoder"];

function sortApps(apps: AdobeApp[]): AdobeApp[] {
  return [...apps].sort((a, b) => {
    if (a.variant !== b.variant) return a.variant === "stable" ? -1 : 1;
    const ay = a.year || 0;
    const by = b.year || 0;
    if (ay !== by) return by - ay;
    return a.title.localeCompare(b.title);
  });
}

function buildEntries(apps: AdobeApp[]): Record<string, AppEntry[]> {
  const groups: Record<string, AppEntry[]> = {};
  for (const app of apps) {
    if (!groups[app.product]) groups[app.product] = [];
    groups[app.product].push(app);
  }

  const normalized: Record<string, AppEntry[]> = {};
  for (const [product, entries] of Object.entries(groups)) {
    const sorted = sortApps(entries);
    const mapped = sorted.map((entry, idx) => {
      if (entry.variant === "beta") {
        return { ...entry, variantLabel: "Beta" as const };
      }
      if (idx === 0) return { ...entry, variantLabel: "Latest" as const };
      return { ...entry, variantLabel: "Old" as const };
    });
    normalized[product] = mapped;
  }

  return normalized;
}

export default function Command() {
  const [category, setCategory] = useState<string>("quick");
  const [apps, setApps] = useState<AdobeApp[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [scannedAt, setScannedAt] = useState<number | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const cache = await loadAdobeApps();
        setApps(cache.apps);
        setScannedAt(cache.scannedAt);
      } finally {
        setIsLoading(false);
      }
    }
    load();
  }, []);

  async function refresh() {
    setIsLoading(true);
    try {
      const cache = await refreshAdobeAppCache();
      setApps(cache.apps);
      setScannedAt(cache.scannedAt);
      await showToast(Toast.Style.Success, "Cache refreshed");
    } catch (e) {
      await showToast(Toast.Style.Failure, "Refresh failed", String(e));
    } finally {
      setIsLoading(false);
    }
  }

  const grouped = useMemo(() => buildEntries(apps), [apps]);

  // Separate design, video, and singles groups
  const designGroups: Record<string, AppEntry[]> = {};
  const videoGroups: Record<string, AppEntry[]> = {};
  const singlesGroup: AppEntry[] = [];
  const allAppsGroups: Record<string, AppEntry[]> = {};

  for (const [product, entries] of Object.entries(grouped)) {
    allAppsGroups[product] = entries;

    const isVideo = VIDEO_PRODUCTS.some((p) => product.toLowerCase().includes(p.toLowerCase().split(" ")[0]));
    const isDesign = DESIGN_PRODUCTS.some((p) => product.toLowerCase().includes(p.toLowerCase().split(" ")[0]));

    if (entries.length === 1 && !isVideo && !isDesign) {
      singlesGroup.push(entries[0]);
      continue;
    }

    if (isVideo) {
      videoGroups[product] = entries;
    } else if (isDesign) {
      designGroups[product] = entries;
    }
  }

  // Create ordered design groups following the DESIGN_PRODUCTS order
  const orderedDesignGroups: Record<string, AppEntry[]> = {};
  for (const product of DESIGN_PRODUCTS) {
    const matchingKey = Object.keys(designGroups).find((k) => k.toLowerCase().includes(product.toLowerCase()));
    if (matchingKey) {
      orderedDesignGroups[matchingKey] = designGroups[matchingKey];
    }
  }

  // Create ordered video groups following the VIDEO_PRODUCTS order
  const orderedVideoGroups: Record<string, AppEntry[]> = {};
  for (const product of VIDEO_PRODUCTS) {
    const productFirstWord = product.toLowerCase().split(" ")[0];
    const matchingKey = Object.keys(videoGroups).find((k) => k.toLowerCase().includes(productFirstWord));
    if (matchingKey) {
      orderedVideoGroups[matchingKey] = videoGroups[matchingKey];
    }
  }

  // build quick access by picking the top (Latest non-beta) entry for each desired product
  const quick: AppEntry[] = [];
  for (const prod of QUICK_PRODUCTS) {
    const entries = grouped[prod];
    if (!entries || entries.length === 0) continue;
    const best = entries.find((e) => e.variant === "stable") || entries[0];
    if (best) quick.push(best);
  }

  const openApp = (app: AppEntry) => {
    try {
      const p = app.path;
      if (!p) {
        showToast(Toast.Style.Failure, "Not found", `${app.title} not found`);
        return;
      }
      execSync(`open "${p}"`);
    } catch (e) {
      showToast(Toast.Style.Failure, "Error", `Could not open ${app.title}`);
    }
  };

  const renderActions = (app: AppEntry, idx?: number) => (
    <ActionPanel>
      <Action
        title="Open"
        icon={Icon.Launch}
        shortcut={idx !== undefined ? { modifiers: ["cmd"], key: String(idx + 1) } : undefined}
        onAction={() => openApp(app)}
      />
      <Action
        title="Refresh Adobe App Cache"
        icon={Icon.ArrowClockwise}
        shortcut={{ modifiers: ["cmd"], key: "r" }}
        onAction={refresh}
      />
    </ActionPanel>
  );

  return (
    <List
      isLoading={isLoading}
      searchBarAccessory={
        <List.Dropdown tooltip="Switch category" value={category} onChange={setCategory}>
          <List.Dropdown.Item title={CATEGORIES.all} value="all" />
          <List.Dropdown.Item title={CATEGORIES.quick} value="quick" />
          <List.Dropdown.Item title={CATEGORIES.design} value="design" />
          <List.Dropdown.Item title={CATEGORIES.video} value="video" />
          <List.Dropdown.Item title={CATEGORIES.singles} value="singles" />
        </List.Dropdown>
      }
    >
      {category === "quick" && (
        <List.Section title="Quick Links">
          {quick.map((app, idx) => (
            <List.Item
              key={app.title}
              title={`${idx + 1}. ${app.title}`}
              subtitle={app.variantLabel}
              icon={app.path ? { fileIcon: app.path } : "app"}
              actions={renderActions(app, idx)}
            />
          ))}
        </List.Section>
      )}

      {category === "all" &&
        Object.entries(allAppsGroups).map(([name, apps]) => (
          <List.Section key={name} title={name}>
            {apps.map((app) => (
              <List.Item
                key={app.title}
                title={app.title}
                subtitle={app.variantLabel}
                icon={app.path ? { fileIcon: app.path } : "app"}
                actions={renderActions(app)}
              />
            ))}
          </List.Section>
        ))}

      {category === "design" &&
        Object.entries(orderedDesignGroups).map(([name, apps]) => (
          <List.Section key={name} title={name}>
            {apps.map((app) => (
              <List.Item
                key={app.title}
                title={app.title}
                subtitle={app.variantLabel}
                icon={app.path ? { fileIcon: app.path } : "app"}
                actions={renderActions(app)}
              />
            ))}
          </List.Section>
        ))}

      {category === "singles" &&
        singlesGroup.length > 0 && (
          <List.Section title="Singles">
            {singlesGroup.map((app) => (
              <List.Item
                key={app.title}
                title={app.title}
                subtitle={app.variantLabel}
                icon={app.path ? { fileIcon: app.path } : "app"}
                actions={renderActions(app)}
              />
            ))}
          </List.Section>
        )}

      {category === "video" &&
        Object.entries(orderedVideoGroups).map(([name, apps]) => (
          <List.Section key={name} title={name}>
            {apps.map((app) => (
              <List.Item
                key={app.title}
                title={app.title}
                subtitle={app.variantLabel}
                icon={app.path ? { fileIcon: app.path } : "app"}
                actions={renderActions(app)}
              />
            ))}
          </List.Section>
        ))}
    </List>
  );
}