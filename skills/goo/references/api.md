# API

Every element is a standard custom element. Import the library once and use the tags anywhere: plain HTML, React, Vue, Svelte, Astro.

```js
import 'goo.js';                         // registers every element
import { transition, materials } from 'goo.js';
```

## Shared attributes

Every element accepts the material attributes. A preset sets all five numbers; any attribute you add overrides one of them.

| Attribute  | Type   | Default | What it does |
|------------|--------|---------|--------------|
| `material` | string | `gel`   | `gel`, `slime`, `honey`, `gum`, or one you defined |
| `tension`  | number | preset  | Spring stiffness. How hard the goo pulls back to its shape |
| `mass`     | number | preset  | Inertia. Heavy goo is slow to start and slow to stop |
| `damping`  | number | preset  | Internal friction. Low values jiggle for a long time |
| `stick`    | number | preset  | How much the surface clings to the pointer. `0` turns it off |
| `surface`  | number | preset  | Surface tension. How strongly neighbouring points smooth each other |
| `color`    | color  | `--goo-color` | Body color of the goo, any CSS color |

They are also JS properties: `el.tension = 300`, `el.material = 'honey'`.

`el.refresh()` re-reads the CSS custom properties after a theme change.

## Theming

Plain CSS custom properties, inherited like any other:

```css
:root {
  --goo-color: #FF168D;   /* body */
  --goo-light: #F5A5D1;   /* rim light and glow */
  --goo-deep:  #F50091;   /* shadow side */
  --goo-ink:   #09090B;   /* text on the goo */
}
```

Element specific: `--goo-track` (slider track), `--goo-off` (toggle track when off), `--goo-knob` (toggle knob), `--goo-surface` (card background).

Every element exposes its canvas as `::part(goo)`, plus the parts listed below.

## `<goo-button>`

```html
<goo-button>Save</goo-button>
<goo-button href="/next" material="gum">Next</goo-button>
<form><goo-button type="submit">Send</goo-button></form>
```

| Attribute  | Default        | |
|------------|----------------|-|
| `radius`   | `0.42 × height`| Corner radius, px |
| `href`     |                | Acts as a link |
| `type`     | `submit`       | Inside a form: `submit`, `reset` or `button` |
| `disabled` |                | |

Drops bead under it while hovered. Keyboard: Enter and Space. Role `button` (or `link` with `href`). Parts: `goo`, `label`, `drips`.

## `<goo-slider>`

```html
<goo-slider name="volume" min="0" max="100" step="1" value="40" show-value></goo-slider>
```

| Attribute    | Default | |
|--------------|---------|-|
| `min`, `max` | `0`, `100` | |
| `step`       | `0` (continuous) | |
| `value`      | middle  | |
| `show-value` |         | A bubble with the value rises while dragging |
| `format`     | `{v}`   | Bubble text, e.g. `{v}%` |
| `name`       |         | Form field name (form-associated) |

Property `value`. Events `input` (while dragging) and `change` (on release). Keyboard: arrows, Page Up/Down, Home, End. Role `slider` with `aria-valuenow`. Parts: `goo`, `track`, `value`.

## `<goo-toggle>`

```html
<goo-toggle name="dark" checked aria-label="Dark mode"></goo-toggle>
```

| Attribute  | Default | |
|------------|---------|-|
| `checked`  |         | |
| `value`    | `on`    | Form value when checked |
| `name`     |         | Form field name |
| `disabled` |         | |

Property `checked`, method `toggle()`. Events `input` and `change`. Keyboard: Space and Enter. Role `switch`. Parts: `track`, `knob`.

## `<goo-blob>`

```html
<goo-blob count="7" idle style="width:400px;height:400px"></goo-blob>
```

| Attribute | Default | |
|-----------|---------|-|
| `count`   | `7`     | Number of metaballs, 2 to 16 |
| `idle`    |         | Breathes on its own. Off by default: nothing moves unless you touch it |
| `shading` | `jelly` | `jelly`: a real 3D surface in WebGL, candy material with varnish, velvet sheen, rolling swirls and ripples, tuned by the material. `gel` (set it in the HTML): the Canvas 2D gel of the other components, also the fallback without WebGL |

Method `splash(x, y, force = 1)`: throw the goo outward from a point (element coordinates). Method `drip(n = 1)`: make drops bead under it. Grab and pull with the pointer; a quick tap splashes. With `idle`, drops also bead on their own.

The goo is drawn on a canvas larger than the element, so it can spill past its box without being cut.

## `<goo-card>`

```html
<goo-card style="width:320px;height:200px">
  <h3>Title</h3>
  <p>Any content.</p>
</goo-card>
```

