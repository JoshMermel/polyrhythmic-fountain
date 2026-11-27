# polyrhythmic-fountain

A browser simulator for animating juggling fountains with arbitrary left- and right-hand rhythms (polyrhythms or arhythmic beat patterns). Try it live at **https://joshmermelstein.com/polyrhythmic-fountain/**.

It has zero external dependencies, no build step, and includes a web app manifest + service worker so you can install it to your home screen and use it offline.

![Polyrhythmic Fountain animating a 3:4 fountain with a 3D-IK juggler and live beat timeline](screenshot.png)

## Features

- **Arbitrary Beat Schedules**: Specify comma- or space-separated beat times for each hand within a measure length, or click any of the 30 preset ratios (`1:2` through `6:5`), **Randomize Nicely**, or **Randomize Arhythmically**.
- **Configurable Objects per Hand**: Defaults to a classic 4-ball fountain (`2 / 2`), and supports `1`–`6` objects independently in each hand (e.g. `3 / 2` or `3 / 3`).
- **3D-IK Juggler & Physics Scaling**: Animates each hand's exact throw/catch timing with true parabolic height ratios (`peak ∝ flightDuration²`), perceptually distinct colors (**By hand** or **Per ball**), and a speed slider.
- **Live Beat Timeline & Optional Sound**: An SVG measure strip below the canvas sweeps in sync with the juggler, with an optional Web Audio click track (musical fifth between Left and Right hands, muted by default).
- **Shareable URLs**: Syncs `?l=...&r=...&p=...` (and `lb`/`rb`) via `history.replaceState` without polluting Back history.

## Local Development & Tests

The app uses native ES modules with zero build step and zero runtime dependencies.

- **Run locally** (ES modules require HTTP rather than `file://`):
  ```sh
  python3 -m http.server 8000
  ```
- **Run tests** (requires Node 18+):
  ```sh
  npm test
  ```
