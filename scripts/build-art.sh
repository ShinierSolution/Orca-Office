#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
npx --offline --yes esbuild@0.28.1 plugin/panel/vendor/habblaud-art/browser.ts \
  --bundle --platform=browser --format=iife --target=es2022 --legal-comments=none \
  --banner:js='/*! Habblaud © 2026 Márcio Junior · MIT · veja os arquivos LICENSE em habblaud-art e habblaud-world. */' \
  --outfile=plugin/panel/vendor/habblaud.js
