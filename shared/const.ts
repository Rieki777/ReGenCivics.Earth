export const COOKIE_NAME = "app_session_id";
export const ONE_YEAR_MS = 1000 * 60 * 60 * 24 * 365;
export const AXIOS_TIMEOUT_MS = 30_000;
export const UNAUTHED_ERR_MSG = 'Please login (10001)';
export const NOT_ADMIN_ERR_MSG = 'You do not have required permission (10002)';
/** What a rate limiter answers when a route has no words of its own. Pages say it their own way. */
export const TOO_MANY_REQUESTS = "Too many requests, please try again later";
/** What a banned member reads wherever they write or react (server/lib/mayWrite.ts). */
export const CANT_WRITE_MSG = "Your account can't write to other members right now. If you think that's a mistake, please tell us on the Connect page.";
