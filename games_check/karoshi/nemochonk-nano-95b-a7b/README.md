# KAROSHI 2026 — Clock Out (Mobile Edition)

An original, non-graphic indie puzzle-platformer inspired by the compact puzzles of the classic
**Karoshi** series. This 2026 HTML5 version is built for phones: choose an employee, customize the
outfit, and escape through eight increasingly complex office puzzles.

**Model folder:** `nemochonk-nano-95b-a7b`  
**Engine:** vanilla JavaScript + Canvas + SVG  
**Dependencies:** none; no build step

## Play

From this folder, start a local server:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080/` on a computer, or use the computer's LAN address from a phone on the
same Wi-Fi network. You can also open `index.html` directly on a desktop browser.

## Controls

| Action | Touch | Keyboard |
|---|---|---|
| Move | ◀ / ▶ buttons | Arrow keys or A / D |
| Jump | JUMP button | Space, W, or ↑ |
| Activate switch | ACTION button | E or Enter |
| Restart | RESTART button | R |
| Menu | MENU button | Escape |

## Features

- Eight single-screen puzzles: keys, switches, locked doors, moving platforms, and combined objectives.
- Character selection: **Salaryman, Engineer, Executive, Sailor**.
- Customization: outfit color, tie color, and hair style, saved in `localStorage`.
- Responsive portrait layout, large touch buttons, safe-area support, and reduced-motion support.
- Original SVG cover and app icon; no external images or copied game assets.
- Safe adaptation: the objective is to escape the office, not to depict realistic self-harm.

## Files

```text
index.html              menu and game shell
styles.css              responsive mobile styling
game.js                 physics, levels, input, drawing, and audio
assets/cover.svg        original menu artwork
assets/icon.svg         original app icon
manifest.webmanifest    installable-web-app metadata
RESEARCH.md             genre research and reference links
```
