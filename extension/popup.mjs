import "./detect.js";
import { stores, normalize, owns, getJSON, getGameNative, importGog, socProfile, socProfiles, summarizeFps, freshPageReports } from "./core.mjs";

const api = browser;
const t = (key, ...args) => api.i18n.getMessage(key, args.map(String));
document.documentElement.lang = api.i18n.getUILanguage();
for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
for (const node of document.querySelectorAll("[data-i18n-placeholder]")) node.placeholder = t(node.dataset.i18nPlaceholder);
const get = id => document.getElementById(id);
const titleInput = get("title");
const socSelect = get("soc");
for (const profile of socProfiles) {
  socSelect.add(new Option(`${profile.name} · ${profile.gpu}`, profile.id));
}
const status = get("status");
const reports = get("reports");
let pageGame;
let pageKey;
let pageTabId;
let currentSearch = 0;

function element(tag, label) {
  const node = document.createElement(tag);
  node.textContent = label;
  return node;
}

const libraryRows = new Map(Object.entries(stores).map(([key, name]) => {
  const row = element("div", "");
  get("imported-libraries").append(row);
  return [key, { row, name }];
}));

function renderImportedLibrary(key, snapshot) {
  const { row, name } = libraryRows.get(key);
  if (!snapshot) {
    row.replaceChildren(element("p", t("libraryCount", name, t("unconfigured"))));
    return;
  }
  const games = snapshot.games;
  const count = t(games.length === 1 ? "oneImportedTitle" : "importedTitleCount", games.length);
  const details = element("details", "");
  details.open = row.firstElementChild?.open ?? false;
  details.append(element("summary", t("libraryCount", name, count)));
  const updatedAt = new Date(snapshot.updatedAt);
  if (Number.isFinite(updatedAt.getTime())) {
    const date = element("p", t("updated", updatedAt.toLocaleString(api.i18n.getUILanguage())));
    date.className = "muted";
    details.append(date);
  }
  if (games.length) {
    const search = element("input", "");
    search.type = "search";
    search.placeholder = t("searchImportedTitles");
    search.setAttribute("aria-label", t("searchStoreTitles", name));
    const list = element("ul", "");
    const empty = element("p", t("noImportedMatches"));
    const titles = games.map(game => game.title || t("untitledGame"))
      .sort((a, b) => a.localeCompare(b, api.i18n.getUILanguage()))
      .map(title => ({ title, normalized: normalize(title) }));
    function renderTitles() {
      if (!details.open) return;
      const query = normalize(search.value);
      const matches = titles.filter(game => game.normalized.includes(query));
      list.replaceChildren(...matches.map(game => element("li", game.title)));
      empty.hidden = matches.length > 0;
    }
    search.addEventListener("input", renderTitles);
    details.addEventListener("toggle", renderTitles);
    details.append(search, list, empty);
    renderTitles();
  }
  row.replaceChildren(details);
}

let gogTitlesForRaycast;
function updateGogTransfer(snapshot) {
  gogTitlesForRaycast = Array.isArray(snapshot?.games)
    ? snapshot.games.map(game => game.title).filter(title => typeof title === "string" && normalize(title))
    : undefined;
  get("copy-gog").disabled = !gogTitlesForRaycast;
}

get("copy-gog").addEventListener("click", async () => {
  if (!gogTitlesForRaycast) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify({ format: "game-check:gog:1", titles: gogTitlesForRaycast }));
    get("sync").textContent = t("gogCopiedRaycast");
  } catch {
    get("sync").textContent = t("gogCopyFailed");
  }
});

try {
  const snapshots = await api.storage.local.get(Object.keys(stores));
  updateGogTransfer(snapshots.gog);
  for (const key of libraryRows.keys()) renderImportedLibrary(key, snapshots[key]);
} catch {
  for (const { row, name } of libraryRows.values()) {
    row.replaceChildren(element("p", t("libraryCount", name, t("librariesUnavailable"))));
  }
}

async function check({ refresh = false } = {}) {
  const title = titleInput.value.trim();
  if (!normalize(title)) return;
  const searchId = ++currentSearch;
  const profile = socProfile(socSelect.value);
  status.textContent = t("searching");
  reports.replaceChildren();
  const steamId = normalize(pageGame?.title) === normalize(title) ? pageGame.steamId : null;
  try {
    const snapshots = await api.storage.local.get([...Object.keys(stores), ...(pageKey ? [pageKey] : [])]);
    if (searchId !== currentSearch) return;
    get("ownership").replaceChildren(...Object.entries(stores).map(([key, name]) => {
      const row = element("li", "");
      const snapshot = snapshots[key];
      const result = snapshot ? owns(snapshot.games, title, key === "steam" ? steamId : null)
        ? t("owned") : t("absent") : t("unconfigured");
      const badge = element("strong", result);
      if (snapshot) badge.title = t("updated", new Date(snapshot.updatedAt).toLocaleString(api.i18n.getUILanguage()));
      row.append(element("span", name), badge);
      return row;
    }));
    let result;
    let summary;
    let hasReports;
    const cached = !refresh && freshPageReports(snapshots[pageKey], profile, title);
    if (cached) ({ summary, hasReports } = cached);
    else {
      result = await getGameNative(title, profile);
      hasReports = result.runs?.length > 0;
      summary = summarizeFps(result.runs ?? []);
    }
    if (searchId !== currentSearch) return;
    if (result && !result.game) {
      status.textContent = result.matches.length ? t("multipleGames")
        : t("noGame");
      if (!result.matches.length) {
        for (const guess of result.suggestions) {
          const button = element("button", guess.name);
          button.addEventListener("click", () => { titleInput.value = guess.name; check({ refresh: true }); });
          reports.append(button);
        }
      }
      return;
    }
    if (!cached && pageKey) {
      const saved = { title, steamId, profileId: profile.id, savedAt: Date.now(),
        reports: { state: "ok", hasReports, summary } };
      await api.storage.local.set({ [pageKey]: saved }).catch(() => {});
      if (searchId === currentSearch && pageTabId != null) {
        api.tabs.sendMessage(pageTabId, { type: "game-check-resolved", pageKey, saved })
          .catch(() => {});
      }
      if (searchId !== currentSearch) return;
    }
    if (!hasReports) { status.textContent = t("noReports", profile.gpu); return; }
    if (!summary) status.textContent = t("missingFps");
    else if (summary.measured === 1) status.textContent = t("fpsSingle", summary.fps);
    else if (summary.recurring) status.textContent = t("fpsTypical", summary.fps, summary.count, summary.measured);
    else status.textContent = t("fpsScattered", summary.fps, summary.measured);
  } catch (error) {
    if (searchId === currentSearch) status.textContent = t("checkError", error.message);
  }
}

