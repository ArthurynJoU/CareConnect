# Backend

Backend language/framework is not decided yet.

| Path | What it is |
|---|---|
| `careconnect_schema.sql` | Database schema (tables) and test data |
| `docker-compose.yml` | Local PostgreSQL database with pgvector |
| `recommender/` | Suggests volunteers for a visit request: see [`recommender/README.md`](recommender/README.md) |

## Database (Docker)

The local database is PostgreSQL 17 with the [pgvector](https://github.com/pgvector/pgvector)
extension (for embeddings), running in Docker. For development only.

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/).

### Start and stop

```
cd backend
docker compose up -d      # start
docker compose down       # stop (data is kept)
```

On the first start Docker creates the database and runs `careconnect_schema.sql`
(tables + test data).

| Setting | Value |
|---|---|
| Host and port | `localhost:5432` |
| Database | `careconnect` |
| User / password | `careconnect` / `careconnect` (local only, never use it on a server) |
| Connection URL | `postgresql://careconnect:careconnect@localhost:5432/careconnect` |
| Container name | `careconnect-db` |

Open a SQL shell in the container:

```
docker exec -it careconnect-db psql -U careconnect -d careconnect
```

### After a schema change

The schema only runs when the database is created for the first time. To apply a new
`careconnect_schema.sql`, recreate the database (**this deletes all local data**):

```
cd backend
docker compose down -v
docker compose up -d
docker compose logs -f db
```

Wait for `PostgreSQL init process complete` and then `ready to accept connections`, then press
Ctrl+C. The embeddings are empty after this: run the recommender's `embed.py` again
(see [`recommender/README.md`](recommender/README.md)).
