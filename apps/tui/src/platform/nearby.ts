// @effect-diagnostics nodeBuiltinImport:off globalTimers:off - A socket that lives as long as one menu.
import * as NodeCrypto from "node:crypto";
import * as NodeDgram from "node:dgram";
import * as NodeOS from "node:os";
import * as Schema from "effect/Schema";
import { t } from "../ui/language.ts";

/**
 * Lets two computers whose machine menus are open find each other and pass a link along.
 *
 * Each asks every address of its own /24 over UDP, from the port it listens on. Unlike a broadcast,
 * that gets answers through the firewall of a computer that refuses incoming traffic, as many Linux
 * ones do, because its own question let the answer in.
 *
 * The link opens the whole machine, so it travels encrypted. Both screens show six digits made from
 * the two keys. The one asking commits to its key before it sees the other, so that someone in
 * between cannot search for keys that give the same digits.
 */
export const NEARBY_PORT = 37_733;
const SWEEP_MS = 5_000;
const PEER_TTL_MS = 13_000;
const RESEND_MS = 500;
const REQUESTER_GONE_MS = 6_000;
const ANSWER_TIMEOUT_MS = 120_000;
const MAX_NETWORKS = 4;
const MAX_PACKET = 4_096;

const Text = Schema.String.pipe(Schema.check(Schema.isMaxLength(2_048)));
const Message = Schema.Union([
  Schema.Struct({ type: Schema.Literals(["hello", "here"]), id: Text, label: Text }),
  Schema.Struct({ type: Schema.Literal("ask"), session: Text, commit: Text, label: Text }),
  Schema.Struct({ type: Schema.Literal("key"), session: Text, key: Text }),
  Schema.Struct({ type: Schema.Literal("open"), session: Text, key: Text, nonce: Text }),
  Schema.Struct({ type: Schema.Literals(["wait", "no"]), session: Text }),
  Schema.Struct({ type: Schema.Literal("link"), session: Text, iv: Text, data: Text }),
]);
type Message = typeof Message.Type;
const decodeMessage = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ anacode: Schema.Literal(1), message: Message })),
);

export interface NearbyMachine {
  readonly id: string;
  readonly label: string;
}

export interface NearbyRequest {
  readonly label: string;
  readonly code: string;
  readonly accept: (link: string) => void;
  readonly refuse: () => void;
}

export interface Nearby {
  /** Resolves with the link once the person at that computer accepts. */
  readonly ask: (id: string, onCode: (code: string) => void) => Promise<string>;
  readonly close: () => void;
}

export class NearbyError extends Error {
  override readonly name = "NearbyError";
}

const PRIVATE = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.)/u;

/** The first three numbers of each local network this computer is on. */
function localNetworks() {
  const networks = new Map<string, string>();
  for (const addresses of Object.values(NodeOS.networkInterfaces()))
    for (const { family, internal, address, netmask } of addresses ?? [])
      if (
        family === "IPv4" &&
        !internal &&
        PRIVATE.test(address) &&
        netmask !== "255.255.255.255" &&
        networks.size < MAX_NETWORKS
      )
        networks.set(address.slice(0, address.lastIndexOf(".") + 1), address);
  return networks;
}

/** It comes from another computer and goes to the terminal. */
const cleanLabel = (label: string) => label.replace(/\p{C}/gu, "").trim().slice(0, 60) || "?";

const sha256 = (...parts: readonly string[]) =>
  NodeCrypto.createHash("sha256").update(JSON.stringify(parts)).digest();

const makeKeys = () => {
  const { privateKey, publicKey } = NodeCrypto.generateKeyPairSync("x25519");
  return {
    privateKey,
    key: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
  };
};

function agree(
  privateKey: NodeCrypto.KeyObject,
  theirs: string,
  transcript: readonly [asking: string, asked: string, nonce: string],
) {
  const publicKey = NodeCrypto.createPublicKey({
    key: Buffer.from(theirs, "base64"),
    type: "spki",
    format: "der",
  });
  const digits = String(sha256("code", ...transcript).readUInt32BE() % 1_000_000).padStart(6, "0");
  return {
    code: `${digits.slice(0, 3)} ${digits.slice(3)}`,
    secret: Buffer.from(
      NodeCrypto.hkdfSync(
        "sha256",
        NodeCrypto.diffieHellman({ privateKey, publicKey }),
        sha256("salt", ...transcript),
        "anacode link",
        32,
      ),
    ),
  };
}

