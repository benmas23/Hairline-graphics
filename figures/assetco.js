/**
 * AssetCo: an investment structure stacked in height. The asset-owning company
 * floats on top with the bright edge; the companies it holds float a tier
 * below; the assets they own sit on the ground (a plot with its plot lines, a
 * facility with its floors, contracts as fanned sheets). Off to the side, a
 * lender (three tranches, senior smallest on top) and a user. Dashed guides
 * drop from parent to child. On its own the figure walks three deals: parts
 * that leave fall away and shrink, parts that stay shift to their new seat,
 * new ones arrive from above, top tier first, and the links disconnect and
 * draw back in. Hovering slows the clock so a deal can be read; the slider is
 * that slowed rate.
 *
 * The pattern: dilate time (Slow's), with discrete changes on 700ms tweens
 * staggered by tier. The hit test is the whole stage: nothing has to be picked.
 */
const {
  Cam, clamp, facing, fit, hull, lerp, open, poly, proj, ringAt, rrect, run, seg,
  spring, stepS, tset, tval, tween, disposer, mk, pointer, put, register, solid,
} = HL;

const ZT = 72, ZM = 38, PERIOD = 5600;
// kind, half-side, height
const E = {
  A: ["slab", 15, 6], S1: ["slab", 10, 4.5], S2: ["slab", 10, 4.5], S3: ["slab", 10, 4.5],
  L: ["plate", 10, 1.6], F: ["tower", 8, 13], F2: ["tower", 7, 8], K: ["sheets", 8, 0.9],
  D: ["tranche", 10, 1.6], U: ["block", 8.5, 7],
};
// each deal: id -> [h (across the screen), d (depth), z, parent]; "~" links a side party to what it serves
const DEALS = [
  { A: [0, 0, ZT], S1: [-22, 0, ZM, "A"], S2: [22, 0, ZM, "A"], L: [-34, 6, 0, "S1"], F: [-11, 6, 0, "S1"],
    K: [22, 6, 0, "S2"], D: [-50, -4, ZT, "~A"], U: [48, -4, 0, "~K"] },
  { A: [0, 0, ZT], S1: [-29, 0, ZM, "A"], S3: [0, 0, ZM, "A"], S2: [29, 0, ZM, "A"], L: [-29, 6, 0, "S1"],
    F: [0, 6, 0, "S3"], K: [29, 6, 0, "S2"], D: [-53, -4, ZM, "~S1"], U: [51, -4, 0, "~K"] },
  { A: [0, 0, ZT], S3: [-19, 0, ZM, "A"], L: [-32, 6, 0, "S3"], F: [-10, 6, 0, "S3"], F2: [14, 6, 0, "A"],
    K: [35, 6, 0, "A"], D: [-50, -4, ZT, "~A"] },
];
const XY = (h, d) => [d + h, d - h];
const tier = (z, side) => (side ? 760 : (1 - z / ZT) * 460);

