import { useRenderer } from "@opentui/react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  MachineError,
  parseMachineLink,
  type Machine,
  type TuiMachines,
} from "../connection/machines.ts";
import { copyText } from "../platform/clipboard.ts";
import {
  NearbyError,
  type Nearby,
  type NearbyMachine,
  type NearbyRequest,
} from "../platform/nearby.ts";
import { Stack, Text } from "../ui/primitives.tsx";
import { useUi } from "../ui/context.tsx";
import { useKeyLayer } from "../ui/keymap.ts";
import { t } from "../ui/language.ts";
import { CommandPalette } from "./CommandPalette.tsx";

const HOME = "home";
const SHARE = "share";
const ADD = "add";
const NEARBY = "nearby:";
const REFUSE = "refuse";
const ACCEPT = "accept";

/** Every computer the app can work on. One nearby with this menu open, or a pasted link, adds one. */
export function MachinePicker({
  machines,
  here,
  initialQuery,
  active,
  height,
  onClose,
}: {
  readonly machines: TuiMachines;
  /** The name of the machine on screen. */
  readonly here: string;
  readonly initialQuery?: string;
  readonly active: boolean;
  readonly height: number;
  readonly onClose: () => void;
}) {
  const renderer = useRenderer();
  const { face } = useUi();
  const [listed, setListed] = useState<readonly Machine[] | null>(null);
  const saved = listed ?? [];
  const [status, setStatus] = useState<string | null>(null);
  const busy = useRef(false);
  const highlighted = useRef(machines.current ?? HOME);
  const refresh = useCallback(() => machines.list().then(setListed), [machines]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const [near, setNear] = useState<readonly NearbyMachine[]>([]);
  const [request, setRequest] = useState<NearbyRequest | null>(null);
  const nearby = useRef<Nearby | null>(null);
  useEffect(() => {
    const started = machines.nearby?.({ onMachines: setNear, onRequest: setRequest }) ?? null;
    nearby.current = started;
    return () => {
      nearby.current = null;
      started?.close();
    };
  }, [machines]);
  const run = async (doing: string, action: () => Promise<string | null>) => {
    if (busy.current) return;
    busy.current = true;
    setStatus(doing);
    try {
      setStatus(await action());
    } catch (error) {
      setStatus(
        error instanceof MachineError || error instanceof NearbyError
          ? error.message
          : t("That did not work. Try again."),
      );
    } finally {
      busy.current = false;
    }
  };
  const add = async (link: string) => {
    const machine = await machines.add(link);
    setListed(await machines.list());
    setStatus(t`Connecting to ${machine.label}...`);
    await machines.open(machine.id, face);
    return null;
  };
  const open = (id: string | null) => {
    if (id === machines.current) {
      onClose();
      return;
    }
    const label = id === null ? machines.home : (saved.find((item) => item.id === id)?.label ?? "");
    void run(t`Connecting to ${label}...`, async () => {
      await machines.open(id, face);
      return null;
    });
  };
  useKeyLayer("machines", {
    active,
    bindings: {
      "machines.forget": () => {
        const machine = saved.find(({ id }) => id === highlighted.current);
        if (!machine || machine.id === machines.current) return;
        void run("", async () => {
          await machines.forget(machine.id);
          await refresh();
          return t`${machine.label} was forgotten here.`;
        });
      },
    },
  });
  // The cursor starts on the machine in use, which is in this list.
  if (listed === null) return null;
  if (request)
    return (
      <Stack width="100%" height="100%" flexDirection="column">
        <Stack height={1} flexShrink={0} />
        <Text height={1} flexShrink={0} wrapMode="none" truncate>
          {t`${request.label} wants to work on this computer.`}
        </Text>
        <Text height={1} flexShrink={0} tone="accent" strong wrapMode="none" truncate>
          {t`Code: ${request.code}`}
        </Text>
        <CommandPalette
          key={request.code}
          items={[
            { id: REFUSE, label: t("Refuse"), detail: "" },
            { id: ACCEPT, label: t("Accept"), detail: t("It gets full access to T3 Code here") },
          ]}
          height={Math.max(1, height - 3)}
          active={active}
          placeholder={t("Accept only if the other screen shows the same code")}
          footer={status ?? ""}
          onChoose={(id) => {
            if (id === REFUSE) request.refuse();
            else
              void run(t("Creating the link..."), async () => {
                request.accept(await machines.share());
                return t`${request.label} can now work here.`;
              });
          }}
          onClose={request.refuse}
        />
      </Stack>
    );
  return (
    <CommandPalette
      items={[
        {
          id: HOME,
          label: machines.home,
          detail: t("This computer"),
          current: machines.current === null,
        },
        ...saved.map(({ id, label }) => ({
          id,
          label,
          detail: t("Another computer"),
          current: machines.current === id,
        })),
        ...near
          .filter(({ id }) => !saved.some((machine) => machine.id === id))
          .map(({ id, label }) => ({
            id: `${NEARBY}${id}`,
            label,
            detail: t("Nearby, not added yet"),
          })),
        {
          id: SHARE,
          label: t`Copy a link to ${here}`,
          detail: t("To paste on another computer"),
        },
      ]}
      fromQuery={(query) =>
        parseMachineLink(query) ? { id: ADD, label: t("Add this machine"), detail: "" } : null
      }
      {...(initialQuery ? { initialQuery } : {})}
      initialId={highlighted.current}
      height={height}
      active={active}
      placeholder={t("Paste another computer's link here")}
      footer={
        status ??
        (machines.nearby
          ? t("Open /machine on another computer nearby to see it here.")
          : t("Ctrl+X forgets a machine"))
      }
      onHighlight={(id) => {
        highlighted.current = id;
      }}
      onChoose={(id, query) => {
        if (id === ADD) void run(t("Adding the machine..."), () => add(query));
        else if (id.startsWith(NEARBY))
          void run(t("Asking the other computer..."), async () => {
            const link = await nearby.current?.ask(id.slice(NEARBY.length), (code) =>
              setStatus(t`Accept on the other computer. Code: ${code}`),
            );
            return link ? add(link) : null;
          });
        else if (id === SHARE)
          void run(t("Creating the link..."), async () => {
            const link = await machines.share();
            return copyText(renderer, link)
              ? t("Link copied. It works once, for five minutes. Keep it to yourself.")
              : t("Copy is not available here. Run: anacode --share");
          });
        else open(id === HOME ? null : id);
      }}
      onClose={onClose}
    />
  );
}
