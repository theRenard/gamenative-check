import { getJSON } from "../../extension/core.mjs";

type GogGame = { id: string; title: string };

export function gogUsername(value: string) {
  const name = value.trim();
  const match = name.match(/^https:\/\/(?:www\.)?gog\.com\/u\/([\w.-]+)(?:\/games)?\/?(?:[?#].*)?$/i);
  const username = match?.[1] ?? name;
  return /^[\w.-]+$/.test(username) && username !== "." && username !== ".." ? username : undefined;
}

export async function fetchGogLibrary(username: string): Promise<GogGame[]> {
  const games = new Map<string, GogGame>();
  let total: number | undefined;
  let pages: number | undefined;
  for (let page = 1; page <= 250; page++) {
    const query = new URLSearchParams({ sort: "alphabetically", order: "asc", page: String(page) });
    const data = await getJSON(`https://www.gog.com/u/${encodeURIComponent(username)}/games/stats?${query}`);
    const items = data?._embedded?.items;
    if (data?.page !== page || !Number.isSafeInteger(data.total) || data.total < 0 ||
        !Number.isSafeInteger(data.pages) || data.pages < 0 || data.pages > 250 ||
        !Array.isArray(items)) {
      throw new Error("GOG returned an invalid page. Check that the profile games are public.");
    }
    total ??= data.total;
    pages ??= data.pages;
    if (total !== data.total || pages !== data.pages || (!items.length && data.total > 0)) {
      throw new Error("The GOG list changed during sync. Try again.");
    }
    for (const { game } of items) {
      if (!game || !["string", "number"].includes(typeof game.id) || !String(game.id) ||
          typeof game.title !== "string" || !game.title.trim()) {
        throw new Error("GOG returned an incomplete game entry.");
      }
      games.set(String(game.id), { id: String(game.id), title: game.title.trim() });
    }
    if (page >= data.pages) {
      if (games.size !== total) throw new Error("GOG returned an incomplete library. Try again.");
      return [...games.values()];
    }
  }
  throw new Error("Could not finish paging through the GOG library.");
}
