const TRAILING_SLASH = /\/+$/u;
const JOIN_PATTERN = /^\/join\/(?<roomCode>[A-Za-z0-9_-]+)$/u;

export type Route =
  | { readonly name: "home" }
  | { readonly name: "join"; readonly roomCode: string }
  | { readonly name: "admin" }
  | { readonly name: "notFound" };

/** 依存を足さない最小ルータ。 */
export function parseRoute(pathname: string): Route {
  const normalized = pathname.replace(TRAILING_SLASH, "") || "/";
  if (normalized === "/") {
    return { name: "home" };
  }
  if (normalized === "/admin") {
    return { name: "admin" };
  }
  const join = JOIN_PATTERN.exec(normalized);
  if (join?.groups?.roomCode) {
    return { name: "join", roomCode: join.groups.roomCode.toUpperCase() };
  }
  return { name: "notFound" };
}
