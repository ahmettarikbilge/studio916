declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    TEACHER_EMAIL?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    SESSION_SECRET?: string;
    BUCKET?: R2Bucket;
  }
}
