/**
 * AssetCo: an investment structure stacked in height, drawn in the shapes of a
 * structure chart. Squares are companies: the asset owner floats on top with
 * the bright edge, the companies it holds a tier below. Rhombi are assets, on
 * the ground. The circle is the lender and triangles are investors and
 * partners, off to the side. Every part is a flat slab, one height per tier.
 * Dashed guides drop from parent to child. On its own the figure walks three
 * deals: parts that leave fall away and shrink, parts that stay shift to their
 * new seat, new ones arrive from above, top tier first, and the links
 * disconnect and draw back in. Hovering slows the clock so a deal can be read;
 * the slider is that slowed rate.
 *
 * The pattern: dilate time (Slow's), with discrete changes on 700ms tweens
 * staggered by tier. The hit test is the whole stage: nothing has to be picked.
 */
const {
  Cam, circ, clamp, facing, fillet, fit, hull, lerp, open, poly, proj, ringAt, rrect, run,
  spring, stepS, tset, tval, tween, disposer, mk, pointer, put, register, solid,
} = HL;

const ZT = 72, ZM = 38, PERIOD = 5600;
// shape, size, height. sq: a company; rh: an asset; ci: the lender; tr: an investor or partner
const E = {
  A: ["sq", 15, 6], S1: ["sq", 10, 4.5], S2: ["sq", 10, 4.5], S3: ["sq", 10, 4.5],
  L: ["rh", 12, 3], F: ["rh", 12, 3], F2: ["rh", 12, 3], K: ["rh", 12, 3],
  D: ["ci", 10, 3], I: ["tr", 10, 3], U: ["tr", 10, 3],
};
// each deal: id -> [h (across the screen), d (depth), z, parent]; "~" links a side party to what it serves
const DEALS = [
  { A: [0, 0, ZT], S1: [-22, 0, ZM, "A"], S2: [22, 0, ZM, "A"], L: [-34, 6, 0, "S1"], F: [-11, 6, 0, "S1"],
    K: [22, 6, 0, "S2"], D: [-50, -4, ZT, "~A"], I: [50, -4, ZT, "~A"], U: [48, -4, 0, "~K"] },
  { A: [0, 0, ZT], S1: [-29, 0, ZM, "A"], S3: [0, 0, ZM, "A"], S2: [29, 0, ZM, "A"], L: [-29, 6, 0, "S1"],
    F: [0, 6, 0, "S3"], K: [29, 6, 0, "S2"], D: [-53, -4, ZM, "~S1"], I: [53, -4, ZM, "~S2"], U: [51, -4, 0, "~K"] },
  { A: [0, 0, ZT], S3: [-19, 0, ZM, "A"], L: [-32, 6, 0, "S3"], F: [-10, 6, 0, "S3"], F2: [14, 6, 0, "A"],
    K: [35, 6, 0, "A"], D: [-50, -4, ZT, "~A"], I: [50, -4, ZT, "~A"] },
];
const XY = (h, d) => [d + h, d - h];
const tier = (z, side) => (side ? 760 : (1 - z / ZT) * 460);

/** A convex polygon's ring: corners rounded, each sample's normal square to its edge and pointing out. */
function polyRing(pts, r) {
  const f = fillet(pts, pts.map(() => r), 4), m = f.length;
  return f.map((p, i) => {
    const a = f[(i + m - 1) % m], b = f[(i + 1) % m], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    return { u: p[0], v: p[1], nu: ty / l, nv: -tx / l };
  });
}

/** A convex, counter-clockwise polygon moved in by b on every edge: each edge shifts in, and neighbours meet again. */
function insetPoly(pts, b) {
  const m = pts.length, L = pts.map((p, i) => { const q = pts[(i + 1) % m], tx = q[0] - p[0], ty = q[1] - p[1], l = Math.hypot(tx, ty); return [p[0] - ty / l * b, p[1] + tx / l * b, tx, ty]; });
  return L.map(([qx, qy, ex, ey], i) => { const [px, py, dx, dy] = L[(i + m - 1) % m], t = ((qx - px) * ey - (qy - py) * ex) / (dx * ey - dy * ex); return [px + dx * t, py + dy * t]; });
}

