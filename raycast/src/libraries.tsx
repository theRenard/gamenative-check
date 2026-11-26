import { Action, ActionPanel, Clipboard, Form, getPreferenceValues, List, LocalStorage, openExtensionPreferences, showToast, Toast } from "@raycast/api";
import { readFile } from "node:fs/promises";
import { useEffect, useRef, useState } from "react";
import { getJSON, normalize, stores } from "../../extension/core.mjs";

import { fetchGogLibrary, gogUsername } from "./gog-public";

type Store = keyof typeof stores;
type Entry = { title: string; id?: string };
type Libraries = Partial<Record<Store, Entry[]>>;
type LibraryPreferences = { steamId?: string; steamApiKey?: string; gogLibraryFile?: string; gogProfile?: string };
const storeIds: Store[] = ["steam", "gog"];

function parseTitles(titles: string[]): Entry[] {
  const entries = new Map<string, Entry>();
  for (const line of titles) {
    const title = line.trim();
    const key = normalize(title);
    if (key) entries.set(key, { title });
  }
  return [...entries.values()];
}

export async function readLibraries(): Promise<Libraries> {
  const values = await LocalStorage.allItems<Record<string, string>>();
  const libraries: Libraries = {};
  for (const store of storeIds) {
    const saved = values[`library:${store}`];
    if (typeof saved === "string") libraries[store] = JSON.parse(saved);
  }

  const { gogLibraryFile, gogProfile } = getPreferenceValues<LibraryPreferences>();
  const username = gogUsername(gogProfile ?? "");
  const publicLibrary = username ? values[`library:gog:public:${username.toLowerCase()}`] : undefined;
  if (typeof publicLibrary === "string") {
    libraries.gog = JSON.parse(publicLibrary);
  } else if (gogLibraryFile) {
    try {
      libraries.gog = parseTitles((await readFile(gogLibraryFile, "utf8")).split(/\r?\n/));
    } catch {
      delete libraries.gog;
      void showToast(Toast.Style.Failure, "Could not read the GOG file", "Check the path in Game Check Settings.");
    }
  }
  return libraries;
}

async function fetchSteamLibrary(steamId: string, apiKey: string): Promise<Entry[]> {
  const query = new URLSearchParams({
    steamid: steamId, key: apiKey, include_appinfo: "1", include_played_free_games: "1",
  });
  let data;
  try {
    data = await getJSON("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?" + query);
  } catch {
    throw new Error("Steam import failed. Check your API key and try again.");
  }
  const library = data?.response;
  const entries = library?.games ?? [];
  if (!Number.isInteger(library?.game_count) || !Array.isArray(entries) || entries.length !== library.game_count) {
    throw new Error("Steam did not expose a complete library. Check your Game Details privacy settings.");
  }
  return entries.map((entry: { appid: number; name: string }) => {
    if (!Number.isInteger(entry.appid) || typeof entry.name !== "string" || !normalize(entry.name)) {
      throw new Error("Steam returned an incomplete game entry.");
    }
    return { id: String(entry.appid), title: entry.name };
  });
}

