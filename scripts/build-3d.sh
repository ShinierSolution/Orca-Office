#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLS_DIR="$ROOT/tools/office-3d"
if [[ ! -d "$TOOLS_DIR/node_modules" ]]; then
  MAIN_COMMON="$(git -C "$ROOT" rev-parse --git-common-dir 2>/dev/null || true)"
  if [[ -n "$MAIN_COMMON" ]]; then
    MAIN_ROOT="$(cd -- "$ROOT" && cd -- "$MAIN_COMMON/.." && pwd)"
    if [[ -d "$MAIN_ROOT/tools/office-3d/node_modules" ]]; then
      TOOLS_DIR="$MAIN_ROOT/tools/office-3d"
    fi
  fi
fi
ESBUILD="$TOOLS_DIR/node_modules/.bin/esbuild"
if [[ ! -x "$ESBUILD" ]]; then
  echo "Dependências de build 3D ausentes. Rode: npm --prefix tools/office-3d install" >&2
  exit 1
fi
cd -- "$ROOT"
NODE_PATH="$TOOLS_DIR/node_modules" "$ESBUILD" plugin/panel/vendor/office-3d-src/index.ts \
  --bundle --platform=browser --format=iife --global-name=office3D --target=es2022 \
  --legal-comments=none --minify \
  --banner:js='/*! Shinier Office 3D · Three.js (MIT) · geometrias procedurais adaptadas de Agent Office 3D © 2026 Vitor Menoli (MIT). Veja NOTICE.md e plugin/panel/THIRD_PARTY.md. */' \
  --outfile=plugin/panel/vendor/office-3d.js
