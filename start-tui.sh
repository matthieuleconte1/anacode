#!/usr/bin/env bash

set -eo pipefail

# The caller's folder is the one the TUI works in, so nothing here changes directory.
tui="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/apps/tui"

root="$tui/../.."
# `atn` passes --attenna first.
if [[ "$*" == upgrade || "$*" == '--attenna upgrade' ]]; then
  exec bash "$root/update.sh" upgrade
fi
# What an earlier run found. Never in the way of a script, nor of --help and --version.
if [[ -t 0 && -t 1 && -z "${ANACODE_UPDATED:-}" && ! " $* " =~ \ (-h|--help|-v|--version|-p|--print)\  ]]; then
  updated="$(bash "$root/update.sh" apply)" || true
  if [[ -n "$updated" ]]; then
    # This file may have changed too.
    ANACODE_UPDATED="$updated" exec bash "$root/start-tui.sh" "$@"
  fi
fi

node_runner=(npx --yes node@26.4.0)
if command -v node >/dev/null 2>&1 \
  && node -e 'const [major, minor] = process.versions.node.split(".").map(Number);
    process.exit(major > 26 || (major === 26 && minor >= 4) ? 0 : 1)' 2>/dev/null; then
  node_runner=(node)
fi

# As arguments, not NODE_OPTIONS: the programs the app starts must not inherit them.
app=(--experimental-ffi --disable-warning=ExperimentalWarning "$tui/dist/cli/bin.js")

"${node_runner[@]}" "$tui/scripts/check-dependencies.mjs"

"${node_runner[@]}" "$tui/node_modules/typescript/bin/tsc" \
  --noEmit false \
  --outDir "$tui/dist" \
  -p "$tui/tsconfig.json" \
  --noCheck

has_port=false
needs_server=false
link=false
pair=false
show_help=false
show_version=false
launch_args=()
for argument in "$@"; do
  case "$argument" in
    --link-and-pair) link=true pair=true; continue ;;
    --pair) pair=true; continue ;;
    --port | --port=*) has_port=true ;;
    --new-environment) needs_server=true ;;
    -h | --help) needs_server=false; show_help=true ;;
    -v | --version) needs_server=false; show_version=true ;;
  esac
  launch_args+=("$argument")
done

if [[ "$show_version" == true ]]; then
  pair=false
fi

if [[ "$show_help" == true ]]; then
  "${node_runner[@]}" "${app[@]}" \
    "${launch_args[@]}"
  printf '\nUpdates:\n'
  printf '  anacode upgrade     Install the newest version now\n'
  printf '\nFirst launch:\n'
  printf '  --pair              Connect to the T3 Code open on this computer, then start\n'
  printf '  --link-and-pair     The same, and link that T3 Code to T3 Connect\n'
  exit 0
fi

if [[ "$pair" == true ]]; then
  for argument in "${launch_args[@]}"; do
    case "$argument" in
      --connect | --connect=* | --pair-stdin | --new-environment | --local)
        printf '%s\n' '--pair cannot be combined with --connect, --pair-stdin, --new-environment, or --local.' >&2
        exit 2
        ;;
    esac
  done
fi

if [[ "$needs_server" == true && ! -f "$tui/../server/src/bin.ts" ]]; then
  printf '%s\n' '--new-environment needs the T3 Code server, which this copy does not include. Open T3 Code and use --pair.' >&2
  exit 2
fi

if [[ "$has_port" == false && "$needs_server" == true ]]; then
  available_port="$("${node_runner[@]}" -e '
    const net = require("node:net");
    const server = net.createServer();
    server.on("error", (error) => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        process.stderr.write("Could not allocate a loopback port.\n");
        process.exitCode = 1;
        server.close();
        return;
      }
      process.stdout.write(`${address.port}\n`);
      server.close();
    });
  ')"
  launch_args=(--port "$available_port" "${launch_args[@]}")
  printf 'Starting Anacode on 127.0.0.1:%s\n' "$available_port" >&2
fi

if [[ "$pair" == true ]]; then
  t3_home="${T3CODE_HOME:-$HOME/.t3}"
  t3_cli=(npx --yes t3@latest)
  if [[ -x "$t3_home/bin/t3" ]]; then
    t3_cli=("$t3_home/bin/t3")
  fi
  if [[ "$link" == true ]]; then
    "${t3_cli[@]}" connect link --base-dir "$t3_home"
  fi
  # Errors from `t3 pair` stay on screen; its link holds a one-time token, so it does not.
  pair_url="$("${t3_cli[@]}" pair --base-dir "$t3_home" --label 'Anacode' \
    | sed -n 's/^Pairing URL: //p')" || true
  if [[ ! "$pair_url" =~ ^(https?://[^/]+)/pair#[^[:space:]]+$ ]]; then
    printf '%s\n' 'Could not connect to T3 Code. Check that it is open, then try again.' >&2
    exit 1
  fi
  origin="${BASH_REMATCH[1]}"
  printf '%s\n' "$pair_url" | "${node_runner[@]}" "${app[@]}" \
    --connect "$origin" --pair-stdin "${launch_args[@]}"
  launch_args=(--connect "$origin" "${launch_args[@]}")
fi

exec "${node_runner[@]}" "${app[@]}" \
  "${launch_args[@]}"
