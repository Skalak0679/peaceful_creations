# Ask AI helper

Offline question helper adapted from the Tiger Paintball build. It answers only from `pc-engage-kb.json` and makes no outside requests.

To change an answer: edit `pc-engage-kb.json`, then regenerate `pc-engage-kb.js` (the same JSON wrapped as `window.PC_ENGAGE_KB = ...;`). The site loads the `.js` copy so it also works when `index.html` is opened straight from a folder.
