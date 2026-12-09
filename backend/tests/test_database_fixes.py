"""
Phase 1 database fixes: every foreign key is indexed, the engine pool is
explicit, and the admin harvest forecast does not query once per session.
"""

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, inspect

from app.core.deps import get_db
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.cultivation import CultivationSession, CultivationTask
from app.models.farm import Farm
from app.models.user import User, UserRole
from tests.db import TestingSessionLocal, engine


def _override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def _isolated_app():
    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = _override_get_db
    yield
    if previous is not None:
        app.dependency_overrides[get_db] = previous


client = TestClient(app, raise_server_exceptions=False)


def test_every_foreign_key_has_an_index():
    insp = inspect(engine)
    missing = []
    for table in insp.get_table_names():
        indexed = [tuple(i["column_names"]) for i in insp.get_indexes(table)]
        indexed += [tuple(u["column_names"]) for u in insp.get_unique_constraints(table)]
        indexed.append(tuple(insp.get_pk_constraint(table)["constrained_columns"]))
        for fk in insp.get_foreign_keys(table):
            cols = tuple(fk["constrained_columns"])
            # a composite index counts when the foreign key is its leading part
            if not any(ix[: len(cols)] == cols for ix in indexed):
                missing.append(f"{table}.{','.join(cols)}")
    assert missing == []


def test_pool_settings_are_explicit():
    from sqlalchemy import create_engine

    from app.db import database

    url = "postgresql+psycopg2://u:p@127.0.0.1:1/none"  # never connected to
    pool = create_engine(url, **database.engine_options(url)).pool
    assert pool.size() == database.POOL_SIZE == 10
    assert pool._max_overflow == database.MAX_OVERFLOW == 10
    assert pool._timeout == database.POOL_TIMEOUT_SECONDS == 30
    assert pool._recycle == database.POOL_RECYCLE_SECONDS == 1800
    assert pool._pre_ping is True
    assert "pool_size" not in database.engine_options("sqlite:///x.db")


def _seed_forecast():
    db = TestingSessionLocal()
    admin = User(
        full_name="Admin",
        email="forecast-admin@smartagri.com",
        hashed_password=hash_password("Password123!"),  # allow-secret
        role=UserRole.ADMIN,
        roles=["admin"],
        is_verified=True,
    )
    owners = [
        User(
            full_name=f"Farmer {i}",
            email=f"forecast-owner-{i}@smartagri.com",
            hashed_password=hash_password("Password123!"),  # allow-secret
            role=UserRole.LAND_OWNER,
            roles=["land_owner"],
            is_verified=True,
        )
        for i in range(3)
    ]
    db.add_all([admin, *owners])
    db.commit()
    farm = Farm(
        farm_name="North Plot",
        location="Kandy",
        district="Kandy",
        farm_size=3.5,
        size_unit="acres",
        soil_type="Loam",
        season="Maha",
        owner_id=owners[0].id,
    )
    db.add(farm)
    db.commit()

    planting = date(2026, 1, 10)

    def session(owner_id, with_farm, tasks, planting_date=planting.isoformat(), status="active"):
        s = CultivationSession(
            user_id=owner_id,
            crop="Rice",
            farm_id=farm.id if with_farm else None,
            planting_date=planting_date,
            district="Kandy" if with_farm else None,
            status=status,
        )
        db.add(s)
        db.flush()
        for n, day in enumerate(tasks):
            db.add(
                CultivationTask(
                    id=f"{s.id}-{n}",
                    session_id=s.id,
                    type="care",
                    title="t",
                    day=day,
                    scheduled_date=planting.isoformat(),
                    stage_id="s",
                    stage_name="Stage",
                )
            )

    for owner in owners:  # three sessions with a farm and a user
        session(str(owner.id), True, [1, 30, 90])
    session(str(owners[0].id), False, [10])  # no farm
    session(str(owners[1].id), True, [])  # no tasks: skipped
    session("999999", True, [5])  # owner no longer exists: skipped
    session("not-a-number", True, [5])  # unreadable owner id: skipped
    session(str(owners[2].id), True, [20], planting_date="bad-date")  # unreadable date
    session(str(owners[2].id), True, [20], status="done")  # not active: skipped
    db.commit()
    token = create_access_token(data={"sub": str(admin.id)})  # allow-secret
    db.close()
    return {"Authorization": f"Bearer {token}"}, planting


