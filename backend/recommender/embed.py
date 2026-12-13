"""Fill the empty embedding columns in the CareConnect database.

Run (with the Docker database started, see backend/docker-compose.yml):
    python embed.py

Columns filled:
    volunteers.interests_embedding       <- interests
    volunteers.help_embedding            <- skill names + motivation
    care_recipients.interests_embedding  <- topics_enjoyed

Only rows where the column IS NULL are updated, so it is safe to run again.
"""

import os

import psycopg
from pgvector.psycopg import register_vector
from sentence_transformers import SentenceTransformer

# Local development database from docker-compose.yml; override with DATABASE_URL
DATABASE_URL = os.environ.get(
    "DATABASE_URL",
    "postgresql://careconnect:careconnect@localhost:5432/careconnect",
)

MODEL_NAME = "jinaai/jina-embeddings-v2-base-de"

# (table, key column, target column, SELECT returning key + text fields)
# triggers ("Please avoid") is never selected, so it cannot go into any text.
JOBS = [
    (
        "volunteers", "user_id", "interests_embedding",
        "SELECT user_id, interests FROM volunteers WHERE interests_embedding IS NULL",
    ),
    (
        "volunteers", "user_id", "help_embedding",
        # LEFT JOIN: a volunteer without skills still gets a vector from motivation
        "SELECT v.user_id, string_agg(s.name, ', ' ORDER BY s.name), v.motivation "
        "FROM volunteers v "
        "LEFT JOIN volunteer_skills vs ON vs.volunteer_id = v.user_id "
        "LEFT JOIN skills s ON s.id = vs.skill_id "
        "WHERE v.help_embedding IS NULL "
        "GROUP BY v.user_id, v.motivation",
    ),
    (
        "care_recipients", "id", "interests_embedding",
        "SELECT id, topics_enjoyed FROM care_recipients WHERE interests_embedding IS NULL",
    ),
]


def build_text(*fields):
    """Join the non-empty fields into one plain text (no labels)."""
    parts = [f.strip() for f in fields if f and f.strip()]
    return ". ".join(parts)


def fill_column(conn, model, table, key, column, select_sql):
    """Embed every row returned by select_sql into column. Returns (updated, skipped)."""
    rows = conn.execute(select_sql).fetchall()

    ids, texts = [], []
    skipped = 0
    for row_id, *fields in rows:
        text = build_text(*fields)
        if text:
            ids.append(row_id)
            texts.append(text)
        else:
            skipped += 1  # no text at all: leave the column empty

    updated = 0
    if texts:
        vectors = model.encode(texts, normalize_embeddings=True)
        for row_id, vector in zip(ids, vectors):
            cur = conn.execute(
                f"UPDATE {table} SET {column} = %s WHERE {key} = %s AND {column} IS NULL",
                (vector, row_id),
            )
            updated += cur.rowcount

    return updated, skipped


def connect(**kwargs):
    """Open a connection to DATABASE_URL with pgvector types registered."""
    conn = psycopg.connect(DATABASE_URL, **kwargs)
    register_vector(conn)
    return conn


def load_model():
    """Load the embedding model (downloaded on the first run)."""
    return SentenceTransformer(MODEL_NAME, trust_remote_code=True)


def fill_missing(conn, model):
    """Fill every empty embedding column. Returns {"table.column": (updated, skipped)}.

    Does not commit: the caller's transaction decides (psycopg's `with connect()` commits on exit).
    """
    return {
        f"{table}.{column}": fill_column(conn, model, table, key, column, sql)
        for table, key, column, sql in JOBS
    }


def main():
    model = load_model()

    # One transaction: if anything fails, nothing is written
    with connect() as conn:
        results = fill_missing(conn, model)

    for name, (updated, skipped) in results.items():
        print(f"{name}: {updated} updated, {skipped} skipped (no text)")


if __name__ == "__main__":
    main()
