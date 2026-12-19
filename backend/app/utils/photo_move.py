"""Move photos that are still stored as base64 text in the database into files.

New uploads already go through store_image(); this handles the rows written
before that. Three modes, from safest to final:

  dry run        decode and validate every photo, write nothing
  rolled back    write the files and update the rows, then roll the database
                 back and delete the files again (proves the real run works)
  apply          write the files, update the rows, commit

A photo that cannot be decoded is reported and left exactly as it is.
"""

import shutil
import tempfile
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.utils import image_storage

# (table, primary key column, photo column, model attribute is not needed: plain SQL)
TARGETS = [
    ("users", "id", "profile_image"),
    ("farms", "id", "image_data"),
    ("marketplace_listings", "id", "image"),
    ("cultivation_tasks", "id", "photo"),
]


@dataclass
class Report:
    found: int = 0
    moved: int = 0
    bytes_in_database: int = 0
    failed: list[str] = field(default_factory=list)
    new_files: list[Path] = field(default_factory=list)
    per_table: dict[str, int] = field(default_factory=dict)


@contextmanager
def _upload_dir(path: Path):
    previous = image_storage.UPLOAD_DIR
    image_storage.UPLOAD_DIR = path
    try:
        yield
    finally:
        image_storage.UPLOAD_DIR = previous


def move_photos(db: Session, mode: str = "dry-run") -> Report:
    """mode: "dry-run", "rolled-back" or "apply". Only "apply" commits."""
    if mode not in {"dry-run", "rolled-back", "apply"}:
        raise ValueError(mode)
    report = Report()
    scratch = Path(tempfile.mkdtemp(prefix="smartagri-photo-move-")) if mode != "apply" else None
    target_dir = scratch or image_storage.UPLOAD_DIR
    try:
        with _upload_dir(target_dir):
            for table, pk, column in TARGETS:
                rows = db.execute(
                    text(f"SELECT {pk}, {column} FROM {table} WHERE {column} LIKE 'data:%'")  # noqa: S608
                ).all()
                report.per_table[f"{table}.{column}"] = len(rows)
                for row_id, data in rows:
                    report.found += 1
                    report.bytes_in_database += len(data)
                    try:
                        if mode == "dry-run":
                            _check_only(data)
                            continue
                        url = image_storage.store_image(data)
                    except (image_storage.InvalidImageError, image_storage.ImageTooLargeError) as e:
                        report.failed.append(f"{table}.{column} id={row_id}: {e}")
                        continue
                    report.new_files.append(target_dir / url.rsplit("/", 1)[-1])
                    db.execute(
                        text(f"UPDATE {table} SET {column} = :url WHERE {pk} = :id"),  # noqa: S608
                        {"url": url, "id": row_id},
                    )
                    report.moved += 1
        if mode == "apply":
            db.commit()
        else:
            db.rollback()
    except BaseException:
        db.rollback()
        if mode == "apply":  # nothing was saved, so remove the files this run wrote
            for f in report.new_files:
                f.unlink(missing_ok=True)
        raise
    finally:
        if scratch:
            shutil.rmtree(scratch, ignore_errors=True)
    if mode == "dry-run":
        report.moved = report.found - len(report.failed)  # what a real run would move
    return report


def _check_only(data: str) -> None:
    """Run the same decoding checks as store_image() without writing a file."""
    import base64
    import binascii
    from io import BytesIO

    from PIL import Image

    match = image_storage._DATA_URI_RE.match(data)
    if not match:
        raise image_storage.InvalidImageError("not an image data URI")
    try:
        raw = base64.b64decode(match.group(2))
        Image.open(BytesIO(raw), formats=image_storage.ALLOWED_FORMATS).load()
    except (binascii.Error, ValueError, Exception) as exc:
        raise image_storage.InvalidImageError("File is not a valid image") from exc
    if len(raw) > image_storage.MAX_UPLOAD_BYTES:
        raise image_storage.ImageTooLargeError("too large")
