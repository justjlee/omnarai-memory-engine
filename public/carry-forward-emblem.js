/* The Omnarai emblem, alive (2026-12-15).
 *
 * The static artwork is a sphere of latitude lines inside two rings, a tilted orbit, a four-point star, and a ribbon
 * that enters teal from the left, pinches through the sphere, and leaves gold to the right. Animated, it tells the
 * project's one idea: a strand of work arrives (teal), passes through the record (the sphere), is written into it
 * (a latitude line lights and stays lit for a while), and leaves carried forward (gold) toward the star.
 *
 *  - On load the emblem draws itself: rings trace, latitude lines fill in, the ribbon flows in, the star ignites.
 *  - Every few seconds a "handoff" pulse runs the ribbon. Inside the sphere it writes one latitude line.
 *  - The sphere nods toward the pointer (true 3-D latitude rings, front and back halves).
 *  - A teal satellite rides the orbit and passes BEHIND the sphere.
 *  - Click or tap the emblem to send a handoff yourself.
 *
 * Decorative only: aria-hidden, no text, no network. Honors prefers-reduced-motion (one still frame), pauses when
 * scrolled off-screen or the tab is hidden. Design space is 620 x 450, scaled to the element.
 */
(function () {
  // Two ways in. omnarai.org has its own <canvas id="emblem">. A page that already shows the still engraving (the
  // engine's /carry-forward) loads this with data-replace="<selector of the engraving>": the canvas takes the
  // engraving's place, and the engraving stays for visitors without scripts or who ask for reduced motion.
  // The same file is served by omnarai.org (omnarai-home/emblem.js) and the engine (carry-forward/src/emblem.js):
  // keep the two copies identical.
  var host = document.getElementById("emblem");
  if (!host) {
    var me = document.currentScript, sel = me && me.getAttribute("data-replace");
    var art = sel && document.querySelector(sel);
    if (!art || matchMedia("(prefers-reduced-motion:reduce)").matches) return;
    host = document.createElement("canvas");
    host.className = "emblem";
    host.setAttribute("aria-hidden", "true");
    host.title = "Click to send a strand through";
    art.parentNode.insertBefore(host, art);
    art.style.display = "none";
  }
  if (!host.getContext) return;
  var ctx = host.getContext("2d");
  var reduce = matchMedia("(prefers-reduced-motion:reduce)").matches;

  var W = 620, H = 450;                 // design space
  var CX = 300, CY = 222, R = 116;      // sphere
  var RING = 138, DOTS = 166;           // inner ring, dotted ring
  var ORX = 218, ORY = 64, OROT = -0.36; // orbit ellipse
  var STAR = { x: 470, y: 104 };
  var orot = OROT;
  var TEAL = [126, 186, 166], GOLD = [232, 200, 114], BONE = [232, 224, 208];

  var scale = 1, dpr = 1;
  function size() {
    var r = host.getBoundingClientRect();
    if (!r.width) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    host.width = Math.round(r.width * dpr);
    host.height = Math.round(r.width * H / W * dpr);
    scale = r.width / W;
  }

  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + (a < 0 ? 0 : a > 1 ? 1 : a).toFixed(3) + ")"; }
  function mix(a, b, t) { return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function smooth(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }

  // ── Latitude lines: each remembers when it was last written ──────────────────
  var LAT = 30, lit = [];
  for (var i = 0; i < LAT; i++) lit.push(0);

  // ── Specks local to the emblem ───────────────────────────────────────────────
  var specks = [];
  for (var s = 0; s < 70; s++) specks.push({ x: Math.random() * W, y: Math.random() * H, r: s < 6 ? 1.5 : Math.random() * 1 + 0.3, ph: Math.random() * 6.28, sp: 0.4 + Math.random() * 1.2 });

  // ── Ribbon geometry ──────────────────────────────────────────────────────────
  // The wisps of ether. Each is a fan of fine strands (one cubic curve each) that all pass through the pinch point
  // inside the sphere. The fan's width at each control point is scaled by cos(angle): when an angle rolls past 90°
  // the strands cross and the wisp folds over itself, the way a silk ribbon twists. The angles drift slowly and
  // independently, so the ether billows and refolds and never repeats exactly.
  var X0 = -20, X1 = 660, PX = 312, PY = 262, PINCH = PX;
  function tealStrand(s, t) {
    var u = 2 * s - 1, uu = u * u;
    var a0 = 0.25 + 0.22 * Math.sin(t * 0.21 + 1.0);
    var a1 = 1.05 + 0.6 * Math.sin(t * 0.17);          // the left fold rolls through edge-on and back
    var a2 = 0.45 + 0.25 * Math.sin(t * 0.29 + 2.0);
    var wob = Math.sin(t * 0.55 + s * 5.0);
    return [X0, 244 + 78 * u * Math.cos(a0) + 4 * wob,
            118, 212 + 80 * u * Math.cos(a1) + 22 * uu * Math.sin(a1) - 6 * wob,
            238, 252 + 22 * u * Math.cos(a2) + 6 * uu * Math.sin(a2) + 4 * wob,
            PX, PY];
  }
  function goldStrand(s, t) {
    var u = 2 * s - 1, uu = u * u;
    var b0 = 0.5 + 0.25 * Math.sin(t * 0.23);
    var b1 = 1.15 + 0.65 * Math.sin(t * 0.19 + 0.7);    // the right twist
    var b2 = 0.3 + 0.22 * Math.sin(t * 0.27 + 2.2);
    var wob = Math.sin(t * 0.5 + s * 4.0 + 1.3);
    return [PX, PY,
            398, 254 + 14 * u * Math.cos(b0) + 3 * wob,
            488, 182 + 32 * u * Math.cos(b1) + 12 * uu * Math.sin(b1) - 5 * wob,
            X1, 112 + 62 * u * Math.cos(b2) + 5 * wob];
  }

  // ── Handoff pulses ───────────────────────────────────────────────────────────
  var pulses = [], nextPulse = 3.2, SPEED = 150; // design px per second
  function sendPulse(now) { pulses.push({ x: X0 - 20, born: now, wrote: false }); }

  // ── Pointer ──────────────────────────────────────────────────────────────────
  var px = 0, py = 0, tx = 0, ty = 0;
  function onMove(e) {
    var r = host.getBoundingClientRect();
    tx = clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1.4, 1.4);
    ty = clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1.4, 1.4);
  }
  if (!reduce) {
    window.addEventListener("pointermove", onMove, { passive: true });
    host.addEventListener("click", function () { sendPulse(clock); starFlash = 1; });
  }

  var clock = 0, last = 0, running = false, raf = 0, starFlash = 0, intro = reduce ? 99 : 0;

  // ── Drawing ──────────────────────────────────────────────────────────────────
  function drawSpecks(t) {
    for (var i = 0; i < specks.length; i++) {
      var p = specks[i];
      var a = 0.18 + 0.22 * Math.sin(t * p.sp + p.ph);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832);
      ctx.fillStyle = rgba(i % 3 ? BONE : GOLD, a * ease(intro / 1.2));
      ctx.fill();
      if (p.r > 1.4) { // a few brighter stars carry a faint cross-glint
        var gl = 5 + 3 * Math.sin(t * p.sp + p.ph);
        ctx.strokeStyle = rgba(BONE, 0.25 * ease(intro / 1.2)); ctx.lineWidth = 0.5;
        ctx.beginPath(); ctx.moveTo(p.x - gl, p.y); ctx.lineTo(p.x + gl, p.y); ctx.moveTo(p.x, p.y - gl); ctx.lineTo(p.x, p.y + gl); ctx.stroke();
      }
    }
  }

  function drawRings(t, k, ox, oy) {
    var cx = CX + ox * 0.5, cy = CY + oy * 0.5;
    // halo
    var g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 240);
    g.addColorStop(0, rgba([200, 175, 130], 0.2 + 0.04 * Math.sin(t * 0.8)));
    g.addColorStop(0.55, rgba([200, 175, 130], 0.08));
    g.addColorStop(1, rgba(GOLD, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // crosshair
    ctx.save(); ctx.setLineDash([2, 5]); ctx.lineWidth = 0.6; ctx.strokeStyle = rgba(GOLD, 0.16 * k);
    ctx.beginPath(); ctx.moveTo(cx - 200 * k, cy); ctx.lineTo(cx + 200 * k, cy);
    ctx.moveTo(cx, cy - 200 * k); ctx.lineTo(cx, cy + 200 * k); ctx.stroke(); ctx.restore();

    // dotted ring, slowly turning
    var n = 96, rot = t * 0.025;
    ctx.fillStyle = rgba(GOLD, 0.5);
    for (var i = 0; i < n * k; i++) {
      var a = rot + i / n * 6.2832 - Math.PI / 2;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * DOTS, cy + Math.sin(a) * DOTS, 0.85, 0, 6.2832); ctx.fill();
    }
    // inner ring, traced on load
    ctx.lineWidth = 0.8; ctx.strokeStyle = rgba(GOLD, 0.34);
    ctx.beginPath(); ctx.arc(cx, cy, RING, -Math.PI / 2, -Math.PI / 2 + 6.2832 * k); ctx.stroke();
    // a faint light that circles the inner ring one way and the outer ring the other
    if (k >= 1) {
      ringLight(cx, cy, RING, t * 0.32, 0.5);
      ringLight(cx, cy, DOTS, -t * 0.19 + 2, 0.3);
    }

    // poles on the dotted ring: they breathe, and the top one drifts a few degrees
    var pa = -Math.PI / 2 + 0.06 * Math.sin(t * 0.3);
    node(cx + Math.cos(pa) * DOTS, cy + Math.sin(pa) * DOTS, 4.2, GOLD, k * (0.85 + 0.15 * Math.sin(t * 1.3)));
    node(cx, cy + DOTS, 3, GOLD, k * (0.75 + 0.25 * Math.sin(t * 1.1 + 2)));
  }

  function ringLight(cx, cy, r, head, a) {
    var dir = head < 0 ? -1 : 1, n = 26;
    ctx.lineWidth = 1.4;
    for (var i = 0; i < n; i++) {
      var a0 = head - dir * i * 0.022, a1 = a0 - dir * 0.024;
      ctx.strokeStyle = rgba(mix(GOLD, BONE, 0.4), a * (1 - i / n));
      ctx.beginPath(); ctx.arc(cx, cy, r, Math.min(a0, a1), Math.max(a0, a1)); ctx.stroke();
    }
  }

  function node(x, y, r, c, a) {
    var g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
    g.addColorStop(0, rgba(c, 0.45 * a)); g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 4, 0, 6.2832); ctx.fill();
    ctx.fillStyle = rgba(c, a); ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
  }

  // orbit point at angle a, with depth (sin a > 0 → in front of the sphere)
  function orbitPt(a, cx, cy) {
    var ex = Math.cos(a) * ORX, ey = Math.sin(a) * ORY;
    var c = Math.cos(orot), s = Math.sin(orot);
    return { x: cx + ex * c - ey * s, y: cy + ex * s + ey * c, front: Math.sin(a) > 0 };
  }
  function drawOrbit(front, cx, cy, k) {
    ctx.lineWidth = 0.8; ctx.strokeStyle = rgba(GOLD, front ? 0.45 : 0.3);
    ctx.beginPath();
    var start = front ? 0 : Math.PI, steps = 80, span = Math.PI * Math.min(1, k * 2 - (front ? 0 : 1));
    if (span <= 0) return;
    for (var i = 0; i <= steps; i++) {
      var p = orbitPt(start + span * i / steps, cx, cy);
      i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y);
    }
    ctx.stroke();
  }
  function drawSatellite(front, t, cx, cy, k) {
    var a = 2.4 + t * 0.32;
    var p = orbitPt(a, cx, cy);
    if (p.front !== front || k < 1) return;
    // short trail
    for (var j = 1; j < 14; j++) {
      var q = orbitPt(a - j * 0.025, cx, cy);
      ctx.fillStyle = rgba(TEAL, (front ? 0.3 : 0.12) * (1 - j / 14));
      ctx.beginPath(); ctx.arc(q.x, q.y, 2.6 * (1 - j / 16), 0, 6.2832); ctx.fill();
    }
    node(p.x, p.y, 4.4, TEAL, front ? 1 : 0.35);
  }

  function drawSphere(t, k, tilt, cx, cy) {
    // body: translucent and warm, like the still. Just enough to dim what passes behind it.
    var g = ctx.createRadialGradient(cx - 30, cy - 40, 10, cx, cy, R);
    g.addColorStop(0, "rgba(58,52,44,0.42)"); g.addColorStop(1, "rgba(20,21,28,0.55)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.fill();

    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R - 0.5, 0, 6.2832); ctx.clip();
    var st = Math.sin(tilt), ct = Math.cos(tilt);
    for (var i = 0; i < LAT; i++) {
      var appear = ease((intro - 0.5 - i * 0.035) / 0.5);
      if (appear <= 0) continue;
      var phi = -1.45 + 2.9 * (i + 0.5) / LAT;     // latitude
      var rr = R * Math.cos(phi), yc = cy - R * Math.sin(phi) * ct, ry = rr * st;
      var glow = lit[i];
      var col = mix(GOLD, BONE, glow * 0.7);
      // back half (faint), then front half
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = rgba(col, (0.1 + glow * 0.25) * appear);
      ctx.beginPath(); ctx.ellipse(cx, yc, rr, Math.abs(ry), 0, ry > 0 ? Math.PI : 0, ry > 0 ? 2 * Math.PI : Math.PI); ctx.stroke();
      ctx.lineWidth = 0.8 + glow * 1.1;
      ctx.strokeStyle = rgba(col, (0.5 + glow * 0.5) * appear);
      ctx.beginPath(); ctx.ellipse(cx, yc, rr, Math.abs(ry), 0, ry > 0 ? 0 : Math.PI, ry > 0 ? Math.PI : 2 * Math.PI); ctx.stroke();
    }
    ctx.restore();

    ctx.lineWidth = 1; ctx.strokeStyle = rgba(GOLD, 0.6 * k);
    ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + 6.2832 * k); ctx.stroke();
  }

  function strokeCurve(c) {
    ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]); ctx.stroke();
  }
  // colour of the ether along x: teal fading in from the left, turning gold through the sphere, fading off the right
  function etherGradient(a) {
    var g = ctx.createLinearGradient(X0, 0, X1, 0), span = X1 - X0;
    function at(x) { return clamp((x - X0) / span, 0, 1); }
    g.addColorStop(0, rgba(TEAL, 0));
    g.addColorStop(at(30), rgba(TEAL, 0.62 * a));
    g.addColorStop(at(PX - 45), rgba(TEAL, 0.55 * a));
    g.addColorStop(at(PX + 10), rgba(mix(TEAL, GOLD, 0.6), 0.5 * a));
    g.addColorStop(at(PX + 60), rgba([226, 178, 96], 0.42 * a));
    g.addColorStop(at(590), rgba([226, 178, 96], 0.4 * a));
    g.addColorStop(1, rgba(GOLD, 0));
    return g;
  }

  var STRANDS = 54;
  function drawRibbon(t, ox, oy) {
    var reveal = X0 + (X1 - X0) * ease((intro - 1.1) / 1.6); // the ether flows in from the left on load
    if (reveal <= X0) return;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.beginPath(); ctx.rect(X0 - 10, -60, reveal - X0 + 10, H + 120); ctx.clip();
    ctx.globalCompositeOperation = "lighter"; // overlapping strands brighten, which gives the silk its sheen
    ctx.lineCap = "round";

    // soft haze under the strands: the "ether" itself
    var mid = 0.5;
    ctx.strokeStyle = etherGradient(0.07);
    ctx.lineWidth = 72; strokeCurve(tealStrand(mid, t)); strokeCurve(goldStrand(mid, t));
    ctx.lineWidth = 26; strokeCurve(tealStrand(mid, t)); strokeCurve(goldStrand(mid, t));

    // the strands
    var curves = [];
    for (var k = 0; k < STRANDS; k++) {
      var s = k / (STRANDS - 1);
      var tt = t + k * 0.012; // each strand lags its neighbour a little: the fan ripples rather than moving as one
      curves.push(tealStrand(s, tt), goldStrand(s, tt));
    }
    ctx.strokeStyle = etherGradient(1);
    ctx.lineWidth = 0.55;
    ctx.globalAlpha = 0.5;
    for (var i = 0; i < curves.length; i++) strokeCurve(curves[i]);

    // handoff pulses: the same strands, re-stroked with light only near the pulse
    for (var p = 0; p < pulses.length; p++) {
      var x = pulses[p].x, span = X1 - X0;
      var col = mix(mix(TEAL, GOLD, smooth(PX - 40, PX + 50, x)), BONE, 0.45);
      var g = ctx.createLinearGradient(X0, 0, X1, 0);
      var a = clamp((x - 50 - X0) / span, 0, 1), b = clamp((x - X0) / span, 0, 1), c = clamp((x + 50 - X0) / span, 0, 1);
      g.addColorStop(0, rgba(col, 0)); g.addColorStop(a, rgba(col, 0)); g.addColorStop(b, rgba(col, 0.9));
      g.addColorStop(c, rgba(col, 0)); g.addColorStop(1, rgba(col, 0));
      ctx.strokeStyle = g; ctx.globalAlpha = 0.8; ctx.lineWidth = 0.8;
      for (var j = 0; j < curves.length; j++) strokeCurve(curves[j]);
    }
    ctx.restore();
  }

  function drawStar(t, ox, oy) {
    var on = ease((intro - 2.2) / 0.6);
    if (on <= 0) return;
    var x = STAR.x + ox, y = STAR.y + oy;
    var sz = (19 + 1.6 * Math.sin(t * 1.7) + starFlash * 10) * on;
    var g = ctx.createRadialGradient(x, y, 0, x, y, sz * 1.5);
    g.addColorStop(0, rgba(GOLD, 0.22 + starFlash * 0.4)); g.addColorStop(1, rgba(GOLD, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, sz * 1.5, 0, 6.2832); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(0.05 * Math.sin(t * 0.6));
    ctx.fillStyle = rgba(mix(GOLD, BONE, starFlash * 0.6), 1);
    ctx.beginPath();
    var w = sz * 0.17;
    ctx.moveTo(0, -sz); ctx.quadraticCurveTo(w * 0.4, -w * 0.4, sz, 0); ctx.quadraticCurveTo(w * 0.4, w * 0.4, 0, sz);
    ctx.quadraticCurveTo(-w * 0.4, w * 0.4, -sz, 0); ctx.quadraticCurveTo(-w * 0.4, -w * 0.4, 0, -sz);
    ctx.fill(); ctx.restore();
  }

  // ── Frame ────────────────────────────────────────────────────────────────────
  function frame(now) {
    var dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
    last = now;
    if (!reduce) { clock += dt; intro += dt; }
    var t = reduce ? 7.3 : clock;

    // ease the pointer
    px += (tx - px) * 0.05; py += (ty - py) * 0.05;
    var ox = px * 8, oy = py * 6;
    // the whole emblem floats: a slow bob, and the orbit's tilt precesses a little
    var bob = reduce ? 0 : 4 * Math.sin(t * 0.42);
    oy += bob;
    orot = OROT + (reduce ? 0 : 0.05 * Math.sin(t * 0.13));
    var tilt = reduce ? 0.16 : 0.16 * Math.sin(t * 0.22) + py * 0.17;

    // pulses: spawn, travel, write a latitude line as they pass the pinch
    if (!reduce && intro > 3 && clock > nextPulse) { sendPulse(clock); nextPulse = clock + 6.5 + Math.random() * 3; }
    for (var p = pulses.length - 1; p >= 0; p--) {
      var pu = pulses[p];
      pu.x += SPEED * dt;
      if (!pu.wrote && pu.x > PINCH) {
        pu.wrote = true;
        lit[Math.floor(Math.random() * LAT)] = 1;
      }
      if (pu.x > STAR.x - 30 && pu.x < STAR.x - 30 + SPEED * dt + 0.1) starFlash = Math.max(starFlash, 0.8);
      if (pu.x > X1 + 40) pulses.splice(p, 1);
    }
    for (var i = 0; i < LAT; i++) {
      // a written line bleeds a little into its neighbours, then fades slowly (the record remembers for a while)
      if (lit[i] > 0.9) { if (i > 0) lit[i - 1] = Math.max(lit[i - 1], 0.35); if (i < LAT - 1) lit[i + 1] = Math.max(lit[i + 1], 0.35); }
      lit[i] *= Math.pow(0.82, dt);
    }
    starFlash *= Math.pow(0.15, dt);

    var k = ease(intro / 1.3);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawSpecks(t);
    drawRings(t, k, ox, oy);
    var cx = CX + ox, cy = CY + oy;
    drawOrbit(false, cx, cy, k);
    drawSatellite(false, t, cx, cy, k);
    drawSphere(t, k, tilt, cx, cy);
    drawRibbon(t, ox * 1.5, oy * 1.5);
    drawOrbit(true, cx, cy, k);
    drawSatellite(true, t, cx, cy, k);
    drawStar(t, ox * 2.2, oy * 2.2);

    if (running && !reduce) raf = requestAnimationFrame(frame);
  }

  function start() { if (running || reduce) return; running = true; last = 0; raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  size();
  if (reduce) { frame(0); }
  var visible = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; visible && !document.hidden ? start() : stop(); }).observe(host);
  }
  document.addEventListener("visibilitychange", function () { !document.hidden && visible ? start() : stop(); });
  window.addEventListener("resize", function () { size(); if (reduce) frame(0); });
  start();
})();
