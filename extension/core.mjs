export const stores = { steam: "Steam", gog: "GOG" };
export const socProfiles = [
  { id: "8-elite", name: "Snapdragon 8 Elite", gpu: "Adreno 830" },
  { id: "8-elite-gen-5", name: "Snapdragon 8 Elite Gen 5", gpu: "Adreno 840" },
  { id: "8-gen-3", name: "Snapdragon 8 Gen 3", gpu: "Adreno 750" },
  { id: "8-gen-2", name: "Snapdragon 8 Gen 2", gpu: "Adreno 740" }
];

export function socProfile(id) {
  return socProfiles.find(profile => profile.id === id) ?? socProfiles[0];
}

export function normalize(title) {
  return String(title ?? "").replace(/[™®©]/g, "").normalize("NFKD").replace(/\p{M}/gu, "")
   .toLowerCase().replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function owns(entries, title, id) {
  const name = normalize(title);
  return entries?.some(entry => id && entry.id ? String(entry.id) === String(id)
    : normalize(entry.title) === name);
}

function message(key, fallback, substitution) {
  return globalThis.browser?.i18n?.getMessage(key, substitution) || fallback;
}

export async function getJSON(url, options = {}) {
  const res = await fetch(url, { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(15000), ...options });
  if (!res.ok) throw new Error(message("httpError", `HTTP ${res.status}`, String(res.status)));
  return res.json();
}

const base = "https://api.gamenative.app/api/";

export async function getGameNative(title, profile = socProfile()) {
  const search = await getJSON(base + "games/search?" + new URLSearchParams({ q: title }));
  if (!Array.isArray(search.games)) throw new Error(message("invalidSearch", "Invalid GameNative search response."));
  const matches = search.games.filter(game => normalize(game.name) === normalize(title));
  if (matches.length !== 1) return { matches, suggestions: search.games.slice(0, 5) };
  return getGameNativeReports(matches[0], profile);
}

export async function getGameNativeReports(game, profile = socProfile()) {
  const gpu = profile.gpu.replace("Adreno ", "Adreno (TM) ");
  const query = new URLSearchParams({ gameId: game.id, gpu, sort: "rating", dir: "desc", page: 0, limit: 200 });
  const result = await getJSON(base + "compatibility?" + query);
  if (!Array.isArray(result.runs)) throw new Error(message("invalidReports", "Invalid GameNative reports response."));
  return { game, total: result.total, runs: result.runs.filter(run => normalize(run.device?.gpu) === normalize(gpu)) };
}

export function summarizeFps(runs) {
  const values = runs.map(run => Number(run.avgFps))
    .filter(fps => Number.isFinite(fps) && fps > 0)
    .sort((a, b) => a - b);
  if (!values.length) return null;

  // Prefer the lowest band when equally many reports fit in multiple bands.
  let start = 0;
  let bestStart = 0;
  let bestCount = 1;
  for (let end = 0; end < values.length; end++) {
    while (values[end] - values[start] > 10) start++;
    const count = end - start + 1;
    if (count > bestCount) {
      bestStart = start;
      bestCount = count;
    }
  }

  const recurring = bestCount > 1;
  const sample = recurring ? values.slice(bestStart, bestStart + bestCount) : values;
  return {
    fps: Math.round(sample.reduce((sum, fps) => sum + fps, 0) / sample.length),
    count: sample.length,
    measured: values.length,
    recurring
  };
}

export async function importGog() {
  const games = [];
  try {
    let lastPage;
    for (let page = 1; page <= 250; page++) {
      const response = await fetch(`/account/getFilteredProducts?mediaType=1&sortBy=title&page=${page}`, {
        credentials: "same-origin", signal: AbortSignal.timeout(10000)
      });
      if (!response.ok || response.redirected) throw new Error("gogLogin");
      const result = await response.json();
      if (!Array.isArray(result.products) || !Number.isInteger(result.totalPages)) throw new Error("gogFormat");
      lastPage ??= result.totalPages;
      if (lastPage !== result.totalPages) throw new Error("gogChanged");
      for (const product of result.products) {
        if (typeof product.title === "string") games.push({ id: product.id, title: product.title });
      }
      if (page >= lastPage) {
        if (Number.isInteger(result.totalProducts) && games.length !== result.totalProducts) {
          throw new Error("gogIncomplete");
        }
        return { games };
      }
    }
    throw new Error("gogLimit");
  } catch (error) {
    return { error: error instanceof SyntaxError ? "gogLogin"
      : /^gog[A-Z]/.test(error.message) ? error.message : "gogError" };
  }
}


export function freshPageReports(saved, profile, title) {
  return saved?.profileId === profile.id && saved.title === title &&
    saved.savedAt > Date.now() - 10 * 60 * 1000 ? saved.reports : null;
}
