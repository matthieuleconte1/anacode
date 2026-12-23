import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTest from "node:test";
import * as NodeURL from "node:url";

const installer = NodeURL.fileURLToPath(new URL("./install-command.mjs", import.meta.url));

const install = (env) =>
  NodeChildProcess.spawnSync(process.execPath, [installer], {
    env,
    encoding: "utf8",
    timeout: 10_000,
  });

NodeTest.test("installs commands that forward to start-tui.sh", async () => {
  const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t3-tui-install-"));
  const fakeBin = NodePath.join(root, "fake-bin");
  const log = NodePath.join(root, "npx.log");
  await NodeFSP.mkdir(fakeBin);
  await NodeFSP.writeFile(
    NodePath.join(fakeBin, "npx"),
    `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >> "$TUI_INSTALL_TEST_LOG"\n`,
    { mode: 0o755 },
  );
  // Whatever Node this machine has, the launcher has to take its npx route here.
  await NodeFSP.writeFile(NodePath.join(fakeBin, "node"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const command = NodePath.join(root, ".local", "bin", "anacode");
  try {
    const env = { ...process.env, HOME: root, PATH: `${fakeBin}:${process.env.PATH}` };
    const first = install(env);
    NodeAssert.equal(first.status, 0, first.stderr);
    NodeAssert.match(first.stdout, /Installed the anacode command/);
    NodeAssert.match(first.stdout, /is not on your PATH yet/);

    const onPath = install({ ...env, PATH: `${NodePath.dirname(command)}:${env.PATH}` });
    NodeAssert.equal(onPath.status, 0, onPath.stderr);
    NodeAssert.doesNotMatch(onPath.stdout, /not on your PATH/);

    const run = NodeChildProcess.spawnSync(command, ["--help"], {
      env: { ...env, TUI_INSTALL_TEST_LOG: log },
      cwd: root,
      encoding: "utf8",
      timeout: 10_000,
    });
    NodeAssert.equal(run.status, 0, run.stderr);
    NodeAssert.match(await NodeFSP.readFile(log, "utf8"), /dist\/cli\/bin\.js --help$/m);

    const attenna = NodeChildProcess.spawnSync(
      NodePath.join(NodePath.dirname(command), "atn"),
      ["hello"],
      { env: { ...env, TUI_INSTALL_TEST_LOG: log }, cwd: root, encoding: "utf8", timeout: 10_000 },
    );
    NodeAssert.equal(attenna.status, 0, attenna.stderr);
    NodeAssert.match(await NodeFSP.readFile(log, "utf8"), /bin\.js --attenna hello$/m);

    await NodeFSP.writeFile(command, "#!/bin/sh\necho someone else\n");
    const foreign = install(env);
    NodeAssert.equal(foreign.status, 1);
    NodeAssert.match(foreign.stderr, /was left alone/);
    NodeAssert.equal(await NodeFSP.readFile(command, "utf8"), "#!/bin/sh\necho someone else\n");
  } finally {
    await NodeFSP.rm(root, { recursive: true, force: true });
  }
});
