/**
 * The moves of a link made by Renju Note v1, which kept the board in the
 * URL's fragment as comma-separated `key:value` fields, e.g.
 * `#g:H8I9J10,c:2`: `g` the game's moves (unseparated), `c` the move shown,
 * `b`/`w` stones put freely, `p`/`l` markers. Only the game's moves are
 * taken; the rest has no counterpart here. Returns null when the fragment is
 * not such a link.
 */
export function legacyLinkMoves(hash: string): string | null {
  const fields = hash.replace(/^#/, "").split(",");
  const game = fields.find((f) => f.startsWith("g:"))?.slice(2) ?? "";
  return /^([a-oA-O][0-9]{1,2})+$/.test(game) ? game : null;
}
