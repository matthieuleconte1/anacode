import { isLanguage, LANGUAGES, t } from "../ui/language.ts";
import { CommandPalette } from "./CommandPalette.tsx";
import { useThemeControl } from "./ThemeRoot.tsx";

/** Each language under its own name, so it can be found from any other. */
export function LanguagePicker({
  active,
  height,
  onClose,
}: {
  readonly active: boolean;
  readonly height: number;
  readonly onClose: () => void;
}) {
  const { language, saveLanguage } = useThemeControl();
  return (
    <CommandPalette
      items={LANGUAGES.map(({ id, name }) => ({
        id,
        label: name,
        detail: "",
        current: id === language,
      }))}
      initialId={language}
      height={height}
      active={active}
      placeholder={t("Search")}
      onChoose={(id) => {
        if (isLanguage(id)) saveLanguage(id);
        onClose();
      }}
      onClose={onClose}
    />
  );
}