export function Libraries({ onChange }: { onChange?: (libraries: Libraries) => void } = {}) {
  const [libraries, setLibraries] = useState<Libraries>();
  const [loading, setLoading] = useState(true);
  const syncing = useRef(false);
  const { gogLibraryFile, gogProfile } = getPreferenceValues<LibraryPreferences>();
  const canImportGogManually = !gogLibraryFile && !gogUsername(gogProfile ?? "");

  useEffect(() => {
    readLibraries().then(setLibraries)
      .catch(() => showToast(Toast.Style.Failure, "Could not read libraries"))
      .finally(() => setLoading(false));
  }, []);

  async function save(store: Store, games: Entry[], key = `library:${store}`) {
    await LocalStorage.setItem(key, JSON.stringify(games));
    const updated = await readLibraries();
    setLibraries(updated);
    onChange?.(updated);
  }

  async function syncSteam() {
    if (syncing.current) return;
    const preferences = getPreferenceValues<LibraryPreferences>();
    const steamId = preferences.steamId?.trim();
    const apiKey = preferences.steamApiKey?.trim();
    if (!steamId || !/^\d{17}$/.test(steamId) || !apiKey) {
      await openExtensionPreferences();
      return;
    }
    syncing.current = true;
    setLoading(true);
    try {
      const games = await fetchSteamLibrary(steamId, apiKey);
      await save("steam", games);
      await showToast(Toast.Style.Success, `${games.length} Steam titles imported`);
    } catch (error) {
      await showToast(Toast.Style.Failure, error instanceof Error ? error.message : "Steam import failed");
    } finally {
      syncing.current = false;
      setLoading(false);
    }
  }

  async function syncGog() {
    if (syncing.current) return;
    const { gogProfile } = getPreferenceValues<LibraryPreferences>();
    const username = gogUsername(gogProfile ?? "");
    if (!username) {
      if (gogProfile?.trim()) await showToast(Toast.Style.Failure, "Enter a GOG username or profile URL.");
      await openExtensionPreferences();
      return;
    }
    syncing.current = true;
    setLoading(true);
    try {
      const games = await fetchGogLibrary(username);
      await save("gog", games, `library:gog:public:${username.toLowerCase()}`);
      await showToast(Toast.Style.Success, `${games.length} GOG titles imported`);
    } catch (error) {
      await showToast(Toast.Style.Failure, "GOG sync failed",
        error instanceof Error ? error.message : "Check the profile's public visibility.");
    } finally {
      syncing.current = false;
      setLoading(false);
    }
  }

  async function importGog() {
    try {
      const text = await Clipboard.readText();
      const transfer = JSON.parse(text ?? "null");
      if (transfer?.format !== "game-check:gog:1" || !Array.isArray(transfer.titles) ||
          !transfer.titles.every((title: unknown) => typeof title === "string" && normalize(title))) {
        throw new Error("Invalid GOG transfer");
      }
      const games = parseTitles(transfer.titles);
      await save("gog", games);
      await showToast(Toast.Style.Success, `${games.length} GOG titles imported`);
    } catch {
      await showToast(Toast.Style.Failure, "Could not import GOG from the clipboard", "In the browser extension, choose Copy GOG Library for Raycast first.");
    }
  }

  return <List isLoading={loading} searchBarPlaceholder="Filter imported games">
    {storeIds.map((store) => {
      const entries = libraries?.[store];
      const title = `${stores[store]} · ${entries ? `${entries.length} titles` : "Not configured"}`;
      const actions = <ActionPanel>
        {store === "steam" && <Action title="Sync Steam Library" onAction={syncSteam} />}
        {store === "gog" && <Action title="Sync GOG Public Profile" onAction={syncGog} />}
        {store === "gog" && canImportGogManually && <Action title="Import GOG from Browser" onAction={importGog} />}
        <Action title="Open Game Check Settings" onAction={openExtensionPreferences} />
        {(store === "steam" || canImportGogManually) &&
          <Action.Push title={`Paste ${stores[store]} Titles`} target={<ImportTitles store={store} save={save} />} />}
      </ActionPanel>;
      return <List.Section key={store} title={title}>
        <List.Item title={`Manage ${stores[store]}`} actions={actions} />
        {entries?.map((entry) => <List.Item key={entry.id ?? entry.title} title={entry.title} actions={actions} />)}
      </List.Section>;
    })}
  </List>;
}

function ImportTitles({ store, save }: {
  store: Store; save: (store: Store, games: Entry[]) => Promise<void>;
}) {
  const [loading, setLoading] = useState(false);
  const [titles, setTitles] = useState("");

  async function submit() {
    if (loading) return;
    const games = parseTitles(titles.split(/\r?\n/));
    if (!games.length) {
      await showToast(Toast.Style.Failure, "Paste at least one title.");
      return;
    }
    setLoading(true);
    try {
      await save(store, games);
      setTitles("");
      await showToast(Toast.Style.Success, `${games.length} ${stores[store]} titles imported`);
    } catch {
      await showToast(Toast.Style.Failure, "Import failed");
    } finally {
      setLoading(false);
    }
  }

  return <Form isLoading={loading} actions={<ActionPanel><Action.SubmitForm title="Replace Imported Library" onSubmit={submit} /></ActionPanel>}>
    <Form.TextArea id="titles" title={`${stores[store]} Titles`} placeholder="One game per line" value={titles} onChange={setTitles} />
    <Form.Description text="A successful import replaces the previous pasted list for this store." />
  </Form>;
}
