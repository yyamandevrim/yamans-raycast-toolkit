import { ActionPanel, Action, Icon, List, Clipboard, showToast, Toast } from "@raycast/api";
import { useState, useMemo } from "react";
import { readFileSync, existsSync } from "fs";

type Alias = {
  name: string;
  command: string;
  section: string;
};

function parseAliasesFile(filePath: string): { aliases: Alias[]; sections: string[] } {
  if (!existsSync(filePath)) {
    throw new Error(`Aliases file not found: ${filePath}`);
  }

  const content = readFileSync(filePath, "utf-8");
  const lines = content.split("\n");

  const aliases: Alias[] = [];
  const sectionsSet = new Set<string>();
  let currentSection = "Other";

  for (const line of lines) {
    const trimmed = line.trim();

    // Check for section headers
    const sectionMatch = trimmed.match(/^#\s*=+\s*$/);
    if (sectionMatch) {
      continue; // Skip separator lines
    }

    // Check for section title (line starting with # but not all =)
    if (trimmed.startsWith("#") && !trimmed.match(/^#+\s*=+\s*$/)) {
      const sectionTitle = trimmed.replace(/^#\s*/, "").replace(/\s*=+\s*$/, "").trim();
      if (sectionTitle && sectionTitle !== "=========================") {
        currentSection = sectionTitle;
        sectionsSet.add(currentSection);
      }
      continue;
    }

    // Parse alias lines (skip aliases with -s flag)
    const aliasMatch = trimmed.match(/^alias\s+([^=\s]+)=(.+)$/);
    if (aliasMatch && !trimmed.includes("alias -s")) {
      const [, name, command] = aliasMatch;
      // Remove quotes from command
      let cleanCommand = command.trim();
      if ((cleanCommand.startsWith('"') && cleanCommand.endsWith('"')) || 
          (cleanCommand.startsWith("'") && cleanCommand.endsWith("'"))) {
        cleanCommand = cleanCommand.slice(1, -1);
      }

      aliases.push({
        name: name.trim(),
        command: cleanCommand,
        section: currentSection,
      });
    }
  }

  const sections = Array.from(sectionsSet);
  return { aliases, sections };
}

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const [selectedSection, setSelectedSection] = useState<string>("All Aliases");

  const { aliases, sections, error } = useMemo(() => {
    try {
      const aliasesPath = "/Users/yamandevrim/.config/zsh/aliases.zsh";
      const result = parseAliasesFile(aliasesPath);
      return { ...result, error: null };
    } catch (err) {
      return { aliases: [], sections: [], error: (err as Error).message };
    }
  }, []);

  if (error) {
    showToast({
      style: Toast.Style.Failure,
      title: "Failed to load aliases",
      message: error,
    });
  }

  const filteredAliases = useMemo(() => {
    let filtered = aliases;

    // Filter by section
    if (selectedSection !== "All Aliases") {
      filtered = filtered.filter((alias) => alias.section === selectedSection);
    }

    // Filter by search text
    if (searchText) {
      const search = searchText.toLowerCase();
      filtered = filtered.filter(
        (alias) =>
          alias.name.toLowerCase().includes(search) || alias.command.toLowerCase().includes(search)
      );
    }

    return filtered;
  }, [aliases, selectedSection, searchText]);

  // Only show sections that have aliases
  const availableSections = useMemo(() => {
    const sectionCounts = new Map<string, number>();
    aliases.forEach((alias) => {
      sectionCounts.set(alias.section, (sectionCounts.get(alias.section) || 0) + 1);
    });
    const nonEmptySections = sections.filter((section) => sectionCounts.get(section)! > 0);
    return ["All Aliases", ...nonEmptySections];
  }, [aliases, sections]);

  const allSections = availableSections;

  return (
    <List
      navigationTitle="ZSH Aliases"
      searchBarPlaceholder="Search aliases..."
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by Section"
          value={selectedSection}
          onChange={(newValue) => setSelectedSection(newValue)}
        >
          {allSections.map((section) => (
            <List.Dropdown.Item key={section} title={section} value={section} />
          ))}
        </List.Dropdown>
      }
    >
      {filteredAliases.length === 0 ? (
        <List.EmptyView
          icon={Icon.QuestionMarkCircle}
          title="No aliases found"
          description={searchText ? "Try a different search term" : "No aliases available"}
        />
      ) : (
        filteredAliases.map((alias) => (
          <List.Item
            key={`${alias.section}-${alias.name}`}
            icon={Icon.Terminal}
            title={alias.name}
            subtitle={alias.command}
            accessories={[{ text: alias.section, icon: Icon.Tag }]}
            actions={
              <ActionPanel>
                <Action.Open
                  title="Run in Terminal"
                  target={`iterm://run?command=${encodeURIComponent(alias.command)}`}
                  application="com.googlecode.iterm2"
                  icon={Icon.Terminal}
                />
                <Action.CopyToClipboard
                  title="Copy Alias Name"
                  content={alias.name}
                  shortcut={{ modifiers: ["cmd"], key: "c" }}
                />
                <Action.CopyToClipboard
                  title="Copy Command"
                  content={alias.command}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
                />
                <Action.CopyToClipboard
                  title="Copy Full Alias Definition"
                  content={`alias ${alias.name}="${alias.command}"`}
                  shortcut={{ modifiers: ["cmd", "opt"], key: "c" }}
                />
                <Action.Paste
                  title="Paste Alias Name"
                  content={alias.name}
                  shortcut={{ modifiers: ["cmd"], key: "v" }}
                />
                <Action.Paste
                  title="Paste Command"
                  content={alias.command}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "v" }}
                />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
