import type { TuiThread } from "../../connection/models.ts";
import type { ModelSelection, ServerProvider, ServerProviderSkill } from "@t3tools/contracts";
import {
  getProviderSkillsForSlashMenu,
  resolveProviderSkillSourceKind,
  resolveProviderSkillsForCwd,
} from "@t3tools/client-runtime/providerSkills";
import {
  buildExplicitProviderOptionSelectionsFromDescriptors,
  getProviderOptionDescriptors,
} from "@t3tools/shared/model";
import { t } from "../../ui/language.ts";

export interface ProviderCatalog {
  readonly providers: readonly ServerProvider[];
  readonly status: "loading" | "live" | "error";
}

/** Identifies a model across provider instances; saved locally by the TUI. */
export type FavoriteModel = Pick<ModelSelection, "instanceId" | "model">;

/** Every model a new thread can start with, in catalog order. */
export function availableModelChoices(providers: readonly ServerProvider[]) {
  return providers
    .filter(
      (provider) =>
        provider.enabled &&
        provider.installed &&
        provider.availability !== "unavailable" &&
        provider.status !== "error" &&
        provider.auth.status !== "unauthenticated",
    )
    .flatMap((provider) => provider.models.map((model) => ({ provider, model })));
}

export type ModelChoice = ReturnType<typeof availableModelChoices>[number];

/**
 * The model a person means by a name or part of one, such as `haiku`. An exact name wins, then the
 * preferred provider, then the shortest name, so `gpt-6` is not taken for `gpt-6-mini`.
 */
export function findModelChoice(
  choices: readonly ModelChoice[],
  query: string,
  preferredInstanceId?: string,
): ModelChoice | undefined {
  const words = query
    .toLocaleLowerCase()
    .split(/[\s/]+/u)
    .filter(Boolean);
  if (words.length === 0) return undefined;
  const wanted = words.join(" ");
  const rank = ({ provider, model }: ModelChoice) =>
    (model.slug.toLocaleLowerCase() === wanted || model.name.toLocaleLowerCase() === wanted
      ? 0
      : 1_000) +
    (provider.instanceId === preferredInstanceId ? 0 : 500) +
    model.name.length;
  return choices
    .filter(({ provider, model }) => {
      const text =
        `${provider.instanceId} ${provider.displayName ?? ""} ${model.name} ${model.slug}`.toLocaleLowerCase();
      return words.every((word) => text.includes(word));
    })
    .toSorted((left, right) => rank(left) - rank(right))[0];
}

export function isFavoriteChoice(favorites: readonly FavoriteModel[], choice: ModelChoice) {
  return favorites.some(
    (favorite) =>
      favorite.instanceId === choice.provider.instanceId && favorite.model === choice.model.slug,
  );
}

/** Moves favorites to the top in rank order; the rest keep catalog order. */
export function favoriteChoicesFirst(
  choices: readonly ModelChoice[],
  favorites: readonly FavoriteModel[],
) {
  return [
    ...favorites.flatMap(
      (favorite) =>
        choices.find(
          (choice) =>
            choice.provider.instanceId === favorite.instanceId &&
            choice.model.slug === favorite.model,
        ) ?? [],
    ),
    ...choices.filter((choice) => !isFavoriteChoice(favorites, choice)),
  ];
}

export function toggleFavoriteModel(
  favorites: readonly FavoriteModel[],
  target: FavoriteModel,
): readonly FavoriteModel[] {
  const remaining = favorites.filter(
    (favorite) => favorite.instanceId !== target.instanceId || favorite.model !== target.model,
  );
  return remaining.length === favorites.length ? [...favorites, target] : remaining;
}

/** Places a favorite at `index`, counted after it is taken out of the list. */
export function moveFavoriteModel(
  favorites: readonly FavoriteModel[],
  target: FavoriteModel,
  index: number,
): readonly FavoriteModel[] {
  const remaining = favorites.filter(
    (favorite) => favorite.instanceId !== target.instanceId || favorite.model !== target.model,
  );
  return [...remaining.slice(0, index), target, ...remaining.slice(index)];
}

export function selectableSkills(provider: ServerProvider, cwd: string | null) {
  const root = cwd?.replaceAll("\\", "/").replace(/\/+$/, "");
  const rank = (skill: ServerProviderSkill) => {
    const source = resolveProviderSkillSourceKind(skill);
    const path = skill.path.replaceAll("\\", "/");
    const inWorkspace = root !== undefined && path.startsWith(`${root}/`);
    return source === "repo" || source === "project" || inWorkspace ? 0 : 1;
  };
  // Rank before name deduplication so a global entry cannot hide a repo skill.
  return getProviderSkillsForSlashMenu(
    resolveProviderSkillsForCwd(provider, cwd).toSorted((left, right) => rank(left) - rank(right)),
    true,
  );
}

export function skillPrefix(provider: ServerProvider, skill: ServerProviderSkill) {
  return `${provider.driver === "claudeAgent" || provider.driver === "cursor" ? "/" : "$"}${skill.name} `;
}

/** `provider` is the one that offers `next`, which may not be the one the thread uses now. */
export function modelChangeProblem(
  thread: TuiThread,
  provider: ServerProvider | undefined,
  next: ModelSelection,
): string | null {
  if (
    !provider ||
    !provider.enabled ||
    !provider.installed ||
    provider.availability === "unavailable" ||
    provider.status === "error" ||
    provider.auth.status === "unauthenticated"
  )
    return t("This provider is unavailable. Set it up in Settings (press , from the sidebar).");
  if (next.instanceId !== thread.modelSelection.instanceId) {
    if (thread.latestTurn?.state === "running" || thread.session?.status === "starting")
      return t("Wait for the agent to finish, or stop it with Esc, before changing provider.");
    if (!thread.canSwitchProvider)
      return t("This conversation cannot change provider. Start a new one with /clear.");
  }
  if (!provider.models.some((model) => model.slug === next.model))
    return t("That model is no longer advertised by this provider.");
  return null;
}

export function selectionForModel(
  provider: ServerProvider,
  slug: string,
  previous: ModelSelection,
): ModelSelection {
  if (previous.instanceId === provider.instanceId && previous.model === slug) return previous;
  const model = provider.models.find((item) => item.slug === slug);
  const descriptors = getProviderOptionDescriptors({
    caps: model?.capabilities ?? {},
    selections: previous.instanceId === provider.instanceId ? previous.options : undefined,
  });
  const options = buildExplicitProviderOptionSelectionsFromDescriptors(
    descriptors,
    previous.options,
  );
  return { instanceId: provider.instanceId, model: slug, ...(options ? { options } : {}) };
}

export function modelOptionsAreValid(provider: ServerProvider, selection: ModelSelection): boolean {
  const descriptors =
    provider.models.find((model) => model.slug === selection.model)?.capabilities
      ?.optionDescriptors ?? [];
  return (selection.options ?? []).every((option) => {
    const descriptor = descriptors.find((entry) => entry.id === option.id);
    return descriptor?.type === "boolean"
      ? typeof option.value === "boolean"
      : descriptor?.options.some((choice) => choice.id === option.value) === true;
  });
}
