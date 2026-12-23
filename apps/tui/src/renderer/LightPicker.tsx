import { t } from "../ui/language.ts";
import { isLightChoice, LIGHT_CHOICES } from "./attenna/light.ts";
import { CommandPalette } from "./CommandPalette.tsx";
import { useThemeControl } from "./ThemeRoot.tsx";

/** The light that answers a new chat. Choosing one plays it. */
export function LightPicker({
  active,
  height,
  onClose,
}: {
  readonly active: boolean;
  readonly height: number;
  readonly onClose: () => void;
}) {
  const { light, saveLight } = useThemeControl();
  return (
    <CommandPalette
      items={LIGHT_CHOICES.map(({ id, name, detail }) => ({
        id,
        label: t(name),
        detail: t(detail),
        current: id === light,
      }))}
      initialId={light}
      height={height}
      active={active}
      placeholder={t("Search")}
      onChoose={(id) => {
        if (isLightChoice(id)) saveLight(id);
        onClose();
      }}
      onClose={onClose}
    />
  );
}
