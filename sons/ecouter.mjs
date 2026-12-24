#!/usr/bin/env node
// Fait écouter les sons proposés pour Anacode et Attenna, et note votre choix dans choix.json.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 44_100;
const HERE = dirname(fileURLToPath(import.meta.url));
const n = (at, frequency, level = 1) => ({ at, frequency, level });

/*
 * partials : [multiple de la note, force, durée]. glide : la note part de ce multiple et rejoint sa
 * hauteur en `glideTime`. noise : petit choc au début. echo : [retard, force] de la pièce autour.
 */
const STYLES = {
  anacode: [
    {
      name: "Murmure", about: "discret : deux notes basses, très douces", volume: 0.45, attack: 0.012,
      partials: [[1, 1, 0.09], [2, 0.08, 0.04]],
      question: [0.5, [n(0, 329.63, 0.8), n(0.12, 440)]],
      fini: [0.4, [n(0, 293.66)]],
    },
    {
      name: "Feutre", about: "discret : un petit toc étouffé", volume: 0.5, attack: 0.004,
      partials: [[1, 1, 0.035], [1.8, 0.2, 0.015]],
      question: [0.3, [n(0, 260, 0.8), n(0.1, 330)]],
      fini: [0.25, [n(0, 230)]],
    },
    {
      name: "Sonar lointain", about: "discret : Sonar, plus bas et plus court", volume: 0.4, attack: 0.012,
      echo: [0.15, 0.2], partials: [[1, 1, 0.09], [2, 0.05, 0.04]],
      question: [0.7, [n(0, 349.23, 0.85), n(0.13, 466.16)]],
      fini: [0.7, [n(0, 293.66)]],
    },
    {
      name: "Ombre", about: "discret : une note grave qui apparaît et s'efface", volume: 0.5, attack: 0.045,
      partials: [[1, 1, 0.12], [2, 0.12, 0.06]],
      question: [0.7, [n(0, 220, 0.8), n(0.16, 293.66)]],
      fini: [0.6, [n(0, 220)]],
    },
    {
      name: "Vaisseau", about: "deux bips glissants, science-fiction", attack: 0.006, glide: 1.5, glideTime: 0.05,
      echo: [0.12, 0.3], partials: [[1, 1, 0.12], [1.5, 0.25, 0.08]],
      question: [1, [n(0, 520, 0.8), n(0.15, 780)]],
      fini: [1, [n(0, 780, 0.8), n(0.13, 390)]],
    },
    {
      name: "Guitare", about: "cordes pincées, un accord égrené", attack: 0.002, noise: [0.08, 0.004],
      partials: [[1, 1, 0.3], [2, 0.6, 0.2], [3, 0.4, 0.12], [4, 0.25, 0.08], [5, 0.15, 0.05]],
      question: [1, [n(0, 196), n(0.09, 293.66, 0.9)]],
      fini: [1.3, [n(0, 164.81), n(0.05, 246.94, 0.9), n(0.1, 329.63, 0.8), n(0.15, 415.3, 0.7)]],
    },
    {
      name: "Robot", about: "petite voix électronique qui répond", attack: 0.004, shape: "square",
      glide: 0.7, glideTime: 0.04, partials: [[1, 1, 0.06]],
      question: [0.45, [n(0, 330, 0.7), n(0.09, 392, 0.7), n(0.18, 587.33)]],
      fini: [0.4, [n(0, 440, 0.8), n(0.1, 293.66)]],
    },
    {
      name: "Tambour", about: "deux coups graves et doux", attack: 0.002, noise: [0.1, 0.006],
      glide: 1.9, glideTime: 0.025, partials: [[1, 1, 0.13], [1.6, 0.35, 0.06], [2.3, 0.15, 0.03]],
      question: [0.6, [n(0, 150, 0.8), n(0.14, 225)]],
      fini: [0.65, [n(0, 200, 0.8), n(0.14, 130)]],
    },
    {
      name: "Boîte à musique", about: "quatre petites notes aiguës", attack: 0.002, echo: [0.07, 0.15],
      partials: [[1, 1, 0.2], [3, 0.12, 0.07], [6.3, 0.07, 0.02]],
      question: [0.8, [n(0, 783.99, 0.8), n(0.1, 987.77, 0.8), n(0.2, 1318.51)]],
      fini: [1.1, [n(0, 1318.51, 0.8), n(0.1, 1174.66, 0.8), n(0.2, 783.99, 0.9), n(0.33, 1046.5)]],
    },
    {
      name: "Interrupteur", about: "un clic, presque rien", attack: 0.0005, noise: [1, 0.003],
      partials: [[1, 0.5, 0.014], [2.3, 0.3, 0.007]],
      question: [0.3, [n(0, 900, 0.7), n(0.12, 1300)]],
      fini: [0.2, [n(0, 700)]],
    },
    {
      name: "Gong", about: "grave et profond, s'éteint lentement", attack: 0.008,
      partials: [[1, 1, 0.45], [1.48, 0.5, 0.3], [2.09, 0.35, 0.2], [2.9, 0.2, 0.12], [4.2, 0.08, 0.06]],
      question: [1.3, [n(0, 174.61, 0.8), n(0.2, 261.63)]],
      fini: [1.7, [n(0, 146.83)]],
    },
    {
      name: "Victoire", about: "trois notes de trompette, joyeux", attack: 0.018,
      partials: [[1, 1, 0.16], [2, 0.7, 0.13], [3, 0.5, 0.1], [4, 0.28, 0.07], [5, 0.15, 0.05]],
      question: [0.7, [n(0, 392, 0.8), n(0.12, 523.25)]],
      fini: [1, [n(0, 392, 0.7), n(0.1, 523.25, 0.7), n(0.2, 659.25, 0.8), n(0.32, 783.99)]],
    },
    {
      name: "Piano feutré", about: "deux notes chaudes et rondes", attack: 0.004,
      echo: [0.09, 0.16], partials: [[1, 1, 0.2], [2, 0.22, 0.11], [4, 0.09, 0.035]],
      question: [0.85, [n(0, 440, 0.85), n(0.13, 659.25)]],
      fini: [0.95, [n(0, 659.25, 0.8), n(0.11, 493.88), n(0.11, 329.63, 0.5)]],
    },
    {
      name: "Verre", about: "un petit tintement clair", attack: 0.0015,
      partials: [[1, 1, 0.16], [2.76, 0.3, 0.07], [5.4, 0.1, 0.03]],
      question: [0.6, [n(0, 1046.5, 0.8), n(0.11, 1396.91)]],
      fini: [0.6, [n(0, 1174.66)]],
    },
    {
      name: "Bois", about: "toc toc sec et discret", attack: 0.001,
      partials: [[1, 1, 0.04], [2.42, 0.45, 0.018], [4.1, 0.15, 0.008]],
      question: [0.35, [n(0, 520, 0.8), n(0.1, 700)]],
      fini: [0.35, [n(0, 620, 0.8), n(0.09, 415)]],
    },
    {
      name: "Sonar", about: "une note grave qui résonne au loin", attack: 0.006,
      echo: [0.17, 0.35], partials: [[1, 1, 0.13], [2, 0.1, 0.06]],
      question: [1.1, [n(0, 466.16, 0.9), n(0.14, 622.25)]],
      fini: [1.1, [n(0, 392)]],
    },
    {
      name: "Accord", about: "trois notes ensemble, comme un ordinateur qui s'allume", attack: 0.012,
      partials: [[1, 1, 0.28], [2, 0.18, 0.14], [3, 0.06, 0.08]],
      question: [0.9, [n(0, 392, 0.7), n(0.02, 587.33, 0.7), n(0.14, 783.99, 0.8)]],
      fini: [1.1, [n(0, 293.66, 0.8), n(0.02, 440, 0.7), n(0.04, 739.99, 0.5)]],
    },
    {
      name: "Pop", about: "l'ancien son, pour comparer", attack: 0.002, glide: 0.55, glideTime: 0.022,
      partials: [[1, 1, 0.055], [2, 0.12, 0.02]],
      question: [0.32, [n(0, 520, 0.8), n(0.1, 780)]],
      fini: [0.25, [n(0, 640)]],
    },
  ],
  attenna: [
    {
      name: "Plume", about: "discret : deux notes légères, à peine posées", volume: 0.4, attack: 0.02,
      echo: [0.12, 0.18], partials: [[1, 1, 0.14], [2, 0.06, 0.06]],
      question: [0.8, [n(0, 523.25, 0.8), n(0.14, 659.25)]],
      fini: [0.8, [n(0, 523.25, 0.8), n(0.14, 392)]],
    },
    {
      name: "Brume", about: "discret : un souffle chaud qui passe", volume: 0.45, attack: 0.09,
      partials: [[1, 1, 0.2], [1.004, 0.5, 0.2], [2, 0.08, 0.1]],
      question: [1, [n(0, 392, 0.8), n(0.18, 493.88)]],
      fini: [1, [n(0, 392, 0.8), n(0.18, 329.63)]],
    },
    {
      name: "Perle", about: "discret : une toute petite clochette", volume: 0.3, attack: 0.008,
      partials: [[1, 1, 0.11], [2.76, 0.08, 0.04]],
      question: [0.5, [n(0, 783.99, 0.7), n(0.11, 1046.5, 0.8)]],
      fini: [0.4, [n(0, 783.99)]],
    },
    {
      name: "Coton", about: "discret : une note ronde, très courte", volume: 0.45, attack: 0.018,
      partials: [[1, 1, 0.07], [2, 0.1, 0.03]],
      question: [0.45, [n(0, 440, 0.8), n(0.12, 554.37)]],
      fini: [0.35, [n(0, 440)]],
    },
    {
      name: "Carillon", about: "petites cloches légères dans le vent", attack: 0.003,
      echo: [0.13, 0.3], partials: [[1, 1, 0.32], [2.76, 0.22, 0.14], [5.4, 0.06, 0.05]],
      question: [1.3, [n(0, 659.25, 0.8), n(0.17, 987.77)]],
      fini: [1.6, [n(0, 987.77, 0.7), n(0.13, 783.99, 0.8), n(0.29, 659.25, 0.9)]],
    },
    {
      name: "Bulles", about: "trois bulles qui remontent", attack: 0.003, glide: 0.5, glideTime: 0.035,
      echo: [0.09, 0.2], partials: [[1, 1, 0.07], [2, 0.1, 0.03]],
      question: [0.8, [n(0, 480, 0.8), n(0.1, 640, 0.9), n(0.22, 900)]],
      fini: [0.8, [n(0, 760, 0.8), n(0.12, 560)]],
    },
    {
      name: "Flûte", about: "un souffle rond, deux notes liées", attack: 0.05, noise: [0.05, 0.05],
      echo: [0.12, 0.25], partials: [[1, 1, 0.28], [2, 0.16, 0.2], [3, 0.05, 0.12]],
      question: [1.2, [n(0, 523.25, 0.8), n(0.2, 698.46)]],
      fini: [1.3, [n(0, 698.46, 0.8), n(0.2, 523.25)]],
    },
    {
      name: "Aube", about: "un accord chaud qui se lève", attack: 0.12,
      partials: [[1, 1, 0.45], [1.003, 0.6, 0.45], [2, 0.2, 0.25], [3, 0.06, 0.15]],
      question: [1.4, [n(0, 329.63, 0.8), n(0.16, 493.88)]],
      fini: [1.8, [n(0, 261.63, 0.9), n(0.1, 329.63, 0.7), n(0.2, 392, 0.7), n(0.3, 587.33, 0.5)]],
    },
    {
      name: "Galet", about: "un caillou dans l'eau, grave et rond", attack: 0.003, glide: 1.7, glideTime: 0.03,
      echo: [0.15, 0.4], partials: [[1, 1, 0.1], [2.1, 0.15, 0.04]],
      question: [1, [n(0, 260, 0.8), n(0.17, 390)]],
      fini: [1, [n(0, 300)]],
    },
    {
      name: "Céleste", about: "clochettes de conte, très aigu et doux", attack: 0.004, echo: [0.08, 0.18],
      partials: [[1, 1, 0.24], [4, 0.14, 0.07], [2, 0.08, 0.12]],
      question: [1, [n(0, 1046.5, 0.8), n(0.13, 1567.98, 0.8)]],
      fini: [1.3, [n(0, 1567.98, 0.6), n(0.1, 1318.51, 0.7), n(0.2, 1046.5, 0.8), n(0.34, 1174.66, 0.8)]],
    },
    {
      name: "Vague", about: "une note qui glisse et s'éloigne", attack: 0.06, glide: 0.6, glideTime: 0.12,
      echo: [0.2, 0.35], partials: [[1, 1, 0.3], [2, 0.12, 0.15]],
      question: [1.3, [n(0, 440, 0.8), n(0.22, 587.33)]],
      fini: [1.4, [n(0, 493.88)]],
    },
    {
      name: "Velours", about: "deux notes graves, feutrées", attack: 0.02,
      partials: [[1, 1, 0.3], [2, 0.3, 0.16], [3, 0.08, 0.08]],
      question: [1, [n(0, 220, 0.8), n(0.16, 329.63)]],
      fini: [1.1, [n(0, 293.66, 0.8), n(0.16, 220)]],
    },
    {
      name: "Bol de verre", about: "accord doux et long", attack: 0.028,
      partials: [[1, 1, 0.42], [1.004, 0.55, 0.42], [2, 0.22, 0.2], [2.76, 0.12, 0.12]],
      question: [1.25, [n(0, 440), n(0.24, 659.25)]],
      fini: [1.6, [n(0, 349.23), n(0.12, 440, 0.9), n(0.24, 523.25, 0.85), n(0.38, 783.99, 0.6)]],
    },
    {
      name: "Harpe", about: "cordes légères qui montent", attack: 0.004, echo: [0.083, 0.28],
      partials: [[1, 1, 0.36], [2, 0.42, 0.22], [3, 0.2, 0.13], [4, 0.1, 0.08]],
      question: [1.3, [n(0, 523.25), n(0.13, 783.99, 0.9)]],
      fini: [1.7, [n(0, 392), n(0.075, 493.88), n(0.15, 587.33), n(0.225, 783.99, 0.9), n(0.3, 987.77, 0.7)]],
    },
    {
      name: "Goutte d'eau", about: "liquide, comme la lumière", attack: 0.003, glide: 0.62,
      glideTime: 0.03, echo: [0.11, 0.38], partials: [[1, 1, 0.1], [2, 0.08, 0.04]],
      question: [1, [n(0, 700, 0.8), n(0.16, 1050)]],
      fini: [1.1, [n(0, 1180, 0.7), n(0.12, 880, 0.85), n(0.27, 587.33)]],
    },
    {
      name: "Souffle", about: "nappe chaude qui s'ouvre, très calme", attack: 0.2,
      partials: [[1, 1, 0.5], [1.006, 0.7, 0.5], [0.995, 0.7, 0.5], [2, 0.12, 0.3]],
      question: [1.5, [n(0, 293.66), n(0.18, 440, 0.8)]],
      fini: [1.9, [n(0, 261.63), n(0.08, 392, 0.8), n(0.16, 493.88, 0.6), n(0.24, 659.25, 0.45)]],
    },
    {
      name: "Kalimba", about: "petites lames de métal, tendre", attack: 0.003, noise: [0.05, 0.003],
      echo: [0.057, 0.2], partials: [[1, 1, 0.3], [5.4, 0.1, 0.05], [2, 0.1, 0.15]],
      question: [1, [n(0, 587.33), n(0.15, 880, 0.85)]],
      fini: [1.3, [n(0, 440), n(0.11, 659.25, 0.9), n(0.22, 554.37, 0.8), n(0.36, 880, 0.75)]],
    },
  ],
};

