// @effect-diagnostics globalTimers:off -- Native audio runs outside Effect; unref the delayed bell so it cannot keep the TUI alive.
// @effect-diagnostics nodeBuiltinImport:off
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";
import * as HostProcess from "@t3tools/shared/HostProcess";
import type { NotificationSound } from "../features/chat/notificationSounds.ts";
import { FACES, type Face } from "../ui/face.ts";

const RATE = 44_100;
const SOUNDS = ["input", "completion"] as const satisfies readonly NotificationSound[];

interface Note {
  readonly at: number;
  readonly frequency: number;
  readonly level: number;
}

interface Voice {
  /** How long a note takes to reach its pitch, and the share of it that it starts from. */
  readonly glide?: { readonly from: number; readonly seconds: number };
  readonly attack: number;
  /** Multiples of the note, with how loud each is and how long it rings. */
  readonly partials: readonly (readonly [multiple: number, level: number, decay: number])[];
  /** The room around it: seconds until it answers, and how loudly. */
  readonly echo?: readonly [seconds: number, level: number];
}

interface Chime {
  readonly voice: Voice;
  readonly seconds: number;
  readonly notes: readonly Note[];
}

const SONAR: Voice = {
  attack: 0.006,
  partials: [
    [1, 1, 0.13],
    [2, 0.1, 0.06],
  ],
  echo: [0.17, 0.35],
};
const CELESTA: Voice = {
  attack: 0.004,
  partials: [
    [1, 1, 0.24],
    [4, 0.14, 0.07],
    [2, 0.08, 0.12],
  ],
  echo: [0.08, 0.18],
};
const SMALL_BELLS: Voice = {
  attack: 0.003,
  partials: [
    [1, 1, 0.32],
    [2.76, 0.22, 0.14],
    [5.4, 0.06, 0.05],
  ],
  echo: [0.13, 0.3],
};

/** How each side of the app sounds when it asks something, and when it is done. */
const CHIMES: { readonly [Side in Face]: { readonly [Kind in NotificationSound]: Chime } } = {
  anacode: {
    input: { voice: SONAR, seconds: 1.1, notes: [note(0, 466.16, 0.9), note(0.14, 622.25)] },
    completion: { voice: SONAR, seconds: 1.1, notes: [note(0, 392)] },
  },
  attenna: {
    input: { voice: CELESTA, seconds: 1, notes: [note(0, 1046.5, 0.8), note(0.13, 1567.98, 0.8)] },
    completion: {
      voice: SMALL_BELLS,
      seconds: 1.6,
      notes: [note(0, 987.77, 0.7), note(0.13, 783.99, 0.8), note(0.29, 659.25, 0.9)],
    },
  },
};

function note(at: number, frequency: number, level = 1): Note {
  return { at, frequency, level };
}

/** Brings every chime to the same loudness, judged on its loudest twentieth of a second. */
function evenGain(mix: Float64Array): number {
  const span = Math.round(RATE * 0.05);
  let energy = 0;
  let peak = 0;
  for (let from = 0; from < mix.length; from += span) {
    let sum = 0;
    for (const value of mix.subarray(from, from + span)) {
      sum += value ** 2;
      peak = Math.max(peak, Math.abs(value));
    }
    energy = Math.max(energy, Math.sqrt(sum / span));
  }
  return Math.min(0.12 / energy, 0.6 / peak) * 32_767;
}

