import { ProjectIconColor, type OrchestrationProjectShell } from "@t3tools/contracts";
import { isLightTheme, type SemanticTheme } from "./theme.ts";

/** The shades T3 Code draws project icons in: the first on a light page, the second on a dark one. */
const SHADES: { readonly [Color in ProjectIconColor]: readonly [light: string, dark: string] } = {
  gray: ["#4b5563", "#9ca3af"],
  red: ["#dc2626", "#f87171"],
  orange: ["#ea580c", "#fb923c"],
  amber: ["#d97706", "#fbbf24"],
  yellow: ["#ca8a04", "#facc15"],
  lime: ["#65a30d", "#a3e635"],
  green: ["#16a34a", "#4ade80"],
  emerald: ["#059669", "#34d399"],
  teal: ["#0d9488", "#2dd4bf"],
  cyan: ["#0891b2", "#22d3ee"],
  sky: ["#0284c7", "#38bdf8"],
  blue: ["#2563eb", "#60a5fa"],
  indigo: ["#4f46e5", "#818cf8"],
  violet: ["#7c3aed", "#a78bfa"],
  purple: ["#9333ea", "#c084fc"],
  fuchsia: ["#c026d3", "#e879f9"],
  pink: ["#db2777", "#f472b6"],
  rose: ["#e11d48", "#fb7185"],
};

/** Has to agree with `projectColor` in `apps/web/src/projectIdentity.ts`, or the clients differ. */
function colorFromName(name: string): ProjectIconColor {
  const colors = ProjectIconColor.literals;
  let index = 0;
  for (const glyph of name.normalize("NFKC").trim().toLocaleLowerCase("en-US") || "project")
    index = (index * 31 + (glyph.codePointAt(0) ?? 0)) % colors.length;
  return colors[index]!;
}

/** The color chosen with the project's icon, or else the one T3 Code gives its name. */
export function projectColor(
  project: Pick<OrchestrationProjectShell, "title" | "projectIcon">,
  theme: SemanticTheme,
) {
  const icon = project.projectIcon;
  const color = icon && icon.kind !== "emoji" ? icon.color : colorFromName(project.title);
  return SHADES[color][isLightTheme(theme) ? 0 : 1];
}
