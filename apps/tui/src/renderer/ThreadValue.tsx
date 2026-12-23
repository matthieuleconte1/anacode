import { useAtomValue } from "@effect/atom-react";
import type { ThreadId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import type { ReactNode } from "react";
import type { TuiClient } from "../connection/clientRuntime.ts";
import type { TuiThread } from "../connection/models.ts";

/** Follows one thread for a view that is chosen before its thread is known. */
export function ThreadValue({
  client,
  threadId,
  children,
}: {
  readonly client: TuiClient;
  readonly threadId: ThreadId;
  readonly children: (thread: TuiThread | null) => ReactNode;
}) {
  return children(Option.getOrNull(useAtomValue(client.thread(threadId)).data));
}
