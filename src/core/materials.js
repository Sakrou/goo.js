// Materials: how the goo moves. Every component reads the same five numbers.
//
//   tension  spring stiffness, how hard the goo pulls back to its shape
//   mass     inertia, heavy goo is slow to start and slow to stop
//   damping  internal friction, low = jiggles for a long time
//   stick    how much the surface clings to the pointer
//   surface  surface tension, how strongly neighbours smooth each other
//
// Damping ratio = damping / (2 * sqrt(tension * mass)).
// Under 1 it overshoots and wobbles, 1 is critical, over 1 it oozes back.

export const materials = {
  // Balanced jelly. The default.
  gel: { tension: 260, mass: 1, damping: 14, stick: 1, surface: 0.5 },
  // Wobbly, very sticky, long jiggle.
  slime: { tension: 140, mass: 1.3, damping: 7, stick: 1.6, surface: 0.8 },
  // Heavy and slow, no bounce, stretches a lot before letting go.
  honey: { tension: 70, mass: 1.8, damping: 22, stick: 2.4, surface: 1 },
  // Snappy and elastic, bounces back fast.
  gum: { tension: 420, mass: 0.8, damping: 9, stick: 0.7, surface: 0.35 },
};

const KEYS = ['tension', 'mass', 'damping', 'stick', 'surface'];

/** Register your own material: defineMaterial('lava', { tension: 90, ... }) */
export function defineMaterial(name, props) {
  materials[name] = { ...materials.gel, ...props };
  return materials[name];
}

const reduce =
  typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

export function prefersReducedMotion() {
  return reduce.matches;
}

/** Resolve a material from an element: material="slime" tension="200" ... */
export function resolveMaterial(el) {
  const base = materials[el.getAttribute('material')] || materials.gel;
  const m = { ...base };
  for (const k of KEYS) {
    const v = parseFloat(el.getAttribute(k));
    if (Number.isFinite(v)) m[k] = v;
  }
  m.mass = Math.max(0.05, m.mass);
  m.tension = Math.max(1, m.tension);
  if (reduce.matches) {
    // Same end states, no wobble and no deformation.
    m.tension = 600;
    m.damping = 2 * Math.sqrt(600 * m.mass);
    m.stick = 0;
  }
  return m;
}

export const MATERIAL_ATTRS = ['material', ...KEYS];
