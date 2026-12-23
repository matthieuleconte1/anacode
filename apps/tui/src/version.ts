import packageJson from "../package.json" with { type: "json" };

export const TUI_VERSION: string = packageJson.version;