/** A part's footprint and the crease ring a little inside it, centred on (cx, cy), at size s. */
function shape(kind, cx, cy, s) {
  if (kind === "sq") {
    const r = Math.min(3.4, s * 0.45), b = Math.min(1.2, s * 0.3);
    return [rrect(cx - s, cy - s, cx + s, cy + s, r, 8), rrect(cx - s + b, cy - s + b, cx + s - b, cy + s - b, Math.max(0.4, r - b), 8)];
  }
  if (kind === "ci") {
    const at = (R) => circ(R, 48).map((q) => ({ ...q, u: q.u + cx, v: q.v + cy }));
    return [at(s * 0.95), at(Math.max(0.3, s * 0.95 - 1.2))];
  }
  // a rhombus lies flat like a floor tile: one pair of edges along the plane's x axis, the other 60° round from it.
  // a triangle is drawn across the screen (h) and into it (d), then laid on the plane; h and d each run √2 in plan
  const k = 0.72, L = 1.5 * s, ax = [L / 2, 0], bx = [L / 4, -L * 0.433];
  const pts = kind === "rh"
    ? [[-ax[0] - bx[0], -ax[1] - bx[1]], [ax[0] - bx[0], ax[1] - bx[1]], [ax[0] + bx[0], ax[1] + bx[1]], [-ax[0] + bx[0], -ax[1] + bx[1]]].map(([x, y]) => [cx + x, cy + y])
    : [[0, -1.15 * s], [1.05 * s, 0.62 * s], [-1.05 * s, 0.62 * s]].map(([h, d]) => [cx + k * (d + h), cy + k * (d - h)]);
  const ccw = pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? pts : pts.slice().reverse();
  const r = Math.min(2.6, s * 0.3), b = Math.min(1.2, s * 0.25);
  return [polyRing(ccw, r), polyRing(insetPoly(ccw, b), Math.max(0.3, r - b * 0.6))];
}

