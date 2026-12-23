import type { SupervisorConnectionState } from "@t3tools/client-runtime/connection";

/** How the link to the T3 Code server is doing, in a word or two of English for `t`. */
export function connectionStatus(
  { phase }: Pick<SupervisorConnectionState, "phase">,
  shell: { readonly live: boolean; readonly failed: boolean },
) {
  switch (phase) {
    case "connected":
      return shell.failed ? "Sync failed" : shell.live ? "Connected" : "Syncing";
    case "blocked":
      return "Access blocked";
    case "backoff":
      return "Reconnecting";
    case "offline":
      return "Offline";
    default:
      return "Connecting";
  }
}

export type ConnectionStatus = ReturnType<typeof connectionStatus>;
