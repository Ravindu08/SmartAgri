"""Write both services' OpenAPI schemas as JSON: python scripts/dump_openapi.py <folder>.

Run it with backend/.venv's Python, from the backend folder (npm run gen:api does this).
It only builds the apps in memory: no server and no database connection is needed.
"""

import json
import os
import sys
from pathlib import Path


def main() -> None:
    out = Path(sys.argv[1])
    # The apps are only imported, never started, so a fresh clone or CI needs no .env.
    # backend/.env still wins when it exists. Nothing here connects to a database.
    os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")
    os.environ.setdefault("SECRET_KEY", "openapi-dump-only-" + "x" * 40)
    # Python puts this script's folder on the path, not the backend folder.
    sys.path.insert(0, str(Path.cwd()))
    out.mkdir(parents=True, exist_ok=True)

    from app.main import app as backend_app
    from ml_service.app import app as ml_app

    for name, app in (("backend", backend_app), ("ml", ml_app)):
        schema = app.openapi()
        # sort_keys and a fixed indent keep the output identical on every machine.
        text = json.dumps(schema, indent=2, sort_keys=True, ensure_ascii=False) + "\n"
        (out / f"{name}.openapi.json").write_text(text, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
