import { parse, type DefaultTreeAdapterTypes as Tree } from "parse5";
import { normalize } from "./core.mjs";

export function storefrontProduct(url: string) {
  return /^https:\/\/(?:store\.steampowered\.com\/app\/\d+(?:[/?#]|$)|(?:www\.)?fanatical\.com\/(?:[\w-]+\/)?game\/[^/?#]+|(?:www\.)?gog\.com\/(?:[\w-]+\/)?game\/[^/?#]+)/i.test(url);
}

export function pageContext(html: string, tabUrl?: string, tabTitle = "") {
  const games: string[] = [];
  const headings: string[] = [];
  let title = "";
  let ogTitle = "";
  let twitterTitle = "";
  let canonical = "";
  let ogUrl = "";
  let steamTitle = "";

  function schema(value: unknown, depth = 0) {
    if (!value || typeof value !== "object" || depth > 12) return;
    const node = value as Record<string, unknown>;
    if ([node["@type"]].flat().some((type) => typeof type === "string" && /(?:^|\/)VideoGame$/.test(type))) {
      if (typeof node.name === "string") games.push(node.name);
    }
    for (const child of Object.values(node)) schema(child, depth + 1);
  }

  function content(node: Tree.Node): string {
    if ("value" in node) return node.value;
    return "childNodes" in node ? node.childNodes.map(content).join("") : "";
  }

  function visit(node: Tree.Node) {
    if ("tagName" in node) {
      const attr = (name: string) => node.attrs.find((attribute) => attribute.name === name)?.value ?? "";
      const property = attr("property") || attr("name");
      if (attr("id") === "appHubAppName") steamTitle ||= content(node);
      if (node.tagName === "title") title ||= content(node);
      if (node.tagName === "h1") headings.push(content(node));
      if (node.tagName === "meta" && property === "og:title") ogTitle ||= attr("content");
      if (node.tagName === "meta" && property === "twitter:title") twitterTitle ||= attr("content");
      if (node.tagName === "meta" && property === "og:url") ogUrl ||= attr("content");
      if (node.tagName === "link" && attr("rel") === "canonical") canonical ||= attr("href");
      if (node.tagName === "script" && attr("type") === "application/ld+json") {
        try {
          schema(JSON.parse(content(node)));
        } catch {
          // Other page signals remain available when structured data is malformed.
        }
      }
    }
    if ("childNodes" in node) node.childNodes.forEach(visit);
  }

  visit(parse(html));
  let key = "";
  let steamId: string | undefined;
  try {
    const url = new URL(tabUrl || canonical || ogUrl);
    if (url.protocol === "https:" || url.protocol === "http:") {
      if (/(^|\.)gog\.com$/.test(url.hostname) && /^\/u(?:\/|$)/i.test(url.pathname)) {
        return { key: "", steamId: undefined, candidates: [], multipleGames: false };
      }
      steamId = url.hostname === "store.steampowered.com" ? url.pathname.match(/^\/app\/(\d+)(?:\/|$)/)?.[1] : undefined;
      key = steamId ? `steam:${steamId}` : `${url.origin}${url.pathname}${url.search}${url.hash}`;
    }
  } catch {
    // A canonical URL is optional.
  }

  if (/['’]s games on GOG\.com$/i.test(title.trim())) {
    return { key: "", steamId: undefined, candidates: [], multipleGames: false };
  }

  const product = storefrontProduct(tabUrl || canonical || ogUrl);
  const candidates = new Map<string, string>();
  function cleanMetadataTitle(value: string) {
    if (!steamId) return value;
    return value.replace(/^(?:save\s+\d+%\s+on|\d+%\s+di\s+sconto\s+su|risparmia\s+(?:il\s+)?\d+%\s+su)\s+(.+?)\s+(?:on|su) Steam$/i, "$1");
  }

  for (const rawTitle of [...(steamId ? [steamTitle] : []), ...games, ...(product ? [cleanMetadataTitle(ogTitle), cleanMetadataTitle(twitterTitle), ...headings.slice(0, 1)] : [...headings, ogTitle, twitterTitle]), cleanMetadataTitle(title), ...(product ? [cleanMetadataTitle(tabTitle)] : [])]) {
    const name = rawTitle.replace(/\s*\|\s*(?:PC Steam Game|Steam PC Game).*$|\s+(?:on Steam|sur Steam|auf Steam|en Steam|su Steam|on GOG\.com)$/i, "")
      .replace(/\s+/g, " ").trim().slice(0, 200);
    const normalized = normalize(name);
    if (normalized && !candidates.has(normalized)) candidates.set(normalized, name);
  }
  const multipleGames = !product && (new Set(games.map(normalize).filter(Boolean)).size > 1 || (!games.length && new Set(headings.map(normalize).filter(Boolean)).size > 1));
  const names = [...candidates.values()].slice(0, 8);
  const fingerprint = names.length ? JSON.stringify([title, ogTitle, names]) : "";
  return { key: key || fingerprint, steamId, candidates: names, multipleGames };
}
