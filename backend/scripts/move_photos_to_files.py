"""Move base64 photos out of the database into /uploads files.

Run from the backend folder with the backend's own python:

    python scripts/move_photos_to_files.py                 dry run (default)
    python scripts/move_photos_to_files.py --rolled-back   real writes, then undone
    python scripts/move_photos_to_files.py --apply         the real move

Dump the database first. The first line printed names the database in use.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.database import SessionLocal  # noqa: E402  (prints the database name)
from app.utils.photo_move import move_photos  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawTextHelpFormatter
    )
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--rolled-back", action="store_true")
    group.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    mode = "apply" if args.apply else "rolled-back" if args.rolled_back else "dry-run"

    with SessionLocal() as db:
        report = move_photos(db, mode)

    print(f"mode: {mode}")
    for name, count in report.per_table.items():
        print(f"  {name}: {count} base64 photo(s)")
    print(f"found {report.found} ({report.bytes_in_database:,} characters in the database)")
    print(f"{'would move' if mode == 'dry-run' else 'moved'}: {report.moved}")
    if mode == "rolled-back":
        print("database rolled back and test files deleted: nothing changed")
    for line in report.failed:
        print("  LEFT AS IS:", line)
    return 1 if report.failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
