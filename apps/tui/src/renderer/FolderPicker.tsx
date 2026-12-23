import { RegistryContext } from "@effect/atom-react";
import {
  ensureBrowseDirectoryPath,
  findProjectByPath,
  getBrowseParentPath,
} from "@t3tools/client-runtime/state/projects";
import type { FilesystemBrowseResult, ProjectId } from "@t3tools/contracts";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import type { TuiClient } from "../connection/clientRuntime.ts";
import { displayPath } from "../ui/displayPath.ts";
import type { ShellThreadRows } from "./AppShell.tsx";
import { CommandPalette, type CommandPaletteItem } from "./CommandPalette.tsx";
import { t } from "../ui/language.ts";

const PROJECT = "project:";
const OPEN = "open:";
const BROWSE = "browse";
const USE = "use";

const isTypedPath = (text: string) => /^(?:\/|~(?:\/|$))/u.test(text);

export type FolderChoice = { readonly projectId: ProjectId } | { readonly folder: string };

/**
 * Where the next conversation works: a known project, or any folder of the server's computer,
 * found by walking through it or by typing its path.
 */
export function FolderPicker({
  client,
  rows,
  current,
  initialPath,
  height,
  active,
  onChoose,
  onClose,
}: {
  readonly client: TuiClient;
  readonly rows: ShellThreadRows;
  /** The folder chosen now. */
  readonly current: string | null;
  /** Opens inside this folder. A relative one starts from the current folder. */
  readonly initialPath?: string;
  readonly height: number;
  readonly active: boolean;
  readonly onChoose: (choice: FolderChoice) => void;
  readonly onClose: () => void;
}) {
  const registry = useContext(RegistryContext);
  const [opened, setOpened] = useState<FilesystemBrowseResult | null>(null);
  const [typed, setTyped] = useState("");
  const [loading, setLoading] = useState(Boolean(initialPath));
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const read = (path: string) => {
    const own = ++generation.current;
    return client.newProjects.browse(registry, ensureBrowseDirectoryPath(path)).then(
      (result) => {
        if (own !== generation.current) return;
        setOpened(result);
        setTyped("");
        setError(null);
        setLoading(false);
      },
      () => {
        if (own !== generation.current) return;
        setError(t`Could not read ${displayPath(path)}.`);
        setLoading(false);
      },
    );
  };
  const open = (path: string) => {
    setLoading(true);
    setError(null);
    void read(path);
  };
  useEffect(() => {
    if (initialPath)
      void read(
        isTypedPath(initialPath)
          ? initialPath
          : `${ensureBrowseDirectoryPath(current ?? "~/")}${initialPath}`,
      );
    return () => {
      generation.current += 1;
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- Only the folder it was opened with is read by itself.
  }, []);
  const here = opened ? withoutSlash(opened.parentPath) : null;
  const parent = here ? getBrowseParentPath(here) : null;
  const items = useMemo<readonly CommandPaletteItem[]>(() => {
    const goTo: readonly CommandPaletteItem[] = isTypedPath(typed)
      ? [{ id: `${OPEN}${typed}`, label: typed, detail: t("Open this path"), rank: 1_000_000 }]
      : [];
    if (opened && here)
      return [
        ...goTo,
        {
          id: USE,
          label: t("Use this folder"),
          detail: displayPath(here),
          current: here === current,
          rank: 3,
        },
        ...(parent ? [{ id: `${OPEN}${parent}`, label: "..", detail: t("Go up"), rank: 2 }] : []),
        ...opened.entries
          .toSorted((left, right) => left.name.localeCompare(right.name))
          .map((entry) => ({
            id: `${OPEN}${entry.fullPath}`,
            label: `${entry.name}/`,
            detail: "",
          })),
      ];
    const lastUsed = new Map<ProjectId, number>();
    for (const thread of rows.threads)
      lastUsed.set(
        thread.projectId,
        Math.max(lastUsed.get(thread.projectId) ?? 0, Date.parse(thread.updatedAt) || 0),
      );
    return [
      ...goTo,
      {
        id: BROWSE,
        label: t("Browse folders..."),
        detail: t("Any other folder"),
        group: "Folders",
      },
      ...rows.projects
        .toSorted((left, right) => (lastUsed.get(right.id) ?? 0) - (lastUsed.get(left.id) ?? 0))
        .map((project) => ({
          id: `${PROJECT}${project.id}`,
          label: project.title,
          detail: displayPath(project.workspaceRoot),
          current: project.workspaceRoot === current,
          group: "Projects",
        })),
    ];
  }, [typed, opened, here, parent, current, rows.projects, rows.threads]);
  return (
    <CommandPalette
      // Each folder starts with an empty search and the cursor at the top.
      key={here ?? ""}
      items={items}
      height={height}
      active={active}
      placeholder={
        opened ? t("Search in this folder, or type a path") : t("Search projects, or type a path")
      }
      footer={
        error ??
        (loading
          ? t("Loading folders...")
          : opened
            ? t("enter open  ·  esc back to projects")
            : t("enter choose  ·  esc close"))
      }
      onSearchQueryChange={(query) => setTyped(isTypedPath(query) ? query : "")}
      onChoose={(id) => {
        if (id === BROWSE) open((current && getBrowseParentPath(current)) ?? "~/");
        else if (id.startsWith(OPEN)) open(id.slice(OPEN.length));
        else if (id.startsWith(PROJECT)) {
          const project = rows.projects.find((item) => item.id === id.slice(PROJECT.length));
          if (project) onChoose({ projectId: project.id });
        } else if (id === USE && here) {
          const project = findProjectByPath(rows.projects, here);
          onChoose(project ? { projectId: project.id } : { folder: here });
        }
      }}
      onClose={() => {
        if (!opened) {
          onClose();
          return;
        }
        generation.current += 1;
        setOpened(null);
        setTyped("");
        setError(null);
        setLoading(false);
      }}
    />
  );
}

/** Projects are stored without the slash at the end, except for the root of a disk. */
function withoutSlash(path: string) {
  return path.length > 1 && !/^[a-z]:[\\/]$/iu.test(path) ? path.replace(/[\\/]+$/u, "") : path;
}
