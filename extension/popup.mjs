import "./detect.js";
import { stores, normalize, owns, getJSON, getGameNative, importGog } from "./core.mjs";

const api = browser;
const get = id => document.getElementById(id);
const titleInput = get("title");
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
  status.textContent = "Ricerca su GameNative…";
  reports.replaceChildren();
  const steamId = normalize(pageGame?.title) === normalize(title) ? pageGame.steamId : null;
  try {
    const snapshots = await api.storage.local.get(Object.keys(stores));
    if (searchId !== currentSearch) return;
    get("ownership").replaceChildren(...Object.entries(stores).map(([key, name]) => {
      const row = element("li", "");
      const snapshot = snapshots[key];
      const result = snapshot ? owns(snapshot.games, title, key === "steam" ? steamId : null)
        ? "In collezione" : "Assente dalla lista" : "Da configurare";
      const badge = element("strong", result);
      if (snapshot) badge.title = `Aggiornata il ${new Date(snapshot.updatedAt).toLocaleString("it-IT")}`;
      row.append(element("span", name), badge);
      return row;
    }));
    const result = await getGameNative(title);
    if (searchId !== currentSearch) return;
    if (!result.game) {
      status.textContent = result.matches.length ? "Più giochi con questo titolo. Apri GameNative per scegliere."
        : "Nessun titolo corrispondente su GameNative.";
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
    if (!runs.length) { status.textContent = "Nessun report per Adreno 830."; return; }
    const fps = runs.map(run => Number(run.avgFps)).filter(value => Number.isFinite(value) && value > 0);
    const range = fps.length ? ` · ${Math.round(Math.min(...fps))}–${Math.round(Math.max(...fps))} FPS riportati (${fps.length} misurazioni)` : " · FPS non riportati";
    status.textContent = `${runs.length}${total > runs.length ? ` di ${total}` : ""} report${range}`;
    const list = element("details", "");
    list.append(element("summary", "Dispositivi e prestazioni"));
    for (const run of [...runs].sort((a, b) => Number(/odin\s*3/i.test(b.device.model)) - Number(/odin\s*3/i.test(a.device.model)) || (b.avgFps > 0) - (a.avgFps > 0))) {
      const item = element("article", "");
      const top = element("div", "");
      top.append(element("strong", run.device.model || "Dispositivo sconosciuto"), element("span", run.avgFps > 0 ? `${Math.round(run.avgFps)} FPS` : "FPS non indicati"));
      const details = [stores[run.store] ?? run.store, run.appVersion && `App ${run.appVersion}`, run.rating != null && `${run.rating}/5`, run.configs?.screenSize].filter(Boolean);
      item.append(top, element("small", details.join(" · ")));
      if (run.notes) item.append(element("p", run.notes));
      list.append(item);
    }
    list.open = true;
    reports.append(list);
  } catch (error) {
    if (searchId === currentSearch) status.textContent = `Verifica incompleta. ${error.message}`;
  }
}

async function activeTab() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function save(key, games) {
  await api.storage.local.set({ [key]: { games, updatedAt: Date.now() } });
  get("sync").textContent = `${stores[key]} · ${games.length} titoli salvati`;
  if (titleInput.value) check();
}

async function sync(button, action) {
  button.disabled = true;
  get("sync").textContent = "Importazione in corso…";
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
    } catch { throw new Error("Steam non raggiungibile o chiave rifiutata. Verifica anche il permesso del sito in Safari."); }
    const library = data.response;
    if (!library || !Number.isInteger(library.game_count) || (library.games?.length ?? 0) !== library.game_count) {
      throw new Error("Steam non ha restituito la libreria. Verifica SteamID e visibilità dei dettagli giochi.");
    }
    await save("steam", (library.games ?? []).map(game => ({ id: game.appid, title: game.name })));
  });
});
get("gog").addEventListener("click", event => sync(event.currentTarget, async () => {
  const tab = await activeTab();
  if (!tab?.url?.startsWith("https://www.gog.com/account")) throw new Error("Apri la pagina del tuo account GOG e riapri l’estensione dalla stessa scheda.");
  const [{ result }] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: importGog });
  if (result.error) throw new Error(result.error);
  await save("gog", result.games);
}));
get("manual").addEventListener("submit", event => {
  event.preventDefault();
  sync(event.submitter, async () => {
    const titles = [...new Set(get("titles").value.split(/\r?\n/).map(line => line.trim()).filter(normalize))];
    if (!titles.length) throw new Error("Inserisci almeno un titolo.");
    await save(get("store").value, titles.map(title => ({ title })));
    get("titles").value = "";
  });
});

try {
  const tab = await activeTab();
  const [{ result }] = await api.scripting.executeScript({ target: { tabId: tab.id }, func: globalThis.inspectGamePage });
  if (result?.title && !titleInput.value) {
    pageGame = result;
    titleInput.value = result.title;
    get("source").textContent = "Titolo rilevato dalla scheda. Puoi correggerlo.";
    if (!tab.url?.startsWith("https://www.gog.com/account")) check();
    else {
      titleInput.value = "";
      get("settings").open = true;
      status.textContent = "Inserisci un titolo per cercare i report.";
    }
  }
} catch {
  get("source").textContent = "La scheda non è leggibile. Puoi inserire il titolo a mano.";
}
if (!currentSearch) status.textContent = "Inserisci un titolo per cercare i report.";
