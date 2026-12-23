import { afterEach, describe, expect, it } from "vite-plus/test";
import { systemLanguage } from "../platform/systemLanguage.ts";
import { FRENCH } from "./french.ts";
import { setLanguage, t } from "./language.ts";

afterEach(() => setLanguage("en"));

describe("language", () => {
  it.each([
    [{ LANG: "fr_FR.UTF-8" }, "darwin", "en", "fr"],
    [{ LC_ALL: "en_US.UTF-8", LANG: "fr_FR.UTF-8" }, "darwin", "fr", "en"],
    [{ LANG: "C.UTF-8" }, "darwin", "fr", "fr"],
    [{}, "darwin", undefined, "en"],
    [{ LANG: "de_DE.UTF-8" }, "darwin", "fr", "en"],
    [{ LANG: "C" }, "linux", "fr", "en"],
  ] as const)("starts from %o on %s", (environment, platform, mac, expected) => {
    expect(systemLanguage(environment, platform, () => mac)).toBe(expected);
  });

  it("keeps every value of a sentence in its French", () => {
    const slots = (text: string) => (text.match(/\{\d+\}/gu) ?? []).toSorted();
    for (const [english, french] of FRENCH) expect(slots(french), english).toEqual(slots(english));
  });

  it("puts values where each language wants them, and leaves unknown words alone", () => {
    const count = 3;
    expect(t`used ${count} tools`).toBe("used 3 tools");
    setLanguage("fr");
    expect(t`used ${count} tools`).toBe("3 outils utilisés");
    expect(t("Anything else")).toBe("Anything else");
  });
});
