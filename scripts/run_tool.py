"""Run a project tool for pre-commit: python scripts/run_tool.py <tool> [args] [files].

Python tools come from backend/.venv and JavaScript tools from frontend/node_modules.
Each runs inside its own folder, where its settings are.
"""

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JS_TOOLS = {
    "eslint": "node_modules/eslint/bin/eslint.js",
    "prettier": "node_modules/prettier/bin/prettier.cjs",
}


def main() -> int:
    tool, *args = sys.argv[1:]
    if tool in JS_TOOLS:
        folder = ROOT / "frontend"
        script = folder / JS_TOOLS[tool]
        node = shutil.which("node")
        command = [node, str(script)]
        found = node and script.exists()
    else:
        folder = ROOT / "backend"
        scripts = "Scripts" if os.name == "nt" else "bin"
        program = folder / ".venv" / scripts / (tool + (".exe" if os.name == "nt" else ""))
        command = [str(program)]
        found = program.exists()
    if not found:
        print(f"{tool} is not installed. Run setup.bat first.")
        return 1
    # pre-commit passes paths from the repository root.
    prefix = folder.name + "/"
    args = [a.removeprefix(prefix) for a in args]
    return subprocess.call(command + args, cwd=folder)


if __name__ == "__main__":
    sys.exit(main())