/** Small PCM chimes generated locally, so packaged builds need no audio assets. */
export function notificationWave(kind: NotificationSound, face: Face = "anacode"): Buffer {
  const { voice, seconds, notes } = CHIMES[face][kind];
  const { glide = { from: 1, seconds: 0.02 }, attack, partials, echo } = voice;
  const mix = new Float64Array(Math.round(RATE * seconds));
  const back = echo ? Math.round(echo[0] * RATE) : 0;
  for (let index = 0; index < mix.length; index += 1) {
    const now = index / RATE;
    let value = 0;
    for (const { at, frequency, level } of notes) {
      const t = now - at;
      if (t < 0) continue;
      const bent = t + (glide.from - 1) * glide.seconds * (1 - Math.exp(-t / glide.seconds));
      for (const [multiple, loudness, decay] of partials)
        value +=
          Math.sin(2 * Math.PI * frequency * multiple * bent) *
          level *
          loudness *
          Math.min(1, t / attack) *
          Math.exp(-t / decay);
    }
    if (echo && index >= back) value += mix[index - back]! * echo[1];
    // Ends in silence, so nothing clicks when the file does.
    mix[index] = value * Math.min(1, (mix.length - index) / RATE / 0.06);
  }
  const gain = evenGain(mix);
  const wave = Buffer.alloc(44 + mix.length * 2);
  wave.write("RIFF", 0);
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write("WAVEfmt ", 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(RATE, 24);
  wave.writeUInt32LE(RATE * 2, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write("data", 36);
  wave.writeUInt32LE(mix.length * 2, 40);
  mix.forEach((value, index) => wave.writeInt16LE(Math.round(value * gain), 44 + index * 2));
  return wave;
}

/** SSH carries terminal bells to the client; native chimes stay on local sessions. */
export function createNotificationAudio(
  platform = HostProcess.Platform.defaultValue(),
  environment = HostProcess.Environment.defaultValue(),
  ringBell = () => {
    // OpenTUI captures stdout.write; write the control byte directly to the terminal.
    if (NodeProcess.stdout.isTTY) NodeFS.writeSync(NodeProcess.stdout.fd, "\x07");
  },
) {
  const remote = Boolean(environment.SSH_CONNECTION || environment.SSH_TTY);
  let bellTimer: ReturnType<typeof setTimeout> | undefined;
  let directory: string | undefined;
  let child: NodeChildProcess.ChildProcess | undefined;
  let closed = false;
  let generation = 0;
  const stop = () => {
    generation++;
    clearTimeout(bellTimer);
    bellTimer = undefined;
    child?.kill();
    child = undefined;
  };
  return {
    play(kind: NotificationSound, face: Face = "anacode") {
      if (closed || child || bellTimer) return;
      try {
        if (remote) {
          ringBell();
          if (kind === "input") {
            bellTimer = setTimeout(() => {
              bellTimer = undefined;
              if (!closed) {
                try {
                  ringBell();
                } catch {
                  /* The terminal may have disconnected. */
                }
              }
            }, 350);
            bellTimer.unref();
          }
          return;
        }
        if (!directory) {
          directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-tui-sounds-"));
          for (const side of Object.keys(FACES) as Face[])
            for (const sound of SOUNDS)
              NodeFS.writeFileSync(
                NodePath.join(directory, `${side}-${sound}.wav`),
                notificationWave(sound, side),
              );
        }
        const path = NodePath.join(directory, `${face}-${kind}.wav`);
        const players: [string, string[]][] =
          platform === "darwin"
            ? [["afplay", [path]]]
            : platform === "win32"
              ? [
                  [
                    "powershell.exe",
                    [
                      "-NoProfile",
                      "-NonInteractive",
                      "-Command",
                      `$player = New-Object System.Media.SoundPlayer; $player.SoundLocation = '${path.replaceAll("'", "''")}'; $player.PlaySync()`,
                    ],
                  ],
                ]
              : [
                  ["paplay", [path]],
                  ["pw-play", [path]],
                  ["aplay", ["-q", path]],
                ];
        const current = generation;
        const attempt = (index: number) => {
          const player = players[index];
          if (!player || closed || current !== generation) return;
          const running = NodeChildProcess.spawn(player[0], player[1], {
            stdio: "ignore",
            windowsHide: true,
            timeout: 5000,
          });
          child = running;
          // Failed spawns also emit close; handle fallback there exactly once.
          running.on("error", () => undefined);
          running.once("close", (code) => {
            if (child === running) child = undefined;
            if (code !== 0) attempt(index + 1);
          });
        };
        attempt(0);
      } catch {
        // Audio is optional; unavailable devices must not interrupt a conversation.
      }
    },
    stop,
    close() {
      if (closed) return;
      closed = true;
      const cleanup = () => {
        if (!directory) return;
        try {
          NodeFS.rmSync(directory, { recursive: true, force: true });
        } catch {
          // A locked temporary file must not prevent the TUI from closing.
        }
      };
      // Windows players can keep the WAV open until their process exits.
      if (child) child.once("close", cleanup);
      else cleanup();
      stop();
    },
  };
}
