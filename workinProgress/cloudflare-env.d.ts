declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    /** PostgreSQL connection string, from the git-ignored .env (see .env.example). */
    DATABASE_URL?: string;
    RECOMMENDER_URL?: string;
  }
}
