#!/usr/bin/env bash
# Install the Python environment used by the project-local ddg MCP server.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV_DIR="${DDG_VENV:-$HOME/.local/share/ddg-mcp/venv}"

if [[ ! -x "$VENV_DIR/bin/python" ]]; then
  python3 -m venv "$VENV_DIR"
fi

"$VENV_DIR/bin/python" -m pip install --upgrade pip
"$VENV_DIR/bin/python" -m pip install -r "$HERE/requirements.txt"

echo "ddg MCP venv ready: $VENV_DIR"
echo "server: $HERE/server.py"
