# YaY – design and architecture

YaY is a single static Go binary that serves a browser game written in
plain ES modules. All game logic, graphics, film sequences, music and sound
effects run in the browser and are generated procedurally – the repository
contains no bitmap art and no audio files. The server serves the client,
keeps the top-10 lists and confines itself with Linux sandboxing.

```
 ┌───────────────────────── browser ──────────────────────────┐
 │  main.js (App: screens, sessions, campaign, profile)       │
 │   ├─ play.js (Session)  ── engine/game.js (turns, powers)  │
 │   │      │                  ├─ engine/rules.js (6 rulesets)│
 │   │      │                  ├─ engine/ai.js  (DP planner)  │
 │   │      │                  └─ engine/campaign.js (40 lv)  │
 │   ├─ stage.js ── art/scenes.js   (8 venues, Canvas 2D)     │
 │   │          ├── art/characters.js (36 rigged actors)      │
 │   │          ├── render/dicesim.js (shared dice physics)   │
 │   │          ├── render/dice2d.js  (Canvas 2D dice)        │
 │   │          └── render/dice3d.js  (three.js WebGL dice)   │
 │   ├─ art/cinematics.js (intro, level/boss intros, finale)  │
 │   ├─ audio/{engine,music,sfx}.js (WebAudio synthesis)      │
 │   ├─ ui/{screens,scorecard,help}.js, i18n.js, settings.js  │
 │   └─ input.js (bindings, gamepad), arcade.js, api.js       │
 └──────────────────────────────┬─────────────────────────────┘
                                │ HTTPS: GET /, /api/config, /api/scores
 ┌──────────────────────────────┴─────────────────────────────┐
 │ yay (Go): internal/server (routing, headers, CSP, gzip,    │
 │   ETag, rate limit, TLS + SIGHUP reload), internal/scores  │
 │   (validated top lists, atomic JSON file), internal/config │
 │   (flags > env > file > defaults), internal/sandbox        │
 │   (no_new_privs, capabilities, Landlock, seccomp)          │
 └────────────────────────────────────────────────────────────┘
```

## Goals

* **The classic game, done properly.** Correct scoring for six common rule
  sets, computer opponents that play like people of different strength,
  and the feel of a real score pad and real dice.
* **Looks and sounds great everywhere.** Detailed illustrated venues and
  characters, film sequences, music for every level – on a phone, a tablet
  and a 4K TV, in 2D or 3D.
* **No build step, no asset pipeline.** Plain ES modules served as they
  are; everything visual and audible is code. The binary embeds the
  client, so one file is the whole game.
* **Safe to expose.** A small server with a strict CSP, input validation,
  rate limits and several layers of Linux confinement.
