# How the goo works

No keyframes, no CSS easing curves. Every element is a small physics simulation, stepped by one shared loop.

## The loop

`src/core/ticker.js`

- One `requestAnimationFrame` loop for the whole page.
- Fixed step of 1/120 s with an accumulator, so the goo moves the same at 60, 120 or 144 Hz.
- Semi-implicit Euler integration: update the velocity from the forces, then the position from the new velocity. Stable at this step for every preset.
- A simulation reports `settled()` once its velocities and offsets are under a threshold. When every simulation is settled, the loop stops. Elements out of the viewport (IntersectionObserver) and hidden tabs cost nothing.

## Springs

`src/core/spring.js`

```
force = -tension × (x - target) - damping × v
v    += force / mass × dt
x    += v × dt
```

The damping ratio tells how it settles:

```
ratio = damping / (2 × sqrt(tension × mass))
```

| ratio     | feel |
|-----------|------|
| < 0.3     | jiggly, many bounces |
| 0.3 - 0.7 | wobbly, one or two bounces |
| ~ 1       | settles clean, no overshoot |
| > 1       | oozes back slowly |

## Soft bodies

`src/core/softbody.js`, used by `<goo-button>` and `<goo-card>`.

A ring of point masses sampled evenly around a rounded rectangle. On each point:

1. **Shape spring**: pulls toward its rest position (centre + rest offset × scale). That is the `tension`.
2. **Surface tension**: pulls toward the midpoint of its two neighbours. It smooths the outline and carries ripples around the ring. That is `surface`.
3. **Damping**: internal friction.
4. **Pointer**:
   - near the pointer, the rest position moves outward along the normal: the surface swells toward the pointer;
   - the pointer velocity drags the nearby surface along (viscous coupling): that is `stick`;
   - a press moves the rest position inward instead: a dent.

The body centre and its x/y scale are springs too. A press squashes the body (wider and flatter), the release lets it overshoot and jiggle.

The outline is drawn as a Catmull-Rom spline through the points: on a canvas with puffy shading (button) or as an SVG `clip-path` on real content (card).

## Metaballs

`src/core/field.js`, used by the slider, toggle, blob, nav and cursor.

Each primitive adds to a scalar field:

```
ball:     f += r² / d²            d = distance to the centre
capsule:  f += r² / d²            d = distance to the segment
```

Goo is wherever `f ≥ 1`. Two primitives close together sum up and merge; pulled apart, the field between them drops and a neck forms, thins and snaps. Surface tension without simulating a fluid.

### Shading

To light the goo like a glossy 3D gel, each pixel needs a normal, so it needs a distance to the edge.

`s = 1 / sqrt(f)` is exactly `d / r` for a single ball, so

```
e = (1 - s) / |∇s|
```

is the true distance to the edge for one ball, and a good estimate for merged ones. The gradient of `f` is computed analytically in the same loop.

A rounded bevel (a quarter circle of radius `bevel`) turns `e` into a height and a slope; the slope and the outward direction `-∇f` give the normal. Then:

- diffuse light from the top left (it leans toward the pointer on the blob),
- a tight specular highlight plus a broad soft one,
- a rim term `(1 - nz)²` tinted with `--goo-light`: it reads as light passing through the gel.

Anti-aliasing comes for free: alpha is `e + 0.5`, clamped, in pixels.

### Jelly shading (`goo-blob`)

The blob is a real 3D surface, ray marched in a WebGL fragment shader (`src/core/glfield.js`). Each ball or capsule is a 3D signed distance; they merge with an exponential smooth union (every shape blends with all its neighbours at once, same softness, any order), so the goo is one surface: no ball shows through, no crease where a thin neck meets the body. Every shape carries a weight (0..1) in the blend: drops, necks and the reach toward the pointer fade in and out instead of popping, so the surface never jumps between two frames. A piece pulled away keeps an explicit neck (a capsule from the centre) that thins as it stretches, then lets go. Each pixel marches straight down to the surface, takes the true normal there, and gets a candy material:

