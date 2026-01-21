import { Toast, showToast, List, Icon, ActionPanel, Action } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { extname, basename } from "path";
import { runAppleScript } from "@raycast/utils";
import { loadAdobeApps, findPreferredApp, AdobeAppCache } from "./lib/adobe-app-cache";

type AvailableApp = {
  name: string;
  path?: string;
};

type FileEntry = {
  name: string;
  path: string;
  extension: string;
  availableApps: AvailableApp[];
};

const APP_VARIANTS: Record<string, { bundleIds: string[]; names: string[]; betaNames?: string[]; betaBundleIds?: string[] }> = {
  Photoshop: {
    bundleIds: ["com.adobe.Photoshop"],
    betaBundleIds: ["com.adobe.PhotoshopBeta"],
    names: [
      "Adobe Photoshop 2026",
      "Adobe Photoshop 2025",
      "Adobe Photoshop 2024",
      "Adobe Photoshop 2023",
      "Adobe Photoshop",
      "Photoshop",
    ],
    betaNames: ["Adobe Photoshop (Beta)", "Photoshop Beta"],
  },
  Illustrator: {
    bundleIds: ["com.adobe.Illustrator"],
    names: [
      "Adobe Illustrator",
      "Adobe Illustrator 2023",
      "Adobe Illustrator 2024",
      "Adobe Illustrator 2025",
      "Adobe Illustrator 2026",
      "Illustrator",
    ],
  },
  "Premiere Pro": {
    bundleIds: ["com.adobe.PremierePro"],
    names: [
      "Adobe Premiere Pro",
      "Adobe Premiere Pro 2023",
      "Adobe Premiere Pro 2024",
      "Adobe Premiere Pro 2025",
      "Adobe Premiere Pro 2026",
      "Premiere Pro",
    ],
  },
  "After Effects": {
    bundleIds: ["com.adobe.AfterEffects"],
    names: [
      "Adobe After Effects",
      "Adobe After Effects 2023",
      "Adobe After Effects 2024",
      "Adobe After Effects 2025",
      "Adobe After Effects 2026",
      "After Effects",
    ],
  },
  InDesign: {
    bundleIds: ["com.adobe.InDesign"],
    names: [
      "Adobe InDesign",
      "Adobe InDesign 2023",
      "Adobe InDesign 2024",
      "Adobe InDesign 2025",
      "Adobe InDesign 2026",
      "InDesign",
    ],
  },
  Acrobat: {
    bundleIds: ["com.adobe.Acrobat"],
    names: [
      "Adobe Acrobat",
      "Adobe Acrobat 2023",
      "Adobe Acrobat 2024",
      "Adobe Acrobat 2025",
      "Adobe Acrobat 2026",
      "Acrobat",
    ],
  },
  Bridge: {
    bundleIds: ["com.adobe.Bridge"],
    names: [
      "Adobe Bridge",
      "Adobe Bridge 2023",
      "Adobe Bridge 2024",
      "Adobe Bridge 2025",
      "Adobe Bridge 2026",
      "Bridge",
    ],
  },
};

// Map file extensions to one or more Adobe apps
const FILE_TYPE_MAP: Record<string, string[]> = {
  psd: ["Photoshop"],
  psb: ["Photoshop"],
  psdt: ["Photoshop"],
  jpg: ["Photoshop", "Illustrator"],
  jpeg: ["Photoshop", "Illustrator"],
  png: ["Photoshop", "Illustrator"],
  gif: ["Photoshop", "Illustrator"],
  tiff: ["Photoshop", "Illustrator"],
  tif: ["Photoshop", "Illustrator"],
  svg: ["Illustrator", "Photoshop"],
  eps: ["Illustrator", "Photoshop"],
  ai: ["Illustrator"],
  indd: ["InDesign"],
  idml: ["InDesign"],
  prproj: ["Premiere Pro"],
  aep: ["After Effects"],
  aet: ["After Effects"],
  pdf: ["Acrobat"],
  xmp: ["Bridge"],
};