/** A slab whose lid is drawn whole: the silhouette carries the lid's front edge; the crease is a lip inside it. */
function slab(P, front, ring, inner, z0, z1) {
  return {
    sil: poly(hull(ringAt(P, ring, z1).concat(ringAt(P, ring, z0)))) + open(ringAt(P, run(ring, front), z1)),
    crease: poly(ringAt(P, inner, z1)),
  };
}

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let slow = value, over = false, clock = 0, deal = 0, next = PERIOD;
  const rate = spring(1, { eps: 0.002 });
  const C = Cam(45, 0.5, 2.08);
  const pts = [];
  for (const dl of DEALS) for (const id in dl) {
    const [h, d, z] = dl[id], [x, y] = XY(h, d), [, s, t] = E[id];
    pts.push([x - s, y - s, z - 8], [x + s, y + s, z], [x + s, y - s, z], [x - s, y + s, z + t + 12]);
  }
  fit(C, pts, 200, 166);
  const P = proj(C), front = facing(C);
  const lg = mk("g", {}, svg), pg = mk("g", {}, svg), ents = {}, links = {};
  const ROLE = { A: "owner", S1: "holding", S2: "holding", S3: "holding", D: "party", I: "party", U: "party" };
  for (const id in E) {
    // data-role names what the part is, so a page can tint each role from outside the figure
    const g = mk("g", { "data-role": ROLE[id] || "asset", "data-shape": E[id][0] }, pg);
    ents[id] = { id, g, sol: solid(g), marks: mk("path", { class: "nf lo" }, g), x: tween(0), y: tween(0), z: tween(0), pr: tween(0), dir: 1, key: "" };
  }
  ents.A.sol.sil.classList.add("hi");
  /** A link's corners from where its parts are drawn this frame, so it rides along as they slide; elbows on the axes, ends hidden in plates. */
  function linkPts(l) {
    const c = ents[l.c], p = ents[l.p], hd = (e) => [(e.lx - e.ly) / 2, (e.lx + e.ly) / 2];
    if (!c.on || !p.on) return null;
    const [ch, cd] = hd(c), [ph, pd] = hd(p);
    // a side link turns beside its party and runs level into the near half of its block, clear of the drop into the middle
    const zc = (c.lz + c.lt) / 2, eh = ph + Math.sign(ch - ph) * E[l.p][1] * 0.25, mz = (p.lz + c.lt) / 2;
    const q = l.side ? [[ch, cd, zc], [ch, pd, zc], [eh, pd, zc], [eh, pd, clamp(zc, p.lz, p.lt)]]
      : [[ph, pd, p.lz], [ph, pd, mz], [ch, pd, mz], [ch, cd, mz], [ch, cd, c.lt]];
    return q.map(([h, d, z]) => [...XY(h, d), z]);
  }
  /** Moves the figure to deal k: leaving parts go first, then the rest shift, then arrivals land, top tier first. */
  function toDeal(k, now) {
    const prev = DEALS[deal], cur = DEALS[k];
    deal = k;
    for (const id in ents) {
      const e = ents[id], a = prev[id], b = cur[id];
      if (!b) { if (a) { e.dir = -1; tset(e.pr, 0, now, 0); } continue; }
      const [x, y] = XY(b[0], b[1]), dl = tier(b[2], b[3] && b[3][0] === "~");
      if (a && tval(e.pr, now) > 0) { tset(e.x, x, now, 260 + dl); tset(e.y, y, now, 260 + dl); tset(e.z, b[2], now, 260 + dl); }
      else { e.x = tween(x); e.y = tween(y); e.z = tween(b[2]); e.dir = 1; tset(e.pr, 1, now, 420 + dl); }
    }
    for (const key in links) {
      const l = links[key], [cid, pid] = key.split(">"), a = prev[cid], b = cur[cid];
      // a link whose two ends are the same in both deals stays drawn, riding along as its parts slide
      if (!(a && b && b[3] === a[3] && cur[pid] && prev[pid])) { tset(l.tw, 0, now, 0); l.tw.dur = 450; l.at = -1; }
    }
    for (const cid in cur) {
      const par = cur[cid][3];
      if (!par) continue;
      const pid = par.replace("~", ""), key = cid + ">" + pid;
      const l = links[key] || (links[key] = { c: cid, p: pid, side: par[0] === "~", tw: tween(0), el: mk("path", { class: "nf dash" }, lg), at: -1, drawn: "" });
      if (l.tw.to !== 1) { l.at = now + 1150 + tier(cur[cid][2], l.side); l.tw.dur = 700; }
    }
  }
  function drawEnt(e, now) {
    const pr = tval(e.pr, now), [kind, size, ht] = E[e.id];
    const x = tval(e.x, now), y = tval(e.y, now), z = tval(e.z, now) + (e.dir > 0 ? 1 : -0.7) * (1 - pr) * 12;
    Object.assign(e, { ord: x + y + 2 * z, on: pr >= 0.02, lx: x, ly: y, lz: z, lt: z + ht * pr });
    const key = pr < 0.02 ? "off" : [x, y, z, pr].map((v) => v.toFixed(2)).join();
    if (key === e.key) return; else e.key = key;
    if (key === "off") { put(e.sol, { sil: "", crease: "" }); e.marks.setAttribute("d", ""); return; }
    const [ring, inner] = shape(kind, x, y, size * pr);
    put(e.sol, slab(P, front, ring, inner, z, z + ht * pr));
    e.marks.setAttribute("d", e.id === "A" ? poly(ringAt(P, shape("sq", x, y, (size - 3.4) * pr)[0], z + ht * pr)) : "");
  }
  function drawLink(key, l, now) {
    if (l.at >= 0 && now >= l.at) { tset(l.tw, 1, now, 0); l.at = -1; }
    const u = tval(l.tw, now), q = u > 0.01 ? linkPts(l) : null;
    let d = "";
    if (q) { // drawn in along its length, as far as u has reached
      const s = q.map((p) => P(...p)), lens = s.slice(1).map((p, i) => Math.hypot(p[0] - s[i][0], p[1] - s[i][1]));
      let left = u * lens.reduce((a, b) => a + b, 0), pts = [s[0]];
      for (let i = 0; i < lens.length && left > 0; i++) {
        const f = Math.min(1, left / lens[i]);
        pts.push([lerp(s[i][0], s[i + 1][0], f), lerp(s[i][1], s[i + 1][1], f)]);
        left -= lens[i];
      }
      d = open(pts);
    }
    if (d !== l.drawn) { l.drawn = d; l.el.setAttribute("d", d); }
  }
  let order = "";
  const B = register(stage, (dt) => {
    stepS(rate, dt);
    clock += dt * 1000 * rate.x;
    if (clock >= next) { next += PERIOD; toDeal((deal + 1) % DEALS.length, clock); }
    for (const id in ents) drawEnt(ents[id], clock);
    for (const key in links) drawLink(key, links[key], clock);
    const list = Object.values(ents).sort((a, b) => a.ord - b.ord), id = list.map((e) => e.id).join();
    if (id !== order) { order = id; for (const e of list) pg.appendChild(e.g); }
    read.textContent = over ? `deal ${deal + 1} · ${rate.x.toFixed(2)}×` : "rest";
    return true;
  });
  bag.add(B.unregister);
  deal = 2;
  toDeal(0, 0); // the first deal builds in on mount, top tier first
  bag.add(pointer(stage, {
    move: () => { over = true; rate.t = slow; B.wake(); },
    leave: () => { over = false; rate.t = 1; B.wake(); },
  }));
  bag.add(() => svg.replaceChildren());
  read.textContent = "rest";
  return { set: (v) => { slow = v; if (over) rate.t = v; B.wake(); }, destroy: bag.dispose };
}

hairline({
  name: "assetco",
  means: "An asset owner on top, the companies and assets it holds below; the structure rebuilds itself deal after deal.",
  rules: [2, 5, 6, 8],
  range: [0.5, 0.25, 0.1],
  tour: [[200, 90], [120, 200], [290, 210], null],
  mount,
});