function wave(style, [seconds, notes]) {
  const mix = new Float64Array(Math.round(RATE * seconds));
  const { attack, partials, glide = 1, glideTime = 0.02, noise, echo, shape, volume = 1 } = style;
  let seed = 7;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 1_073_741_823.5 - 1;
  for (const { at, frequency, level } of notes)
    for (let index = Math.round(at * RATE); index < mix.length; index += 1) {
      const t = index / RATE - at;
      const bent = t + (glide - 1) * glideTime * (1 - Math.exp(-t / glideTime));
      let value = noise ? random() * noise[0] * Math.exp(-t / noise[1]) : 0;
      for (const [multiple, loudness, decay] of partials) {
        const angle = 2 * Math.PI * frequency * multiple * bent;
        // Quelques harmoniques impaires : un son carré sans grésillement.
        const tone = shape === "square"
          ? Math.sin(angle) + Math.sin(3 * angle) / 3 + Math.sin(5 * angle) / 5 + Math.sin(7 * angle) / 7
          : Math.sin(angle);
        value += tone * loudness * Math.exp(-t / decay);
      }
      mix[index] += value * level * Math.min(1, t / attack);
    }
  if (echo)
    for (let index = Math.round(echo[0] * RATE); index < mix.length; index += 1)
      mix[index] += mix[index - Math.round(echo[0] * RATE)] * echo[1];
  let energy = 0;
  let peak = 0;
  const window = Math.round(RATE * 0.05);
  for (let from = 0; from < mix.length; from += window) {
    let sum = 0;
    for (let i = from; i < Math.min(mix.length, from + window); i += 1) {
      mix[i] *= Math.min(1, (mix.length - i) / RATE / 0.06);
      sum += mix[i] ** 2;
      peak = Math.max(peak, Math.abs(mix[i]));
    }
    energy = Math.max(energy, Math.sqrt(sum / window));
  }
  // Tous au même volume, sauf les sons discrets, qui sont plus bas exprès.
  const gain = Math.min(0.12 / energy, 0.6 / peak) * volume * 32_767;
  const data = Buffer.alloc(44 + mix.length * 2);
  data.write("RIFF", 0); data.writeUInt32LE(data.length - 8, 4); data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34); data.write("data", 36); data.writeUInt32LE(mix.length * 2, 40);
  mix.forEach((value, index) => data.writeInt16LE(Math.round(value * gain), 44 + index * 2));
  return data;
}

