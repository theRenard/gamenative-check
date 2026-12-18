---
title: "Raycast and the sale title"
date: 2026-12-18
summary: "Game Check moves entirely into Raycast, and Steam sale headlines stop getting in the way of game detection."
tags: ["project", "Raycast", "TypeScript", "gaming"]
status: "published"
period:
  from: 2026-11-26
  to: 2026-12-18
commits:
  from: "0f036bd"
  to: "7c19b57"
  count: 2
reconstructed: false
generated: true
---

I moved Game Check into Raycast. It has three commands: a manual game lookup, a library manager and a command that checks the active browser page using Raycast Companion. Steam still uses its Web API for library imports, and GOG can be read from a public profile, a text file or a pasted list.

I decided to keep only the Raycast version. I moved the GameNative client, title matching and FPS estimate into the extension itself and removed the separate browser packages. The idea is to call one little utility when I need it, wherever I happen to be looking at a game.

There was a rather persistent annoyance on Steam. During a sale, the page title for Portal 2 became the Italian equivalent of “Save 80% on Portal 2 on Steam”. Game Check had been sending the promotional headline to GameNative and I kept having to edit the title by hand.

Steam already puts the actual game name in the page body. The browser reading code now continues past the head on Steam product pages, where the game heading can take precedence.

```tsx
  const head = await read("head");
  const metadata = pageContext(head, tab?.url);
  trace(`${scope} · head interpretation`, traceContext(metadata));
  if (metadata.candidates.length && !metadata.steamId && (tab || storefrontProduct(metadata.key))) {
    return metadata;
  }

  if (!head && !environment.canAccess(BrowserExtension)) return metadata;

  const page = pageContext(await read(), tab?.url, tab?.title);
  trace(`${scope} · page interpretation`, traceContext(page));
  return page.candidates.length ? page : metadata;
}
```

I added a fallback for Italian and English sale headlines and tests that preserve legitimate words and subtitles in game names. I checked the actual Steam listings for Hades II and Portal 2 against GameNative, and confirmed the lookup worked in Raycast with Safari.

There is still work to do on the performance estimate. Some games have hundreds of reports, and my client currently requests only the first 200, sorted by rating. The next round will be about the quality of that data and making individual reports easier to explore. For now, the sale has stopped being part of the game title.
