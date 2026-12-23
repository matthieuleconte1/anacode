// @effect-diagnostics nodeBuiltinImport:off - Sets the environment the tests run in.
import * as NodeProcess from "node:process";

// Over SSH the app copies through the terminal only, so no test can replace the clipboard of the
// person running it. An editor that returns at once keeps a stray Ctrl+G from hanging the suite.
NodeProcess.env.SSH_CONNECTION = "test";
NodeProcess.env.VISUAL = "true";
