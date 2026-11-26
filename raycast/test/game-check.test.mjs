import assert from "node:assert/strict";
import test from "node:test";
import { getGameNative, getGameNativeReports, summarizeFps } from "../../extension/core.mjs";
import { pageContext } from "../src/page.ts";

test("reads the game name from a store page and preserves subtitles", () => {
  const page = pageContext(`
    <title>Buy Dying Light: The Beast from the Humble Store</title>
    <link rel="canonical" href="https://www.humblebundle.com/store/dying-light-the-beast">
    <main><h1>Dying Light: The Beast</h1></main>
  `);
  assert.equal(page.candidates[0], "Dying Light: The Beast");
  assert.equal(page.key, "https://www.humblebundle.com/store/dying-light-the-beast");
});

test("asks for a choice when a page describes multiple games", () => {
  const page = pageContext(`<script type="application/ld+json">
    {"@graph":[{"@type":"VideoGame","name":"For The King"},{"@type":"VideoGame","name":"For The King II"}]}
    </script><h1>Games to try</h1>`);
  assert.equal(page.multipleGames, true);
  assert.deepEqual(page.candidates.slice(0, 2), ["For The King", "For The King II"]);
});

test("keeps a stable Steam AppID across localized URLs", () => {
  const page = pageContext(`
    <meta property="og:url" content="https://store.steampowered.com/app/1096530/Solasta/?l=french">
    <h1>Solasta: Crown of the Magister sur Steam</h1>
  `);
  assert.equal(page.steamId, "1096530");
  assert.equal(page.key, "steam:1096530");
  assert.equal(page.candidates[0], "Solasta: Crown of the Magister");
});

test("requires explicit selection for a different game and filters report GPUs", async (t) => {
  const game = { id: "original", name: "Dying Light" };
  const gpu = "Adreno (TM) 830";
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    if (new URL(url).pathname.endsWith("/search")) return Response.json({ games: [game] });
    assert.equal(new URL(url).searchParams.get("gameId"), game.id);
    assert.equal(new URL(url).searchParams.get("gpu"), gpu);
    return Response.json({
      total: 4, runs: [
        { avgFps: 30, device: { gpu } },
        { avgFps: 32, device: { gpu } },
        { avgFps: 80, device: { gpu } },
        { avgFps: 34, device: { gpu: "Adreno (TM) 740" } },
      ],
    });
  });
  assert.deepEqual(await getGameNative("Dying Light: The Beast"), { matches: [], suggestions: [game] });
  assert.equal(fetch.mock.callCount(), 1);
  const reports = await getGameNativeReports(game);
  assert.deepEqual(summarizeFps(reports.runs), { fps: 31, count: 2, measured: 3, recurring: true });
});

test("ignores GOG profiles and reads the actual product title on Steam", () => {
  const profile = pageContext("<title>gummibear&#039;s games on GOG.com</title><h1>gummibear</h1>");
  assert.deepEqual(profile.candidates, []);
  const product = pageContext(
    '<h1>Other heading</h1><h1>Another heading</h1><div id="appHubAppName">Hades II</div>',
    "https://store.steampowered.com/app/1145350/Hades_II/",
  );
  assert.equal(product.candidates[0], "Hades II");
  assert.equal(product.steamId, "1145350");
  assert.equal(product.multipleGames, false);
});

test("uses the Fanatical tab title when the browser does not return HTML", () => {
  const page = pageContext("", "https://www.fanatical.com/en/game/for-the-king", "For The King | PC Steam Game | Fanatical");
  assert.deepEqual(page.candidates, ["For The King"]);
  assert.equal(page.multipleGames, false);
});

test("reads store metadata from the head, preferring Open Graph and accepting Twitter tags", () => {
  const url = "https://www.fanatical.com/en/game/for-the-king";
  const head = `<head><link rel="canonical" href="${url}"><title>Alternative title</title>
    <meta property="og:title" content="For The King | Steam PC Game">
    <meta name="twitter:title" content="For The King"></head>`;
  assert.equal(pageContext(head).candidates[0], "For The King");
  assert.equal(pageContext(head.replace(/<meta property="og:title"[^>]+>/, "")).candidates[0], "For The King");
  assert.equal(pageContext(head).key, url);
});

test("suggests the GOG title for DOOM and leaves the decision to the user", async () => {
  const { owns } = await import("../../extension/core.mjs");
  const { similarTitles } = await import("../src/similar-titles.ts");
  const entries = ["DOOM Eternal", "DOOM (2016)", "DOOM I Enhanced", "Hades II"].map(title => ({ title }));
  assert.equal(owns(entries, "DOOM"), false);
  assert.equal(similarTitles("DOOM", entries)[0].title, "DOOM (2016)");
  assert.equal(owns(entries, "DOOM (2016)"), true);
  assert.equal(similarTitles("Hads II", entries)[0].title, "Hades II");
});
