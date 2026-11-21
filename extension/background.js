import "./detect.js";
import { stores, normalize, owns, getGameNative, socProfile, summarizeFps, freshPageReports } from "./core.mjs";

const cache = new Map();

async function compatibility(title, profile) {
  const key = `${profile.id}:${normalize(title)}`;
  const previous = cache.get(key);
  if (previous?.expires > Date.now()) return previous.result;

  const result = getGameNative(title, profile).then(value => {
    if (!value.game) return { state: "unknown" };
    return {
      state: "ok",
      hasReports: value.runs.length > 0,
      summary: summarizeFps(value.runs)
    };
  }).catch(() => {
    if (cache.get(key)?.result === result) cache.delete(key);
    return { state: "error" };
  });
  if (cache.size >= 100) cache.delete(cache.keys().next().value);
  cache.set(key, { result, expires: Date.now() + 10 * 60 * 1000 });
  return result;
}

browser.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== "game-check-banner" || sender.frameId !== 0 ||
      typeof message.title !== "string" || message.title.length > 200 || !normalize(message.title)) return;
  const { title } = message;
  const steamId = /^\d+$/.test(message.steamId ?? "") ? message.steamId : null;
  const pageKey = sender.url ? globalThis.gameCheckPageKey(sender.url) : null;
  browser.storage.local.get([...Object.keys(stores), "soc", ...(pageKey ? [pageKey] : [])]).then(async settings => {
    const profile = socProfile(settings.soc);
    const libraries = Object.entries(stores).map(([id, label]) => {
      const library = settings[id];
      return {
        label,
        owned: library ? owns(library.games, title, id === "steam" ? steamId : null) : null
      };
    });
    const reports = freshPageReports(message.resolved, profile, title) ??
      freshPageReports(settings[pageKey], profile, title) ??
      await compatibility(title, profile);
    return { libraries, reports, profile };
  }).then(respond, () => respond({ error: true }));
  return true;
});