* **Standalone or in the arcade.** Works on its own and integrates with the
  [Arcade launcher](https://github.com/rom/arcadelauncher).

## Client

### Rules engine (`web/js/engine/rules.js`)

Rule sets are data: each has a dice count, rolls per turn, score columns
(with multipliers) and a list of *categories*. A category is
`{id, section, name:{en,sv}, desc:{en,sv}, score(counts, dice, ctx)}`; the
scoring functions work on face counts. Rule features are flags on the
ruleset: `bonus {threshold, value}`, `yatzyBonus` + `joker` (American
Yahtzee: extra Yahtzees give 100 and follow the forced Joker rules),
`savedRolls` (Maxi Yatzy), `forced` (boxes in order), `columns: [1,2,3]`
(Triple Yatzy). Generala's "servida" bonus uses `ctx.roll`.

A scorecard is plain JSON (`{cols:[{catId: points|null}], bonusYatzy,
saved}`), so games are easy to test and serialise. `legalMoves()` applies
the forced-order and Joker restrictions; `applyScore()` validates and
records; `totals()` computes sums and bonuses; `maxScore()` enumerates all
dice multisets to compute a ruleset's theoretical maximum – the server's
score caps use the same numbers (374, 1575, 649, 374, 2244, 370).

### Computer players (`web/js/engine/ai.js`)

Five dice have only 252 distinct multisets (six dice: 462). The planner
does exact dynamic programming over multisets:

* `V0(s)` – the best box for dice `s`, valued as points minus the box's
  *par* (its typical value, so using Chance on 18 is worse than a Small
  straight on 15), with a bonus-pace adjustment for the upper section.
* `Vr(s) = max over keeps k ⊆ s of Σ P(o) · V(r-1)(k + o)` with exact
  reroll outcome probabilities, memoised per turn.

Difficulty sets lookahead depth (1–3 rolls), Gaussian noise on the
valuations and a blunder rate; *insane* adds an extra roll every third
turn. In the campaign the skill rises with the level, bosses play a notch
higher. Measured averages in Nordic Yatzy: super easy ≈125, easy ≈150,
normal ≈180, hard ≈195, super hard ≈210, insane ≈230. The same planner,
without noise, gives the player's hints.

### Game controller (`web/js/engine/game.js`)

`Game` runs turns for 1–4 players (human or AI) and emits events (`turn`,
`roll`, `rolled`, `hold`, `power`, `scored`, `over`). Presentation is
plugged in through async `hooks` that the controller awaits – e.g. the
`roll` hook resolves once the dice have come to rest – so the engine stays
DOM-free and testable in Node (`node --test web/js/engine/*.test.mjs`).
Powers: *extra roll* (stamina) and *nudge* (strength).

### Campaign (`web/js/engine/campaign.js`)

`buildLevels(roster)` builds 40 levels: eight venues × five, each venue
with its own rule-set mix, local opponents (characters have a home venue),
1–3 opponents rising with the level, and bosses at 10/20/30/40. The
profile (XP, stamina, strength, unlocked level and stars per difficulty,
stats) lives in localStorage. `applyLevelResult()` awards XP (score,
win, boss, Yatzies, difficulty multiplier) and raises stamina and strength
for every win, more for first wins and bosses.

### Stage and rendering (`web/js/stage.js`, `web/js/render/`)

Three stacked full-screen canvases plus HTML UI:

| Layer | Contents |
|-------|----------|
| `#scene` (2D) | venue background → seated actors → table → dice (2D view) → foreground |
| `#gl` (WebGL) | 3D dice tray (3D view only), transparent over the venue |
| `#fx` (2D) | dice cup, score pop-ups, confetti; receives table taps |
| HTML | HUD, score pad, roll/power buttons, speech bubbles, menus |
| `#cine` | film sequences |

**One physics, two views.** `DiceSim` simulates dice in table units
(position, height, velocity, orientation quaternion, angular velocity,
bounces, rim and dice-dice collisions). When a die comes to rest it is
slerped to the orientation that shows the value the rules engine rolled,
keeping its yaw – physics never decides results. `Dice2D` projects the
cubes with a slight camera tilt and draws each visible face with an affine
transform (rounded faces, recessed pips, gloss, contact shadows, hold
glow, focus ring, hint ring, leather cup). `Dice3D` renders the same
simulation with three.js: rounded-box geometry, per-face canvas textures,
physical materials with clear coat, shadows, and a wooden tray coloured
from the venue's palette. Because the physics is shared, the view can be
switched in the middle of a roll.

Canvases render at a pixel ratio chosen from the quality setting and the
screen size (capped at 4K pixels), so 4K TVs stay smooth.

### Art: venues, characters, films (`web/js/art/`)

* **Scenes** (`scenes.js`, `scene/*.js`): living room, café, garden, bar,
  lounge, club, rooftop terrace and casino. Each is drawn procedurally
  with perspective, generated textures (wood grain, fabric, marble…),
  light pools and glow, cached in offscreen layers on resize, plus small
  per-frame animations (fire, steam, neon, crowds, weather). Five variants
  per venue (time of day, weather, decorations) and a night mode give
  every level its own look. A scene exposes `seats(n)`, `tableRect()` and
  a palette, and lays itself out around the *stage* rectangle left free by
  the UI.
* **Characters** (`characters.js`, `chars/*.js`): a data-driven generator
  assembles each of the 36 characters (32 regulars, 4 bosses) from
  parameters – body, face, hair, outfit, accessories – on a jointed rig.
  Poses (idle, think, shake, roll, cheer, yatzy, sad, angry, laugh, wave,
  clap, facepalm, walk…) blend with easing; blinking, breathing, eye
  movement, talking mouths and secondary motion run on top. Each character
  has a bio and lines for game events in English and Swedish.
* **Cinematics** (`cinematics.js`): intro film, level and boss intros,
  victory, defeat, the Yatzy burst and the finale – camera moves,
  letterboxing, particles and title cards, skippable at any time.

### Audio (`web/js/audio/`)

Everything is synthesised with WebAudio: an engine with master, music and
effect buses, a compressor and a generated reverb impulse; instruments
(FM electric piano, plucked strings, basses, drum kit, pads, organ,
brass…); a composer that writes a different piece for each of the 40
levels in the style of its venue, plus menu, demo, victory and finale
themes; and the effects (cup rattle, dice landing, scores, fanfares, crowd).
Music is scheduled ahead on the audio clock and crossfades between tracks.

### UI (`web/js/ui/`, `main.js`, `play.js`)

`App` (main.js) owns the screens (title, campaign map, level preview, quick
game, top 10, settings, help, pause, results), the profile and the
sessions; `Session` (play.js) connects one `Game` to the stage, score pad,
sound, characters (poses, quotes, speech bubbles) and cinematics. The
score pad (`scorecard.js`) is an HTML table: previews of every legal box,
best-box highlight, hint outline, keyboard cursor and a "written in"
animation. The help (`help.js`) is generated from the rules data and the
current key bindings.

* **i18n:** `i18n/en.json` and `i18n/sv.json` for UI text; data that
  belongs to the game (rule names and descriptions, characters, venues,
  tracks) carries `{en, sv}` inline.
* **Settings:** defaults from the server's `/api/config`, overridden per
  browser in localStorage: language, difficulty, rule set, view, theme,
  dice, table cloth, speed, hints, volumes, quality, reduced motion, film
  sequences, idle demo and every key binding.
* **Input:** one action layer for keyboard (rebindable), gamepads (standard
  mapping, polled) and the screens' own navigation. A handler stack gives
  the topmost screen the input first.
* **Responsive layout:** the score pad sits right (landscape) or at the
  bottom (portrait, collapsible); `App.layout()` tells the stage which
  rectangle is free, and scenes centre their table and seats in it. All UI
  sizes derive from a viewport-based root font size.
* **CSP:** no inline scripts or styles anywhere; dynamic values are set
  through the CSSOM (`element.style.setProperty`).

### Demo and attract mode

The demo seats 2–3 random regulars in a random venue with a random rule
set and lets them play at "hard" skill, then starts another game. It
starts from the menu, with `-demo` on the server, with `?demo` in the URL,
or after a configurable idle time on the title screen. Any key or tap ends
it.

## Server (`cmd/yay`, `internal/`)

* **config** – every option is a flag, a `YAY_*` environment variable and a
  key of the JSON config file (precedence defaults < file < env < flags),
  validated together with readable errors.
* **server** – routes `/healthz`, `/api/config`, `/api/scores` and the
  embedded client (ETag, gzip, cache headers); security headers including
  a strict CSP; same-origin check, JSON-only, size limit and per-IP rate
  limit on POST; trusted-proxy aware client IP; TLS 1.2+ with certificate
  hot reload on SIGHUP; optional HTTP→HTTPS redirect with an ACME webroot.
* **scores** – one JSON file, written atomically; entries validated
  (name sanitising, per-rule-set caps, mode/level consistency), kept per
  difficulty and rule set, queried by difficulty, rule set and mode.
* **sandbox** – after the sockets and files are open: `no_new_privs`,
  all capabilities dropped (optional user/group switch), Landlock (only the
  data directory writable, web/TLS read-only) and a seccomp allow-list.

See [SECURITY.md](SECURITY.md) for the threat model and the systemd,
SELinux and AppArmor layers, and [INSTALL.md](INSTALL.md) for every option.

## Arcade launcher integration

The launcher starts `yay -listen … -port … -data-dir … -trusted-proxies …
-arcade-mode on` (see `deploy/arcade/arcade-entry.json`), health-checks
`/healthz`, reads `/api/scores?difficulty=all` for its hall of fame and
injects its bridge script, which maps keys and gamepads, detects the score
POST and lets the player hold Esc to leave. In arcade mode the game skips
the intro film and shows **Exit to arcade** on the title and pause menus;
that posts the bridge's `exit` message to the launcher.

## Repository layout

| Path | Contents |
|------|----------|
| `cmd/yay` | the server binary |
| `internal/config`, `server`, `scores`, `sandbox` | server packages |
| `web/` | the client (embedded with `go:embed`) |
| `web/js/engine` | rules, AI, game controller, campaign (+ Node tests) |
| `web/js/render` | dice physics and the 2D/3D dice renderers |
| `web/js/art` | venues, characters, cinematics |
| `web/js/audio` | audio engine, music, sound effects |
| `web/js/ui` | screens, score pad, help |
| `web/i18n` | English and Swedish UI text |
| `web/dev` | preview pages for dice, scenes, characters and audio |
| `web/vendor` | three.js (MIT) |
| `configs/yay.json` | example configuration |
| `deploy/` | systemd units, SELinux module, AppArmor profile, nginx example, arcade entry |
| `scripts/` | certificates, installation, screenshots |
