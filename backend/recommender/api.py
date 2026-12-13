"""HTTP API for the recommender.

Start (from backend/recommender):
    python -m uvicorn api:app
Docs: http://127.0.0.1:8000/docs

No login yet: keep it on 127.0.0.1 (uvicorn's default) or behind the web app server (web/).
"""

import threading
from contextlib import asynccontextmanager

import psycopg
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

from embed import connect, fill_missing, load_model
from recommend import RequestNotFreeError, recommend

READ_ONLY = "-c default_transaction_read_only=on"
CONNECT_TIMEOUT = 3  # seconds; a stopped database gives 503 quickly


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.model = load_model()  # once, when the app starts
    yield


app = FastAPI(title="CareConnect recommender", lifespan=lifespan)
_embed_lock = threading.Lock()  # one POST /embed at a time


# --- Response shapes (also shown in /docs) ---

class Factors(BaseModel):
    familiarity: float
    shared_interests: float
    fit_for_task: float
    skill_match: float


class Recommendation(BaseModel):
    rank: int
    volunteer_id: int
    full_name: str
    score: float
    factors: Factors


class ColumnResult(BaseModel):
    updated: int
    skipped: int


def db_unavailable():
    # Never pass the psycopg error on: it can contain connection details.
    return HTTPException(status_code=503, detail="Database not reachable")


# --- Endpoints ---
# Plain `def`: FastAPI runs them in a thread pool, so model.encode does not block the server.

@app.get("/recommendations/{visit_request_id}", response_model=list[Recommendation],
         responses={404: {"description": "Request does not exist"},
                    409: {"description": "Request is not open or rescheduled"},
                    503: {"description": "Database not reachable"}})
def get_recommendations(visit_request_id: int):
    try:
        with connect(autocommit=True, options=READ_ONLY, connect_timeout=CONNECT_TIMEOUT) as conn:
            rows = recommend(conn, app.state.model, visit_request_id)
    except RequestNotFreeError as err:
        raise HTTPException(status_code=409, detail=str(err))
    except ValueError as err:
        raise HTTPException(status_code=404, detail=str(err))
    except psycopg.OperationalError:
        raise db_unavailable()

    return [
        Recommendation(
            rank=r["rank"],
            volunteer_id=r["user_id"],
            full_name=r["full_name"],
            score=r["score"],
            factors=Factors(
                familiarity=r["familiarity"],
                shared_interests=r["shared_interests"],
                fit_for_task=r["fit_for_task"],
                skill_match=r["skill_match"],
            ),
        )
        for r in rows
    ]


@app.post("/embed", response_model=dict[str, ColumnResult],
          responses={503: {"description": "Database not reachable"}})
def post_embed():
    with _embed_lock:
        try:
            # One transaction: committed when the block ends, rolled back on error
            with connect(connect_timeout=CONNECT_TIMEOUT) as conn:
                results = fill_missing(conn, app.state.model)
        except psycopg.OperationalError:
            raise db_unavailable()

    return {name: ColumnResult(updated=u, skipped=s) for name, (u, s) in results.items()}
