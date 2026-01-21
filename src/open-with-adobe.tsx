import { ActionPanel, Action, Icon, List, showToast, Toast } from "@raycast/api";
import { useState, useEffect } from "react";
import { extname, basename } from "path";
import { execSync } from "child_process";

type FileEntry = {
  name: string;
  path: string;
  extension: string;
};

// Map file extensions to Adobe apps
const FILE_TYPE_MAP: Record<string, string> = {
  // Photoshop
  psd: "Photoshop",
  psb: "Photoshop",
  
  // Illustrator
  ai: "Illustrator",
  eps: "Illustrator",
  svg: "Illustrator",
  
  // InDesign
  indd: "InDesign",
  idml: "InDesign",
  
  // Premiere Pro
  prproj: "Premiere Pro",
  
  // After Effects
  aep: "After Effects",
  aet: "After Effects",
  
  // Acrobat
  pdf: "Acrobat",
  
  // Bridge
  xmp: "Bridge",
  
  // Default - other common formats
  jpg: "Photoshop",
  jpeg: "Photoshop",
  png: "Photoshop",
  gif: "Photoshop",
  tiff: "Photoshop",
  tif: "Photoshop",
};

function getAdobeAppPath(appName: string): string | null {
  try {
    // Try common locations
    const possiblePaths = [
      `/Applications/${appName}.app`,
      `/Applications/Adobe ${appName}/${appName}.app`,
      `/Applications/Adobe ${appName}/Adobe ${appName}.app`,
    ];
    
    // For apps with spaces, try different patterns
    const appVariations = [
      appName,
      `Adobe ${appName}`,
      appName.replace(/ /g, ""),
    ];
    
    for (const variation of appVariations) {
      for (const path of possiblePaths) {
        const testPath = path.replace(appName, variation);
        try {
          execSync(`test -d "${testPath}"`);
          return testPath;
        } catch {
          continue;
        }
      }
    }
  } catch {
    // Fallback
  }
  
  // Try to find with mdfind as last resort
  try {
    const result = execSync(`mdfind "kMDItemCFBundleIdentifier == '*${appName.toLowerCase()}*'" -onlyin /Applications`).toString().trim();
    if (result) return result.split("\n")[0];
  } catch {
    // Not found
  }
  
  return null;
}

export default function Command() {
  const [file, setFile] = useState<FileEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      // Get selected file from Finder using AppleScript
      const result = execSync(`osascript -e 'tell application "Finder"
if exists (get selection) then
  set selectedItems to selection
  if (count of selectedItems) > 0 then
    set theFile to first item of selectedItems
    if class of theFile is file then
      return POSIX path of theFile
    end if
  end if
end if
return ""
end tell'`).toString().trim();
      
      if (result && result !== "") {
        const ext = extname(result).toLowerCase().slice(1);
        
        if (FILE_TYPE_MAP[ext]) {
          setFile({
            name: basename(result),
            path: result,
            extension: ext,
          });
        } else {
          setError(`File type .${ext} is not supported`);
        }
      } else {
        setError("No file selected in Finder - please select an Adobe file in Finder first");
      }
    } catch {
      setError("Could not get selected file from Finder. Please select a file first.");
    }
    setLoading(false);
  }, []);

  const openFileWithApp = (filePath: string, extension: string) => {
    const appName = FILE_TYPE_MAP[extension];
    if (!appName) {
      showToast(Toast.Style.Failure, "No app found", `No Adobe app mapped for ${extension} files`);
      return;
    }

    const appPath = getAdobeAppPath(appName);
    if (!appPath) {
      showToast(Toast.Style.Failure, "App not found", `${appName} not installed`);
      return;
    }

    try {
      execSync(`open -a "${appPath}" "${filePath}"`);
      showToast(Toast.Style.Success, "Opened", `Opened with ${appName}`);
    } catch {
      showToast(Toast.Style.Failure, "Error", `Could not open file with ${appName}`);
    }
  };

  return (
    <List isLoading={loading}>
      {error ? (
        <List.Item title={`Error: ${error}`} icon={Icon.XmarkCircle} />
      ) : file ? (
        <List.Item
          title={file.name}
          subtitle={`${file.extension.toUpperCase()} → Open with ${FILE_TYPE_MAP[file.extension]}`}
          icon={Icon.Document}
          actions={
            <ActionPanel>
              <Action
                title={`Open with ${FILE_TYPE_MAP[file.extension]}`}
                icon={Icon.Download}
                onAction={() => openFileWithApp(file.path, file.extension)}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.Item title="No file selected" subtitle="Select a file in Finder and run this command" icon={Icon.Info} />
      )}
    </List>
  );
}
