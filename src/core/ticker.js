// One shared loop for every goo simulation on the page.
// Fixed timestep (1/120 s) so the physics behaves the same at 60, 120 or 144 Hz.
// The loop sleeps as soon as every simulation is at rest, and never runs in a hidden tab.

const STEP = 1 / 120;
const MAX_STEPS = 10;

const sims = new Set();
let raf = 0;
let last = 0;
let acc = 0;
let manual = false;

function frame(t) {
  raf = 0;
  const dt = last ? Math.min((t - last) / 1000, 0.1) : STEP;
  last = t;
  tick(dt);
}

function tick(dt) {
  acc += dt;
  let n = 0;
  while (acc >= STEP && n < MAX_STEPS) {
    for (const s of sims) if (s.awake && s.visible !== false) s.step(STEP);
    acc -= STEP;
    n++;
  }
  if (n === MAX_STEPS) acc = 0;
  let busy = false;
  for (const s of sims) {
    if (!s.awake || s.visible === false) continue;
    s.render();
    if (s.settled()) s.awake = false;
    else busy = true;
  }
  if (busy) request();
  else last = 0;
}

function request() {
  if (manual || raf || typeof document === 'undefined' || document.hidden) return;
  raf = requestAnimationFrame(frame);
}

export const ticker = {
  STEP,
  add(sim) {
    sims.add(sim);
    this.wake(sim);
  },
  remove(sim) {
    sims.delete(sim);
  },
  /** Wake a simulation (after a pointer event, a resize, a new value). */
  wake(sim) {
    sim.awake = true;
    request();
  },
  /**
   * Manual clock, for tests and frame-perfect recordings:
   * ticker.manual(true); ticker.advance(1000 / 30);
   */
  manual(on = true) {
    manual = on;
    if (on && raf) cancelAnimationFrame(raf), (raf = 0);
    if (!on) (last = 0), request();
  },
  advance(ms) {
    tick(ms / 1000);
  },
  get size() {
    return sims.size;
  },
};

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    last = 0;
    if (!document.hidden) for (const s of sims) if (s.awake) return request();
  });
}