const slug = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
mkdirSync(join(HERE, "sons"), { recursive: true });
const files = Object.fromEntries(
  Object.entries(STYLES).map(([face, styles]) => [face, styles.map((style, index) =>
    Object.fromEntries(["question", "fini"].map((kind) => {
      const path = join(HERE, "sons", `${face}-${index + 1}-${slug(style.name)}-${kind}.wav`);
      writeFileSync(path, wave(style, style[kind]));
      return [kind, path];
    })))]),
);
if (process.argv.includes("--preparer")) process.exit(0);
if (!process.stdin.isTTY) { console.error("Lancez ce script dans un terminal."); process.exit(1); }

const [player, ...options] = process.platform === "darwin" ? ["afplay"] : ["aplay", "-q"];
let playing; let turn = 0; let heard = ""; let broken = false;
const silence = () => { turn += 1; playing?.kill(); playing = undefined; heard = ""; };
async function play(face, index) {
  silence();
  const mine = turn;
  for (const kind of ["question", "fini"]) {
    heard = kind; draw();
    await new Promise((done) => {
      playing = spawn(player, [...options, files[face][index][kind]], { stdio: "ignore" });
      playing.once("error", () => { broken = true; done(); });
      playing.once("close", done);
    });
    if (mine !== turn) return;
    await new Promise((done) => setTimeout(done, 350));
    if (mine !== turn) return;
  }
  heard = ""; draw();
}

