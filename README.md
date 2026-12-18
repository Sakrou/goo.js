<p align="center">
  <img src="assets/logo.svg" width="72" alt="">
</p>

<h1 align="center">goo.js</h1>

<p align="center">
  Interfaces that stick to your fingers.<br>
  Buttons, sliders, cards, cursors and page transitions made of goo, moved by springs, mass and surface tension.<br>
  <b>Not a single keyframe.</b>
</p>

<p align="center">
  <img src="assets/previews/blob.gif" width="560" alt="A glossy pink blob reaching for the cursor, pulled and splashed">
</p>

<p align="center">
  Zero dependencies · Web Components · ~20 KB gzipped · MIT
</p>

---

## Why

Most "gooey" effects are a blur filter and a keyframe. They look the same every time and they do not react to you.

goo.js runs a small physics simulation for every element. A button is a ring of 56 point masses held by springs and surface tension. A slider handle is a drop on a spring with a droplet trailing behind. A blob is a field of metaballs, lit per pixel like a varnished candy: three lights, clearcoat, velvet sheen, swirls that roll as it moves. They swell toward your pointer, get dragged by it, squash when pressed, stretch, neck, drip and snap back.

Everything sleeps the moment it comes to rest, except the nav drop, which breathes like a real one (`still` turns that off).

## Install

```bash
npm i goo.js
```

```js
import 'goo.js'; // registers every element
```

Or one script tag, no build step:

```html
<script src="https://unpkg.com/goo.js/dist/goo.min.js"></script>
```

Or with [Claude Code](#claude-code): `/plugin marketplace add sakrou/goo.js`.

## Use

```html
<goo-button>Press me</goo-button>
<goo-slider value="40" show-value></goo-slider>
<goo-toggle aria-label="Dark mode"></goo-toggle>
```

Theme it with four CSS variables:

```css
:root {
  --goo-color: #FF168D; /* body */
  --goo-light: #F5A5D1; /* rim light */
  --goo-deep:  #F50091; /* shadow side */
  --goo-ink:   #09090B; /* text on the goo */
}
```

## Elements

| | |
|---|---|
| <img src="assets/previews/button.gif" width="360" alt="goo-button"> | **`<goo-button>`**<br>A soft body. Swells toward the pointer, gets dragged by its motion, squashes on press, jiggles on release. Works as a button, a link (`href`) or a form submit. |
| <img src="assets/previews/slider.gif" width="360" alt="goo-slider"> | **`<goo-slider>`**<br>The handle is a drop on a spring, a lighter droplet trails it. With `show-value`, a bubble rises out of the handle with the number in it. Form-associated. |
| <img src="assets/previews/toggle.gif" width="360" alt="goo-toggle"> | **`<goo-toggle>`**<br>A fast head and a slow tail: the knob stretches across the track and pulls itself back into a ball. The track color follows the real knob position. |
| <img src="assets/previews/card.gif" width="360" alt="goo-card"> | **`<goo-card>`**<br>Your content with a living edge: the outline is a soft body used as a `clip-path`. Tilts on springs, ripples when pressed. |
| <img src="assets/previews/nav.gif" width="360" alt="goo-nav"> | **`<goo-nav>`**<br>Wrap your links. A living drop of liquid chrome: it stretches with speed, grows a snout, trembles when it stops, drags a trail of droplets and drips. It starts from where the last page left it. The texture is generated, every parameter is yours (`liquidTexture()`). |
| <img src="assets/previews/cursor.gif" width="360" alt="goo-cursor"> | **`<goo-cursor>`**<br>A chain of metaballs on springs. Stretches with speed, leans toward anything clickable, squashes on click. Off on touch screens. |
| <img src="assets/previews/transition.gif" width="360" alt="goo transition"> | **`transition()`**<br>Viscous columns pour over the screen under gravity, you swap the content while covered, the goo slides off. `transition.links()` does it between pages. |
| <img src="assets/previews/blob.gif" width="360" alt="goo-blob"> | **`<goo-blob>`**<br>Metaballs with a real candy material: varnish, sheen, rolling swirls, ripples when shaken. Honey shines, gum is matte. Reaches for the pointer. Grab a piece and pull: it necks and snaps. Tap to splash. |

## Materials

Five numbers decide how goo moves. Pick a preset, override any of them with an attribute.

```html
<goo-button material="honey">Slow</goo-button>
<goo-button material="gum" damping="5">Bouncy</goo-button>
```

| material | tension | mass | damping | stick | surface | feel |
|----------|--------:|-----:|--------:|------:|--------:|------|
| `gel`    | 260 | 1   | 14 | 1   | 0.5  | balanced, the default |
| `slime`  | 140 | 1.3 | 7  | 1.6 | 0.8  | wobbly, very sticky |
| `honey`  | 70  | 1.8 | 22 | 2.4 | 1    | slow, no bounce, stretches far |
| `gum`    | 420 | 0.8 | 9  | 0.7 | 0.35 | snappy and elastic |

```js
import { defineMaterial } from 'goo.js';
defineMaterial('lava', { tension: 90, mass: 2.4, damping: 20, stick: 2 });
```

## Demo and playground

```bash
git clone https://github.com/sakrou/goo.js && cd goo.js
npm install
npm run dev        # http://localhost:5190/demo/
```

The playground tunes every number live and gives you the snippet to paste.

## Docs

- [API](docs/API.md): every element, attribute, event and method
- [Physics](docs/PHYSICS.md): how the springs, soft bodies and shaded metaballs work
- [Contributing](CONTRIBUTING.md): how a new element is made, from idea to GIF

## Claude Code

This repository is also a Claude Code plugin. It teaches Claude how to add goo.js to any project: install, theme with your colors, swap your buttons and sliders, keep your forms and accessibility working.

```
/plugin marketplace add sakrou/goo.js
/plugin install goo@goo-js
```

Then ask: *"make the buttons on my landing page gooey"*.

## Accessibility and performance

- Real roles, keyboard support and focus rings. Slider and toggle submit with their form.
- `prefers-reduced-motion`: same end states, no wobble. Transitions become a plain cut.
- One shared loop at a fixed 120 Hz step. It stops when everything rests, skips elements out of view and hidden tabs.
- Metaballs are computed in 8 px tiles inside the goo's bounding box: empty tiles are skipped, tiles deep inside are filled at once, only the edges are shaded per pixel. Big blobs render at a capped resolution.

## Browser support

Evergreen browsers: Chrome, Edge, Firefox, Safari 16.4+. Needs Custom Elements, Shadow DOM, `ElementInternals` (forms only) and `clip-path: path()` (card).

## License

[MIT](LICENSE) © Sakrou
