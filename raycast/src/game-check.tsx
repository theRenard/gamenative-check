import {
  Action, ActionPanel, BrowserExtension, Detail, environment, Form, getPreferenceValues, getSelectedText, Icon, List, LocalStorage, openExtensionPreferences, useNavigation,
} from "@raycast/api";
import { createHash } from "node:crypto";
import { useEffect, useState } from "react";
import { getGameNative, getGameNativeReports, normalize, owns, socProfile, summarizeFps } from "../../extension/core.mjs";
import { Libraries, readLibraries } from "./libraries";
import { pageContext, storefrontProduct } from "./page";
import { similarTitles } from "./similar-titles";

type Context = ReturnType<typeof pageContext>;
type Selection = { title: string; game?: { id: string; name: string } };
type Result = Awaited<ReturnType<typeof getGameNative>>;
type Profile = ReturnType<typeof socProfile>;

type PageTrace = (step: string, value: unknown) => void;

function traceContext(context: Context) {
  return {
    page: context.key.startsWith("http") ? context.key.split(/[?#]/, 1)[0] : context.steamId,
    candidates: context.candidates,
    ambiguous: context.multipleGames,
  };
}

async function readBrowserPage(trace: PageTrace, tab?: BrowserExtension.Tab) {
  const options = { format: "html" as const, tabId: tab?.id };
  const scope = tab ? "Product tab" : "Focused tab";
  async function read(cssSelector?: string) {
    const step = `${scope} · ${cssSelector ?? "full HTML"}`;
    try {
      const html = await BrowserExtension.getContent({ ...options, cssSelector });
      trace(step, { characters: html.length });
      return html;
    } catch (error) {
      trace(step, { error: error instanceof Error ? error.message : String(error) });
      return "";
    }
  }

  const head = await read("head");
  const metadata = pageContext(head, tab?.url);
  trace(`${scope} · head interpretation`, traceContext(metadata));
  if (metadata.candidates.length && (tab || metadata.steamId || storefrontProduct(metadata.key))) {
    return metadata;
  }

  if (!head && !environment.canAccess(BrowserExtension)) return metadata;

  const page = pageContext(await read(), tab?.url, tab?.title);
  trace(`${scope} · page interpretation`, traceContext(page));
  return page.candidates.length ? page : metadata;
}

async function currentPage(trace: PageTrace): Promise<Context> {
  trace("Companion API available", environment.canAccess(BrowserExtension));
  const context = await readBrowserPage(trace);
  if (context.candidates.length) return context;

  if (environment.canAccess(BrowserExtension)) {
    const tabs = await BrowserExtension.getTabs().catch((error: unknown) => {
      trace("Tab list error", error instanceof Error ? error.message : String(error));
      return [];
    });
    const products = tabs.filter((tab) => tab.active && storefrontProduct(tab.url));
    trace("Tab list", { total: tabs.length, activeStoreProducts: products.length });
    if (products.length === 1) {
      const page = await readBrowserPage(trace, products[0]);
      if (page.candidates.length) return page;
    }
  }
  const selected = await getSelectedText().catch(() => "");
  const title = selected.trim();
  const candidates = title && title.length <= 200 && !title.includes("\n") ? [title] : [];
  trace("Selected-text fallback", { usable: candidates.length > 0 });
  return { candidates, multipleGames: false, key: "", steamId: undefined };
}

function storageKey(prefix: string, value: string) {
  return `${prefix}:${createHash("sha256").update(value).digest("hex")}`;
}

export function GameCheck({ contextual = false }: { contextual?: boolean }) {
  const [diagnostics, setDiagnostics] = useState<Record<string, unknown>>({});
  const [context, setContext] = useState<Context>();
  const [selection, setSelection] = useState<Selection>();
  const [profile, setProfile] = useState<Profile>();
  const [libraries, setLibraries] = useState<Awaited<ReturnType<typeof readLibraries>>>({});
  const [ready, setReady] = useState(false);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let alive = true;
    async function initialize() {
      const trace: Record<string, unknown> = {};
      const page = contextual ? await currentPage((step, value) => { trace[step] = value; }) : undefined;
      if (alive && contextual) setDiagnostics(trace);
      const key = page?.key ? storageKey("page-title", page.key) : "manual-title";
      const stored = page && !page.key ? undefined : await LocalStorage.getItem<string>(key);
      if (!alive) return;
      setContext(page);
      const { deviceSoc } = getPreferenceValues<{ deviceSoc?: string }>();
      const device = !deviceSoc || deviceSoc === "automatic"
        ? await LocalStorage.getItem<string>("soc")
        : deviceSoc;
      setProfile(socProfile(device));
      setLibraries(await readLibraries());
      if (!alive) return;
      if (stored) setSelection(JSON.parse(stored));
      else if (page?.candidates[0] && !page.multipleGames) setSelection({ title: page.candidates[0] });
    }
    initialize().catch(() => { if (alive) setError("Could not load Game Check settings."); })
      .finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [contextual]);

  useEffect(() => {
    if (!ready || !selection || !profile) return;
    let alive = true;
    setLoading(true);
    setResult(undefined);
    setError("");

    async function check(choice: Selection, device: Profile) {
      const key = storageKey("report", JSON.stringify([choice.title, choice.game?.id, device.id]));
      const stored = await LocalStorage.getItem<string>(key);
      const cached = stored ? JSON.parse(stored) as { at: number; result: Result } : undefined;
      const fresh = revision === 0 && cached && Date.now() - cached.at < 10 * 60 * 1000;
      const report = fresh ? cached.result : choice.game
        ? await getGameNativeReports(choice.game, device) : await getGameNative(choice.title, device);
      if (!alive) return;
      setResult(report);
      if (!fresh) await LocalStorage.setItem(key, JSON.stringify({ at: Date.now(), result: report })).catch(() => {});
    }

    check(selection, profile).catch(() => {
      if (alive) setError("GameNative could not be reached. Use Refresh GameNative to retry.");
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, [ready, selection, profile, revision]);

  async function choose(choice: Selection) {
    setResult(undefined);
    setError("");
    setRevision(0);
    setSelection(choice);
    const key = context?.key ? storageKey("page-title", context.key) : !contextual ? "manual-title" : undefined;
    if (key) await LocalStorage.setItem(key, JSON.stringify(choice));
  }

  const actions = (first?: React.ReactNode, game?: { id: string; name: string }) => <ActionPanel>
    {first}
    <Action.Push title="Edit Game Title" icon={Icon.Pencil} target={<EditTitle title={selection?.title ?? ""} choose={choose} />} />
    {selection && <Action title="Refresh GameNative" icon={Icon.ArrowClockwise} onAction={() => setRevision((value) => value + 1)} />}
    {game && <Action.OpenInBrowser title="Open GameNative" url="https://gamenative.app/compatibility/" />}
    {contextual && <Action.Push title="Show Page Diagnostics" target={<Detail
      markdown={`# Page diagnostics\n\n${JSON.stringify({ ...diagnostics, checkedTitle: selection?.title ?? null }, null, 2).split("\n").map((line) => "    " + line).join("\n")}`}
    />} />}
    {contextual && !title && <Action.OpenInBrowser title="Set Up Raycast Companion" url="https://www.raycast.com/browser-extension" />}
    <Action title="Open Game Check Settings" onAction={openExtensionPreferences} />
    <Action.Push title="Manage Libraries" icon={Icon.Book} target={<Libraries onChange={setLibraries} />} />
  </ActionPanel>;

  const title = selection?.title;
  const reports = result && "runs" in result ? result : undefined;
  const game = reports?.game;
  const fps = reports && summarizeFps(reports.runs);
  const summary = fps ? fps.measured === 1 ? `${fps.fps} FPS from one measurement`
    : fps.recurring ? `About ${fps.fps} FPS in the most common band (${fps.count} of ${fps.measured})`
      : `${fps.fps} FPS average across ${fps.measured} measurements · no recurring band`
    : reports?.runs.length ? "Reports available · no FPS measurements" : game ? "No reports for this GPU"
      : result ? "No exact GameNative match" : "Checking GameNative…";
  const steamId = title && context?.candidates[0] && normalize(title) === normalize(context.candidates[0]) ? context.steamId : undefined;
  const search = result && "suggestions" in result ? result : undefined;
  const suggestions = [...new Map([...(search?.matches ?? []), ...(search?.suggestions ?? [])]
    .filter((entry) => typeof entry.name === "string" && entry.id != null)
    .map((entry) => [String(entry.id), { id: String(entry.id), name: entry.name }])).values()];
  const ownership = (store: "steam" | "gog") => libraries[store] === undefined ? "Not configured"
    : owns(libraries[store], title, store === "steam" ? steamId : undefined) ? "In your library" : "Not in your library";

  const libraryMatches = title ? (["steam", "gog"] as const).flatMap((store) => {
    const entries = libraries[store];
    if (!entries || owns(entries, title, store === "steam" ? steamId : undefined)) return [];
    return similarTitles(title, entries).map((entry) => ({ ...entry, store }));
  }) : [];

  return <List isLoading={!ready || loading} searchBarPlaceholder="Filter results and suggested titles">
    {title && <List.Section title={title} subtitle={profile ? `${profile.name} · ${profile.gpu}` : undefined}>
      <List.Item title="Steam" accessories={[{ tag: ownership("steam") }]} actions={actions()} />
      <List.Item title="GOG" accessories={[{ tag: ownership("gog") }]} actions={actions()} />
      <List.Item title={error || summary} subtitle="GameNative" actions={actions(undefined, game)} />
    </List.Section>}
    {libraryMatches.length > 0 && <List.Section title="Similar Titles in Your Libraries">
      {libraryMatches.map((entry) => <List.Item key={`${entry.store}:${entry.id ?? entry.title}`}
        title={entry.title} subtitle={entry.store === "gog" ? "GOG" : "Steam"}
        actions={actions(<Action title="Use This Title" onAction={() => choose({ title: entry.title })} />)} />)}
    </List.Section>}
    {suggestions.length > 0 && <List.Section title="GameNative Matches">
      {suggestions.map((entry) => <List.Item key={entry.id} title={entry.name}
        actions={actions(<Action title="Check This Game" onAction={() => choose({ title: entry.name, game: entry })} />)} />)}
    </List.Section>}
    {!!context?.candidates.length && (!title || !game && !loading) && <List.Section title="Titles from the active page">
      {context.candidates.filter((name) => name !== title).map((name) => <List.Item key={name} title={name}
        actions={actions(<Action title="Check This Title" onAction={() => choose({ title: name })} />)} />)}
    </List.Section>}
    {!title && ready && <List.Item title={error || "Enter a Game Title"} icon={Icon.MagnifyingGlass}
      subtitle={contextual ? "Raycast Companion reads supported browser tabs. You can also select a title on the page." : undefined}
      actions={actions()} />}
  </List>;
}

function EditTitle({ title, choose }: { title: string; choose: (value: Selection) => Promise<void> }) {
  const { pop } = useNavigation();
  return <Form actions={<ActionPanel><Action.SubmitForm title="Check Game" onSubmit={async ({ title }: { title: string }) => {
    const name = title.trim().slice(0, 200);
    if (!normalize(name)) return;
    await choose({ title: name });
    pop();
  }} /></ActionPanel>}>
    <Form.TextField id="title" title="Game Title" defaultValue={title} autoFocus />
  </Form>;
}