def test_harvest_forecast_result_and_query_count():
    headers, planting = _seed_forecast()
    statements = []

    def count(conn, cursor, statement, *a):
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", count)
    try:
        r = client.get("/api/admin/harvest-forecast", headers=headers)
    finally:
        event.remove(engine, "before_cursor_execute", count)
    assert r.status_code == 200, r.text
    rows = r.json()

    assert len(rows) == 5
    dated = [x for x in rows if x["estimated_harvest_date"]]
    assert [x["estimated_harvest_date"] for x in dated] == sorted(
        x["estimated_harvest_date"] for x in dated
    )
    full = [x for x in rows if x["farm_name"] == "North Plot" and x["estimated_harvest_date"]]
    assert len(full) == 3
    assert {x["farmer_name"] for x in full} == {"Farmer 0", "Farmer 1", "Farmer 2"}
    assert all(
        x["estimated_harvest_date"] == (planting + timedelta(days=90)).isoformat() for x in full
    )
    assert all(x["farm_size"] == 3.5 and x["size_unit"] == "acres" for x in full)
    no_farm = [x for x in rows if x["farm_name"] == "—"]
    assert len(no_farm) == 1
    assert no_farm[0]["estimated_harvest_date"] == (planting + timedelta(days=10)).isoformat()
    assert no_farm[0]["district"] == "—" and no_farm[0]["farm_size"] is None
    assert no_farm[0]["size_unit"] == "acres"
    bad = [x for x in rows if x["estimated_harvest_date"] is None]
    assert len(bad) == 1 and bad[0]["planting_date"] == "bad-date"
    assert rows[-1] is bad[0]  # unknown dates sort last

    # Session list (tasks joined) + one farm query + one user query + the admin's
    # own lookups. What matters is that it does not grow with the number of sessions.
    data_queries = [s for s in statements if "cultivation" in s or "FROM farms" in s]
    assert len(statements) <= 8, statements
    assert len(data_queries) <= 3, data_queries


# ── Moving base64 photos into files ───────────────────────────────────────────


def _data_uri(color="green"):
    import base64
    from io import BytesIO

    from PIL import Image

    buf = BytesIO()
    Image.new("RGB", (40, 30), color).save(buf, "PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def _seed_photos():
    from app.models.marketplace import MarketplaceListing

    db = TestingSessionLocal()
    user = User(
        full_name="Photo Farmer",
        email="photo-move@smartagri.com",
        hashed_password=hash_password("Password123!"),  # allow-secret
        role=UserRole.LAND_OWNER,
        roles=["land_owner"],
        is_verified=True,
        profile_image=_data_uri("red"),
    )
    db.add(user)
    db.commit()
    db.add_all(
        [
            MarketplaceListing(
                owner_id=user.id,
                crop_name="Rice",
                crop_type="grain",
                quantity=10,
                unit="kg",
                price_per_unit=100,
                image=_data_uri("blue"),
            ),
            MarketplaceListing(
                owner_id=user.id,
                crop_name="Bad",
                crop_type="grain",
                quantity=1,
                unit="kg",
                price_per_unit=1,
                image="data:image/png;base64,AAAA",
            ),
            MarketplaceListing(
                owner_id=user.id,
                crop_name="Already a file",
                crop_type="grain",
                quantity=1,
                unit="kg",
                price_per_unit=1,
                image="/uploads/abc.jpg",
            ),
        ]
    )
    db.commit()
    db.close()


def _images():
    db = TestingSessionLocal()
    try:
        from sqlalchemy import text

        return {
            "user": db.execute(
                text("select profile_image from users where email = 'photo-move@smartagri.com'")
            ).scalar(),
            "listings": [
                r[0]
                for r in db.execute(
                    text("select image from marketplace_listings order by crop_name")
                )
            ],
        }
    finally:
        db.close()


def test_photo_move_dry_run_then_rolled_back_then_apply(tmp_path, monkeypatch):
    from app.utils import image_storage
    from app.utils.photo_move import move_photos

    monkeypatch.setattr(image_storage, "UPLOAD_DIR", tmp_path)
    _seed_photos()
    before = _images()

    for mode in ("dry-run", "rolled-back"):
        db = TestingSessionLocal()
        report = move_photos(db, mode)
        db.close()
        assert report.found == 3 and len(report.failed) == 1  # the 3 data URIs; 1 is broken
        assert report.moved == 2
        assert _images() == before  # nothing changed in the database
        assert list(tmp_path.iterdir()) == []  # and no file was left behind

    db = TestingSessionLocal()
    report = move_photos(db, "apply")
    db.close()
    after = _images()
    assert report.moved == 2 and len(report.failed) == 1
    assert (
        after["user"].startswith("/uploads/")
        and (tmp_path / after["user"].split("/")[-1]).is_file()
    )
    by_name = dict(zip(["Already a file", "Bad", "Rice"], after["listings"], strict=True))
    assert by_name["Rice"].startswith("/uploads/")
    assert by_name["Bad"].startswith("data:image")  # unreadable photo left untouched
    assert by_name["Already a file"] == "/uploads/abc.jpg"
    assert len(list(tmp_path.iterdir())) == 2

    db = TestingSessionLocal()  # running again finds only the unreadable one
    assert move_photos(db, "dry-run").found == 1
    db.close()