- three lights: a warm key from the top left, a neon rim from behind (it only catches the edges), a soft fill in `--goo-light` from below;
- a base layer with Lambert diffuse and GGX specular, a clearcoat varnish with Fresnel, a velvet sheen (Charlie distribution) at grazing angles, a touch of thin-film iridescence on the varnish edge;
- a room around it: brighter above, with a soft box reflected up and to the left;
- a skin: a tileable map of swirls (domain-warped noise) wrapped around the goo in 3D (triplanar), rotated with its position so it rolls (heavier goo, slower). It tints the body along a deep / mid / light ramp and roughens the hollows;
- ripples: shaking the goo displaces the surface with crossed waves, the damping calms them down;
- ACES filmic tone mapping, then sRGB.

The finish comes from the material. High surface tension gives a smooth varnish (honey: roughness 0.06, full clearcoat); low surface tension gives a matte velvet (gum: rough, strong sheen, little varnish). The mass sets the size of the swirls.

Full device resolution (up to 2×), about 2 ms a frame for a hero-sized blob. Without WebGL, or with `shading="gel"` set before the element connects, it falls back to the Canvas 2D gel. `src/core/jelly.js` is the same material on the CPU, for `Field.draw(…, { jelly })`.

### Cost

- The field is evaluated only inside the bounding box of the goo, plus last frame's box to erase it. The bound is exact: past `sqrt(Σ r²)` from every primitive, `f < 1`.
- Resolution is capped at 1.5× device pixels, and a big blob renders at about 30 000 pixels whatever its size: the shading is smooth, the browser scales it up.
- A blob that only breathes, with nobody around, renders one frame out of two.
- Pixels with `f < 0.4` exit early.

A 400 × 400 blob with 8 balls is about 1.3 M primitive evaluations per frame, a few ms on a laptop, and zero once it rests.

## Drips and trails

`src/core/drips.js`, the "gluiness" shared by every element.

- **Drip**: a drop beads under an edge and swells. Its neck is a spring whose rest length grows as the drop gets heavy. When it is full, or when a brusque move pulls it more than 16 px from its anchor, it lets go and falls under gravity (1500 px/s²) while it shrinks away and the neck pulls back into the edge. Drawn as metaballs (a ball and a thin capsule), so the neck pinches by itself.
- **Trail**: three droplets follow a point on softer and softer springs and sag under gravity with their speed. Each droplet only appears once it leaves the head, so at rest the shape is untouched.

The nav is the exception: its shapes are plain elements with animated `border-radius`, melted together by an SVG filter (Gaussian blur, then an alpha threshold `19a - 8`). Same physics, cheaper on a strip that never stops breathing. It adds squash and stretch on top: a jelly spring for the height, barely damped so it trembles when it stops, a snout on the leading side, two inner lumps that lean opposite ways when it wobbles and breathe slowly at rest.

### Drops on the 3D blob

`goo-blob` has its own drops (`src/core/droplets.js`), shaped as round cones (a radius at each end):

1. Bead: a bump swells under the goo, fed by it.
2. Sag: gravity pulls it down; it hangs by a cone-shaped neck, wide at the body, thin at the bead. The neck is viscous: its stiffness drops as it stretches, and it can hold at most half the full weight, so once the bead is heavy enough the fall always starts slow and runs away.
3. Pinch: the neck thins with length and snaps when it is a thread (or when a brusque move rips the bead off).
4. Fall: a teardrop stretched by its speed, a tiny satellite droplet from the thread, and the rest of the neck recoiling into the goo from exactly the shape it had.

Heavy, sticky goo (honey) forms and lets go more slowly.

## Element recipes

| Element | Simulation |
|---------|------------|
| button  | Soft body, 56 points, puffy canvas shading, drips while hovered |
| card    | Soft body, 72 points, clip-path, tilt springs, drips while hovered |
| slider  | Handle spring + trail + drips while held + fill capsule + rising value bubble |
| toggle  | Knob = head + trail; track color follows the real knob position |
| blob    | N balls on springs to anchors, a probe ball that reaches for the pointer, grab with a snapping distance, radial splash, drips from its lowest point, drawn past its box |
| nav     | DOM shapes melted by an SVG goo filter: jelly drop (squash, stretch, snout, breathing) + trail + spontaneous drips, liquid chrome texture |
| cursor  | Chain of 5 balls, each on a spring to the previous one |
| transition | Viscous columns under gravity, coupled to neighbours, drip bulbs on the leading columns |
