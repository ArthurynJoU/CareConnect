# Backend

Backend language/framework is not decided yet.

The current database schema is tracked in `careconnect_schema.sql` in this folder.

## Recommender

`recommender/embed.py` turns profile texts into vectors (embeddings) and saves them in the database,
so volunteers and care recipients can be matched by similarity.

| Column | Built from |
|---|---|
| `volunteers.interests_embedding` | `interests` |
| `volunteers.help_embedding` | skill names (`volunteer_skills` + `skills`) and `motivation` |
| `care_recipients.interests_embedding` | `topics_enjoyed` (never `triggers`) |

The model is [`jinaai/jina-embeddings-v2-base-de`](https://huggingface.co/jinaai/jina-embeddings-v2-base-de)
(German and English, 768 dimensions). It runs locally on your computer, no API key needed.

### Setup (once)

You need:

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for the database)
- Python 3.12 (tested; 3.10 or newer should work)

1. Start the database. On the first start Docker creates it and runs `careconnect_schema.sql`
   (tables + test data):

   ```
   cd backend
   docker compose up -d
   ```

2. Create a virtual environment and install the packages:

   Windows (PowerShell):
   ```
   cd backend\recommender
   python -m venv .venv
   .venv\Scripts\python -m pip install -r requirements.txt
   ```

   macOS / Linux:
   ```
   cd backend/recommender
   python3 -m venv .venv
   .venv/bin/python -m pip install -r requirements.txt
   ```

   This downloads PyTorch, so it can take a few minutes. `.venv/` is in `.gitignore`: do not commit it.

### Run

With the database running (`docker compose up -d` in `backend/`):

Windows:
```
cd backend\recommender
.venv\Scripts\python embed.py
```

macOS / Linux:
```
cd backend/recommender
.venv/bin/python embed.py
```

The first run downloads the model (about 0.6 GB) into the Hugging Face cache; later runs use the copy.
Expected output with the test data:

```
volunteers.interests_embedding: 9 updated, 0 skipped (no text)
volunteers.help_embedding: 8 updated, 1 skipped (no text)
care_recipients.interests_embedding: 10 updated, 0 skipped (no text)
```

- Only rows where the column is empty (`NULL`) are filled, so running it again is safe
  (`0 updated`). "Skipped" rows have no text to embed and stay empty (in the test data:
  David Horvath has no skills and no motivation).
- Everything is written in one transaction: if the script fails, nothing is saved.
- To use another database, set `DATABASE_URL`, for example
  `postgresql://user:password@host:5432/dbname`. Default: the local Docker database.
- If a profile text changes, set its embedding column back to `NULL` and run the script again;
  it does not update vectors that already exist.

### After a schema change

The schema only runs when the database is created for the first time. To apply a new
`careconnect_schema.sql`, recreate the database (**this deletes all local data**) and fill the
embeddings again:

```
cd backend
docker compose down -v
docker compose up -d
docker compose logs -f db
```

Wait for `PostgreSQL init process complete` and then `ready to accept connections`, press Ctrl+C,
then run `embed.py` as above.

`recommender/try_model.py` is a small demo that prints how similar a few example texts are;
it does not use the database.
