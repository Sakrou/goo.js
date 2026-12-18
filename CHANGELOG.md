# Changelog

## 0.1.0 (unreleased)

First batch.

- Core: shared fixed-step loop, springs, materials (`gel`, `slime`, `honey`, `gum`), soft bodies, shaded metaball renderer.
- Elements: `<goo-button>`, `<goo-slider>`, `<goo-toggle>`, `<goo-card>`, `<goo-blob>`, `<goo-nav>`, `<goo-cursor>`.
- `goo-blob` jelly shading, ray marched in WebGL as one smooth 3D surface: three lights, clearcoat, velvet sheen, iridescence, a rolling swirl skin and ripples, finish tuned by the material (`shading="gel"` for the light look).
- `liquidTexture()` (smooth satin by default), `skinMap()`, `heightField()`.
- `transition()` and `transition.links()` for page transitions.
- Demo and playground, README previews, Claude Code plugin.
