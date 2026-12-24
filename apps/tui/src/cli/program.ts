/// <reference types="node" />
// @effect-diagnostics nodeBuiltinImport:off

import { createElement } from "react";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as NodeProcess from "node:process";
import * as NodePath from "node:path";

import {
  normalizeTuiHttpOrigin,
  pairExistingTuiEnvironment,
  reattachAuthenticatedTuiEnvironment,
  TuiEnvironmentReattachError,
} from "../connection/authenticatedEnvironment.ts";
import { createTuiClient, type TuiClient } from "../connection/clientRuntime.ts";
import { makeSelfUpdate } from "../platform/selfUpdate.ts";
import { makeTuiCredentialStore, type TuiCredentialStore } from "../connection/credentialStore.ts";
import {
  makeTuiLocalEnvironmentSupervisor,
  makeTuiLocalEnvironmentSupervisorWithOperations,
} from "../connection/localEnvironmentSupervisor.ts";
import type { TuiDaemon } from "../daemon/daemon.ts";
import { readPairingCredential } from "./pairingInput.ts";
import { App } from "../renderer/App.tsx";
import { UiProvider } from "../ui/context.tsx";
import { detectTerminalCapabilities } from "../ui/capabilities.ts";
import { startRendererRuntime } from "../renderer/runtime.tsx";
import { runTuiLifecycle } from "./lifecycle.ts";
import {
  buildTuiLaunchOptions,
  formatTuiCliError,
  TuiCliUsageError,
  type TuiCliOptions,
} from "./options.ts";
import { openTuiSessionState } from "../persistence/sessionStore.ts";
import type { TuiSessionState } from "../persistence/sessionState.ts";
import { formatFarewell, type OpenConversation } from "./farewell.ts";
import { readPipedText, runPrint } from "./print.ts";
import { TuiShutdownController } from "./shutdown.ts";
import { isLanguage, setLanguage, t } from "../ui/language.ts";

export interface RunTuiPrototypeOptions {
  readonly cli: TuiCliOptions;
  readonly serverEntryPath: string;
  /** The packaged build's background server, used when no other environment is saved. */
  readonly localDaemon?: Pick<TuiDaemon, "origin" | "ensureRunning" | "mintPairingToken">;
}

const isReattachError = Schema.is(TuiEnvironmentReattachError);

/**
 * The local daemon's origin when this launch should use it: `--local`, or no explicit environment
 * was requested and the saved credential, if any, is for it.
 */
async function resolveLocalDaemonOrigin(
  options: RunTuiPrototypeOptions,
  savedOrigin: string | undefined,
): Promise<string | undefined> {
  const daemon = options.localDaemon;
  if (!daemon || options.cli.connect || options.cli.newEnvironment) return undefined;
  if (!options.cli.local && savedOrigin !== undefined && savedOrigin !== (await daemon.origin())) {
    return undefined;
  }
  return daemon.ensureRunning();
}

/** Reattaches to the local daemon, pairing through its own CLI when no usable credential exists. */
function makeLocalDaemonSupervisor(input: {
  readonly origin: string;
  readonly daemon: NonNullable<RunTuiPrototypeOptions["localDaemon"]>;
  readonly credentialStore: TuiCredentialStore;
}) {
  const pair = Effect.tryPromise({
    try: () => input.daemon.mintPairingToken(),
    catch: (error) => {
      NodeProcess.stderr.write(`${formatTuiCliError(error)}\n`);
      return new TuiEnvironmentReattachError({ failure: "rejected" });
    },
  }).pipe(
    Effect.flatMap((token) =>
      pairExistingTuiEnvironment({
        httpBaseUrl: input.origin,
        credential: new TextEncoder().encode(token),
        credentialStore: input.credentialStore,
      }),
    ),
    Effect.mapError((error) =>
      isReattachError(error) ? error : new TuiEnvironmentReattachError({ failure: "rejected" }),
    ),
  );
  return makeTuiLocalEnvironmentSupervisorWithOperations({
    reattach: () =>
      reattachAuthenticatedTuiEnvironment({
        credentialStore: input.credentialStore,
        expectedHttpBaseUrl: input.origin,
      }).pipe(
        Effect.catchIf(
          (error) => error.failure === "missing" || error.failure === "rejected",
          () => pair,
        ),
      ),
  });
}

