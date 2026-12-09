"""Block a commit that contains a secret from this PC's .env files.

gitleaks knows the shapes of keys and tokens, not your own passwords. This reads the
values from the untracked env files and looks for them in the staged files. It names
the file and the setting, never the value. Placeholders from the example files are
skipped. It protects only a PC that has the hook installed and the env files.

Usage (pre-commit passes the staged files): python scripts/check_local_secrets.py FILE...
"""

import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlparse

ENV_FILES = ["backend/.env", ".env.devdb", "frontend/.env.local", "frontend/e2e/.env.e2e"]
EXAMPLE_FILES = ["backend/.env.example", ".env.devdb.example", "frontend/.env.example"]
SECRET_NAME = re.compile("PASSWORD|SECRET|TOKEN|KEY")
SHORTEST = 6


def settings(path: Path):
    """Yield (name, value) for each setting in an env file."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
        line = line.strip()
        if line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        yield name.strip(), value.strip().strip("\"'")


def secrets_in(path: Path):
    for name, value in settings(path):
        if name.endswith("DATABASE_URL"):
            yield name + " password", unquote(urlparse(value).password or "")
        elif SECRET_NAME.search(name):
            yield name, value


def main(files: list[str]) -> int:
    placeholders = {v for f in EXAMPLE_FILES for _, v in secrets_in(Path(f))}
    secrets = [
        (env, name, value.encode())
        for env in ENV_FILES
        for name, value in secrets_in(Path(env))
        if len(value) >= SHORTEST and value not in placeholders
    ]
    found = 0
    for file in files:
        # The staged content, which is what the commit will hold.
        content = subprocess.run(["git", "show", f":{file}"], capture_output=True).stdout
        for env, name, value in secrets:
            if value in content:
                print(f"{file}: holds the value of {name} from {env}")
                found += 1
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
