// Controllers: reading one, where its stick aims, and the names and shapes of
// its buttons. What each button does is in main.js ("controller").
import * as C from './config.js';
import { text, FONT } from './render.js';

// Standard layout: 0 bottom face button (✕ / A), 1 right (○ / B), 2 left (□ / X),
// 4 to 7 L1, R1, L2, R2, 9 Options / Menu, 12 to 15 the d-pad.
export const CONFIRM = 0, BACK = 1, OPTIONS = 9;
export const PLACE = [0, 2, 4, 5, 6, 7];        // any of these drops a ramp
const DPAD = { 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const DEAD = 0.25;                              // less than this is a resting stick
const AIM_DEAD = 0.12, AIM_FULL = 0.92;         // aiming: below, the middle; above, the edge of the screen
const DPAD_REACH = 0.6;                         // the d-pad aims at nine spots, this far out
const PUSH = 0.5, LET_GO = 0.35;                // in menus: how far counts as a push, and as let go
const REPEAT_WAIT = 350, REPEAT = 120;          // ms, moving through menus with a direction held

function stickDir(x, y, was) {
  const ax = Math.abs(x), ay = Math.abs(y), len = Math.hypot(x, y);
  if (len < (was ? LET_GO : PUSH)) return null;
  const d = ax > ay ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
  // near a diagonal, keep the direction already pushed, so one push is one move
  if (was && d !== was && (len < PUSH || Math.max(ax, ay) < 1.7 * Math.min(ax, ay))) return was;
  return d;
}

// The controller in use: the last one with a button down or a stick moved, else the first. A browser can
// list one controller twice, the first a copy that never changes.
let padIndex = null;
const lastAxes = {};
function activePad() {
  let pads = [];
  try { pads = [...(navigator.getGamepads?.() || [])].filter(p => p?.connected); } catch { /* not allowed here */ }
  // A stick counts when it moves, not where it rests (one can rest off-centre).
  const used = pads.find(p => p.buttons.some(b => b.pressed)
    || p.axes.some((a, i) => Math.abs(a - (lastAxes[p.index]?.[i] ?? a)) > 0.5));
  for (const p of pads) if (!lastAxes[p.index] || p === used) lastAxes[p.index] = [...p.axes];
  if (used) padIndex = used.index;
  return pads.find(p => p.index === padIndex) || pads[0] || null;
}

export const pad = {
  on: false,               // the controller is what the player last used
  id: '', family: 'xbox', standard: true, connected: false,
  x: 0, y: 0,              // aiming, -1..1 across the screen and down it
  held: [], stick: null, nextRepeat: 0, waitLetGo: false,

  setId(id) {
    pad.id = id;
    // Xbox first: "Xbox Wireless Controller" also has PlayStation's "wireless controller" in it.
    pad.family = /045e|xbox|xinput/i.test(id) ? 'xbox'
      : /057e|pro controller|joy-con/i.test(id) ? 'nintendo'
      : /054c|dualsense|dualshock|playstation|wireless controller/i.test(id) ? 'ps' : 'xbox';
  },

  // Once an update. What's new: buttons pressed, the direction to move a menu's
  // focus, whether it was used at all, and whether the controller has just gone.
  poll(ms) {
    const out = { pressed: [], dir: null, used: false, lost: false };
    const p = activePad();
    if (!p) {
      out.lost = pad.connected;
      pad.connected = false; pad.x = pad.y = 0; pad.held = []; pad.stick = null;
      return out;
    }
    const fresh = !pad.connected;
    pad.connected = true;
    if (p.id !== pad.id) pad.setId(p.id);
    pad.standard = p.mapping === 'standard';
    // (triggers count from a third of the way down, so a resting finger drops nothing)
    const held = Array.from(p.buttons, (b, i) => b.pressed && (b.value > 0.35 || (i !== 6 && i !== 7)));
    // Either stick aims: whichever is pushed further. Menus use the left one.
    const lx = p.axes[0] || 0, ly = p.axes[1] || 0, rx = p.axes[2] || 0, ry = p.axes[3] || 0;
    const left = Math.hypot(lx, ly), right = pad.standard ? Math.hypot(rx, ry) : 0;
    const len = Math.max(left, right), sx = right > left ? rx : lx, sy = right > left ? ry : ly;
    pad.x = pad.y = 0;
    if (len > AIM_DEAD) {
      // The stick's circle stretched to the screen's rectangle, so its rim is the edge and its diagonals the corners.
      const k = Math.min(1, (len - AIM_DEAD) / (AIM_FULL - AIM_DEAD)) / Math.max(Math.abs(sx), Math.abs(sy));
      pad.x = sx * k; pad.y = sy * k;
    }
    const dx = (held[15] ? 1 : 0) - (held[14] ? 1 : 0), dy = (held[13] ? 1 : 0) - (held[12] ? 1 : 0);
    if (dx || dy) { pad.x = dx * DPAD_REACH; pad.y = dy * DPAD_REACH; }

    const stick = stickDir(lx, ly, fresh ? null : pad.stick);
    const down = DPAD[[12, 13, 14, 15].find(i => held[i])] || stick;
    if (!down) pad.waitLetGo = false;
    // The press that shows the browser a controller only says "I'm here": it presses nothing.
    if (fresh) out.used = held.some(Boolean);
    else {
      let dir = null;
      held.forEach((h, i) => {
        if (!h || pad.held[i]) return;
        out.used = true;
        if (DPAD[i]) dir = DPAD[i]; else out.pressed.push(i);
      });
      if (!dir && stick && stick !== pad.stick) dir = stick;
      if (len > DEAD) out.used = true;
      if (dir) pad.nextRepeat = ms + REPEAT_WAIT;
      else if (down && ms >= pad.nextRepeat) { dir = down; pad.nextRepeat = ms + REPEAT; }
      if (!pad.waitLetGo) out.dir = dir;
    }
    pad.held = held; pad.stick = stick;
    return out;
  },

  // Where the ghost ramp is: the stick's place is its place on the screen, so
  // anywhere is one push away. Let go, it's back in the middle.
  aim() {
    const top = C.HUD_TOP, bottom = C.dims.H - C.FIRE_H - 10, mid = C.dims.H / 2;
    return {
      x: C.W / 2 + pad.x * (C.W / 2 - 20),
      y: mid + pad.y * (pad.y < 0 ? mid - top : bottom - mid),
    };
  },
};

// ---------- button names and shapes ----------
// In a line of text, a button is its place in braces: "{bottom} drops a ramp".

const NAMES = {
  ps: { options: 'Options', create: 'Create' },
  xbox: { bottom: 'A', right: 'B', options: 'Menu', create: 'View' },
  nintendo: { bottom: 'B', right: 'A', options: '+', create: '-' },
};
const nameOf = b => NAMES[pad.family][b];       // none: PlayStation's shapes, drawn (fonts often lack them)
const nameFont = size => `900 ${size * 0.82}px ${FONT}`;

function buttonWidth(ctx, b, size) {
  const d = size * 1.24, name = nameOf(b);
  if (!name || name.length === 1) return d;
  ctx.save(); ctx.font = nameFont(size);
  const w = Math.max(d, ctx.measureText(name).width + size * 0.7);
  ctx.restore();
  return w;
}

function drawPadButton(ctx, b, x, y, size) {
  const w = buttonWidth(ctx, b, size), r = size * 0.62, cx = x + w / 2, name = nameOf(b);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + r, y, r, Math.PI / 2, Math.PI * 1.5);
  ctx.arc(x + w - r, y, r, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fillStyle = '#1b1433'; ctx.fill();
  ctx.strokeStyle = ctx.fillStyle = '#fff6d8'; ctx.lineWidth = size * 0.07; ctx.stroke();
  if (name) {
    ctx.font = nameFont(size); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(name, cx, y + size * 0.05);
  } else {
    ctx.lineWidth = size * 0.13; ctx.lineCap = ctx.lineJoin = 'round';
    const k = size * 0.25;
    ctx.beginPath();
    if (b === 'bottom') { ctx.moveTo(cx - k, y - k); ctx.lineTo(cx + k, y + k); ctx.moveTo(cx + k, y - k); ctx.lineTo(cx - k, y + k); }
    else ctx.arc(cx, y, size * 0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// R.text, with buttons among the words.
export function padText(ctx, str, x, y, opts = {}) {
  const { size = 28, weight = 800, font = FONT, align = 'center', alpha = 1 } = opts;
  const parts = str.split(/(\{\w+\})/).filter(Boolean).map(s => {
    const b = /^\{(\w+)\}$/.exec(s)?.[1];
    if (b) return { b, w: buttonWidth(ctx, b, size) };
    ctx.save(); ctx.font = `${weight} ${size}px ${font}`;
    const w = ctx.measureText(s).width;
    ctx.restore();
    return { s, w };
  });
  const all = parts.reduce((n, p) => n + p.w, 0);
  let at = align === 'center' ? x - all / 2 : align === 'right' ? x - all : x;
  ctx.save();
  ctx.globalAlpha *= alpha;
  for (const p of parts) {
    if (p.b) drawPadButton(ctx, p.b, at, y - size * 0.06, size);
    else text(ctx, p.s, at, y, { ...opts, align: 'left', alpha: 1 });
    at += p.w;
  }
  ctx.restore();
}
