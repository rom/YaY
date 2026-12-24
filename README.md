# YaY – Yet another Yatzi

The classic dice game, made for the browser: six rule sets, a 40-level
campaign through eight venues with bosses, computer opponents with
personalities, hot-seat play for up to four people, illustrated characters
and film sequences, music for every level, 2D and 3D tables, English and
Swedish. One static Go binary serves it all, hardened for Linux.

<p align="center">
  <img src="docs/images/title.webp" alt="YaY title screen" width="900">
</p>

| | |
|---|---|
| ![2D view in the café](docs/images/game-2d.webp) | ![3D view in the jazz lounge](docs/images/game-3d.webp) |
| *2D view: Nordic Yatzy in the café* | *3D view: Yahtzee in the jazz lounge at night* |
| ![Maxi Yatzy in the club](docs/images/game-club.webp) | ![Forced Yatzy in the garden](docs/images/game-garden.webp) |
| *Maxi Yatzy in the night club, neon theme* | *Forced Yatzy in the garden, oak theme* |
| ![Level intro film](docs/images/level-intro.webp) | ![Boss entrance](docs/images/boss-intro.webp) |
| *Level intro film* | *Boss entrance* |
| ![Campaign map](docs/images/campaign.webp) | ![Top 10](docs/images/top10.webp) |
| *Campaign: 40 levels, XP, stamina, strength* | *Top 10 per difficulty and rule set* |
| ![Help](docs/images/help.webp) | ![Settings](docs/images/settings.webp) |
| *Built-in help* | *Settings: themes, dice, sound, keys* |
| ![Demo mode](docs/images/demo.webp) | ![Swedish](docs/images/swedish.webp) |
| *Demo mode* | *På svenska* |

<p align="center">
  <img src="docs/images/phone.webp" alt="YaY on a phone" height="420">
  &nbsp;
  <img src="docs/images/tv-4k.webp" alt="YaY on a 4K TV" height="420">
</p>

## Features

* **Six rule sets:** Nordic Yatzy, American Yahtzee (with Yahtzee bonus
  and Joker rules), Maxi Yatzy (6 dice, saved rolls), Forced Yatzy, Triple
  Yatzy (×1 ×2 ×3 columns) and Generala.
* **Campaign:** 40 levels in a living room, café, garden, bar, jazz
  lounge, night club, rooftop terrace and casino; a boss every ten levels.
  Winning raises **XP**, **stamina** (buys extra rolls) and **strength**
  (nudges dice); stars and ranks.
* **Six difficulties:** super easy, easy, normal, hard, super hard and
  insane. The computer players use an exact dynamic-programming planner,
  weakened with noise and mistakes on the lower levels.
* **Quick game** for 1–4 people at one screen and 0–3 computer opponents;
  **demo mode** (also as an idle attract mode); **top 10** lists.
* **Graphics:** procedurally drawn venues with animated details, 36 rigged
  characters with expressions, gestures, talking and quotes, film
  sequences (intro, level and boss intros, victory, defeat, finale),
  physically tumbling dice in **2D or 3D (WebGL)**.
* **Sound:** generated music in the style of each venue for every level,
  boss themes and sound effects – all synthesised in the browser.
* **Settings:** language, themes, dice styles, table cloth, quality, speed,
  hints, volumes and fully **rebindable keys**; gamepad support.
* **Built-in help** with every rule set's boxes and scoring.
* **Responsive:** phones (portrait and landscape), tablets, desktops and
  4K TVs; touch, mouse, keyboard and gamepad.
* **English and Swedish:** follows the browser, or pick a flag in the top
  right corner.
* **Server:** one static binary, everything configurable by flags, config
  file or environment (including the port), HTTPS with self-signed or
  Let's Encrypt certificates, and hardening with Landlock, seccomp,
  capabilities, no_new_privs, systemd, SELinux and AppArmor.
* **Arcade launcher:** starts and exits cleanly inside
  [rom/arcadelauncher](https://github.com/rom/arcadelauncher).

## Quick start

Requirements: Go 1.24+, make. Node 18+ is only needed for the JavaScript
tests and the screenshots.

```bash
make build
```

```bash
bin/yay -port 8080
```

Open <http://localhost:8080/>. Another port, HTTPS and a config file:

```bash
scripts/gen-selfsigned-cert.sh -o tls
```

```bash
bin/yay -port 8443 -tls-cert tls/fullchain.pem -tls-key tls/privkey.pem -lang sv -difficulty hard
```

```bash
bin/yay -config configs/yay.json
```

See `bin/yay -h` for all options.

## Documentation

* [docs/USAGE.md](docs/USAGE.md) – how to play: rules, controls,
  campaign, settings.
* [docs/INSTALL.md](docs/INSTALL.md) – building, all configuration
  options, HTTPS (self-signed and Let's Encrypt), systemd service, reverse
  proxy, SELinux/AppArmor, Arcade launcher integration, HTTP API.
* [docs/DESIGN.md](docs/DESIGN.md) – design and architecture.
* [docs/SECURITY.md](docs/SECURITY.md) – threat model and hardening.

## Development

```bash
make run
```

serves the client from `web/` (edits show without rebuilding). Preview
pages: `/dev/dice.html`, `/dev/scenes.html`, `/dev/characters.html`,
`/dev/audio.html`.

```bash
make test
```

runs the Go tests (with the race detector) and the rules/AI tests in Node.

```bash
make screenshots
```

regenerates the images in `docs/images/` (needs Playwright with Chromium).

## Licence

GPL-3.0, see [LICENSE](LICENSE). three.js (MIT) is bundled in
`web/vendor/` with its licence.
