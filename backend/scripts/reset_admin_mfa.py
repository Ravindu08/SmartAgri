"""Switch off the authenticator app for one admin who has lost their phone and codes.

Run from the backend folder, on the machine that holds the database, with the
backend's own python:

    python scripts/reset_admin_mfa.py admin@example.com

The first line printed names the database in use. The admin then signs in with
their password only and can enrol again from Account settings.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.database import SessionLocal  # noqa: E402  (prints the database name)
from app.services import mfa  # noqa: E402
from app.services.auth import get_user_by_email  # noqa: E402


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    with SessionLocal() as db:
        user = get_user_by_email(db, sys.argv[1])
        if user is None:
            print("No account with that e-mail.")
            return 1
        had = mfa.get(db, user.id) is not None
        mfa.reset(db, user.id)
    print("Authenticator removed." if had else "That account had no authenticator set up.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
