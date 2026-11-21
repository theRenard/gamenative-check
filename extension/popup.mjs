import "./detect.js";
import { stores, normalize, owns, getJSON, getGameNative, importGog, socProfile, socProfiles } from "./core.mjs";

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
let currentSearch = 0;

function element(tag, label) {
  const node = document.createElement(tag);
  node.textContent = label;
  return node;
}

async function check() {
  const title = titleInput.value.trim();
  if (!normalize(title)) return;
  const searchId = ++currentSearch;
  const profile = socProfile(socSelect.value);
  status.textContent = t("searching");
  reports.replaceChildren();
  const steamId = normalize(pageGame?.title) === normalize(title) ? pageGame.steamId : null;
  try {
    const snapshots = await api.storage.local.get(Object.keys(stores));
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
    const result = await getGameNative(title, profile);
    if (searchId !== currentSearch) return;
    if (!result.game) {
      status.textContent = result.matches.length ? t("multipleGames")
        : t("noGame");
      if (!result.matches.length) {
        for (const guess of result.suggestions) {
          const button = element("button", guess.name);
          button.addEventListener("click", () => { titleInput.value = guess.name; check(); });
          reports.append(button);
        }
      }
      return;
    }
    const { runs, total } = result;
    if (!runs.length) { status.textContent = t("noReports", profile.gpu); return; }
    const fps = runs.map(run => Number(run.avgFps)).filter(value => Number.isFinite(value) && value > 0);
    const range = fps.length
      ? t("fpsSamples", Math.round(Math.min(...fps)), Math.round(Math.max(...fps)), fps.length)
      : t("missingFps");
    const count = total > runs.length ? t("countOf", runs.length, total) : runs.length;
    const label = count === 1 ? t("reportOne") : t("reportCount", count);
    status.textContent = `${label} · ${range}`;
    const list = element("details", "");
    list.append(element("summary", t("devices")));
    for (const run of [...runs].sort((a, b) => Number(/odin\s*3/i.test(b.device.model)) - Number(/odin\s*3/i.test(a.device.model)) || (b.avgFps > 0) - (a.avgFps > 0))) {
      const item = element("article", "");
      const top = element("div", "");
      top.append(element("strong", run.device.model || t("unknownDevice")), element("span", run.avgFps > 0 ? `${Math.round(run.avgFps)} FPS` : t("missingFps")));
      const details = [stores[run.store] ?? run.store, run.appVersion && `App ${run.appVersion}`, run.rating != null && `${run.rating}/5`, run.configs?.screenSize].filter(Boolean);
      item.append(top, element("small", details.join(" · ")));
      if (run.notes) item.append(element("p", run.notes));
      list.append(item);
    }
    list.open = true;
    reports.append(list);
  } catch (error) {
    if (searchId === currentSearch) status.textContent = t("checkError", error.message);
  }
}

async function activeTab() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function save(key, games) {
  await api.storage.local.set({ [key]: { games, updatedAt: Date.now() } });
  get("sync").textContent = t("saved", stores[key], games.length);
  if (titleInput.value) check();
}

async function sync(button, action) {
  button.disabled = true;
  get("sync").textContent = t("importing");
  try { await action(); } catch (error) { get("sync").textContent = error.message; }
  finally { button.disabled = false; }
}

get("search").addEventListener("submit", event => { event.preventDefault(); check(); });
get("steam").addEventListener("submit", event => {
  event.preventDefault();
  sync(event.submitter, async () => {
    const parameters = { steamid: get("steam-id").value, include_appinfo: true };
    const query = new URLSearchParams({ key: get("steam-key").value.trim(), input_json: JSON.stringify(parameters) });
    get("steam-key").value = "";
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
  const [{ result }] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: globalThis.inspectGamePage });
  if (result?.title && !titleInput.value) {
    pageGame = result;
    titleInput.value = result.title;
    get("source").textContent = t("detected");
    if (!tab.url?.startsWith("https://www.gog.com/account")) check();
    else {
      titleInput.value = "";
      get("settings").open = true;
      status.textContent = t("enterTitle");
    }
  }
} catch {
  get("source").textContent = t("unreadableTab");
}
if (!currentSearch) status.textContent = t("enterTitle");
