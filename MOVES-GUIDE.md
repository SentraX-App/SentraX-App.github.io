# Sentra moves: guide for developers, clinicians and partners

Sentra Quest and Sentra Flow Dance build a **different session every time** from a pool of moves in `moves-library.js`.
Quest picks 5 or 10 moves, Dance picks 6 (always with some arm work and some leg work). Moves from the last session are
avoided, the order is shuffled, and the same animation is not shown twice in a row where possible.

## Add or change moves (no changes to the games needed)

```js
// in any script loaded after moves-library.js
SentraMoves.register('quest', 'seat', [
  { id: 'arm-raise', name: 'Seated arm raise', tip: 'Raise your arm slowly, hold a second, lower.', anim: 'reach', side: 'left', tags: ['low-impact'] }
]);
SentraMoves.register('dance', 'stand', [ /* ... */ ], { replace: true });   // replace: true swaps the whole pool
```

| Field | Meaning |
|---|---|
| `id` | Unique id. Registering the same id again replaces that move. |
| `name`, `tip` | Text shown to the person (plain text, 60 and 220 characters at most). |
| `anim` | Which coach animation to play. Quest: `march circles side punch squat heel reach clap legext twist knee jack shrug lunge curl sidebend kick ankle press`. Dance: `steptouch rollsweep rollclap kneelift sidereach heeltoe march footpump sweep groove`. Leave empty for the default. |
| `focus` | Dance only: `arms`, `legs` or `full`. Used to balance a routine. |
| `side` | `both`, `left` or `right`. Stored and sent in events for integrations. |
| `tags` | Free labels such as `low-impact`. Stored and sent in events. |

Games are `quest` and `dance`. Modes are `stand` and `seat`. Seated Quest moves should start with the word "Seated" (or set up via the
coach hint) so the coach sits down too.

## Load moves from a studio or server (optional)

Set this **before** `moves-library.js` loads, in the page or a small config script:

```js
window.SENTRA_MOVES_CONFIG = { remoteUrl: 'https://studio.example.com/moves.json', allowedHosts: ['studio.example.com'] };
```

The file looks like `{ "quest": { "stand": [ ... ], "seat": [ ... ] }, "dance": { ... }, "replace": false }`. Only https and
only listed hosts are used, the file must be under 200 KB, and every move is cleaned. There is deliberately **no** way to load moves
from a link in the address bar, because anyone could then change what exercises your users see.

## Events for an AI studio, a robot or a research tool

The games send plain browser events on `window`. They contain no names, accounts or health readings.

```js
window.addEventListener('sentra:session-start', e => console.log(e.detail.moves));      // the planned moves
window.addEventListener('sentra:move-start',    e => console.log(e.detail.move.name, e.detail.durationSec));
window.addEventListener('sentra:move-end',      e => console.log(e.detail.completed));
window.addEventListener('sentra:session-end',   e => console.log(e.detail.completedMoves, '/', e.detail.totalMoves));
```

## Virtual reality / XR studios

If the game runs inside another app (a headset browser view, or a Unity/WebXR shell that embeds the page), set
`SENTRA_MOVES_CONFIG.postMessageOrigin = 'https://your-vr-app.example'`. The same events are then also sent to that app with
`window.parent.postMessage({ source: 'sentra-moves', type, detail }, origin)`, only to the one origin you list. The VR side can mirror each move
(its name, animation hint, side, duration) in 3D. What the headset shows, and any tracking it adds, is built on their side.

`detail` always has `game`, `type`, `at` (time) and `mode`. A device or robot bridge can listen to these events and talk to the
hardware however it likes (for example over Web Bluetooth or a local WebSocket). You can also set
`SENTRA_MOVES_CONFIG.onEvent = function (type, detail) { ... }`. A failing integration can never stop an exercise session.

## Safety

These are general movement prompts and the games say they are not medical advice. Moves meant for stroke or other
rehabilitation must be written or reviewed by a qualified clinician before they are added, and what the product claims about
rehabilitation may bring medical-device rules. Keep the safety screen and the "not medical advice" wording until that review is done.

## VR and stroke-rehab demo (quest-vr.js)

Open Sentra Quest in a headset browser (for example Meta Quest Browser). A VR card appears by itself, and tapping "Start today's quest" starts the quest
and opens the headset view in the same tap. In VR you get the 3D coach, a large move and timer panel, and optional **reach targets** placed for the
affected side (right, left or both) that get gradually harder. Every target touched is counted and shown on the finish screen.

"Stroke rehab demo" swaps the seated pool for 10 gentle demo moves (the `REHAB` list at the top of `quest-vr.js`). They are **demo moves**: a
physiotherapist must review and adjust them before real patients use them. Browser events for your own tools: `sentra:vr-start`, `sentra:vr-hit`, `sentra:vr-end`.
No headset? "Preview on this screen" shows the same scene on a laptop or phone.
