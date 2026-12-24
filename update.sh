#!/usr/bin/env bash
# Keeps a copy that install.sh downloaded up to date. Any other checkout is left alone: only that
# copy has `anacode.autoupdate` in its Git settings, set to auto, notify, or off.
#
#   update.sh check [--force]   looks for a new version; prints "<mode> <version or ->"
#   update.sh accept            the next start installs what check found, whatever the mode
#   update.sh apply             installs what is ready, before the app starts; prints the version
#   update.sh upgrade           looks and installs now
#   update.sh mode [value]      prints or changes the mode

set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
remote=refs/remotes/origin/main
export GIT_TERMINAL_PROMPT=0

repo() { git -C "$root" "$@"; }
setting() { repo config --local --get "anacode.$1" 2>/dev/null || true; }
set_setting() { repo config --local "anacode.$1" "$2"; }
version_at() {
  repo show "$1:apps/tui/package.json" 2>/dev/null \
    | sed -n 's/^  "version": "\([^"]*\)".*/\1/p' | head -n 1
}

is_french() {
  local locale="${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}"
  case "$locale" in
    '' | C | C.* | POSIX) [[ "$(defaults read -g AppleLanguages 2>/dev/null)" =~ ^[^a-z]*fr ]] ;;
    *) [[ "$locale" == fr* ]] ;;
  esac
}
# For a person, so never on the output that callers read.
say() { if is_french; then printf '%s\n' "$1" >&2; else printf '%s\n' "$2" >&2; fi; }

find_new() { repo fetch --quiet origin "+refs/heads/main:$remote"; }
# Only ever forward: a copy with commits of its own is not replaced.
has_new() {
  [[ "$(repo rev-parse HEAD)" != "$(repo rev-parse --verify --quiet "$remote")" ]] \
    && repo merge-base --is-ancestor HEAD "$remote" 2>/dev/null
}

install_new() {
  local before after version lock
  before="$(repo rev-parse HEAD)"
  after="$(repo rev-parse "$remote")"
  version="$(version_at "$remote")"
  if [[ -n "$(repo status --porcelain)" ]]; then
    say "Anacode n'est pas mise à jour : $root contient des modifications." \
      "Anacode was not updated: $root has changes of its own."
    return 1
  fi
  lock="$(repo rev-parse --absolute-git-dir)/anacode-update"
  # Left behind by an update that was cut short.
  find "$lock" -maxdepth 0 -mmin +10 -exec rmdir {} + 2>/dev/null || true
  mkdir "$lock" 2>/dev/null || return 1
  # The path is only known here.
  # shellcheck disable=SC2064
  trap "rmdir '$lock' 2>/dev/null || true" EXIT
  say "Installation d'Anacode $version..." "Installing Anacode $version..."
  if repo merge --quiet --ff-only "$remote" >&2 && bash "$root/install.sh" >/dev/null; then
    repo config --local --unset anacode.accepted 2>/dev/null || true
    printf '%s\n' "$version"
    return
  fi
  repo reset --quiet --hard "$before"
  bash "$root/install.sh" >/dev/null 2>&1 || true
  # Not tried again at every start, only when there is something newer.
  set_setting skipped "$after"
  say "La mise à jour a échoué. La version précédente a été remise." \
    "The update failed. The previous version is back."
  return 1
}

mode="$(setting autoupdate)"
if [[ -z "$mode" ]]; then
  if [[ "${1:-}" == upgrade ]]; then
    say "Cette copie n'a pas été téléchargée par le script d'installation : mettez-la à jour avec Git." \
      "This copy was not downloaded by the install script: update it with Git."
    exit 1
  fi
  exit 0
fi

case "${1:-}" in
  check)
    [[ "$mode" != off || "${2:-}" == --force ]] || { printf 'off -\n'; exit 0; }
    find_new
    # One that failed to install is only offered again to someone who asks.
    if has_new && [[ "${2:-}" == --force || "$(setting skipped)" != "$(repo rev-parse "$remote")" ]]; then
      printf '%s %s\n' "$mode" "$(version_at "$remote")"
    else
      printf '%s -\n' "$mode"
    fi
    ;;
  accept)
    set_setting accepted "$(repo rev-parse "$remote")"
    repo config --local --unset anacode.skipped 2>/dev/null || true
    ;;
  apply)
    ready="$(repo rev-parse --verify --quiet "$remote")" || exit 0
    [[ "$mode" == auto || "$(setting accepted)" == "$ready" ]] || exit 0
    [[ "$(setting skipped)" != "$ready" ]] || exit 0
    has_new || exit 0
    install_new
    ;;
  upgrade)
    find_new || { say "GitHub ne répond pas. Réessayez plus tard." "Could not reach GitHub. Try again later."; exit 1; }
    if ! has_new; then
      version="$(version_at HEAD)"
      say "Anacode est à jour ($version)." "Anacode is up to date ($version)."
      exit 0
    fi
    version="$(install_new)"
    say "Anacode est passée à la version $version." "Anacode is now on version $version."
    ;;
  mode)
    case "${2:-}" in
      '') printf '%s\n' "$mode" ;;
      auto | notify | off) set_setting autoupdate "$2" ;;
      *) exit 2 ;;
    esac
    ;;
  *) exit 2 ;;
esac
