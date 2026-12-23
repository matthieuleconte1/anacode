// oxlint-disable-next-line effecttsgo/node-builtin-import -- Runs before Effect does, to word the first errors.
import * as NodeChildProcess from "node:child_process";
import { languageOf, type Language } from "../ui/language.ts";

const NEUTRAL = /^(C|POSIX)(\.|$)/u;

/** macOS keeps the reader's language apart from the terminal's, which many shells leave neutral. */
function macLocale() {
  const { stdout } = NodeChildProcess.spawnSync("defaults", ["read", "-g", "AppleLanguages"], {
    encoding: "utf8",
    timeout: 500,
  });
  return /[a-z]{2}(?=[-"\s])/u.exec(stdout ?? "")?.[0];
}

/** The language to start in until the reader chooses one. */
export function systemLanguage(
  environment: Readonly<Record<string, string | undefined>>,
  platform: string,
  readMacLocale = macLocale,
): Language {
  const locale = environment.LC_ALL || environment.LC_MESSAGES || environment.LANG;
  if (locale && !NEUTRAL.test(locale)) return languageOf(locale);
  if (platform === "darwin") return languageOf(readMacLocale() ?? "en");
  return platform === "win32" ? languageOf(Intl.DateTimeFormat().resolvedOptions().locale) : "en";
}
