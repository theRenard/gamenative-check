globalThis.gameCheckPageKey = function gameCheckPageKey(href) {
  const url = new URL(href);
  const appId = url.hostname === "store.steampowered.com" && url.pathname.match(/^\/app\/(\d+)(?:\/|$)/)?.[1];
  if (appId) return `game-check-result:${url.origin}/app/${appId}`;
  return `game-check-result:${url.origin}${url.pathname}${url.search}${url.hash}`;
};

globalThis.gameCheckDismissedKey = function gameCheckDismissedKey(pageKey) {
  return pageKey.replace("game-check-result:", "game-check-dismissed:");
};

globalThis.inspectGamePage = function inspectGamePage(onlyGame = false) {
  const meta = name => document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.content;
  function structuredTitle(node, depth = 0) {
    if (!node || typeof node !== "object" || depth > 8) return "";
    const types = [node["@type"]].flat();
    const schema = onlyGame ? /(?:^|\/)VideoGame$/ : /(?:^|\/)(?:VideoGame|Product|SoftwareApplication)$/;
    if (types.some(type => schema.test(type ?? ""))
        && typeof node.name === "string") return node.name;
    return Object.values(node).map(child => structuredTitle(child, depth + 1)).find(Boolean);
  }
  const names = [];
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try { names.push(structuredTitle(JSON.parse(script.textContent))); } catch {}
  }
  const heading = document.querySelector("main h1, h1")?.textContent?.trim();
  const url = new URL(location.href);
  const ownSteam = url.hostname === "store.steampowered.com" && url.pathname.match(/^\/app\/(\d+)/)?.[1];
  const paths = {
    "www.fanatical.com": /^\/[a-z-]+\/game\/[^/]+/i,
    "www.gog.com": /^\/(?:[a-z-]+\/)?game\/[^/]+/i
  };
  const storeGame = ownSteam || paths[url.hostname]?.test(url.pathname);
  const schemaTitle = names.find(Boolean);
  if (onlyGame && !storeGame && !schemaTitle) return null;
  const title = (storeGame && heading) || schemaTitle || meta("og:title") || heading || document.title;
  return { title: title.replace(/\s*\|\s*Steam PC Game.*$|\s+(?:on Steam|sur Steam|auf Steam|en Steam|su Steam|on GOG\.com)$/i, "").trim().slice(0, 200), steamId: ownSteam || null, href: url.href };
};
