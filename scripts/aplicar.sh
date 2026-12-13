#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 ]]; then
  printf 'Uso: %s DIRETORIO_DEV DIRETORIO_ESTAVEL\n' "$0" >&2
  exit 2
fi
candidate=$(realpath -e -- "$1")
stable=$(realpath -m -- "$2")
if [[ ! -f "$candidate/orca-plugin.json" || "$stable" == / || "$candidate" == "$stable" ||
      "$stable/" == "$candidate/"* || "$candidate/" == "$stable/"* || -L "$2" ]]; then
  printf 'Informe uma pasta de plugin e um destino separado, sem link simbólico.\n' >&2
  exit 2
fi
base=$(dirname -- "$stable")
previous="$stable.previous"
if [[ "$candidate/" == "$previous/"* || "$previous/" == "$candidate/"* ]]; then
  printf 'O backup não pode coincidir com a cópia de desenvolvimento.\n' >&2
  exit 2
fi
mkdir -p -- "$base"
lock="$stable.promoting"
mkdir -- "$lock"
trap 'rm -rf -- "$lock"' EXIT
mkdir -- "$lock/new"
cp -a -- "$candidate/." "$lock/new/"
orca_cli=${ORCA_CLI_COMMAND:-orca-ide}
"$orca_cli" plugin validate "$lock/new" --json
"$orca_cli" plugin test "$lock/new" --json

# Stage and validate the exact files being promoted. Recover the stable path if
# any rename fails after moving it out of the way.
if [[ -e "$stable" ]]; then
  mv -T -- "$stable" "$lock/old"
fi
if ! mv -T -- "$lock/new" "$stable"; then
  if [[ -e "$lock/old" ]]; then
    mv -T -- "$lock/old" "$stable" || { trap - EXIT; printf 'Cópia anterior em %s/old\n' "$lock" >&2; }
  fi
  exit 1
fi
if [[ -e "$lock/old" ]]; then
  if [[ -e "$previous" || -L "$previous" ]]; then
    mv -T -- "$previous" "$lock/older" || { trap - EXIT; printf 'Cópia anterior em %s/old\n' "$lock" >&2; exit 1; }
  fi
  mv -T -- "$lock/old" "$previous" || { trap - EXIT; printf 'Cópia anterior em %s/old\n' "$lock" >&2; exit 1; }
fi
printf 'Cópia estável atualizada em %s\n' "$stable"
