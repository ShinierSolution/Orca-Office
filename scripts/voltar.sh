#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || -L ${1:-} ]]; then
  printf 'Uso: %s DIRETORIO_ESTAVEL\n' "$0" >&2
  exit 2
fi
stable=$(realpath -m -- "$1")
previous="$stable.previous"
if [[ "$stable" == / || -L "$previous" || ! -f "$previous/orca-plugin.json" ]]; then
  printf 'Cópia anterior do plugin indisponível.\n' >&2
  exit 1
fi
lock="$stable.promoting"
mkdir -- "$lock"
trap 'rm -rf -- "$lock"' EXIT
if [[ -e "$stable" ]]; then
  mv -T -- "$stable" "$lock/current"
fi
if ! mv -T -- "$previous" "$stable"; then
  if [[ -e "$lock/current" ]]; then
    mv -T -- "$lock/current" "$stable" || { trap - EXIT; printf 'Cópia atual em %s/current\n' "$lock" >&2; }
  fi
  exit 1
fi
if [[ -e "$lock/current" ]]; then
  mv -T -- "$lock/current" "$previous" || { trap - EXIT; printf 'Cópia substituída em %s/current\n' "$lock" >&2; exit 1; }
fi
printf 'Cópia anterior restaurada em %s\n' "$stable"
