// "Kettle": original FitWithJim mascot, drawn in code. A kettlebell with big eyes and rubber-hose limbs.
// kettle(cx, cy, size, pose, t, opts) -> SVG string. size = body width in px. Poses: idle, sad, strain, lift, cheer, look, away, text
function kettle(cx, cy, s, pose, t, o = {}) {
  const ink = o.ink || '#111', eye = o.eye || '#fff', line = o.line || ink;
  const k = s / 200;
  const breathe = Math.sin(t * 2.4) * 2.5;
  const blink = (Math.abs(((t + (o.seed || 0)) % 3.7) - 3.6) < 0.09);
  let g = `<g transform="translate(${cx},${cy}) scale(${k})">`;
  const lw = 15;
  // limbs behind body
  const leg = (x, dx) => `<path d="M${x} 85 q ${dx} 40 ${dx * 0.6} 78" stroke="${line}" stroke-width="${lw}" fill="none" stroke-linecap="round"/><ellipse cx="${x + dx * 0.6 + dx * 0.25}" cy="166" rx="24" ry="11" fill="${ink}"/>`;
  let legs = leg(-40, -14) + leg(40, 14);
  if (pose === 'sad' || pose === 'text') legs = `<path d="M-45 95 q -30 30 -70 40" stroke="${line}" stroke-width="${lw}" fill="none" stroke-linecap="round"/><path d="M45 95 q 30 30 70 40" stroke="${line}" stroke-width="${lw}" fill="none" stroke-linecap="round"/>`;
  if (pose === 'strain') legs = `<path d="M-45 85 q -50 30 -55 80" stroke="${line}" stroke-width="${lw}" fill="none" stroke-linecap="round"/><path d="M45 85 q 50 30 55 80" stroke="${line}" stroke-width="${lw}" fill="none" stroke-linecap="round"/><ellipse cx="-105" cy="166" rx="24" ry="11" fill="${ink}"/><ellipse cx="105" cy="166" rx="24" ry="11" fill="${ink}"/>`;
  g += legs;
  // arms
  const arm = (side, ex, ey) => `<path d="M${side * 100} 10 Q ${side * 88 + (ex - side * 88) * 0.2} ${ey * 0.2 + 40} ${ex} ${ey}" stroke="${line}" stroke-width="${lw}" fill="none" stroke-linecap="round"/><circle cx="${ex}" cy="${ey}" r="15" fill="${ink}"/>`;
  let arms = '';
  if (pose === 'idle' || pose === 'look' || pose === 'away') arms = arm(-1, -155, 80 + breathe) + arm(1, 155, 80 + breathe);
  else if (pose === 'sad') arms = arm(-1, -135, 110) + arm(1, 135, 110);
  else if (pose === 'strain') arms = arm(-1, -150, -150) + arm(1, 150, -150);
  else if (pose === 'cheer') { const w = Math.sin(t * 9) * 12; arms = arm(-1, -150 + w, -130) + arm(1, 150 - w, -130); }
  else if (pose === 'lift') { const p = (Math.sin(t * 5) + 1) / 2; arms = arm(-1, -155, 80) + arm(1, 165, 40 - p * 120) + `<g transform="translate(${165},${40 - p * 120})"><rect x="-34" y="-6" width="68" height="12" rx="6" fill="${ink}"/><rect x="-44" y="-20" width="16" height="40" rx="5" fill="${ink}"/><rect x="28" y="-20" width="16" height="40" rx="5" fill="${ink}"/></g>`; }
  else if (pose === 'text') arms = arm(-1, -30, 92) + arm(1, 30, 92) + `<rect x="-36" y="72" width="76" height="46" rx="10" fill="${o.phone || '#fff'}" stroke="${ink}" stroke-width="6"/>`;
  const ARMS = arms; arms = '';
  // body: kettlebell (handle + bell)
  const sy = 1 + breathe / 200;
  g += `<g transform="scale(${1 / sy},${sy})">`;
  g += `<path d="M-58 -70 C -92 -110, -86 -170, -40 -172 L 40 -172 C 86 -170, 92 -110, 58 -70" stroke="${ink}" stroke-width="34" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  g += `<path d="M-60 92 C -118 70, -128 -20, -96 -60 C -66 -98, 66 -98, 96 -60 C 128 -20, 118 70, 60 92 Z" fill="${ink}"/><rect x="-62" y="84" width="124" height="18" rx="6" fill="${ink}"/>`;
  g += `<path d="M-84 -52 C -74 -72, -54 -82, -34 -84" stroke="#fff" stroke-opacity=".18" stroke-width="12" fill="none" stroke-linecap="round"/>`;
  // face
  let ex = 0, ey = 0;
  if (pose === 'look') ex = 10; if (pose === 'strain') ey = -4; if (pose === 'text') ey = 14;
  if (pose === 'away') g += `<path d="M-60 4 q 20 -12 40 0 M20 4 q 20 -12 40 0" stroke="${eye}" stroke-width="9" fill="none" stroke-linecap="round"/>`;
  else if (blink) g += `<path d="M-62 10 h40 M22 10 h40" stroke="${eye}" stroke-width="9" stroke-linecap="round"/>`;
  else {
    const ry = pose === 'sad' ? 18 : pose === 'strain' ? 10 : 28;
    g += `<ellipse cx="-40" cy="${8 + ey}" rx="24" ry="${ry}" fill="${eye}"/><ellipse cx="40" cy="${8 + ey}" rx="24" ry="${ry}" fill="${eye}"/>`;
    g += `<circle cx="${-36 + ex}" cy="${12 + ey}" r="11" fill="${ink}"/><circle cx="${44 + ex}" cy="${12 + ey}" r="11" fill="${ink}"/>`;
    if (pose === 'sad') g += `<path d="M-66 -30 l 40 10 M66 -30 l -40 10" stroke="${ink}" stroke-width="0"/><rect x="-66" y="-12" width="52" height="12" fill="${ink}"/><rect x="14" y="-12" width="52" height="12" fill="${ink}"/>`;
  }
  // mouth
  if (pose === 'cheer') g += `<path d="M-26 40 q 26 34 52 0 z" fill="${eye}"/>`;
  else if (pose === 'strain') g += `<rect x="-26" y="36" width="52" height="16" rx="6" fill="${eye}"/><path d="M-13 36 v16 M0 36 v16 M13 36 v16" stroke="${ink}" stroke-width="3"/>`;
  else if (pose === 'sad') g += `<path d="M-18 52 q 18 -14 36 0" stroke="${eye}" stroke-width="7" fill="none" stroke-linecap="round"/>`;
  else if (pose !== 'away') g += `<path d="M-14 44 q 14 10 28 0" stroke="${eye}" stroke-width="7" fill="none" stroke-linecap="round"/>`;
  // headband (FWJ signature): white band with a slanted J
  g += `<path d="M-104 -40 C -60 -58, 60 -58, 104 -40 L 110 -22 C 60 -40, -60 -40, -110 -22 Z" fill="${o.band || '#fff'}"/>`;
  g += `<text x="0" y="-27" text-anchor="middle" font-family="Inter Display" font-weight="900" font-style="italic" font-size="22" fill="${ink}">J</text>`;
  if (pose === 'strain') g += `<path d="M95 -60 q 8 14 0 22 q -8 -8 0 -22" fill="#8fd3ff"/><path d="M-110 -40 q 8 14 0 22 q -8 -8 0 -22" fill="#8fd3ff"/>`;
  g += `</g>` + ARMS + `</g>`;
  return g;
}
