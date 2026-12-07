#!/usr/bin/env bash
# Render v3 design files to PNG (see render.cjs). Usage: docs/design/v3/render.sh a.html [b.html ...]
# Node, Playwright and fonts come from OT_TOOLS (default: a "tools" folder next to the repo).
set -euo pipefail
tools="${OT_TOOLS:-$(cd "$(dirname "$0")/../../../.." && pwd)/tools}"  # default: a "tools" folder next to the repo
export PATH="$tools/node/bin:$PATH"
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$tools/ms-playwright}"
export PLAYWRIGHT_MODULE="${PLAYWRIGHT_MODULE:-$tools/render/node_modules/playwright}"
export FONTCONFIG_FILE="${FONTCONFIG_FILE:-$tools/fonts/fonts.conf}"
exec node "$(dirname "$0")/render.cjs" "$@"