/** A slab whose lid is drawn whole: the silhouette carries the lid's front edge; the crease is a lip inside it. */
function slab(P, front, cx, cy, h, z0, z1, r = 3.4) {
  const ring = rrect(cx - h, cy - h, cx + h, cy + h, Math.min(r, h * 0.45), 8);
  const ib = Math.min(1.2, h * 0.3), inner = rrect(cx - h + ib, cy - h + ib, cx + h - ib, cy + h - ib, Math.max(0.4, Math.min(r, h * 0.45) - ib), 8);
  return {
    sil: poly(hull(ringAt(P, ring, z1).concat(ringAt(P, ring, z0)))) + open(ringAt(P, run(ring, front), z1)),
    crease: poly(ringAt(P, inner, z1)), ring,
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

  const lg = mk("g", {}, svg), pg = mk("g", {}, svg);
  const ents = {};
  const ROLE = { A: "owner", S1: "holding", S2: "holding", S3: "holding", D: "party", U: "party" };
  for (const id in E) {
    // data-role names what the part is, so a page can tint each role from outside the figure
    const g = mk("g", { "data-role": ROLE[id] || "asset" }, pg), layers = E[id][0] === "sheets" || E[id][0] === "tranche" ? 3 : 1;
    ents[id] = {
      id, g, sol: Array.from({ length: layers }, () => solid(g)), marks: mk("path", { class: "nf lo" }, g),
      x: tween(0), y: tween(0), z: tween(0), pr: tween(0), dir: 1, key: "", ord: 0,
    };
  }
  ents.A.sol[0].sil.classList.add("hi");
  const links = {};

  /**
   * A link's corners, from where its two parts are drawn this frame (not from the deal being moved to), so a
   * link stays attached while its parts slide, and retracts from where they really are. Elbows run along the
   * plane's two axes and straight up; both ends sit inside a plate, which hides them.
   */
  function linkPts(l) {
    const c = ents[l.c], p = ents[l.p];
    if (!c.on || !p.on) return null;
    const hd = (e) => [(e.lx - e.ly) / 2, (e.lx + e.ly) / 2];
    const [ch, cd] = hd(c), [ph, pd] = hd(p);
    let q;
    if (l.side) {
      // a side link ends on the near half of its block, clear of the drop that comes down into that block's middle
      const zc = (c.lz + c.lt) / 2, eh = ph + Math.sign(ch - ph) * E[l.p][1] * 0.5;
      q = [[ch, cd, zc], [eh, cd, zc], [eh, pd, zc], [eh, pd, clamp(zc, p.lz, p.lt)]];
    } else {
      const mz = (p.lz + c.lt) / 2;
      q = [[ph, pd, p.lz], [ph, pd, mz], [ch, pd, mz], [ch, cd, mz], [ch, cd, c.lt]];
    }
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
      // a link whose two ends are the same in both deals stays drawn and rides along as its parts slide
      const same = a && b && b[3] === a[3] && cur[pid] && prev[pid];
      if (!same) { tset(l.tw, 0, now, 0); l.tw.dur = 450; l.at = -1; }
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
    const pr = tval(e.pr, now), [kind, half, ht] = E[e.id];
    const x = tval(e.x, now), y = tval(e.y, now), z = tval(e.z, now) + (e.dir > 0 ? 1 : -0.7) * (1 - pr) * 12;
    const stack = kind === "tranche" ? 6.8 : kind === "sheets" ? 3.4 : 0;
    Object.assign(e, { ord: x + y + 2 * z, on: pr >= 0.02, lx: x, ly: y, lz: z, lt: z + (ht + stack) * pr });
    const key = pr < 0.02 ? "off" : [x, y, z, pr].map((v) => v.toFixed(2)).join();
    if (key === e.key) return;
    e.key = key;
    if (key === "off") { for (const s of e.sol) put(s, { sil: "", crease: "" }); e.marks.setAttribute("d", ""); return; }
    const h = half * pr, t = ht * pr;
    let marks = "";
    if (kind === "tranche") e.sol.forEach((s, j) => put(s, slab(P, front, x, y, h - j * 1.9 * pr, z + j * 3.4 * pr, z + j * 3.4 * pr + t)));
    else if (kind === "sheets") e.sol.forEach((s, j) => put(s, slab(P, front, x + (j - 1) * 1.6 * pr, y - (j - 1) * 1.6 * pr, h, z + j * 1.7 * pr, z + j * 1.7 * pr + t, 1.6)));
    else {
      const sl = slab(P, front, x, y, h, z, z + t);
      put(e.sol[0], sl);
      if (kind === "tower") for (let f = z + 3.8 * pr; f < z + t - 2 * pr; f += 3.8 * pr) marks += open(ringAt(P, run(sl.ring, front), f));
      if (kind === "plate") for (const v of [-h / 3, h / 3]) marks += seg(P(x - h + 2 * pr, y + v, z + t), P(x + h - 2 * pr, y + v, z + t));
      if (kind === "slab" && e.id === "A" || kind === "block") marks += poly(ringAt(P, rrect(x - h + 3.4 * pr, y - h + 3.4 * pr, x + h - 3.4 * pr, y + h - 3.4 * pr, 2.4 * pr, 8), z + t));
    }
    e.marks.setAttribute("d", marks);
  }

  function drawLink(key, l, now) {
    if (l.at >= 0 && now >= l.at) { tset(l.tw, 1, now, 0); l.at = -1; }
    const u = tval(l.tw, now), q = u > 0.01 ? linkPts(l) : null;
    let d = "";
    if (q) {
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

  // the first deal builds in on mount, top tier first
  deal = 2;
  toDeal(0, 0);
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
