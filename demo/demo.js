import { materials, transition } from '../src/index.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// Links with href="#" only pick things, they never jump to the top.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href="#"]');
  if (a) e.preventDefault();
});

// Goo cursor, two switches kept in sync.
const toggles = [$('#cursorToggle'), $('#cursorToggle2')];
let cursor = null;
for (const t of toggles)
  t.addEventListener('change', () => {
    for (const o of toggles) if (o !== t) o.checked = t.checked;
    if (t.checked && !cursor) {
      cursor = document.createElement('goo-cursor');
      cursor.setAttribute('hide-native', '');
      document.body.append(cursor);
    } else if (!t.checked && cursor) {
      cursor.remove();
      cursor = null;
    }
  });

// Pour.
const pour = () => transition({ onCover: () => new Promise((r) => setTimeout(r, 280)) });
$('#pour').addEventListener('click', pour);
$('#pour2').addEventListener('click', pour);

// Copy the npm line.
$('#npmLine').addEventListener('click', (e) => {
  navigator.clipboard?.writeText('npm i goo.js');
  e.target.textContent = 'copied';
  setTimeout(() => (e.target.textContent = 'npm i goo.js'), 1200);
});

// Header nav follows the section in view.
const menu = $('.menu');
const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const a = $$('a', menu).find((a) => a.getAttribute('href') === '#' + e.target.id);
      if (a && !a.hasAttribute('data-goo-active')) menu.select(a);
    }
  },
  { rootMargin: '-45% 0px -50% 0px' }
);
for (const id of ['bench', 'materials', 'playground', 'install']) io.observe(document.getElementById(id));

// Materials.
const words = {
  gel: 'Balanced jelly, the default.',
  slime: 'Wobbly, very sticky, long jiggle.',
  honey: 'Heavy and slow, oozes back without a bounce.',
  gum: 'Snappy and elastic, bounces back fast.',
};
const zeta = (m) => m.damping / (2 * Math.sqrt(m.tension * m.mass));
$('#mats').innerHTML = Object.entries(materials)
  .map(
    ([name, m]) => `<div class="mat">
  <h3>${name}</h3>
  <goo-blob material="${name}" count="5"></goo-blob>
  <dl>${['tension', 'mass', 'damping', 'stick', 'surface'].map((k) => `<dt>${k}</dt><dd>${m[k]}</dd>`).join('')}
  <dt>ratio</dt><dd>${zeta(m).toFixed(2)}</dd></dl>
  <p>${words[name] || ''}</p>
</div>`
  )
  .join('');

// Same kick for every material, so the difference shows.
$('#shake').addEventListener('click', () => {
  for (const b of $$('.mat goo-blob')) b.splash(b.offsetWidth / 2, b.offsetHeight * 0.95, 1.2);
});

// Playground.
const KEYS = ['tension', 'mass', 'damping', 'stick', 'surface'];
const state = { c: 'button', m: 'gel', over: {}, color: '' };
const live = $('#pgLive'), code = $('#pgCode');
const sliders = Object.fromEntries(KEYS.map((k) => [k, $(`goo-slider[name=${k}]`)]));
const tpl = {
  button: (a) => `<goo-button${a}>Press me</goo-button>`,
  slider: (a) => `<goo-slider${a} value="40" show-value></goo-slider>`,
  toggle: (a) => `<goo-toggle${a}></goo-toggle>`,
  blob: (a) => `<goo-blob${a} count="7"></goo-blob>`,
  card: (a) => `<goo-card${a}>\n  <strong>Soft card</strong>\n</goo-card>`,
};

function attrs() {
  let s = state.m !== 'gel' ? ` material="${state.m}"` : '';
  for (const k of KEYS) if (k in state.over) s += ` ${k}="${state.over[k]}"`;
  if (state.color) s += ` color="${state.color}"`;
  return s;
}

function current() {
  return { ...materials[state.m], ...state.over };
}

function paint() {
  const html = tpl[state.c](attrs());
  live.innerHTML = html;
  code.textContent = html;
  const m = current();
  const z = zeta(m);
  $('#zeta').textContent = z.toFixed(2);
  $('#zetaWord').textContent = z < 0.3 ? 'jiggly' : z < 0.7 ? 'wobbly' : z < 1.05 ? 'settles clean' : 'oozes';
}

function syncSliders() {
  const m = current();
  for (const k of KEYS) sliders[k].value = m[k];
}

$('#pgPick').addEventListener('goo-select', (e) => {
  state.c = e.detail.item.dataset.c;
  paint();
});
$('#pgMat').addEventListener('goo-select', (e) => {
  state.m = e.detail.item.dataset.m;
  state.over = {};
  syncSliders();
  paint();
});
for (const k of KEYS)
  sliders[k].addEventListener('input', () => {
    state.over[k] = sliders[k].value;
    const el = live.firstElementChild;
    el?.setAttribute(k, sliders[k].value);
    const m = current();
    const z = zeta(m);
    $('#zeta').textContent = z.toFixed(2);
    $('#zetaWord').textContent = z < 0.3 ? 'jiggly' : z < 0.7 ? 'wobbly' : z < 1.05 ? 'settles clean' : 'oozes';
    code.textContent = tpl[state.c](attrs());
  });
$('#pgColor').addEventListener('input', (e) => {
  state.color = e.target.value;
  live.firstElementChild?.setAttribute('color', state.color);
  code.textContent = tpl[state.c](attrs());
});
$('#copy').addEventListener('click', () => {
  navigator.clipboard?.writeText(code.textContent);
  const b = $('#copy');
  b.textContent = 'Copied';
  setTimeout(() => (b.textContent = 'Copy'), 1200);
});

syncSliders();
paint();