export default function Command() {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [appCache, setAppCache] = useState<AdobeAppCache | null>(null);
  const autoOpenedRef = useRef(false);

  useEffect(() => {
    async function getFinderSelection() {
      try {
        const cache = await loadAdobeApps();
        setAppCache(cache);

        const script = `
          tell application "Finder"
            try
              set selectedItems to selection
              if (count of selectedItems) is 0 then
                return ""
              end if
              set resultList to {}
              repeat with theItem in selectedItems
                set end of resultList to POSIX path of (theItem as alias)
              end repeat
              set AppleScript's text item delimiters to linefeed
              set resultString to resultList as text
              set AppleScript's text item delimiters to ""
              return resultString
            on error
              return ""
            end try
          end tell
        `;

        const result = await runAppleScript(script);
        const paths = result.trim().split("\n").filter((p) => p.length > 0);

        if (paths.length === 0) {
          setError("No files selected in Finder. Please select Adobe files in Finder first.");
          setIsLoading(false);
          return;
        }

        const fileEntries: FileEntry[] = [];
        for (const path of paths) {
          const ext = extname(path).toLowerCase().slice(1);
          const possibleApps = FILE_TYPE_MAP[ext];
          if (!possibleApps) continue;

          const availableApps: AvailableApp[] = [];
          for (const app of possibleApps) {
            const preferred = findPreferredApp(cache.apps, app, { preferBeta: false });
            availableApps.push({ name: app, path: preferred?.path });
          }

          fileEntries.push({
            name: basename(path),
            path,
            extension: ext,
            availableApps,
          });
        }

        if (fileEntries.length === 0) {
          setError("Selected files are not supported Adobe file types.");
        } else {
          setFiles(fileEntries);

          const single = fileEntries[0];
          if (!autoOpenedRef.current && fileEntries.length === 1 && single.availableApps.length === 1) {
            autoOpenedRef.current = true;
            await openFileWithApp(single.path, single.availableApps[0].name, single.availableApps[0].path);
          }
        }
      } catch (err) {
        setError("Failed to get Finder selection: " + err);
      }
      setIsLoading(false);
    }

    getFinderSelection();
  }, []);

  async function openFileWithApp(filePath: string, application: string, appPath?: string) {
    const variants = APP_VARIANTS[application] ?? {
      bundleIds: [],
      names: ["Adobe " + application, application],
    };

    const bundleIds = `{${variants.bundleIds.map((id) => `"${id}"`).join(", ")}}`;
    const betaBundleIds = `{${(variants.betaBundleIds ?? []).map((id) => `"${id}"`).join(", ")}}`;
    const names = `{${variants.names.map((n) => `"${n}"`).join(", ")}}`;
    const betaNames = `{${(variants.betaNames ?? []).map((n) => `"${n}"`).join(", ")}}`;
    const script = `
      set appName to "${application}"
      set filePath to "${filePath}"
      set resolvedAppPath to "${appPath ?? ""}"
      set bundleIds to ${bundleIds}
      set betaBundleIds to ${betaBundleIds}
      set nameCandidates to ${names}
      set betaNameCandidates to ${betaNames}

      -- 1) use resolved non-beta path if provided
      if resolvedAppPath is not "" and resolvedAppPath does not contain "Beta" then
        try
          do shell script "open -a " & quoted form of resolvedAppPath & " " & quoted form of filePath
          return "success"
        end try
      end if

      -- 2) try stable bundle IDs
      repeat with bid in bundleIds
        try
          do shell script "open -b " & bid & " " & quoted form of filePath
          return "success"
        end try
      end repeat

      -- 3) try stable names
      repeat with candidate in nameCandidates
        try
          do shell script "open -Ra " & quoted form of candidate & " " & quoted form of filePath
          return "success"
        end try
      end repeat

      -- 4) beta bundle IDs
      repeat with bid in betaBundleIds
        try
          do shell script "open -b " & bid & " " & quoted form of filePath
          return "success"
        end try
      end repeat

      -- 5) beta names
      repeat with candidate in betaNameCandidates
        try
          do shell script "open -Ra " & quoted form of candidate & " " & quoted form of filePath
          return "success"
        end try
      end repeat

      return "application not found"
    `;

    try {
      const result = (await runAppleScript(script)).trim();
      if (result.includes("not found")) {
        await showToast(Toast.Style.Failure, "App not found", `${application} is not installed`);
      } else if (result === "success") {
        await showToast(Toast.Style.Success, "Opened", `Opened with ${application}`);
      } else if (result.toLowerCase().includes("error")) {
        await showToast(Toast.Style.Failure, "Error", result);
      } else {
        await showToast(Toast.Style.Success, "Opened", `Opened with ${application}`);
      }
    } catch (error) {
      await showToast(Toast.Style.Failure, "Error", `Failed to open file: ${error}`);
    }
  }

  return (
    <List isLoading={isLoading}>
      {error ? (
        <List.EmptyView
          icon={Icon.Finder}
          title={error}
          description="Select Adobe files (.psd, .ai, .pdf, etc.) in Finder and run this command again"
        />
      ) : files.length === 0 ? (
        <List.EmptyView icon={Icon.Document} title="No supported files" description="Please select Adobe files in Finder" />
      ) : (
        files.map((file) => {
          const apps = file.availableApps;
          if (apps.length === 1) {
            return (
              <List.Item
                key={file.path}
                icon={Icon.Document}
                title={file.name}
                subtitle={`Open with ${apps[0].name}`}
                accessories={[{ text: `.${file.extension}` }]}
                actions={
                  <ActionPanel>
                    <Action
                      title={`Open with ${apps[0].name}`}
                      icon={Icon.ArrowRight}
                      onAction={() => openFileWithApp(file.path, apps[0].name, apps[0].path)}
                    />
                    <Action.ShowInFinder path={file.path} />
                    <Action.CopyToClipboard
                      title="Copy File Path"
                      content={file.path}
                      shortcut={{ modifiers: ["cmd"], key: "c" }}
                    />
                  </ActionPanel>
                }
              />
            );
          }

          return (
            <List.Item
              key={file.path}
              icon={Icon.Document}
              title={file.name}
              subtitle={`Choose app: ${apps.map((a) => a.name).join(", ")}`}
              accessories={[{ text: `.${file.extension}` }]}
              actions={
                <ActionPanel>
                  {apps.map((app) => (
                    <Action
                      key={app.name}
                      title={`Open with ${app.name}`}
                      icon={Icon.ArrowRight}
                      onAction={() => openFileWithApp(file.path, app.name, app.path)}
                    />
                  ))}
                  <Action.ShowInFinder path={file.path} />
                  <Action.CopyToClipboard
                    title="Copy File Path"
                    content={file.path}
                    shortcut={{ modifiers: ["cmd"], key: "c" }}
                  />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}