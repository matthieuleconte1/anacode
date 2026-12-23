// Puts the `anacode` and `atn` commands in ~/.local/bin. Both run this checkout's start-tui.sh.
// Run by `pnpm run install:tui`; safe to run again after moving the checkout.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const marker = "# Installed by Anacode (pnpm run install:tui).";
const launcher = NodeURL.fileURLToPath(new URL("../../../start-tui.sh", import.meta.url));
const binDir = NodePath.join(NodeOS.homedir(), ".local", "bin");
const quoted = `'${launcher.replaceAll("'", `'\\''`)}'`;

/** Returns whether the command is in place. One that belongs to something else is left alone. */
async function install(name, options) {
  const target = NodePath.join(binDir, name);
  const existing = await NodeFSP.readFile(target, "utf8").catch(() => null);
  if (existing !== null && !existing.includes(marker)) {
    process.stderr.write(
      `${target} already exists and was not installed by Anacode, so it was left alone.\n` +
        `Remove it and run pnpm run install:tui again, or keep using ${[launcher, options].filter(Boolean).join(" ")}.\n`,
    );
    process.exitCode = 1;
    return;
  }
  await NodeFSP.mkdir(binDir, { recursive: true });
  const command = [quoted, options, '"$@"'].filter(Boolean).join(" ");
  await NodeFSP.writeFile(target, `#!/usr/bin/env bash\n${marker}\nexec ${command}\n`, {
    mode: 0o755,
  });
  await NodeFSP.chmod(target, 0o755);
  process.stdout.write(`\nInstalled the ${name} command at ${target}.\n`);
}

await install("anacode", "");
await install("atn", "--attenna");

if (process.exitCode === undefined) {
  process.stdout.write(
    `They run ${launcher}, so pass them any launcher option, e.g. anacode --pair.\n`,
  );
  const onPath = (process.env.PATH ?? "")
    .split(NodePath.delimiter)
    .some((entry) => NodePath.resolve(entry) === binDir);
  if (!onPath) {
    process.stdout.write(
      `\n${binDir} is not on your PATH yet. Add this line to your shell profile\n` +
        `(~/.zshrc or ~/.bashrc), then open a new terminal:\n\n` +
        `  export PATH="$HOME/.local/bin:$PATH"\n`,
    );
  }
}
