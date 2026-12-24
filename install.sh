#!/usr/bin/env bash
# Installe Anacode et Attenna (commandes `anacode` et `atn`). Relancer ce script met à jour.
#
#   curl -fsSL https://raw.githubusercontent.com/matthieuleconte1/anacode/main/install.sh | bash
#   ./install.sh               depuis une copie du dépôt : installe cette copie
#   ./install.sh --uninstall   retire les commandes et la copie téléchargée
#
# ANACODE_DIR change le dossier d'installation (par défaut ~/.local/share/anacode).

set -euo pipefail

repository="${ANACODE_REPOSITORY:-https://github.com/matthieuleconte1/anacode.git}"
directory="${ANACODE_DIR:-$HOME/.local/share/anacode}"
commands="$HOME/.local/bin"
marker='# Installed by Anacode'
node_version=26.4.0
pnpm_version=12.26.0

say() { printf '%s\n' "$*"; }
fail() { printf 'Erreur : %s\n' "$*" >&2; exit 1; }

is_anacode() { [[ -f "$1/start-tui.sh" && -f "$1/apps/tui/package.json" ]]; }

uninstall() {
  local name target
  for name in anacode atn; do
    target="$commands/$name"
    if [[ -f "$target" ]] && grep -qF "$marker" "$target"; then
      rm -f "$target"
      say "Commande retirée : $target"
    fi
  done
  if [[ -d "$directory" ]]; then
    is_anacode "$directory" || fail "$directory ne contient pas Anacode, je n'y touche pas."
    [[ -z "$(git -C "$directory" status --porcelain 2>/dev/null)" ]] \
      || fail "$directory contient vos modifications, je n'y touche pas."
    rm -rf "$directory"
    say "Dossier retiré : $directory"
  fi
  say "Vos réglages restent dans ~/.t3-tui, et vos conversations dans T3 Code."
}

download() {
  command -v git >/dev/null 2>&1 || fail "il faut Git : https://git-scm.com/downloads"
  if [[ ! -e "$directory" ]]; then
    say "Téléchargement dans $directory..."
    mkdir -p "$(dirname -- "$directory")"
    git clone --quiet --depth 1 "$repository" "$directory"
    git -C "$directory" config anacode.autoupdate auto
    return
  fi
  is_anacode "$directory" || fail "$directory existe déjà et ne contient pas Anacode."
  [[ -z "$(git -C "$directory" status --porcelain)" ]] \
    || fail "$directory contient vos modifications. Enregistrez-les, puis relancez."
  say "Mise à jour de $directory..."
  git -C "$directory" pull --quiet --ff-only
  git -C "$directory" config --get anacode.autoupdate >/dev/null \
    || git -C "$directory" config anacode.autoupdate auto
}

main() {
  case "${1:-}" in
    --uninstall) uninstall; return ;;
    -h | --help)
      say "Usage : install.sh [--uninstall]"
      say "Installe ou met à jour les commandes anacode et atn."
      return
      ;;
    '') ;;
    *) fail "option inconnue : $1" ;;
  esac

  case "$(uname -s)" in
    Darwin | Linux) ;;
    *) fail "ce script marche sur macOS et Linux. Sous Windows, utilisez WSL." ;;
  esac
  command -v npx >/dev/null 2>&1 || fail "il faut Node.js : https://nodejs.org"

  # Empty when the script comes from a pipe.
  local source="${BASH_SOURCE[0]:-}" here=''
  [[ -n "$source" && -f "$source" ]] && here="$(cd -- "$(dirname -- "$source")" && pwd)"
  if [[ -n "$here" ]] && is_anacode "$here"; then
    directory="$here"
  else
    download
  fi

  # npx brings the right Node and pnpm without changing the ones already installed.
  local tools=(npx --yes -p "node@$node_version" -p "pnpm@$pnpm_version")
  say "Installation des dépendances (une à deux minutes la première fois)..."
  (
    cd -- "$directory"
    "${tools[@]}" pnpm install --frozen-lockfile --ignore-scripts --reporter=append-only </dev/null \
      >"$directory/.install.log" 2>&1
  ) || {
    tail -n 20 "$directory/.install.log" >&2
    fail "les dépendances n'ont pas pu être installées. Détails : $directory/.install.log"
  }
  rm -f "$directory/.install.log"
  (cd -- "$directory" && "${tools[@]}" node apps/tui/scripts/install-command.mjs </dev/null)

  say ""
  say "C'est prêt. Ouvrez T3 Code, puis lancez une seule fois :"
  say ""
  say "  anacode --pair"
  say ""
  say "Ensuite : anacode pour coder, atn pour discuter avec Attenna."
}

main "$@"
