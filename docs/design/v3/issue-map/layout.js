// Deterministic local-note layout, adapted from the requested Neon xhigh draft.
export function layout(nodes, links = [], width = 320, height = 300) {
  const cx = width / 2, cy = height / 2, golden = Math.PI * (3 - Math.sqrt(5));
  const hasSplit = nodes.some(n => n.root) && nodes.some(n => !n.root);
  // Root is a user hypothesis, not a degree ranking. Size reflects unique neighbours.
  const neighbours = new Map(nodes.map(n => [n.id, new Set()]));
  for (const {from,to} of links) if (from !== to && neighbours.has(from) && neighbours.has(to)) {
    neighbours.get(from).add(to); neighbours.get(to).add(from);
  }
  const state = [...nodes].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map((n, i) => {
    const r = 7 + Math.min(5, 1.5 * neighbours.get(n.id).size);
    const hw = Math.min(62, Math.max(r, String(n.label ?? '').length * 7 + 4));
    const ty = hasSplit ? height * (n.root ? 0.28 : 0.58) : cy;
    const rad = 25 * Math.sqrt(i + 0.5), ang = i * golden;
    return { id: n.id, r, hw, ty, vx: 0, vy: 0, x: cx + rad * Math.cos(ang), y: ty + rad * Math.sin(ang) };
  });
  const byId = new Map(state.map(n => [n.id, n]));
  const edges = links.map(l => [byId.get(l.from), byId.get(l.to)]).filter(([a, b]) => a && b && a !== b);

  for (let tick = 0, alpha = 1; tick < 120; tick++, alpha *= 0.965) {
    for (let i = 0; i < state.length; i++) {
      for (let j = i + 1; j < state.length; j++) {
        const a = state[i], b = state[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        if (dx * dx + dy * dy < 1e-4) { dx = 0.1; dy = -0.1; }
        const f = (230 * alpha) / Math.max(dx * dx + dy * dy, 25);
        a.vx -= dx * f; a.vy -= dy * f; b.vx += dx * f; b.vy += dy * f;
        const e = Math.hypot(dx / (a.hw + b.hw + 6), dy / (a.r + b.r + 20));
        if (e < 1) {
          const k = ((1 - e) / e) * 0.25;
          a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k;
        }
      }
    }
    for (const [a, b] of edges) {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.1;
      const f = ((d - Math.max(112, a.hw + b.hw + 18)) / d) * 0.12 * alpha;
      a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
    }
    for (const n of state) {
      const px = n.hw + 6;
      n.vx = (n.vx + (cx - n.x) * 0.04 * alpha) * 0.6;
      n.vy = (n.vy + (n.ty - n.y) * 0.06 * alpha) * 0.6;
      n.x = Math.max(px, Math.min(width - px, n.x + n.vx));
      n.y = Math.max(n.r + 10, Math.min(height - n.r - 22, n.y + n.vy));
    }
  }
  return state.map(({ id, x, y, r }) => ({ id, x, y, r }));
}
