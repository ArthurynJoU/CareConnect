declare namespace Cloudflare {
  interface Env {
    /** PostgreSQL connection string, from the git-ignored .env (see .env.example). */
    DATABASE_URL?: string;
    RECOMMENDER_URL?: string;
    /** SMS when a volunteer accepts a visit (lib/pg/sms.ts). */
    SMS_GATEWAY_URL?: string;
    SMS_GATEWAY_USER?: string;
    SMS_GATEWAY_PASSWORD?: string;
    SMS_TO?: string;
  }
}
