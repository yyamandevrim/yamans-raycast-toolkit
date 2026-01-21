import { ActionPanel, Action, Icon, List, showToast, Toast } from "@raycast/api";
import { readdirSync, existsSync } from "fs";
import { join } from "path";
import { execSync } from "child_process";

type AppEntry = {
  title: string;
  folder: string;
  appPath: string | null;
  year?: number | null;
  variant: "Latest" | "Old" | "Beta";
};

function scanAdobeApplications(): Record<string, AppEntry[]> {
  const appsDir = "/Applications";
  const entries = readdirSync(appsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .filter((name) => /^Adobe\b/i.test(name));

  const groups: Record<string, AppEntry[]> = {};

  for (const folder of entries) {
    const folderPath = join(appsDir, folder);

    // find .app bundle inside folder (either Folder/Folder.app or any .app)
    let appPath: string | null = null;
    const expected = join(folderPath, `${folder}.app`);
    if (existsSync(expected)) appPath = expected;
    else {
      try {
        const inner = readdirSync(folderPath, { withFileTypes: true });
        const appDir = inner.find((d) => d.isDirectory() && d.name.endsWith(".app"));
        if (appDir) appPath = join(folderPath, appDir.name);
      } catch {
        appPath = null;
      }
    }

    // Normalize product name: remove leading 'Adobe ' and trailing year/beta tokens
    let base = folder.replace(/^Adobe\s+/i, "");
    // remove year like 2025 or (Beta)
    base = base.replace(/\b\d{4}\b/g, "").replace(/\(Beta\)|beta/gi, "").trim();
    // take first words up to common separators
    base = base.split(/\s+-|:\s+|\(|–|—/)[0].trim();

    // extract year and variant
    const yearMatch = folder.match(/(20\d{2})/);
    const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
    const isBeta = /beta|\(beta\)/i.test(folder);

    const variant: AppEntry["variant"] = isBeta ? "Beta" : year ? "Latest" : "Latest";

    const title = folder; // preserve full folder name for clarity

    if (!groups[base]) groups[base] = [];
    groups[base].push({ title, folder, appPath, year, variant });
  }

  // Sort each group: Latest (by year desc), Old, Beta at end
  for (const k of Object.keys(groups)) {
    groups[k].sort((a, b) => {
      const aIsBeta = a.variant === "Beta" ? 1 : 0;
      const bIsBeta = b.variant === "Beta" ? 1 : 0;
      if (aIsBeta !== bIsBeta) return aIsBeta - bIsBeta; // non-beta first
      const ay = a.year || 0;
      const by = b.year || 0;
      return by - ay;
    });
    // mark variants properly: top non-beta as Latest, others as Old or Beta
    groups[k] = groups[k].map((entry, idx) => {
      if (/beta/i.test(entry.title)) return { ...entry, variant: "Beta" };
      if (idx === 0) return { ...entry, variant: "Latest" };
      return { ...entry, variant: "Old" };
    });
  }

  // Move any groups that only contain one entry into a common "Single" group
  const single: AppEntry[] = [];
  const multiGroups: Record<string, AppEntry[]> = {};
  for (const [k, v] of Object.entries(groups)) {
    if (v.length === 1) {
      single.push(v[0]);
    } else {
      multiGroups[k] = v;
    }
  }

  if (single.length > 0) {
    // sort singles alphabetically for readability
    single.sort((a, b) => a.title.localeCompare(b.title));
    // place Single first
    return { Single: single, ...multiGroups };
  }

  return multiGroups;
}

const QUICK_PRODUCTS = ["Photoshop", "Illustrator", "Premiere", "After Effects"];

export default function Command() {
  const allGroups = scanAdobeApplications();

  // build quick access by picking the top (Latest non-beta) entry for each desired product
  // This must happen BEFORE we filter out single-item groups
  const quick: AppEntry[] = [];
  for (const prod of QUICK_PRODUCTS) {
    // Search in all groups (including those that will become Single)
    const allGroupsBeforeSingleFilter = (() => {
      const appsDir = "/Applications";
      const entries = readdirSync(appsDir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .filter((name) => /^Adobe\b/i.test(name));

      const tempGroups: Record<string, AppEntry[]> = {};

      for (const folder of entries) {
        const folderPath = join(appsDir, folder);

        let appPath: string | null = null;
        const expected = join(folderPath, `${folder}.app`);
        if (existsSync(expected)) appPath = expected;
        else {
          try {
            const inner = readdirSync(folderPath, { withFileTypes: true });
            const appDir = inner.find((d) => d.isDirectory() && d.name.endsWith(".app"));
            if (appDir) appPath = join(folderPath, appDir.name);
          } catch {
            appPath = null;
          }
        }

        let base = folder.replace(/^Adobe\s+/i, "");
        base = base.replace(/\b\d{4}\b/g, "").replace(/\(Beta\)|beta/gi, "").trim();
        base = base.split(/\s+-|:\s+|\(|–|—/)[0].trim();

        const yearMatch = folder.match(/(20\d{2})/);
        const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
        const isBeta = /beta|\(beta\)/i.test(folder);

        const variant: AppEntry["variant"] = isBeta ? "Beta" : year ? "Latest" : "Latest";
        const title = folder;

        if (!tempGroups[base]) tempGroups[base] = [];
        tempGroups[base].push({ title, folder, appPath, year, variant });
      }

      // Sort and assign variants
      for (const k of Object.keys(tempGroups)) {
        tempGroups[k].sort((a, b) => {
          const aIsBeta = a.variant === "Beta" ? 1 : 0;
          const bIsBeta = b.variant === "Beta" ? 1 : 0;
          if (aIsBeta !== bIsBeta) return aIsBeta - bIsBeta;
          const ay = a.year || 0;
          const by = b.year || 0;
          return by - ay;
        });

        tempGroups[k] = tempGroups[k].map((entry, idx) => {
          if (/beta/i.test(entry.title)) return { ...entry, variant: "Beta" };
          if (idx === 0) return { ...entry, variant: "Latest" };
          return { ...entry, variant: "Old" };
        });
      }

      return tempGroups;
    })();

    const group = Object.entries(allGroupsBeforeSingleFilter).find(([k]) =>
      k.toLowerCase().includes(prod.toLowerCase())
    );
    if (group) {
      const entries = group[1];
      const best = entries.find((e) => e.variant === "Latest") || entries[0];
      if (best) quick.push(best);
    }
  }

  return (
    <List>
      <List.Section title="Quick Access">
        {quick.map((app, idx) => (
          <List.Item
            key={app.title}
            title={`${idx + 1}. ${app.title}`}
            subtitle={app.variant}
            icon={app.appPath ? { fileIcon: app.appPath } : "app"}
            actions={
              <ActionPanel>
                <Action
                  title="Open"
                  icon={Icon.Launch}
                  shortcut={{ modifiers: ["cmd"], key: String(idx + 1) }}
                  onAction={() => {
                    try {
                      const p = app.appPath;
                      if (!p) {
                        showToast(Toast.Style.Failure, "Not found", `${app.title} not found`);
                        return;
                      }
                      execSync(`open "${p}"`);
                    } catch (e) {
                      showToast(Toast.Style.Failure, "Error", `Could not open ${app.title}`);
                    }
                  }}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      {Object.entries(allGroups).map(([category, apps]) => (
        <List.Section key={category} title={category}>
          {apps.map((app) => (
            <List.Item
              key={app.title}
              title={app.title}
              subtitle={app.variant}
              icon={app.appPath ? { fileIcon: app.appPath } : "app"}
              actions={
                <ActionPanel>
                  <Action
                    title="Open"
                    icon={Icon.Launch}
                    onAction={() => {
                      try {
                        const p = app.appPath;
                        if (!p) {
                          showToast(Toast.Style.Failure, "Not found", `${app.title} not found`);
                          return;
                        }
                        execSync(`open "${p}"`);
                      } catch (e) {
                        showToast(Toast.Style.Failure, "Error", `Could not open ${app.title}`);
                      }
                    }}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