async function activeTab() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function save(key, games) {
  const snapshot = { games, updatedAt: Date.now() };
  await api.storage.local.set({ [key]: snapshot });
  renderImportedLibrary(key, snapshot);
  if (key === "gog") updateGogTransfer(snapshot);
  get("sync").textContent = t("saved", stores[key], games.length);
  if (titleInput.value) check();
}

async function sync(button, action) {
  button.disabled = true;
  get("sync").textContent = t("importing");
  try { await action(); } catch (error) { get("sync").textContent = error.message; }
  finally { button.disabled = false; }
}

get("search").addEventListener("submit", event => { event.preventDefault(); check({ refresh: true }); });
get("steam").addEventListener("submit", event => {
  event.preventDefault();
  sync(event.submitter, async () => {
    const parameters = { steamid: get("steam-id").value, include_appinfo: true };
    const query = new URLSearchParams({ key: get("steam-key").value.trim(), input_json: JSON.stringify(parameters) });
    let data;
    try {
      data = await getJSON("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?" + query, { credentials: "omit" });
    } catch { throw new Error(t("steamNetwork")); }
    const library = data.response;
    if (!library || !Number.isInteger(library.game_count) || (library.games?.length ?? 0) !== library.game_count) {
      throw new Error(t("steamLibrary"));
    }
    await save("steam", (library.games ?? []).map(game => ({ id: game.appid, title: game.name })));
  });
});
get("gog").addEventListener("click", event => sync(event.currentTarget, async () => {
  const tab = await activeTab();
  if (!tab?.url?.startsWith("https://www.gog.com/account")) throw new Error(t("gogTab"));
  const [{ result }] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: importGog });
  if (result.error) throw new Error(t(result.error));
  await save("gog", result.games);
}));
get("manual").addEventListener("submit", event => {
  event.preventDefault();
  sync(event.submitter, async () => {
    const titles = [...new Set(get("titles").value.split(/\r?\n/).map(line => line.trim()).filter(normalize))];
    if (!titles.length) throw new Error(t("needTitle"));
    await save(get("store").value, titles.map(title => ({ title })));
    get("titles").value = "";
  });
});

try {
  const { soc } = await api.storage.local.get("soc");
  socSelect.value = socProfile(soc).id;
  socSelect.disabled = false;
  socSelect.addEventListener("change", async () => {
    const selected = socSelect.value;
    socSelect.disabled = true;
    try {
      await api.storage.local.set({ soc: selected });
      if (titleInput.value) check();
    } catch {
      const { soc } = await api.storage.local.get("soc").catch(() => ({}));
      socSelect.value = socProfile(soc).id;
      status.textContent = t("socSaveError");
    } finally {
      socSelect.disabled = false;
    }
  });
} catch {
  status.textContent = t("socSaveError");
}

try {
  const tab = await activeTab();
  pageTabId = tab.id;
  const [{ result } = {}] = await api.scripting
    .executeScript({ target: { tabId: tab.id }, func: globalThis.inspectGamePage })
    .catch(() => []);
  pageGame = result;
  const href = result?.href || tab.url;
  if (href && /^https?:/.test(href)) pageKey = globalThis.gameCheckPageKey(href);
  const dismissedKey = pageKey && globalThis.gameCheckDismissedKey(pageKey);
  const pageSettings = pageKey ? await api.storage.local.get([pageKey, dismissedKey]).catch(() => ({})) : {};
  const saved = pageSettings[pageKey];
  const showBanner = get("show-banner");
  showBanner.hidden = !pageSettings[dismissedKey];
  showBanner.addEventListener("click", async () => {
    try {
      await api.storage.local.remove(dismissedKey);
      showBanner.hidden = true;
    } catch {
      get("source").textContent = t("showBannerError");
    }
  });
  if (!titleInput.value) titleInput.value = saved?.title ?? result?.title ?? "";
  get("source").textContent = result?.title ? t("detected") : t("unreadableTab");
  if (href?.startsWith("https://www.gog.com/account")) {
    titleInput.value = "";
    get("settings").open = true;
  } else if (titleInput.value) {
    check();
  }
} catch {
  get("source").textContent = t("unreadableTab");
}
if (!currentSearch) status.textContent = t("enterTitle");
