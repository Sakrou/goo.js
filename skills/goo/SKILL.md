---
name: goo
description: Add gooey, physics-driven UI to a web project with goo.js (zero-dependency Web Components). Use when the user wants gooey, slimy, blobby, jelly, liquid, sticky, squishy or "goo" buttons, sliders, toggles, cards, blobs, nav selectors, cursors or page transitions, or names goo.js.
---

# goo.js

goo.js is a library of Web Components whose motion is a real simulation: springs, mass, surface tension, soft bodies and metaballs. No keyframes. It works in plain HTML, React, Vue, Svelte, Astro, anything that renders HTML.

The library files ship with this skill:

- `${CLAUDE_SKILL_DIR}/assets/goo.min.js`: classic script, exposes `window.Goo`
- `${CLAUDE_SKILL_DIR}/assets/goo.js`: ES module
- `${CLAUDE_SKILL_DIR}/references/api.md`: every attribute, event and method

Read `references/api.md` before using an attribute you are not sure of. Never invent attributes.

## Workflow

1. **Look at the project first.** Find how scripts are loaded (bundler and `package.json`, or plain `<script>` tags), the existing buttons, sliders, cards and nav, and the color tokens.
2. **Install, in this order of preference:**
   - The project has a `package.json` and goo.js is on npm: `npm i goo.js`, then `import 'goo.js'` once in the entry file.
   - Otherwise copy `${CLAUDE_SKILL_DIR}/assets/goo.min.js` (or `goo.js` for an ES module setup) into the project's static or vendor folder and load it once: `<script src="/vendor/goo.min.js" defer></script>`. Never hot-link a file from this skill's folder.
3. **Theme it with the project's colors**, once, in global CSS:
   ```css
   :root { --goo-color: <brand>; --goo-light: <lighter tint>; --goo-deep: <darker shade>; --goo-ink: <text on goo>; }
   ```
4. **Swap or wrap elements**, keeping behaviour: event handlers, `name` attributes, `aria-*`, form submission.
5. **Pick a material** that fits the brand: `gel` (default, balanced), `slime` (wobbly, sticky), `honey` (slow, no bounce), `gum` (snappy). Tune with `tension`, `mass`, `damping`, `stick`, `surface` only if asked.
6. **Check it in a browser**: hover, press, drag, keyboard (Tab, Enter, Space, arrows), and with `prefers-reduced-motion: reduce`.

## Elements

```html
<goo-button>Save</goo-button>
<goo-button href="/next">Next</goo-button>                 <!-- link -->
<form><goo-button type="submit">Send</goo-button></form>    <!-- submits -->

<goo-slider name="volume" min="0" max="100" value="40" show-value></goo-slider>
<goo-toggle name="dark" aria-label="Dark mode" checked></goo-toggle>

<goo-card style="width:320px;height:200px">any content</goo-card>
<goo-blob count="7" style="width:400px;height:400px"></goo-blob>

<goo-nav>
  <a href="/" aria-current="page">Home</a>
  <a href="/stats">Stats</a>
</goo-nav>

<goo-cursor hide-native></goo-cursor>                       <!-- once per page -->
```

```js
import { transition } from 'goo.js';          // or window.Goo.transition
await transition({ onCover: () => swapContent() });
transition.links('a[data-goo-transition]');   // multi-page sites, call on every page
```

Events: slider and toggle fire `input` and `change` and expose `value` / `checked`; nav fires `goo-select`. Slider and toggle are form-associated.

## Framework notes

- **React 18**: custom element events need a ref: `ref.current.addEventListener('change', ...)`. React 19 passes `onChange`-style props to custom elements directly. Boolean attributes: pass `show-value=""` or `checked={on || undefined}`.
- **Vue**: tell the compiler these are custom elements: `compilerOptions.isCustomElement = (tag) => tag.startsWith('goo-')`.
- **SSR (Next, Nuxt, Astro)**: import goo.js on the client only (`useEffect(() => { import('goo.js') }, [])`, `<script>` in Astro, a `.client` plugin in Nuxt). The tags render fine on the server and upgrade on load.

## Rules

- Elements size themselves from CSS: give `goo-blob` and `goo-card` a width and height, `goo-slider` a width.
- One `goo-cursor` per page at most, and only if the user wants a custom cursor. It is off on touch screens.
- `idle` on `goo-blob` makes it move forever: only when asked.
- Keep the user's accessibility: labels on toggles (`aria-label` or a `<label>`), real text in buttons.
- Do not wrap a native `<button>` inside `goo-button`: `goo-button` is the button.
- Reduced motion is handled by the library, do not add your own media query for it.
