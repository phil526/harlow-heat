# Harlow Heat

An original 80s-style side-scrolling beat 'em up with a BMX ride between streets.

**Play:** https://phil526.github.io/harlow-heat/ (works on PC, phone and iPad; turn phones sideways)

## Controls

| | Keyboard 1 | Keyboard 2 | Controller |
|---|---|---|---|
| Move | W A S D | Arrows | Stick / D-pad |
| Attack | J | Z or , | X / Square |
| Jump | K | X or . | A / Cross |
| Special | L | C or / | B / Circle |
| Dash | Left Shift / U | Right Shift / V | LB / L1 |
| Pause | Space | Enter | Start |

On a touch screen the buttons appear on the first touch.

## Building

`npm install`, then `node build.mjs`. That writes `index.html` (the page GitHub Pages serves) and `dist/`.
Source is in `src/`, sprites in `assets/`, original art sheets in `art/`, processed sound in `audio/out/`.
