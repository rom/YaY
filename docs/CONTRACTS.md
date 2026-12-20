# YaY – Yet another Yatzi: module contracts

Project root: /home/user/YaY. Licence GPL-3.0. Browser client = plain ES modules
(no build step, no npm deps), served by a Go binary. three.js r187 is vendored at
web/vendor/three.module.min.js (import it as '../../vendor/three.module.min.js'
relative paths). CSP will be `script-src 'self'` – NO inline scripts, NO eval,
NO new Function, NO external URLs/fonts/CDNs. Everything procedural (Canvas 2D /
WebAudio); no binary art or audio assets.

Coordinates: all drawing APIs take CSS pixels; the caller has already applied
`ctx.setTransform(dpr,0,0,dpr,0,0)`. Must look crisp from a 360px phone up to a
3840x2160 4K TV (scale everything from the given sizes, never fixed px).
Time `t` is in seconds (float, monotonically increasing).
Languages: 'en' and 'sv' – any user-visible text is given as `{en:'…', sv:'…'}`.

The game: Yatzy dice game. A campaign of 40 levels; each level = a scene
(background) + 1–3 opponent characters seated behind a table; every 10th level
(10,20,30,40) is a boss. Scene order by level:
levels 1-5 'livingroom', 6-10 'cafe', 11-15 'garden', 16-20 'bar',
21-25 'lounge', 26-30 'club', 31-35 'terrace', 36-40 'casino'.

## 1. Scenes – web/js/art/scenes.js (+ web/js/art/scene/*.js)

```js
export const SCENES = [ { id, name:{en,sv}, desc:{en,sv}, mood:'warm'|'cool'|..., accent:'#hex' }, ... ]
// ids exactly: 'livingroom','cafe','garden','bar','lounge','club','terrace','casino'
export function createScene(id, opts = {}) // opts: {seed, night:boolean, variant:int 0..4 (level within scene, vary details/time of day)}
// returns Scene object:
scene.resize(w, h, dpr)        // (re)build cached static layers on offscreen canvases (size w*dpr x h*dpr)
scene.setStage(rect)           // {x,y,w,h} css px: the visible "stage" area (part of screen not covered by UI). Table and seats
                               // must be centred in this rect. Default = full canvas.
scene.drawBack(ctx, t)         // full background: room, walls, windows, furniture, lighting, animated ambience
                               // (flickering candles, neon, fireplace, swaying plants, rain/stars outside, bokeh, steam,
                               // background silhouette patrons, disco lights, fountain…). Covers all of w x h ("cover").
scene.seats(n)                 // n = 1..3 opponents -> array of {x, y, h} css px: x = centre of character, y = waist/table
                               // line (the actor will be drawn upwards from this line, hips hidden by table),
                               // h = full standing height in px the character should be drawn at (scale).
scene.drawTable(ctx, t)        // the table top + front edge drawn AFTER the characters (hides their hips/legs). Leave the
                               // central playing surface rect (tableRect) as nicely textured surface (felt/wood/marble) –
                               // dice are drawn on it by the game.
scene.tableRect()              // {x,y,w,h} css px: the flat play surface where dice roll (2D view). roughly lower-middle of stage.
scene.drawFront(ctx, t)        // optional foreground details (drinks, glasses, plant leaves at the edges, light vignette,
                               // dust motes, light shafts). Drawn last, must not cover tableRect centre much.
scene.palette                  // {felt:'#', wood:'#', light:'#', ambient:'#', accent:'#'} for UI theming & 3D table colours
scene.dispose()
```
Quality bar: very high – layered parallax depth, gradients, soft shadows, light falloff, textures generated with
noise (wood grain, fabric, brick, marble), reflections, rich animated detail. Must run at 60fps on a laptop:
cache static parts in offscreen canvases; only animate small things per frame.

## 2. Characters – web/js/art/characters.js (+ web/js/art/chars/*.js)

```js
export const ROSTER = [ { id, name, title:{en,sv}, bio:{en,sv}, boss:false, home:'cafe' /*scene id*/, ...look params } ]
// >= 32 regular opponents with distinct looks (age, gender, ethnicity, body type, hair, outfit, accessories:
// glasses, hats, beards, earrings, tattoos, scarves, pipes, headphones…), + 4 bosses (boss:true) for levels
// 10,20,30,40 with extra flamboyant designs (e.g. 'The Baroness', 'Dice Pirate', 'Neon Kingpin', 'The Grand Yatzimaster').
export const PLAYER_AVATARS = [ids...]   // 8 friendly ids from ROSTER the player may pick as own avatar
export function getInfo(id)              // roster entry
export function createActor(id, opts={}) // opts {seed}
actor.setPose(pose, opts)   // pose: 'idle','think','shake' (shaking dice cup),'roll' (throw dice forward),'cheer','yatzy'
                            // (big celebration),'sad','angry','laugh','wave','talk','point','facepalm','clap','sit','walk','bow'
                            // opts {duration (s, then return to 'idle'), loop}
actor.say(text, seconds)    // talking mouth animation for that time (the game draws the speech bubble itself)
actor.lookAt(x, y)          // eyes/head track a point (css px) – optional
actor.update(dt)            // advance animation (blink, breathe, pose blending)
actor.draw(ctx, x, y, h, opts) // x = centre, y = waist line for framing 'seated' (draw upper body + arms up from y;
                            // arms may come forward onto table), or feet line for framing 'full' (cinematics, walking).
                            // h = full standing height in px. opts {framing:'seated'|'full'|'bust', facing:1|-1, alpha,
                            // light:'#hex' tint from scene, highlight:boolean (current turn glow)}
export function portrait(id, size, opts) // returns a cached HTMLCanvasElement (size x size css px * devicePixelRatio)
                            // with a framed bust portrait for UI (scorecard header, level map, top-10 list)
export function getQuote(id, event, lang) // event: 'greet','win','lose','yatzy','goodRoll','badRoll','taunt','scratch','boss'
```
Quality bar is THE most important requirement of the project: "very good quality and very much detail" for stills,
animations, movements and film sequences. Procedural vector art with gradients, shading, highlights, rim light,
detailed faces (eyes with iris/pupil/specular, lashes, brows, nose shading, lips, teeth when laughing, wrinkles for
older ones, freckles, stubble), hair with strands/highlights, clothes with folds, buttons, patterns, jewellery.
Smooth skeletal-ish animation: pose blending/easing, secondary motion (hair/earrings sway), breathing, blinking,
saccades. A dice cup (leather) prop in hand for 'shake'/'roll'.

