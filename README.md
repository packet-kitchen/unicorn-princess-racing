# 🦄👑 Unicorn Princess Racing

A gentle, storybook-style racing game for young children (ages 5-8).
Players steer a princess riding a unicorn through magical tracks using only **left** and **right** controls.

## ▶️ Play the Game

Open **`play.html`** in any web browser (or visit `/play.html` on the GitHub Pages site).

- **Pick a princess** (4 characters, each with her own unicorn)
- **Pick a track** (Candy Canyon, Rainbow Falls, Enchanted Forest, Castle in the Clouds)
- **Race 3 laps** against 3 friendly rivals

### Controls

| Action | Keyboard | Touch |
|--------|----------|-------|
| Steer left | `←` or `A` | Big left button |
| Steer right | `→` or `D` | Big right button |
| Sound on/off | — | 🔊 button in the HUD |

The unicorn runs automatically — no accelerate or brake needed.
Stay on the road to keep your speed up, and grab **⭐ stars** for a rainbow boost.

### Game features

- Mario Kart–style chase camera with a rear-view princess and unicorn
- Perspective road, scenery, items, and rivals that shrink toward the horizon
- 3 laps per race with checkered finish lines and a live position indicator
- Progress bar showing all racers' positions at a glance
- Gentle rubber-band AI keeps races close and fun
- Off-road slowdown with a friendly "steer back" hint (never punishing)
- Countdown, lap flashes, confetti victory podium, and stars earned
- WebAudio sound effects with a mute toggle (no audio files needed)
- Works on desktops, tablets, and phones

### Development

Pure HTML/CSS/JS — no build step, no dependencies.

```
node test/sim-test.js       # physics and camera projections
node test/render-smoke.js   # execute the real game loop with a validating canvas stub
```

Files: `play.html` (screens), `js/shared.js` (constants + track/camera math), `js/game.js` (engine), `css/game.css` (game styles).

## 🎨 Mockup Screens

This repository contains HTML/CSS mockups of the proposed game screens:

| Screen | File | Description |
|--------|------|-------------|
| Title | `01-title.html` | Welcome screen with start button |
| Character Select | `02-character.html` | Choose from 4 princesses and their unicorns |
| Track Select | `03-track.html` | Pick from 4 magical race tracks |
| Race | `04-race.html` | Main gameplay with HUD and steering controls |
| Results | `05-results.html` | Victory podium with confetti and stars |

Open `index.html` for a gallery view of all screens.

## 🎮 Controls Philosophy

- **Only two inputs**: left and right
- No accelerate/brake — the unicorn runs automatically
- Large on-screen buttons for tablets/touch devices
- Arrow key support for desktop browsers

## ✨ Design Style

**Storybook** — soft pastel watercolors, magical forests, fairy tale aesthetics.
Features floating clouds, sparkles, rainbows, and rounded friendly typography.

## 🚀 Viewing the Mockups

These mockups are best viewed via GitHub Pages (see repository settings),
or by opening the HTML files directly in any web browser.
