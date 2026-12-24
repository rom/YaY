# Playing YaY – Yet another Yatzi

This guide covers playing the game. For building, configuring and running
the server see [INSTALL.md](INSTALL.md); for how it is built see
[DESIGN.md](DESIGN.md).

## Starting

Open the game in a browser (by default <http://localhost:8080/>). The first
time, a short intro film plays; click or press any key to skip it. The
title screen offers:

| Menu | What it does |
|------|--------------|
| **Campaign** / **Continue campaign** | 40 levels in eight venues, with bosses, XP, stamina and strength |
| **Quick game** | any rule set, 1–4 players at the same screen plus 0–3 computer opponents |
| **Demo** | computer players play each other; any key or tap returns to the menu |
| **Top 10** | the best scores, per difficulty and rule set |
| **Settings** | language, difficulty, view, theme, dice, sound, key bindings… |
| **Help** | the built-in manual: basics, all rule sets, controls, campaign, difficulty |
| **Exit to arcade** | only when running inside the Arcade launcher |

To switch between English and Swedish, click a flag in the top-right corner
of any menu, or use **Settings → General → Language**. The choice is
saved in the browser; until then the
browser's language decides, or `-lang` if the game does not have it. If you leave the title screen alone, the demo
starts by itself after 60 seconds (configurable, or off).

## A turn

1. Press **Roll** (Space). The dice tumble onto the table.
2. Tap or click dice to **hold** them (keys 1–6). Held dice move to the
   front row and glow. Tap again to release.
3. Roll again – up to three rolls in total (Maxi Yatzy saves unused rolls
   for later turns).
4. Pick a box on the score pad. Grey numbers show what every free box
   would score with the dice on the table; the best one is green. A box
   that would score 0 needs a second click to cross it out.

The game ends when all boxes are filled; the highest total wins.

## Rule sets

| Rule set | Dice | Boxes | Special |
|----------|------|-------|---------|
| Yatzy (Nordic) | 5 | 15 | combinations score the dice used; 50 bonus at 63 |
| Yahtzee (American) | 5 | 13 | fixed 25/30/40 for full house and straights; 35 bonus; 100 per extra Yahtzee; Joker rules |
| Maxi Yatzy | 6 | 20 | three pairs, castle, tower, full straight, Maxi Yatzy 100; saved rolls; 100 bonus at 84 |
| Forced Yatzy | 5 | 15 | boxes must be filled top to bottom |
| Triple Yatzy | 5 | 45 | three columns worth ×1, ×2 and ×3 |
| Generala | 5 | 11 | straight 20, full 30, poker 40, generala 50, double generala 100; +5/+10 when made on the first roll |

The in-game help (F1) lists every box of every rule set with its exact
scoring, generated from the rules engine itself.

## Controls

All keys can be changed under **Settings → Controls**. Defaults:

| Key | Action |
|-----|--------|
| Space / R | roll |
| 1 – 6 | hold / release die 1–6 |
| ← → | move the dice cursor |
| ↑ ↓ | move the cursor on the score pad |
| Tab | switch between dice and score pad |
| Enter | score the selected box (or hold the selected die) |
| H | hold / release the selected die |
| E | extra roll (costs stamina) |
| + / − | nudge the selected die (costs strength) |
| Q | hint |
| V | 2D / 3D view |
| C | show / hide the score pad |
| M | sound on / off |
| F1 / ? | help |
| Esc / P | pause menu |

**Touch and mouse:** tap dice, the Roll button and score-pad boxes. The
buttons in the top bar open the menu, hints, 2D/3D, sound, help and the
score pad (useful on small phones).

**Gamepad** (standard mapping): A roll, B hold, X extra roll, Y 2D/3D,
d-pad / left stick move, LB/RB nudge, RT confirm, LT switch dice/score pad,
Start pause, Back score pad.

## Campaign

Forty levels in eight venues – living room, café, garden, bar, lounge,
club, rooftop terrace and casino – five levels each, with venue-specific
rule sets, opponents and music. Every tenth level is a boss. Win by
finishing with the highest score at the table; that unlocks the next
level. Stars: one for a win, two for a win by 25+, three for also hitting a
great score for the rule set.

**Progression.** Every game earns XP (more on higher difficulties, for
wins, bosses and Yatzies), and XP raises your rank from *Rookie roller* to
*Yatzimaster*. Every won level raises **stamina** and **strength**, bosses
the most:

* **Stamina** – when your rolls are used up, spend 10 stamina for an extra
  roll (E or the ⚡ button).
* **Strength** – spend 10 strength to nudge one die one pip up or down
  (+/− or the 💪 button, then the arrows above the dice).

Both pools refill at the start of each game. Progress is kept per
difficulty in the browser (localStorage).

## Difficulty

| Level | Computer players |
|-------|------------------|
| Super easy | many mistakes; hints on |
| Easy | plan one roll ahead, slip now and then; hints on |
| Normal | good club players |
| Hard | plan the whole turn, rarely err |
| Super hard | near-perfect expected-value play |
| Insane | perfect play plus a sneaky fourth roll every third turn |

In the campaign the opponents also sharpen as the levels go by, and bosses
play one notch above the chosen difficulty.

## Views, themes and settings

* **2D / 3D** (V): the 2D view draws illustrated dice on the venue's table;
  the 3D view uses WebGL with a real dice tray, lighting and shadows. You
  can switch at any time, even mid-roll.
* **Themes:** classic score pad, midnight, neon, oak & brass, pastel and
  high contrast. **Dice:** ivory, classic white, casino ruby, onyx & gold,
  sapphire, jade, walnut and neon, with pips or numbers. **Table cloth:**
  the venue's or your own colour.
* **Quality:** *high* renders up to 4K, *medium* and *low* render fewer
  pixels for slow devices. *Reduce motion* switches off UI animation.
* **Game speed**, **hints**, **film sequences**, **speech bubbles** and the
  **idle demo** can be set under General.

## Top 10

Finished campaign levels and quick games are submitted to the server's
top-10 lists (per difficulty, rule set and mode). Demo games never count.
When the server cannot be reached, scores are kept in the browser and the
list says so.

## Phones, tablets and TVs

The layout adapts to the screen: in landscape the score pad sits on the
right, in portrait at the bottom (hide it with ▤ or C to get a bigger
table). Text and buttons scale with the screen, from a 360 px phone to a
4K TV; on a TV use a keyboard or gamepad. The game can be added to the home
screen and runs full screen.

## In the Arcade launcher

Inside the [Arcade launcher](https://github.com/rom/arcadelauncher) the
game starts without the intro and the menus get an **Exit to arcade**
entry. Holding Esc also leaves (the launcher shows a ring while you hold);
a short press of Esc still opens the pause menu. Scores appear in the
arcade's hall of fame.