| Attribute | Default | |
|-----------|---------|-|
| `radius`  | `26`    | Corner radius, px |
| `tilt`    | `7`     | Max tilt, degrees |

The outline is a soft body applied as `clip-path`, 9 px inside the element so it can swell outward. Drops bead under it while hovered. Parts: `body`, `gloss`, `drips`.

## `<goo-nav>`

```html
<goo-nav>
  <a href="/" aria-current="page">Home</a>
  <a href="/roster">Roster</a>
  <a href="/stats">Stats</a>
</goo-nav>
```

The current item is the first child matching `[data-goo-active]`, `[aria-current=page]` or `.active`, else the first one.

| Attribute  | |
|------------|-|
| `no-hover` | The drop does not follow the hovered item |
| `no-drip`  | No drops beading under it |
| `still`    | No breathing and no spontaneous drops: the loop sleeps at rest |

| `texture`  | `none` for a plain color. Default: a generated liquid chrome texture |

It is built like a hand-made CSS goo: plain shapes (drop, trailing droplets, hanging drops and their necks) melted by an SVG blur + threshold filter, filled with `--goo-texture` under a pink veil `--goo-veil` (default `rgba(255,128,196,.8)`). Use your own image with `--goo-texture: url(my-texture.webp)`.

The drop is alive by default: it breathes and drops bead under it every few seconds, like a real drop of goo. It starts from where the previous page left it (give the nav an `id` if a page has several).

Method `select(item)`. Event `goo-select` with `detail: { item, index }`. The item under the drop gets `[data-goo-on]` (styled with `--goo-ink`).

## `<goo-cursor>`

```html
<goo-cursor hide-native></goo-cursor>
```

| Attribute     | Default | |
|---------------|---------|-|
| `size`        | `11`    | Radius of the head, px |
| `hide-native` |         | Hides the system cursor while connected |
| `magnet`      | links, buttons, goo elements | CSS selector of things it leans toward |

Disabled on touch screens (`pointer: coarse`).

## `transition()`

```js
import { transition } from 'goo.js';

await transition({
  onCover: async () => { await swapContent(); }, // runs while the screen is covered
  color: '#FF168D',   // default: --goo-color on <html>
  viscosity: 1,       // 0.5 runny ... 2 thick
});
```

Between pages of a multi-page site, call on every page:

```js
transition.links('a[data-goo-transition]');
```

It pours on click, navigates while covered, and slides off on the next page.

## Liquid chrome texture

```js
import { liquidTexture } from 'goo.js';

const url = await liquidTexture({ scale: 2, warp: 1.4, octaves: 3, relief: 1.1, seed: 13 });
el.style.setProperty('--goo-texture', `url(${url})`);
```

Domain-warped fractal noise, lit like embossed metal, tileable, generated once (about 50 ms) and cached. Parameters: `width`, `height` (tile, px), `scale` (bigger swirls when lower), `warp` (0 clouds, ~1.5 satin, 3+ crumpled marble), `octaves`, `relief`, `shine`, `seed`, `low` / `high` (height range from fold to crest), `light`, `color`, `deep` (hex colors).

## Materials

```js
import { materials, defineMaterial } from 'goo.js';

defineMaterial('lava', { tension: 90, mass: 2.4, damping: 20, stick: 2, surface: 1.2 });
// <goo-blob material="lava">
```

Missing numbers fall back to `gel`.

## Low level

For your own gooey things:

| Export      | |
|-------------|-|
| `ticker`    | The shared loop. `ticker.add(sim)`, `ticker.wake(sim)`, `ticker.manual(true)` + `ticker.advance(ms)` for tests and recordings |
| `GLField`   | WebGL ray-marched jelly renderer, same `draw(prims, palette, { light, jelly })`. `GLField.create(canvas)` returns `null` without WebGL |
| `Field`     | Metaball renderer: `new Field(canvas).resize(w, h)`, `.draw(prims, palette, { bevel, shade, light, jelly })`. `jelly: { rough, clear, sheen, iri, skin, size, x, y, wobble, t, r }` switches to the candy material |
| `SoftBody`  | Ring of point masses: `.shape(w, h, r)`, `.step(dt, material)`, `.path(Path2D)` |
| `Spring`, `Spring2` | Damped springs, 1D and 2D |
| `GooElement` | Base class of every element |

A simulation is any object with `step(dt)`, `render()`, `settled()`. See [PHYSICS.md](PHYSICS.md).

## Accessibility

- Real roles, keyboard support and focus rings on every control.
- `prefers-reduced-motion: reduce`: every element keeps working with the same end states, without wobble or deformation. Transitions become a plain cut.
- Slider and toggle are form-associated: they submit with their form like native inputs.