export async function runTuiPrototype(options: RunTuiPrototypeOptions): Promise<number> {
  const stateDirectory = options.cli.newEnvironment
    ? NodePath.join(options.cli.stateDir, "standalone")
    : options.cli.stateDir;
  const credentialStore = makeTuiCredentialStore({ stateDirectory });
  if (options.cli.pairStdin && options.cli.connect) {
    const credential = await readPairingCredential(NodeProcess.stdin, options.cli.connect);
    try {
      const paired = await Effect.runPromise(
        pairExistingTuiEnvironment({
          httpBaseUrl: options.cli.connect,
          credential,
          credentialStore,
        }),
      );
      paired.bearer.clear();
      NodeProcess.stdout.write(t("Connected to T3 Code.\n"));
      return 0;
    } finally {
      credential.fill(0);
    }
  }
  const piped = options.cli.print ? await readPipedText(NodeProcess.stdin) : "";
  if (options.cli.print && !options.cli.prompt && !piped)
    throw new TuiCliUsageError(t("--print needs a message, as an argument or piped in."));
  let sessionState: TuiSessionState | undefined;
  // Set by the launcher. The programs this app starts must not think they were just updated.
  const updatedTo = NodeProcess.env.ANACODE_UPDATED || null;
  delete NodeProcess.env.ANACODE_UPDATED;
  let conversation: OpenConversation | null = null;
  const shutdown = new TuiShutdownController();
  shutdown.attachToProcess(process);
  try {
    const saved = await Effect.runPromise(Effect.option(credentialStore.read()));
    const savedOrigin =
      saved._tag === "Some" ? normalizeTuiHttpOrigin(saved.value.httpOrigin) : undefined;
    const localDaemonOrigin = await resolveLocalDaemonOrigin(options, savedOrigin);
    const supervisor = await Effect.runPromise(
      localDaemonOrigin && options.localDaemon
        ? makeLocalDaemonSupervisor({
            origin: localDaemonOrigin,
            daemon: options.localDaemon,
            // Its own credential, so pairing with another T3 Code never replaces it.
            credentialStore: makeTuiCredentialStore({
              stateDirectory: NodePath.join(stateDirectory, "local"),
            }),
          })
        : makeTuiLocalEnvironmentSupervisor({
            credentialStore,
            ...(options.cli.connect
              ? { reattach: { expectedHttpBaseUrl: options.cli.connect } }
              : {}),
            ...(options.cli.newEnvironment
              ? {
                  start: buildTuiLaunchOptions(
                    { ...options.cli, stateDir: stateDirectory },
                    {
                      executable: NodeProcess.execPath,
                      serverEntryPath: options.serverEntryPath,
                      env: NodeProcess.env,
                    },
                  ),
                }
              : {}),
          }),
    );
    const exitCode = await runTuiLifecycle({
      shutdown,
      start: (signal) => Effect.runPromise(supervisor.connect, { signal }),
      render: async ({ onFatal, onExit }, lease): Promise<{ close: () => Promise<void> }> => {
        const registry = AtomRegistry.make();
        sessionState = openTuiSessionState({
          stateDirectory,
          registry,
          environmentId: lease.environment.readiness.descriptor.environmentId,
          httpOrigin: lease.environment.readiness.httpBaseUrl,
        });
        const chosenLanguage = sessionState.preference("language");
        if (isLanguage(chosenLanguage)) setLanguage(chosenLanguage);
        const client: TuiClient = {
          ...createTuiClient(lease.environment, sessionState),
          updates: makeSelfUpdate(updatedTo),
        };
        const { print, prompt = "", model, permissionMode, resume } = options.cli;
        if (print) {
          void runPrint({
            client,
            registry,
            cli: options.cli,
            prompt: [prompt, piped].filter(Boolean).join("\n\n"),
            signal: shutdown.abortController.signal,
            stdout: (text) => NodeProcess.stdout.write(text),
            stderr: (text) => NodeProcess.stderr.write(text),
          }).then(onExit, (error: unknown) => {
            if (!shutdown.reason) NodeProcess.stderr.write(`${formatTuiCliError(error)}\n`);
            onExit(1);
          });
          return { close: async () => registry.dispose() };
        }
        return startRendererRuntime({
          registry,
          children: createElement(
            UiProvider,
            { capabilities: detectTerminalCapabilities(NodeProcess.env) },
            createElement(App, {
              onInterrupt: () => onExit(0),
              onConversationChange: (open) => {
                conversation = open;
              },
              client,
              launch: {
                folder: options.cli.cwd,
                ...(options.cli.attenna ? { face: "attenna" as const } : {}),
                ...(prompt ? { prompt } : {}),
                ...(model ? { model } : {}),
                ...(permissionMode ? { permissionMode } : {}),
                ...(resume ? { open: resume } : {}),
              },
            }),
          ),
          onError: onFatal,
        });
      },
      waitForChildExit: (lease) =>
        lease.ownership === "foreground"
          ? Effect.runPromise(lease.environment.child.waitForExit())
          : new Promise<never>(() => {}),
      drainChildOutput: (lease) => {
        if (lease.ownership === "foreground") {
          lease.environment.child.stdout.resume();
          lease.environment.child.stderr.resume();
        }
      },
      closeRuntime: (runtime) => runtime.close(),
      clearBearer: (lease) => lease.environment.bearer.clear(),
      terminateChild: () => Effect.runPromise(supervisor.release("terminate-owned")),
      reportError: (error) => {
        NodeProcess.stderr.write(`${formatTuiCliError(error)}\n`);
        if (options.localDaemon && !localDaemonOrigin && savedOrigin && isReattachError(error)) {
          NodeProcess.stderr.write(
            `The saved T3 connection is ${savedOrigin}. Start that T3 Code, or run ` +
              "`t3tui --local` to use t3tui's own background server.\n",
          );
        }
      },
    });
    const left = conversation as OpenConversation | null;
    if (left && exitCode === 0 && shutdown.reason?.kind === "exit" && NodeProcess.stdout.isTTY) {
      const { color, unicode } = detectTerminalCapabilities(NodeProcess.env);
      const trueColor = /truecolor|24bit/u.test(NodeProcess.env.COLORTERM ?? "");
      NodeProcess.stdout.write(
        formatFarewell(left, { color: color && trueColor, unicode }, NodeProcess.stdout.columns),
      );
    }
    return exitCode;
  } finally {
    sessionState?.close();
    shutdown.disposeProcessListeners();
  }
}