// « ./ecouter » : Anacode seul. « ./ecouter attenna » : Attenna seul.
const FACES = process.argv.includes("attenna") ? [["attenna", "Attenna", 209]] : [["anacode", "Anacode", 220]];
const CHOICES = join(HERE, "choix.json");
const chosen = existsSync(CHOICES) ? JSON.parse(readFileSync(CHOICES, "utf8")) : {}; const step = 0; let at = 0;
function draw() {
  const [face, label, color] = FACES[step];
  const lines = [
    "", `  \x1b[1;38;5;${color}mSons pour ${label}\x1b[0m`, "",
    ...STYLES[face].map(({ name, about }, index) => index === at
      ? `  \x1b[38;5;${color}m› ${String(index + 1).padStart(2)}  ${name.padEnd(19)}\x1b[0m${about}`
      : `    ${String(index + 1).padStart(2)}  ${name.padEnd(19)}\x1b[2m${about}\x1b[0m`),
    "", broken ? "  Aucun lecteur de son trouvé. Ouvrez les fichiers du dossier « sons »."
      : heard === "question" ? "  ♪ quand elle vous pose une question"
      : heard === "fini" ? "  ♪ quand elle a fini" : "",
    "", `  \x1b[2m↑ ↓ ou 1-${Math.min(9, STYLES[face].length)} : écouter   espace : réécouter   entrée : choisir   échap : quitter\x1b[0m`,
  ];
  process.stdout.write(`\x1b[H${lines.map((line) => `${line}\x1b[K`).join("\r\n")}\x1b[J`);
}
const leave = (message) => {
  silence();
  process.stdin.setRawMode(false);
  process.stdout.write(`\x1b[?25h\x1b[?1049l${message}\n`);
  process.exit(0);
};
process.stdout.write("\x1b[?1049h\x1b[?25l");
process.stdin.setRawMode(true);
process.stdin.on("data", (data) => {
  const key = data.toString();
  const [face] = FACES[step];
  const count = STYLES[face].length;
  if (key === "\x03" || key === "\x1b" || key === "q") leave("Rien n'a été choisi.");
  else if (key === "\x1b[A" || key === "\x1bOA") at = (at + count - 1) % count;
  else if (key === "\x1b[B" || key === "\x1bOB") at = (at + 1) % count;
  else if (Number(key) >= 1 && Number(key) <= count) at = Number(key) - 1;
  else if (key === "\r") {
    chosen[face] = { numero: at + 1, nom: STYLES[face][at].name };
    writeFileSync(CHOICES, `${JSON.stringify(chosen, null, 2)}\n`);
    leave(`Choix noté : ${FACES[step][1]} « ${chosen[face].nom} ».\nPour l'installer : apps/tui/src/platform/notificationAudio.ts`);
  } else if (key !== " ") return;
  void play(FACES[step][0], at);
});
void play(FACES[0][0], 0);
