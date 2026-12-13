"""Tests for recommend.py and api.py.

Need the Docker database with the seed data (backend/careconnect_schema.sql)
and embed.py already run. Run from backend/recommender:
    python -m pytest -v
"""

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.conninfo import conninfo_to_dict

from api import app
from embed import DATABASE_URL, connect, load_model
from recommend import FREE_STATUSES, RequestNotFreeError, recommend


# --- Fixtures: one DB connection and one model for the whole session ---

@pytest.fixture(scope="session")
def conn():
    info = conninfo_to_dict(DATABASE_URL)
    where = f"{info.get('host', 'localhost')}:{info.get('port', 5432)}/{info.get('dbname', '')}"
    try:
        # Server-side read-only for every statement; autocommit so one DB error
        # does not abort a shared transaction for all later tests.
        c = connect(autocommit=True, connect_timeout=3,
                    options="-c default_transaction_read_only=on")
    except psycopg.OperationalError:
        pytest.fail(f"Database not reachable at {where}. "
                    "Start it with 'docker compose up -d' in backend/ and try again.",
                    pytrace=False)

    missing = c.execute(
        "SELECT (SELECT count(*) FROM volunteers v JOIN users u ON u.id = v.user_id "
        "        WHERE u.account_status = 'approved' AND v.interests_embedding IS NULL) "
        "     + (SELECT count(*) FROM care_recipients WHERE interests_embedding IS NULL)"
    ).fetchone()[0]
    if missing:
        c.close()
        pytest.fail(f"{missing} rows have no interests_embedding. Run embed.py first.",
                    pytrace=False)

    yield c
    c.close()


@pytest.fixture(scope="session")
def model():
    return load_model()


# --- Helpers: look ids up, never hard-code them ---

def request_id(conn, title):
    rows = conn.execute("SELECT id FROM visit_requests WHERE title = %s", (title,)).fetchall()
    assert len(rows) == 1, f"expected exactly one request titled {title!r}, found {len(rows)}"
    return rows[0][0]


def volunteer_id(conn, email):
    row = conn.execute("SELECT id FROM users WHERE email = %s", (email,)).fetchone()
    assert row, f"no user with email {email!r}"
    return row[0]


def ids(rows):
    return {r["user_id"] for r in rows}


# --- Tests ---

def test_cafe_maria(conn, model):
    rows = recommend(conn, model, request_id(conn, "Read the paper in a cafe"))
    listed = ids(rows)

    assert volunteer_id(conn, "hanna.leitner@example.com") in listed
    assert volunteer_id(conn, "petra.lang@example.com") in listed
    assert volunteer_id(conn, "jonas.bauer@example.com") not in listed  # declined
    assert volunteer_id(conn, "sarah.eder@example.com") not in listed   # account pending

    cities = conn.execute(
        "SELECT DISTINCT c.name FROM volunteers v JOIN cities c ON c.id = v.city_id "
        "WHERE v.user_id = ANY(%s)", (list(listed),)
    ).fetchall()
    assert [c[0] for c in cities] == ["Linz"]


def test_sing_gertrude(conn, model):
    listed = ids(recommend(conn, model, request_id(conn, "Sing old songs")))

    assert volunteer_id(conn, "anna.wolf@example.com") in listed
    assert volunteer_id(conn, "ilse.schmid@example.com") in listed
    assert volunteer_id(conn, "elisabeth.brunner@example.com") not in listed  # 30 to 60


def test_cancelled_request_refused(conn, model):
    with pytest.raises(RequestNotFreeError) as exc:
        recommend(conn, model, request_id(conn, "Walk by the Mur"))
    assert exc.value.status == "cancelled"


def test_kitchen_herbert(conn, model):
    rows = recommend(conn, model, request_id(conn, "Clean the kitchen"))
    listed = ids(rows)
    bernhard = volunteer_id(conn, "bernhard.koller@example.com")

    assert volunteer_id(conn, "lukas.steiner@example.com") in listed
    assert volunteer_id(conn, "tomas.kral@example.com") in listed
    assert bernhard in listed
    assert volunteer_id(conn, "lena.gruber@example.com") not in listed      # woman
    assert volunteer_id(conn, "katharina.ortner@example.com") not in listed  # woman
    assert rows[0]["user_id"] == bernhard


def test_unknown_request(conn, model):
    unknown = conn.execute("SELECT coalesce(max(id), 0) + 1 FROM visit_requests").fetchone()[0]
    with pytest.raises(ValueError):
        recommend(conn, model, unknown)


def test_scores_valid_for_all_free_requests(conn, model):
    free = conn.execute(
        "SELECT id, title FROM visit_requests WHERE status = ANY(%s) ORDER BY id",
        (list(FREE_STATUSES),),
    ).fetchall()
    assert free, "no open or rescheduled requests in the seed data"

    for rid, title in free:
        rows = recommend(conn, model, rid)
        scores = [r["score"] for r in rows]
        where = f"request {rid} ({title})"
        assert all(0 <= s <= 1 for s in scores), f"{where}: score outside 0..1: {scores}"
        assert scores == sorted(scores, reverse=True), f"{where}: not sorted: {scores}"
        assert [r["rank"] for r in rows] == list(range(1, len(rows) + 1)), f"{where}: bad ranks"


# --- API (api.py) ---

@pytest.fixture(scope="session")
def api(conn):
    # Depends on conn: a stopped database fails with the same clear message.
    # `with` runs the app's lifespan, which loads the model.
    with TestClient(app) as client:
        yield client


def test_api_kitchen_200(conn, api):
    res = api.get(f"/recommendations/{request_id(conn, 'Clean the kitchen')}")
    assert res.status_code == 200
    body = res.json()
    assert body[0]["volunteer_id"] == volunteer_id(conn, "bernhard.koller@example.com")
    assert [item["rank"] for item in body] == list(range(1, len(body) + 1))
    for item in body:
        assert set(item) == {"rank", "volunteer_id", "full_name", "score", "factors"}
        assert set(item["factors"]) == {"familiarity", "shared_interests",
                                        "fit_for_task", "skill_match"}


def test_api_missing_404(conn, api):
    unknown = conn.execute("SELECT coalesce(max(id), 0) + 1 FROM visit_requests").fetchone()[0]
    res = api.get(f"/recommendations/{unknown}")
    assert res.status_code == 404
    assert "not found" in res.json()["detail"]


def test_api_cancelled_409(conn, api):
    res = api.get(f"/recommendations/{request_id(conn, 'Walk by the Mur')}")
    assert res.status_code == 409
    assert "cancelled" in res.json()["detail"]