function seal(secret: Buffer, text: string) {
  const iv = NodeCrypto.randomBytes(12);
  const cipher = NodeCrypto.createCipheriv("aes-256-gcm", secret, iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return { iv: iv.toString("base64"), data: data.toString("base64") };
}

function unseal(secret: Buffer, iv: string, data: string) {
  const bytes = Buffer.from(data, "base64");
  const decipher = NodeCrypto.createDecipheriv("aes-256-gcm", secret, Buffer.from(iv, "base64"), {
    authTagLength: 16,
  });
  decipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([decipher.update(bytes.subarray(0, -16)), decipher.final()]).toString();
}

interface Peer extends NearbyMachine {
  readonly address: string;
  readonly port: number;
  readonly seenAt: number;
}

/** A request from another computer, one at a time. */
interface Incoming {
  readonly session: string;
  readonly address: string;
  readonly commit: string;
  readonly label: string;
  readonly keys: ReturnType<typeof makeKeys>;
  seenAt: number;
  shown: boolean;
  answer: Message;
}

interface Outgoing {
  readonly address: string;
  readonly onMessage: (message: Message) => void;
  readonly fail: () => void;
}

export function startNearby({
  self,
  onMachines,
  onRequest,
  port = NEARBY_PORT,
  targets,
}: {
  readonly self: NearbyMachine;
  readonly onMachines: (machines: readonly NearbyMachine[]) => void;
  /** Null once the request is over. */
  readonly onRequest: (request: NearbyRequest | null) => void;
  readonly port?: number;
  /** Asks only these instead of the local networks. */
  readonly targets?: readonly { readonly address: string; readonly port: number }[];
}): Nearby {
  const socket = NodeDgram.createSocket("udp4");
  const peers = new Map<string, Peer>();
  const refused = new Set<string>();
  let incoming: Incoming | null = null;
  let outgoing: Outgoing | null = null;
  let networks = new Map<string, string>();
  let closed = false;

  const send = (message: Message, to: { readonly address: string; readonly port: number }) => {
    // Most addresses belong to nobody.
    if (!closed)
      socket.send(JSON.stringify({ anacode: 1, message }), to.port, to.address, () => undefined);
  };
  const report = () =>
    onMachines(
      [...peers.values()]
        .map(({ id, label }) => ({ id, label }))
        .toSorted((left, right) => left.label.localeCompare(right.label)),
    );
  const dropIncoming = () => {
    const shown = incoming?.shown;
    incoming = null;
    if (shown) onRequest(null);
  };
  const sweep = () => {
    const now = Date.now();
    const known = peers.size;
    for (const [id, peer] of peers) if (now - peer.seenAt > PEER_TTL_MS) peers.delete(id);
    if (peers.size !== known) report();
    if (incoming && now - incoming.seenAt > REQUESTER_GONE_MS) dropIncoming();
    const hello: Message = { type: "hello", ...self };
    if (targets) {
      for (const target of targets) send(hello, target);
      return;
    }
    networks = localNetworks();
    for (const [network, own] of networks)
      for (let host = 1; host < 255; host += 1)
        if (`${network}${host}` !== own) send(hello, { address: `${network}${host}`, port });
  };

  const receive = (message: Message, from: NodeDgram.RemoteInfo) => {
    switch (message.type) {
      case "hello":
      case "here": {
        if (message.id === self.id) return;
        const known = peers.get(message.id);
        const label = cleanLabel(message.label);
        peers.set(message.id, {
          id: message.id,
          label,
          address: from.address,
          port: from.port,
          seenAt: Date.now(),
        });
        if (known?.label !== label) report();
        if (message.type === "hello") send({ type: "here", ...self }, from);
        return;
      }
      case "ask": {
        if (refused.has(from.address)) {
          send({ type: "no", session: message.session }, from);
          return;
        }
        if (incoming?.session !== message.session) {
          if (incoming?.answer.type === "wait") return;
          incoming = {
            session: message.session,
            address: from.address,
            commit: message.commit,
            label: cleanLabel(message.label),
            keys: makeKeys(),
            seenAt: Date.now(),
            shown: false,
            answer: { type: "wait", session: message.session },
          };
        }
        send({ type: "key", session: message.session, key: incoming.keys.key }, from);
        return;
      }
      case "open": {
        const request = incoming;
        if (request?.session !== message.session || request.address !== from.address) return;
        request.seenAt = Date.now();
        if (!request.shown) {
          if (sha256(message.key, message.nonce).toString("base64") !== request.commit) return;
          const { code, secret } = agree(request.keys.privateKey, message.key, [
            message.key,
            request.keys.key,
            message.nonce,
          ]);
          const { session } = request;
          const answer = (reply: Message) => {
            if (request.answer.type !== "wait") return;
            request.answer = reply;
            onRequest(null);
            send(reply, from);
          };
          request.shown = true;
          onRequest({
            label: request.label,
            code,
            accept: (link) => answer({ type: "link", session, ...seal(secret, link) }),
            refuse: () => {
              refused.add(from.address);
              answer({ type: "no", session });
            },
          });
        }
        send(request.answer, from);
        return;
      }
      default:
        if (outgoing?.address === from.address) outgoing.onMessage(message);
    }
  };

  socket.on("message", (data, from) => {
    const near = targets
      ? targets.some(({ address }) => address === from.address)
      : networks.has(from.address.slice(0, from.address.lastIndexOf(".") + 1));
    if (closed || !near || data.length > MAX_PACKET) return;
    try {
      receive(decodeMessage(data.toString()).message, from);
    } catch {
      // Not ours, or damaged. The sender repeats what matters.
    }
  });
  // Such as another window with this menu open. Pasting a link still works.
  socket.on("error", () => close());
  socket.bind(port, sweep);
  const timer = setInterval(sweep, SWEEP_MS);

  const close = () => {
    if (closed) return;
    outgoing?.fail();
    dropIncoming();
    closed = true;
    clearInterval(timer);
    socket.close();
  };

  return {
    close,
    ask: (id, onCode) =>
      new Promise((resolve, reject) => {
        const peer = peers.get(id);
        if (closed || outgoing || !peer) {
          reject(new NearbyError(t("This computer is no longer nearby.")));
          return;
        }
        const session = NodeCrypto.randomUUID();
        const keys = makeKeys();
        const nonce = NodeCrypto.randomBytes(16).toString("base64");
        let secret: Buffer | null = null;
        let question: Message = {
          type: "ask",
          session,
          commit: sha256(keys.key, nonce).toString("base64"),
          label: self.label,
        };
        const finish = (settle: () => void) => {
          clearInterval(resend);
          clearTimeout(timeout);
          outgoing = null;
          settle();
        };
        const fail = (text: string) => finish(() => reject(new NearbyError(text)));
        const resend = setInterval(() => send(question, peer), RESEND_MS);
        const timeout = setTimeout(
          () => fail(t("Nobody answered on the other computer.")),
          ANSWER_TIMEOUT_MS,
        );
        outgoing = {
          address: peer.address,
          fail: () => fail(t("This computer is no longer nearby.")),
          onMessage: (message) => {
            if (!("session" in message) || message.session !== session) return;
            if (message.type === "key" && !secret) {
              const agreed = agree(keys.privateKey, message.key, [keys.key, message.key, nonce]);
              secret = agreed.secret;
              question = { type: "open", session, key: keys.key, nonce };
              send(question, peer);
              onCode(agreed.code);
            } else if (message.type === "no") fail(t("The other computer refused."));
            else if (message.type === "link" && secret) {
              const link = unseal(secret, message.iv, message.data);
              finish(() => resolve(link));
            }
          },
        };
        send(question, peer);
      }),
  };
}
