/**
 * The hub's pages that fill the screen themselves: no site header, footer or
 * bottom bar. The app leaves them out (App.tsx), and the server puts its
 * waiting screen where theirs will stand (server/_core/first-sign.tsx).
 */
export function isAdminRoute(path: string): boolean {
  return path === "/admin" || path.startsWith("/admin/") || path === "/admin-create";
}

/** A live session board (ADR-68). */
export function isSessionBoardRoute(path: string): boolean {
  return path.startsWith("/season2/week/");
}

export const isBareRoute = (path: string): boolean => isAdminRoute(path) || isSessionBoardRoute(path);
