---
title: "Checking before buying"
date: 2026-11-21
summary: "A browser extension for checking my game libraries and estimating handheld performance from GameNative reports."
tags: ["project", "gaming", "JavaScript"]
status: "published"
period:
  from: 2026-11-21
  to: 2026-11-21
commits:
  from: "9631e63"
  to: "c0fddce"
  count: 19
reconstructed: false
generated: true
---

Game Check started as a little Safari extension. While looking at a game on a store page, I wanted to see whether it was already in my library and what GameNative users had reported about running it on an Android handheld. The extension could also do a manual title lookup. The game itself was the query, so I could keep my imported libraries local.

I added imports for Steam and GOG, a choice of Snapdragon chips and a banner on recognised game pages. The original Safari version grew Chrome and Firefox packages as well. There was a fair bit of work around popup sizing and scrolling, duplicate banners and remembering when the banner had been dismissed. The browser UI was becoming a small project of its own.

The performance estimate was another puzzle. Community reports can differ quite a lot, so I used a sliding ten-FPS window to find the group of measurements that occurs most often. If two windows contain the same number of reports, the lower one wins.

```js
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
```

The summary includes the size of that group, so I can see how many measurements support the number. If there is no recurring range, the popup says so. A single report is marked as a single measurement.

I also made the imported libraries searchable and let a corrected game title update the banner. Successful lookups were cached so opening the same page again did less work. By the end, opening a game listing could tell me a surprising amount about it before I even clicked the buy button.
