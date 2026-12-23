import { initializeGT } from "gt-i18n";

/**
 * T3's shared client code words its labels and errors through GT, which throws until it is set up.
 * The TUI has no language setting, so it shows the English source text. Import this module before
 * anything that renders.
 */
await initializeGT({ defaultLocale: "en" });