## 3. Cinematics – web/js/art/cinematics.js (same agent as characters)

```js
export function playCinematic(kind, opts) // returns {skip(), done: Promise<void>}
// opts {canvas (HTMLCanvasElement, full-screen overlay, the function owns sizing to its clientWidth/Height*dpr),
//       lang, sceneId, characters:[ids], playerName, level (1..40), difficulty, score, sfx(name) callback optional}
// kinds:
//  'intro'       title film ~12s: YaY logo reveal ("YaY – Yet another Yatzi"), dice tumbling in slow motion,
//                characters arriving at a table, camera moves. 
//  'levelIntro'  ~5s: establishing camera pan over the scene (use createScene from './scenes.js'), opponent(s) walk in
//                ('full' framing), sit, greet with quote; title card "Level N – <scene name>".
//  'bossIntro'   ~7s: dramatic boss entrance (spotlights, smoke, lightning…), boss name card, boss quote.
//  'victory'     ~5s: confetti/fireworks, opponent reaction (sad/clap), "Victory!" card, xp gained text from opts.
//  'defeat'      ~4s: opponent cheers, "Defeat" card.
//  'yatzy'       ~2.5s: overlay burst "YATZY!" with dice explosion – transparent background (drawn over the game).
//  'finale'      ~15s: campaign complete, all bosses bow, credits roll.
// Click/tap/any key -> skip() (the caller wires input; provide skip()). Letterbox bars, camera zoom/pan, fades,
// particle systems, depth of field-ish blur via layered drawing, film grain.
```

## 4. Audio – web/js/audio/engine.js, music.js, sfx.js

```js
// engine.js
export const audio = { init() /* call on first user gesture; creates AudioContext, master/music/sfx gain buses,
  a compressor, a convolution reverb (generated impulse) */, ctx, setVolume(bus /*'master'|'music'|'sfx'*/, v 0..1),
  getVolume(bus), mute(bool), muted, resume(), suspend() }
// music.js
export const TRACKS  // array length 44: index 0..39 = levels 1..40 (indexes 9,19,29,39 = boss levels 10,20,30,40: distinct dramatic boss tracks),
                     // 40 = menu/title, 41 = demo, 42 = victory jingle loop, 43 = finale/credits.
                     // entry {name:{en,sv}, style, bpm}
export function playTrack(index, {fade=1.5}={}) // crossfade to track; idempotent if already playing
export function stopMusic(fade=1)
export function setIntensity(x 0..1) // optional: game tension (e.g. close score) adds layers
// sfx.js
export function sfx(name, opts={}) // opts {intensity 0..1, pan -1..1, pitch}
// names: 'click','hover','open','close','shake' (dice-in-cup rattle ~0.6s),'roll' (dice tumbling on table, opts
// intensity/number of dice),'land' (single die clack),'hold','release','score','scoreBig','zero' (scratch),
// 'bonus','yatzy' (fanfare),'levelup','victory','defeat','error','tick','whoosh','coin','applause','boo','cheer',
// 'page','typewriter','thunder' (boss),'swoosh','pop','sparkle','stamina','strength'
```
Music: procedural, scheduled with lookahead on the AudioContext clock, ≥40 clearly different pieces; style follows the
scene: livingroom=cosy acoustic/folk, cafe=bossa nova/jazz café, garden=pastoral/folk with birds, bar=blues/rock,
lounge=smooth jazz/downtempo, club=house/disco, terrace=latin/summer, casino=swing/big band; bosses dramatic.
Real chord progressions, melodies, bass, drums, synthesized instruments (FM e-piano, plucked guitar via
Karplus-Strong, brushed drums, upright bass, strings pad, organ…). Must sound good, not chiptune-y beeps.

## 5. Go server – cmd/yay, internal/*

Binary `yay`. Serves the embedded client (web/ via go:embed in web/embed.go), JSON API, optional TLS.
- `GET /healthz` -> 200 "ok"
- `GET /api/config` -> client defaults JSON (see config keys: lang, difficulty, ruleset, view, theme, demo, arcadeMode,
   musicVolume, sfxVolume, attractSeconds, version, maxNameLength)
- `GET /api/scores?difficulty=all|super-easy|easy|normal|hard|super-hard|insane&ruleset=all|<id>&mode=all|campaign|quick&limit=10`
   -> `{"entries":[{"name","score","difficulty","ruleset","mode","level","date"(RFC3339)}]}` sorted desc.
- `POST /api/scores` JSON `{name, score, difficulty, ruleset, mode, level, rounds, yatzies}` -> `{"accepted":bool,"rank":int}`
   validation: name 1..maxNameLength printable, score 0..max for ruleset (yatzy 374, yahtzee 1575, maxi 483, forced 374,
   triple 1122, generala 1000? – use per ruleset caps in config with generous defaults), rate limit per IP.
Difficulty ids: super-easy, easy, normal, hard, super-hard, insane. Ruleset ids: yatzy, yahtzee, maxi, forced, triple, generala.
