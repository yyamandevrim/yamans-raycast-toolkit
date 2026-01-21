import { ActionPanel, Action, Icon, List } from "@raycast/api";
import { execSync } from "child_process";
import { readdirSync, existsSync } from "fs";
import { join } from "path";

const PHOTOSHOP_TEMPLATES = [
  { title: "CoverArt", command: "ca" },
  { title: "TRBL Instagram post", command: "trblpost" },
];

function findPhotoshopIcon(): { fileIcon: string } | string {
  const appsDir = "/Applications";
  try {
    const entries = readdirSync(appsDir, { withFileTypes: true });
    // prefer newer versions by sorting names (2026 > 2025 > Beta)
    const candidates = entries
      .filter((e) => e.isDirectory() && e.name.startsWith("Adobe Photoshop"))
      .map((e) => e.name)
      .sort()
      .reverse();

    for (const folder of candidates) {
      const expected = join(appsDir, folder, `${folder}.app`);
      if (existsSync(expected)) return { fileIcon: expected };
      // fallback: any .app inside folder
      const inner = readdirSync(join(appsDir, folder));
      const appDir = inner.find((n) => n.endsWith(".app"));
      if (appDir) return { fileIcon: join(appsDir, folder, appDir) };
    }
  } catch (e) {
    // ignore
  }

  return "🖼️";
}

const PS_ICON = findPhotoshopIcon();

export default function Command() {
  return (
    <List>
      {PHOTOSHOP_TEMPLATES.map((template) => (
        <List.Item
          key={template.title}
          title={template.title}
          icon={PS_ICON}
          actions={
            <ActionPanel>
              <Action
                title="Open"
                icon={Icon.Launch}
                onAction={() => {
                  try {
                    execSync(template.command, { stdio: "ignore" });
                  } catch (error) {
                    console.error("Error opening template:", error);
                  }
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
