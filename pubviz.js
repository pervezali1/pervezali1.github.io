/* ============================================================
   pubviz.js: a small animation under each publication.

   Each figure is <figure class="pubviz" data-pubviz="NAME" hidden>
   in index.html. The script reveals it only if the browser can
   draw it. An animation plays while it is on screen and stops at
   its end; with "reduce motion" switched on, the figure shows the
   end state and waits for the Play button. Fixed random seeds make
   every run look the same.

     nrald    arXiv:2610.11139, the ball experiment of Section 7.2.1
     pnsgld   arXiv:2609.25381, the quadratic example of Table 5
     hfhr     arXiv:2503.19066, an illustration on a normal target
     weather  IJAA 19 (2021) 29-46, an illustration with made-up numbers

   To remove an animation, delete its <figure> from index.html.
   ============================================================ */
(function () {
  'use strict';

  var figures = document.querySelectorAll('figure[data-pubviz]');
  var probe = document.createElement('canvas');
  if (!figures.length || !window.requestAnimationFrame || !window.Float64Array || !window.Float32Array ||
      !Math.log10 || !Math.imul || !probe.getContext || !probe.getContext('2d')) { return; }

  /* ---------- Colours and font, taken from styles.css ---------- */
  var css = window.getComputedStyle(document.documentElement);
  var token = function (name, fallback) {
    var value = css.getPropertyValue(name).trim();
    return value || fallback;
  };
  var COLOR = {
    standard: token('--navy-soft', '#3B4A62'),
    ours: token('--teal', '#0F6B68'),
    oursSoft: token('--teal-line', '#2B8A85'),
    ink: token('--navy', '#15243D'),
    muted: token('--muted', '#586375'),
    rule: token('--rule', '#DCD4C7'),
    wash: token('--teal-wash', '#DDEDEA'),
    tint: token('--paper-tint', '#EFEAE1'),
    paper: token('--paper-raised', '#FCFBF8')
  };
  var FONT = token('--font-sans', 'system-ui, sans-serif');
  var TICK_FONT = '10.5px ' + FONT;
  var LABEL_FONT = '600 11px ' + FONT;
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  var rgb = function (hex, fallback) {
    var m = /^#([0-9a-f]{6})$/i.exec(hex);
    var v = m ? parseInt(m[1], 16) : fallback;
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  };
  var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };
  var percent = function (p) { return (100 * p).toFixed(p < 0.1 ? 1 : 0) + '%'; };

  /* ---------- Random numbers: mulberry32 and Box–Muller ---------- */
  var makeRng = function (seed) {
    var state = seed >>> 0, spare = 0, hasSpare = false;
    var uniform = function () {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    var normal = function () {
      if (hasSpare) { hasSpare = false; return spare; }
      var u = uniform();
      while (u === 0) { u = uniform(); }
      var r = Math.sqrt(-2 * Math.log(u)), a = 2 * Math.PI * uniform();
      spare = r * Math.sin(a);
      hasSpare = true;
      return r * Math.cos(a);
    };
    return { uniform: uniform, normal: normal };
  };

  /* ---------- Drawing helpers ---------- */
  // Match a canvas to its CSS size and the screen's pixel ratio; drawing then
  // uses CSS pixels. "fresh" is true when the bitmap was resized (and so cleared).
  var fit = function (canvas) {
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    var bw = Math.round(w * ratio), bh = Math.round(h * ratio), fresh = false;
    if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; fresh = true; }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { ctx: ctx, w: w, h: h, fresh: fresh };
  };

  // Map data to pixels inside a box; either axis may be logarithmic.
  var scale = function (box, xr, yr, xlog, ylog) {
    var tx = function (v) { return xlog ? Math.log10(v) : v; };
    var ty = function (v) { return ylog ? Math.log10(v) : v; };
    var x0 = tx(xr[0]), x1 = tx(xr[1]), y0 = ty(yr[0]), y1 = ty(yr[1]);
    return {
      box: box,
      x: function (v) { return box.x + (tx(v) - x0) / (x1 - x0) * box.w; },
      y: function (v) { return box.y + box.h - (ty(v) - y0) / (y1 - y0) * box.h; }
    };
  };

  var clip = function (ctx, box) {
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
  };

  var axes = function (ctx, s, xticks, yticks) {
    var b = s.box, bottom = Math.round(b.y + b.h) + 0.5, left = Math.round(b.x) + 0.5;
    ctx.save();
    ctx.strokeStyle = COLOR.rule;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, b.y);
    ctx.lineTo(left, bottom);
    ctx.lineTo(b.x + b.w, bottom);
    ctx.stroke();
    ctx.fillStyle = COLOR.muted;
    ctx.font = TICK_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    xticks.forEach(function (t) {
      var px = Math.round(s.x(t[0])) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, bottom);
      ctx.lineTo(px, bottom + 4);
      ctx.stroke();
      ctx.fillText(t[1], px, bottom + 5);
    });
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    yticks.forEach(function (t) {
      var py = Math.round(s.y(t[0])) + 0.5;
      ctx.beginPath();
      ctx.moveTo(left - 4, py);
      ctx.lineTo(left, py);
      ctx.stroke();
      ctx.fillText(t[1], left - 6, py);
    });
    ctx.restore();
  };

  var hline = function (ctx, s, v, dash, label, color) {
    var py = Math.round(s.y(v)) + 0.5;
    ctx.save();
    ctx.strokeStyle = color || COLOR.muted;
    ctx.lineWidth = 1;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(s.box.x, py);
    ctx.lineTo(s.box.x + s.box.w, py);
    ctx.stroke();
    if (label) {
      ctx.fillStyle = color || COLOR.muted;
      ctx.font = TICK_FONT;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(label, s.box.x + s.box.w - 3, py - 2);
    }
    ctx.restore();
  };

  // A small legend in the top-right corner of a plot: [[text, colour, dash], ...]
  var legend = function (ctx, s, items) {
    ctx.save();
    ctx.font = TICK_FONT;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    var x = s.box.x + s.box.w - 4, y = s.box.y + 8;
    items.forEach(function (it, i) {
      var yy = y + i * 14;
      ctx.fillStyle = it[1];
      ctx.fillText(it[0], x, yy);
      var tw = ctx.measureText(it[0]).width;
      ctx.strokeStyle = it[1];
      ctx.lineWidth = 2;
      ctx.setLineDash(it[2] || []);
      ctx.beginPath();
      ctx.moveTo(x - tw - 20, yy + 0.5);
      ctx.lineTo(x - tw - 5, yy + 0.5);
      ctx.stroke();
    });
    ctx.restore();
  };

  // Text with a subscript, e.g. a + δ drawn lower and smaller.
  var subText = function (ctx, text, sub, x, y, size) {
    ctx.fillText(text, x, y);
    var w = ctx.measureText(text).width, font = ctx.font;
    ctx.font = font.replace(/\d+(\.\d+)?px/, Math.round(size * 0.8) + 'px');
    ctx.fillText(sub, x + w + 0.5, y + 3);
    ctx.font = font;
  };

  /* =====================================================================
     1. NRALD on a ball: arXiv:2610.11139, Section 7.2.1, target (B).
        Same target, anchor, step size, starting point, circulation and
        error measure as the paper, with fewer walkers.
     ===================================================================== */
  var nrald = function (get) {
    var N = 2000;        // walkers per panel (the paper uses 5000)
    var ETA = 5e-4;      // step size, as in the paper
    var R = 0.5;         // radius of the ball K
    var DELTA = 0.1;     // smoothing of the anchor U0
    var S = 16;          // circulation J_s(x) v = s x × v
    var K_END = 1500;    // iterations per run
    var T_ANIM = 9;      // seconds per run
    var K0 = 20;         // iterations advance on a shifted logarithmic clock
    var EVERY = 5;       // W1 is measured every EVERY iterations
    var SEED = 7213;
    var i, j, k;

    // Sigma = D C D with D = diag(0.5, 1, 2), C_ii = 1, C_ij = 0.6, and Sigma = L L^T.
    var dg = [0.5, 1, 2], L = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Li = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (i = 0; i < 3; i++) {
      for (j = 0; j <= i; j++) {
        var sum = dg[i] * dg[j] * (i === j ? 1 : 0.6);
        for (k = 0; k < j; k++) { sum -= L[i][k] * L[j][k]; }
        L[i][j] = i === j ? Math.sqrt(sum) : sum / L[j][j];
      }
    }
    for (i = 0; i < 3; i++) {
      Li[i][i] = 1 / L[i][i];
      for (j = 0; j < i; j++) {
        var acc = 0;
        for (k = j; k < i; k++) { acc -= L[i][k] * Li[k][j]; }
        Li[i][j] = acc / L[i][i];
      }
    }
    var a00 = L[0][0], a10 = L[1][0], a11 = L[1][1], a20 = L[2][0], a21 = L[2][1], a22 = L[2][2];
    var b00 = Li[0][0], b10 = Li[1][0], b11 = Li[1][1], b20 = Li[2][0], b21 = Li[2][1], b22 = Li[2][2];
    var D2 = DELTA * DELTA, R2 = R * R, X0 = R / Math.sqrt(3);   // start at (1, 1, 1) / (2√3)

    var laplace = function (rng) {
      var e = -Math.log(1 - rng.uniform());
      return rng.uniform() < 0.5 ? -e : e;
    };
    // Exact samples of the target by rejection, as in the paper.
    var exact = function (n, rng) {
      var out = new Float64Array(3 * n), got = 0;
      while (got < n) {
        var y0 = laplace(rng), y1 = laplace(rng), y2 = laplace(rng);
        var x0 = a00 * y0, x1 = a10 * y0 + a11 * y1, x2 = a20 * y0 + a21 * y1 + a22 * y2;
        if (x0 * x0 + x1 * x1 + x2 * x2 <= R2) {
          out[3 * got] = x0; out[3 * got + 1] = x1; out[3 * got + 2] = x2;
          got++;
        }
      }
      return out;
    };
    var sortedCoords = function (pts) {
      var res = [];
      for (var c = 0; c < 3; c++) {
        var arr = new Float64Array(N);
        for (var n = 0; n < N; n++) { arr[n] = pts[3 * n + c]; }
        arr.sort();
        res.push(arr);
      }
      return res;
    };
    // W1 distance to a reference sample in each coordinate, averaged over the
    // three coordinates: equation (7.20) of the paper.
    var buf = new Float64Array(N);
    var w1 = function (pts, ref) {
      var total = 0;
      for (var c = 0; c < 3; c++) {
        var n;
        for (n = 0; n < N; n++) { buf[n] = pts[3 * n + c]; }
        buf.sort();
        var r = ref[c], s = 0;
        for (n = 0; n < N; n++) { s += Math.abs(buf[n] - r[n]); }
        total += s / N;
      }
      return total / 3;
    };

    // Shading: the exact density of the first two coordinates.
    var heatImage = function (G) {
      var dens = new Float64Array(G * G), max = 0, Q = 24, r, c, p;
      for (r = 0; r < G; r++) {
        for (c = 0; c < G; c++) {
          var x0 = -R + (c + 0.5) * 2 * R / G, x1 = R - (r + 0.5) * 2 * R / G, rr = x0 * x0 + x1 * x1;
          if (rr >= R2) { continue; }
          var hz = Math.sqrt(R2 - rr), s = 0;
          for (var q = 0; q < Q; q++) {
            var x2 = -hz + (q + 0.5) * 2 * hz / Q;
            var y0 = b00 * x0, y1 = b10 * x0 + b11 * x1, y2 = b20 * x0 + b21 * x1 + b22 * x2;
            s += Math.exp(-Math.abs(y0) - Math.abs(y1) - Math.abs(y2));
          }
          s *= hz;
          dens[r * G + c] = s;
          if (s > max) { max = s; }
        }
      }
      var cv = document.createElement('canvas');
      cv.width = G; cv.height = G;
      var cx = cv.getContext('2d'), img = cx.createImageData(G, G);
      var lo = rgb(COLOR.paper, 0xFCFBF8), hi = rgb(COLOR.standard, 0x3B4A62);
      for (p = 0; p < G * G; p++) {
        var mix = 0.05 + 0.42 * dens[p] / max, o = 4 * p;
        img.data[o] = Math.round(lo[0] + (hi[0] - lo[0]) * mix);
        img.data[o + 1] = Math.round(lo[1] + (hi[1] - lo[1]) * mix);
        img.data[o + 2] = Math.round(lo[2] + (hi[2] - lo[2]) * mix);
        img.data[o + 3] = 255;
      }
      cx.putImageData(img, 0, 0);
      return cv;
    };

    var ref = null, floor = 0, heat = null, st = null;
    var prepare = function () {
      if (ref) { return; }
      var rng = makeRng(SEED);
      ref = sortedCoords(exact(N, rng));
      var total = 0;
      for (var p = 0; p < 4; p++) { total += w1(exact(N, rng), sortedCoords(exact(N, rng))); }
      floor = total / 4;                // two-sample floor for N walkers
      heat = heatImage(72);
    };

    // One projected step of the anchored scheme with drift -a (I + J_s) ∇U0,
    // a = exp(U - U0); only U0 is differentiated.
    var step = function (X, s, noise) {
      for (var o = 0; o < 3 * N; o += 3) {
        var x0 = X[o], x1 = X[o + 1], x2 = X[o + 2];
        var y0 = b00 * x0, y1 = b10 * x0 + b11 * x1, y2 = b20 * x0 + b21 * x1 + b22 * x2;
        var q0 = Math.sqrt(y0 * y0 + D2), q1 = Math.sqrt(y1 * y1 + D2), q2 = Math.sqrt(y2 * y2 + D2);
        var a = Math.exp(Math.abs(y0) + Math.abs(y1) + Math.abs(y2) - q0 - q1 - q2);
        var u0 = y0 / q0, u1 = y1 / q1, u2 = y2 / q2;
        var g0 = b00 * u0 + b10 * u1 + b20 * u2, g1 = b11 * u1 + b21 * u2, g2 = b22 * u2;
        var d0 = g0, d1 = g1, d2 = g2;
        if (s) {
          d0 += s * (x1 * g2 - x2 * g1);
          d1 += s * (x2 * g0 - x0 * g2);
          d2 += s * (x0 * g1 - x1 * g0);
        }
        var ea = ETA * a, sd = Math.sqrt(2 * ea);
        var z0 = x0 - ea * d0 + sd * noise[o];
        var z1 = x1 - ea * d1 + sd * noise[o + 1];
        var z2 = x2 - ea * d2 + sd * noise[o + 2];
        var rr = z0 * z0 + z1 * z1 + z2 * z2;
        if (rr > R2) {
          var f = R / Math.sqrt(rr);
          z0 *= f; z1 *= f; z2 *= f;
        }
        X[o] = z0; X[o + 1] = z1; X[o + 2] = z2;
      }
    };

    var reset = function () {
      prepare();
      var Xr = new Float64Array(3 * N), Xn = new Float64Array(3 * N);
      for (var n = 0; n < 3 * N; n++) { Xr[n] = X0; Xn[n] = X0; }
      st = { k: 0, clock: 0, Xr: Xr, Xn: Xn, noise: new Float64Array(3 * N), rng: makeRng(SEED + 1), wr: [], wn: [] };
      st.wr.push(w1(Xr, ref));
      st.wn.push(st.wr[0]);
    };
    var iterate = function () {
      var noise = st.noise, rng = st.rng;
      for (var n = 0; n < 3 * N; n++) { noise[n] = rng.normal(); }   // the same noise for both samplers
      step(st.Xr, 0, noise);
      step(st.Xn, S, noise);
      st.k++;
      if (st.k % EVERY === 0) {
        st.wr.push(w1(st.Xr, ref));
        st.wn.push(w1(st.Xn, ref));
      }
    };
    // Iterations after which W1 stays below m times the floor (the paper's tau_m).
    var tau = function (w, m) {
      for (var n = w.length - 1; n >= 0; n--) {
        if (w[n] > m * floor) { return n === w.length - 1 ? 0 : (n + 1) * EVERY; }
      }
      return 0;
    };

    var drawDisc = function (canvas, X, color) {
      var c = fit(canvas), ctx = c.ctx, side = Math.min(c.w, c.h);
      ctx.clearRect(0, 0, c.w, c.h);
      var cx = c.w / 2, cy = c.h / 2, rad = side / 2 - 8, sc = rad / R;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, 2 * Math.PI);
      ctx.clip();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(heat, cx - rad, cy - rad, 2 * rad, 2 * rad);
      ctx.restore();
      ctx.strokeStyle = COLOR.rule;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.45;
      var d = side >= 240 ? 1.7 : 1.4, hd = d / 2;
      for (var o = 0; o < 3 * N; o += 3) { ctx.fillRect(cx + X[o] * sc - hd, cy - X[o + 1] * sc - hd, d, d); }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = COLOR.ink;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx + X0 * sc, cy - X0 * sc, 4.5, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = COLOR.muted;
      ctx.font = TICK_FONT;
      ctx.textBaseline = 'bottom';
      ctx.textAlign = 'left';
      ctx.fillText('x₁ →', 6, c.h - 4);
      ctx.textBaseline = 'top';
      ctx.fillText('↑ x₂', 6, 4);
    };

    var series = function (ctx, s, w, color) {
      ctx.save();
      clip(ctx, s.box);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (var n = 1; n < w.length; n++) {
        var px = s.x(n * EVERY), py = s.y(Math.max(w[n], 0.004));
        if (n === 1) { ctx.moveTo(px, py); } else { ctx.lineTo(px, py); }
      }
      ctx.stroke();
      ctx.restore();
    };
    var marker = function (ctx, s, t, color, above) {
      if (!t) { return; }
      var px = s.x(t), py = s.y(3 * floor);
      ctx.save();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, 2 * Math.PI);
      ctx.fill();
      ctx.font = '600 10.5px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = above ? 'bottom' : 'top';
      ctx.fillText(String(t), px, above ? py - 6 : py + 6);
      ctx.restore();
    };
    var drawChart = function (canvas) {
      var c = fit(canvas), ctx = c.ctx;
      ctx.clearRect(0, 0, c.w, c.h);
      var s = scale({ x: 40, y: 10, w: c.w - 52, h: c.h - 30 }, [5, K_END], [0.004, 0.4], true, true);
      axes(ctx, s, [[10, '10'], [100, '100'], [1000, '1000']], [[0.01, '0.01'], [0.1, '0.1']]);
      hline(ctx, s, floor, [1.5, 3], '');
      hline(ctx, s, 3 * floor, [5, 4], '');
      series(ctx, s, st.wr, COLOR.standard);
      series(ctx, s, st.wn, COLOR.ours);
      legend(ctx, s, [['J = 0', COLOR.standard], ['s = 16', COLOR.ours]]);
      ctx.fillStyle = COLOR.muted;
      ctx.font = TICK_FONT;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('3 × floor', s.box.x + 4, s.y(3 * floor) - 2);
      ctx.fillText('floor', s.box.x + 4, s.y(floor) - 2);
      if (st.k >= K_END) {
        marker(ctx, s, tau(st.wn, 3), COLOR.ours, false);
        marker(ctx, s, tau(st.wr, 3), COLOR.standard, true);
      }
    };

    return {
      reset: reset,
      update: function (dt) {
        // k(t) = (K0 + K_END)^(t/T) K0^(1 - t/T) - K0: slow at first, matching the chart's log axis
        st.clock = Math.min(st.clock + dt, T_ANIM);
        var u = st.clock / T_ANIM, budget = 16;
        var target = Math.min(K_END, Math.floor(Math.pow(K0 + K_END, u) * Math.pow(K0, 1 - u) - K0 + 1e-9));
        while (st.k < target && budget-- > 0) { iterate(); }
        if (st.k < target) {   // a slow device: time waits for the walkers
          st.clock = T_ANIM * Math.log((st.k + K0) / K0) / Math.log((K_END + K0) / K0);
        }
      },
      finish: function () { while (st.k < K_END) { iterate(); } st.clock = T_ANIM; },
      done: function () { return st.k >= K_END; },
      draw: function () {
        drawDisc(get('rev'), st.Xr, COLOR.standard);
        drawDisc(get('nonrev'), st.Xn, COLOR.ours);
        drawChart(get('chart'));
      },
      status: function () { return 'Iteration ' + st.k + ' of ' + K_END; },
      summary: function () {
        var tr = tau(st.wr, 3), tn = tau(st.wn, 3);
        if (!tr || !tn) { return ''; }
        return 'In this run, W₁ stays below 3 × floor from iteration ' + tn + ' with NRALD (s = 16) and from iteration ' +
          tr + ' without circulation: ' + (tr / tn).toFixed(1) + ' times sooner.';
      }
    };
  };

  /* =====================================================================
     2. Penalized nonreversible Langevin: arXiv:2609.25381, the quadratic
        example of Table 5. The chart uses the exact Gaussian mean and
        covariance recursion of the Euler chain; the particles follow the
        same chain.
     ===================================================================== */
  var pnsgld = function (get) {
    var K_END = 2000, T_ANIM = 8, NP = 260, SEED = 5381;
    var X_LO = -2, X_HI = 5, Y_HALF = 0.7;
    var methods = [
      { name: 'PSGLD, a = 0', sub: '', q: 0.1564, color: COLOR.standard, dash: [], width: 1.8 },
      { name: 'PNSGLD, a = 1', sub: '', q: 0.1171, color: COLOR.oursSoft, dash: [5, 3], width: 1.8 },
      { name: 'PNSGLD, a = a', sub: 'δ', q: 0.0313, color: COLOR.ours, dash: [], width: 2.2 }
    ];
    var delta = 0.02, Lam = 0, st = null;

    var setup = function () {
      Lam = 1 + 2 / delta;
      var tuned = (Lam - 1) / (2 * Math.sqrt(Lam));
      methods.forEach(function (m, idx) {
        var a = idx === 0 ? 0 : (idx === 1 ? 1 : tuned);
        // B H with B = I + J_a, J_a = [[0, a], [-a, 0]], H = diag(1, Lam)
        var p11 = 1, p12 = a * Lam, p21 = -a, p22 = Lam;
        var tr = p11 + p22, det = p11 * p22 - p12 * p21, disc = tr * tr / 4 - det;
        // min over eigenvalues mu of 2 Re(mu) / |mu|^2
        var ratio = disc >= 0 ? 2 / (tr / 2 + Math.sqrt(disc)) : tr / det;
        var eta = m.q * ratio;
        var M = [1 - eta * p11, -eta * p12, -eta * p21, 1 - eta * p22];
        // Q = 2 eta I + eta^2 / 8 B B^T = q I, because B B^T = (1 + a^2) I
        var q = 2 * eta + eta * eta * (1 + a * a) / 8;
        m.M = M;
        m.sd = Math.sqrt(q);
        var W = new Float64Array(K_END + 1), mx = 1, my = 0, c11 = 1, c12 = 0, c22 = 1 / Lam, hit = -1;
        for (var kk = 0; kk <= K_END; kk++) {
          // W2 between N(mean, C) and the penalized target N(0, H^-1)
          var trP = c11 + c22 / Lam, detP = Math.max(c11 * c22 - c12 * c12, 0) / Lam;
          var w2 = mx * mx + my * my + c11 + c22 + 1 + 1 / Lam - 2 * Math.sqrt(trP + 2 * Math.sqrt(detP));
          W[kk] = Math.sqrt(Math.max(w2, 0));
          if (hit < 0 && W[kk] <= 0.05) { hit = kk; }
          var nx = M[0] * mx + M[1] * my, ny = M[2] * mx + M[3] * my;
          mx = nx; my = ny;
          var t11 = M[0] * c11 + M[1] * c12, t12 = M[0] * c12 + M[1] * c22;
          var t21 = M[2] * c11 + M[3] * c12, t22 = M[2] * c12 + M[3] * c22;
          var n11 = t11 * M[0] + t12 * M[1] + q, n12 = t11 * M[2] + t12 * M[3], n22 = t21 * M[2] + t22 * M[3] + q;
          c11 = n11; c12 = n12; c22 = n22;
        }
        m.W = W;
        m.hit = hit;
      });
    };

    var reset = function () {
      setup();
      var rng = makeRng(SEED), base = new Float64Array(2 * NP), n;
      for (n = 0; n < 2 * NP; n++) { base[n] = rng.normal(); }
      st = { k: 0, clock: 0, rng: makeRng(SEED + 1), xi: new Float64Array(2 * NP), clouds: [], means: [] };
      methods.forEach(function () {
        // h0 ~ N((1, 0), H^-1): one unit away along the constraint
        var h = new Float64Array(2 * NP);
        for (n = 0; n < NP; n++) {
          h[2 * n] = 1 + base[2 * n];
          h[2 * n + 1] = base[2 * n + 1] / Math.sqrt(Lam);
        }
        st.clouds.push(h);
        st.means.push([1, 0]);
      });
    };
    var iterate = function () {
      var xi = st.xi, rng = st.rng;
      for (var n = 0; n < 2 * NP; n++) { xi[n] = rng.normal(); }   // the same noise in every lane
      methods.forEach(function (m, idx) {
        var h = st.clouds[idx], M = m.M, sd = m.sd;
        for (var o = 0; o < 2 * NP; o += 2) {
          var u = h[o], v = h[o + 1];
          h[o] = M[0] * u + M[1] * v + sd * xi[o];
          h[o + 1] = M[2] * u + M[3] * v + sd * xi[o + 1];
        }
        var mm = st.means[idx], mx = M[0] * mm[0] + M[1] * mm[1], my = M[2] * mm[0] + M[3] * mm[1];
        mm[0] = mx; mm[1] = my;
      });
      st.k++;
    };

    var drawLanes = function (canvas) {
      var c = fit(canvas), ctx = c.ctx;
      ctx.clearRect(0, 0, c.w, c.h);
      var left = 8, right = 8, top = 4, axisH = 20, gap = 7, labelH = 16;
      var laneH = (c.h - top - axisH - 2 * gap) / 3, width = c.w - left - right;
      var sx = width / (X_HI - X_LO);
      var px = function (x) { return left + (x - X_LO) * sx; };
      methods.forEach(function (m, idx) {
        var y0 = top + idx * (laneH + gap), plotTop = y0 + labelH, plotH = laneH - labelH;
        var yc = plotTop + plotH / 2, sy = plotH / 2 / Y_HALF;
        ctx.fillStyle = COLOR.tint;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(left, plotTop, width, plotH);
        ctx.globalAlpha = 1;
        // the penalized target: two-standard-deviation ellipse
        ctx.save();
        ctx.strokeStyle = COLOR.muted;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(px(1), yc, 2 * sx, Math.max(2 / Math.sqrt(Lam) * sy, 0.5), 0, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.restore();
        // particles and the mean of the chain
        ctx.save();
        clip(ctx, { x: left, y: plotTop, w: width, h: plotH });
        ctx.fillStyle = m.color;
        ctx.globalAlpha = 0.55;
        var h = st.clouds[idx];
        for (var o = 0; o < 2 * NP; o += 2) { ctx.fillRect(px(1 + h[o]) - 1, yc - h[o + 1] * sy - 1, 2, 2); }
        ctx.globalAlpha = 1;
        var mx = px(1 + st.means[idx][0]);
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mx, plotTop + 2);
        ctx.lineTo(mx, plotTop + plotH - 2);
        ctx.stroke();
        ctx.restore();
        // labels
        ctx.font = LABEL_FONT;
        ctx.fillStyle = m.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        if (m.sub) { subText(ctx, m.name, m.sub, left, y0 + 11, 11); } else { ctx.fillText(m.name, left, y0 + 11); }
        ctx.font = TICK_FONT;
        ctx.textAlign = 'right';
        ctx.fillStyle = COLOR.muted;
        ctx.fillText('W₂ = ' + m.W[st.k].toFixed(3), c.w - right, y0 + 11);
      });
      // axis along the constraint
      var ay = Math.round(c.h - axisH + 3) + 0.5;
      ctx.strokeStyle = COLOR.rule;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, ay);
      ctx.lineTo(left + width, ay);
      ctx.stroke();
      ctx.fillStyle = COLOR.muted;
      ctx.font = TICK_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (var t = -1; t <= 4; t++) {
        var tx = Math.round(px(t)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(tx, ay);
        ctx.lineTo(tx, ay + 3);
        ctx.stroke();
        ctx.fillText(t === 1 ? '1 = target mean' : String(t), tx, ay + 4);
      }
      ctx.textAlign = 'right';
      ctx.fillText('x₁', left + width, ay + 4);
    };

    var drawChart = function (canvas) {
      var c = fit(canvas), ctx = c.ctx;
      ctx.clearRect(0, 0, c.w, c.h);
      var s = scale({ x: 40, y: 10, w: c.w - 50, h: c.h - 30 }, [1, K_END], [0.01, 1.5], true, true);
      axes(ctx, s, [[1, '1'], [10, '10'], [100, '100'], [1000, '1000']], [[0.01, '0.01'], [0.1, '0.1'], [1, '1']]);
      hline(ctx, s, 0.05, [5, 4], '');
      ctx.fillStyle = COLOR.muted;
      ctx.font = TICK_FONT;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('0.05', s.box.x + 4, s.y(0.05) + 3);
      methods.forEach(function (m) {
        ctx.save();
        clip(ctx, s.box);
        ctx.strokeStyle = m.color;
        ctx.lineWidth = m.width;
        ctx.setLineDash(m.dash);
        ctx.lineJoin = 'round';
        ctx.beginPath();
        var lastX = -1;
        for (var kk = 1; kk <= st.k; kk++) {
          var x = s.x(kk);
          if (kk < st.k && x - lastX < 0.6) { continue; }   // skip points closer than a pixel
          var y = s.y(Math.max(m.W[kk], 0.01));
          if (lastX < 0) { ctx.moveTo(x, y); } else { ctx.lineTo(x, y); }
          lastX = x;
        }
        ctx.stroke();
        ctx.restore();
      });
      // where each sampler first reaches W2 <= 0.05
      methods.forEach(function (m, idx) {
        if (m.hit < 0 || st.k < m.hit) { return; }
        var x = s.x(m.hit), y = s.y(0.05), above = idx !== 1;
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, 2 * Math.PI);
        ctx.fill();
        ctx.font = '600 10.5px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = above ? 'bottom' : 'top';
        ctx.fillText(String(m.hit), x, above ? y - 6 : y + 6);
      });
    };

    return {
      reset: reset,
      choose: function (value) { var v = parseFloat(value); if (v > 0) { delta = v; } },
      update: function (dt) {
        st.clock = Math.min(st.clock + dt, T_ANIM);
        // iterations advance on a logarithmic clock, like the chart's axis
        var target = Math.min(K_END, Math.floor(Math.pow(K_END + 1, st.clock / T_ANIM) - 1 + 1e-9)), budget = 80;
        while (st.k < target && budget-- > 0) { iterate(); }
      },
      finish: function () { while (st.k < K_END) { iterate(); } st.clock = T_ANIM; },
      done: function () { return st.k >= K_END; },
      draw: function () {
        drawLanes(get('lanes'));
        drawChart(get('chart'));
      },
      status: function () { return 'δ = ' + delta + ', iteration ' + st.k; },
      summary: function () {
        return 'First iteration with W₂ ≤ 0.05 at δ = ' + delta + ': ' + methods[2].hit + ' for PNSGLD with the tuned a, ' +
          methods[1].hit + ' with a = 1 and ' + methods[0].hit + ' for PSGLD, as in Table 5 of the paper.';
      }
    };
  };

  /* =====================================================================
     3. Large deviations of empirical measures: arXiv:2503.19066.
        An illustration on a standard normal target, not from the paper.
        Overdamped:  dθ = −θ dt + √2 dW
        HFHR (α = β = 1):  dθ = (r − θ) dt + √2 dW,  dr = (−θ − r) dt + √2 dB
     ===================================================================== */
  var hfhr = function (get) {
    var NCH = 2000, NDRAW = 80, H = 0.01, T_END = 100, RATE = 10, EPS = 0.25, SEED = 1903;
    var REC = 10;                                  // record every REC steps (0.1 time units)
    var NREC = Math.round(T_END / (H * REC));
    var STEPS = Math.round(T_END / H), SQ = Math.sqrt(2 * H), Y_HALF = 1.6;
    var st = null;

    var record = function (initial) {
      var k = st.k, r = st.rec, outO = 0, outH = 0;
      for (var i = 0; i < NCH; i++) {
        var aO = initial ? st.thO[i] : st.sO[i] / k, aH = initial ? st.thH[i] : st.sH[i] / k;
        if (Math.abs(aO) > EPS) { outO++; }
        if (Math.abs(aH) > EPS) { outH++; }
        if (i < NDRAW) { st.avgO[r * NDRAW + i] = aO; st.avgH[r * NDRAW + i] = aH; }
      }
      st.fracO[r] = outO / NCH;
      st.fracH[r] = outH / NCH;
    };
    var reset = function () {
      var rng = makeRng(SEED);
      st = {
        k: 0, clock: 0, rec: 0, rng: makeRng(SEED + 1), drawn: { old: -1, hfhr: -1 },
        thO: new Float64Array(NCH), sO: new Float64Array(NCH),
        thH: new Float64Array(NCH), rH: new Float64Array(NCH), sH: new Float64Array(NCH),
        avgO: new Float32Array(NDRAW * (NREC + 1)), avgH: new Float32Array(NDRAW * (NREC + 1)),
        fracO: new Float64Array(NREC + 1), fracH: new Float64Array(NREC + 1)
      };
      for (var i = 0; i < NCH; i++) {      // start in equilibrium, the same θ for both
        var t = rng.normal();
        st.thO[i] = t;
        st.thH[i] = t;
        st.rH[i] = rng.normal();
      }
      record(true);
    };
    var stepOnce = function () {
      var rng = st.rng, thO = st.thO, sO = st.sO, thH = st.thH, rH = st.rH, sH = st.sH;
      for (var i = 0; i < NCH; i++) {
        var w = rng.normal(), b = rng.normal();        // the θ-noise is shared
        var x = thO[i] - H * thO[i] + SQ * w;
        thO[i] = x;
        sO[i] += x;
        var th = thH[i], r = rH[i];
        var thn = th + H * (r - th) + SQ * w;
        rH[i] = r + H * (-th - r) + SQ * b;
        thH[i] = thn;
        sH[i] += thn;
      }
      st.k++;
      if (st.k % REC === 0) { st.rec++; record(false); }
    };

    // The running averages only grow to the right, so new pieces are added to
    // what is on the canvas; everything is redrawn after a resize or restart.
    var drawFan = function (key, avg, color, full) {
      var c = fit(get(key)), ctx = c.ctx;
      var s = scale({ x: 30, y: 8, w: c.w - 46, h: c.h - 28 }, [0, T_END], [-Y_HALF, Y_HALF], false, false);
      if (c.fresh || full || st.drawn[key] < 0) {
        ctx.clearRect(0, 0, c.w, c.h);
        ctx.fillStyle = COLOR.wash;
        ctx.fillRect(s.box.x, s.y(EPS), s.box.w, s.y(-EPS) - s.y(EPS));
        hline(ctx, s, 0, [2, 3], '');
        axes(ctx, s, [[0, '0'], [50, '50'], [100, '100']], [[-1, '−1'], [0, '0'], [1, '1']]);
        ctx.fillStyle = COLOR.muted;
        ctx.font = TICK_FONT;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText('±0.25', s.box.x + s.box.w - 3, s.y(EPS) - 2);
        st.drawn[key] = 0;
      }
      var from = st.drawn[key], to = st.rec;
      if (to <= from) { return; }
      ctx.save();
      clip(ctx, s.box);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1;
      ctx.lineJoin = 'round';
      for (var j = 0; j < NDRAW; j++) {     // one stroke per chain, so dense regions look darker
        ctx.beginPath();
        ctx.moveTo(s.x(from * H * REC), s.y(avg[from * NDRAW + j]));
        for (var r = from + 1; r <= to; r++) { ctx.lineTo(s.x(r * H * REC), s.y(avg[r * NDRAW + j])); }
        ctx.stroke();
      }
      ctx.restore();
      st.drawn[key] = to;
    };
    var drawChart = function () {
      var c = fit(get('chart')), ctx = c.ctx;
      ctx.clearRect(0, 0, c.w, c.h);
      var s = scale({ x: 40, y: 10, w: c.w - 56, h: c.h - 30 }, [0, T_END], [0.005, 1], false, true);
      axes(ctx, s, [[0, '0'], [50, '50'], [100, '100']], [[0.01, '1%'], [0.1, '10%'], [1, '100%']]);
      [[st.fracO, COLOR.standard], [st.fracH, COLOR.ours]].forEach(function (p) {
        ctx.save();
        clip(ctx, s.box);
        ctx.strokeStyle = p[1];
        ctx.lineWidth = 1.8;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (var r = 0; r <= st.rec; r++) {
          var x = s.x(r * H * REC), y = s.y(Math.max(p[0][r], 0.005));
          if (r) { ctx.lineTo(x, y); } else { ctx.moveTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      });
      legend(ctx, s, [['overdamped', COLOR.standard], ['HFHR', COLOR.ours]]);
    };

    return {
      reset: reset,
      update: function (dt) {
        st.clock = Math.min(st.clock + dt, T_END / RATE);
        var target = Math.min(STEPS, Math.floor(st.clock * RATE / H + 1e-9)), budget = 40;
        while (st.k < target && budget-- > 0) { stepOnce(); }
        if (st.k < target) { st.clock = st.k * H / RATE; }
      },
      finish: function () { while (st.k < STEPS) { stepOnce(); } st.clock = T_END / RATE; },
      done: function () { return st.k >= STEPS; },
      draw: function (full) {
        drawFan('old', st.avgO, COLOR.standard, full);
        drawFan('hfhr', st.avgH, COLOR.ours, full);
        drawChart();
      },
      status: function () { return 't = ' + (st.k * H).toFixed(1); },
      summary: function () {
        return 'At t = 100, ' + percent(st.fracH[st.rec]) + ' of the HFHR averages and ' + percent(st.fracO[st.rec]) +
          ' of the overdamped averages are more than 0.25 from the mean.';
      }
    };
  };

  /* =====================================================================
     4. Weather derivatives under volatility uncertainty: IJAA 19 (2021).
        An illustration with made-up numbers; the paper has no numerical
        example. Daily mean temperature, one winter month:
        T(d+1) = m(d+1) + (1 − A)(T(d) − m(d)) + SIG · v · z,  v in [LO, HI]
     ===================================================================== */
  var weather = function (get) {
    var DAYS = 31, A = 0.25, SIG = 3, LO = 0.5, HI = 1, BASE = 18, K = 470;
    var NDRAW = 30, NSIM = 4000, RATE = 6, GROW = 1.2, SEED = 2021;
    var T_LO = -10, T_HI = 20, H_LO = 280, H_HI = 620, BIN = 10, NB = (H_HI - H_LO) / BIN;
    var mean = function (d) { return 4.5 - 1.5 * Math.sin(Math.PI * d / DAYS); };
    var drawn = null, hist = null, pay = null, st = null;

    // One simulated month at volatility v; returns its heating degree days H.
    var month = function (rng, v, out, offset) {
      var t = mean(0), hdd = 0;
      if (out) { out[offset] = t; }
      for (var d = 0; d < DAYS; d++) {
        t = mean(d + 1) + (1 - A) * (t - mean(d)) + SIG * v * rng.normal();
        hdd += Math.max(BASE - t, 0);
        if (out) { out[offset + d + 1] = t; }
      }
      return hdd;
    };
    var prepare = function () {
      if (drawn) { return; }
      var rng = makeRng(SEED), p, b;
      drawn = { lo: new Float64Array(NDRAW * (DAYS + 1)), hi: new Float64Array(NDRAW * (DAYS + 1)) };
      for (p = 0; p < NDRAW; p++) {
        month(rng, LO, drawn.lo, p * (DAYS + 1));
        month(rng, HI, drawn.hi, p * (DAYS + 1));
      }
      hist = { lo: new Float64Array(NB), hi: new Float64Array(NB), max: 1 };
      var sl = 0, sh = 0;
      for (p = 0; p < NSIM; p++) {
        var hl = month(rng, LO, null, 0), hh = month(rng, HI, null, 0);
        b = Math.floor((hl - H_LO) / BIN);
        if (b >= 0 && b < NB) { hist.lo[b]++; }
        b = Math.floor((hh - H_LO) / BIN);
        if (b >= 0 && b < NB) { hist.hi[b]++; }
        sl += Math.max(hl - K, 0);
        sh += Math.max(hh - K, 0);
      }
      for (b = 0; b < NB; b++) { hist.max = Math.max(hist.max, hist.lo[b], hist.hi[b]); }
      pay = { lo: sl / NSIM, hi: sh / NSIM };
    };

    var drawPaths = function (key, data, color) {
      var c = fit(get(key)), ctx = c.ctx;
      ctx.clearRect(0, 0, c.w, c.h);
      var s = scale({ x: 30, y: 8, w: c.w - 38, h: c.h - 28 }, [0, DAYS], [T_LO, T_HI], false, false);
      axes(ctx, s, [[0, '0'], [10, '10'], [20, '20'], [30, '30']], [[-10, '−10'], [0, '0'], [10, '10'], [20, '20']]);
      hline(ctx, s, BASE, [5, 4], '18 °C', COLOR.ink);
      var d, p;
      // seasonal mean
      ctx.save();
      ctx.strokeStyle = COLOR.muted;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      for (d = 0; d <= DAYS; d++) {
        if (d) { ctx.lineTo(s.x(d), s.y(mean(d))); } else { ctx.moveTo(s.x(d), s.y(mean(d))); }
      }
      ctx.stroke();
      ctx.restore();
      var day = st.day, whole = Math.floor(day), frac = day - whole;
      var at = function (p, d) { return data[p * (DAYS + 1) + d]; };
      var upTo = function (p) {     // points of path p up to the current day
        var pts = [];
        for (var dd = 0; dd <= whole && dd <= DAYS; dd++) { pts.push([dd, at(p, dd)]); }
        if (whole < DAYS && frac > 0) { pts.push([day, at(p, whole) + frac * (at(p, whole + 1) - at(p, whole))]); }
        return pts;
      };
      ctx.save();
      clip(ctx, s.box);
      // heating degree days of the first month: the area between 18 °C and the path
      var first = upTo(0);
      if (first.length > 1) {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.14;
        ctx.beginPath();
        ctx.moveTo(s.x(first[0][0]), s.y(BASE));
        first.forEach(function (q) { ctx.lineTo(s.x(q[0]), s.y(Math.min(q[1], BASE))); });
        ctx.lineTo(s.x(first[first.length - 1][0]), s.y(BASE));
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.4;
      for (p = 1; p < NDRAW; p++) {
        var pts = upTo(p);
        ctx.beginPath();
        pts.forEach(function (q, n) { if (n) { ctx.lineTo(s.x(q[0]), s.y(q[1])); } else { ctx.moveTo(s.x(q[0]), s.y(q[1])); } });
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      first.forEach(function (q, n) { if (n) { ctx.lineTo(s.x(q[0]), s.y(q[1])); } else { ctx.moveTo(s.x(q[0]), s.y(q[1])); } });
      ctx.stroke();
      ctx.restore();
    };
    var drawHist = function () {
      var c = fit(get('hist')), ctx = c.ctx;
      ctx.clearRect(0, 0, c.w, c.h);
      var s = scale({ x: 12, y: 10, w: c.w - 24, h: c.h - 30 }, [H_LO, H_HI], [0, 1.12], false, false);
      axes(ctx, s, [[300, '300'], [400, '400'], [500, '500'], [600, '600']], []);
      var g = st.grow;
      if (g > 0) {
        [[hist.lo, COLOR.standard], [hist.hi, COLOR.ours]].forEach(function (pair) {
          var counts = pair[0];
          ctx.save();
          clip(ctx, s.box);
          ctx.beginPath();
          ctx.moveTo(s.x(H_LO), s.y(0));
          for (var b = 0; b < NB; b++) {
            var y = s.y(g * counts[b] / hist.max);
            ctx.lineTo(s.x(H_LO + b * BIN), y);
            ctx.lineTo(s.x(H_LO + (b + 1) * BIN), y);
          }
          ctx.lineTo(s.x(H_HI), s.y(0));
          ctx.closePath();
          ctx.fillStyle = pair[1];
          ctx.globalAlpha = 0.16;
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.strokeStyle = pair[1];
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.restore();
        });
      }
      var kx = Math.round(s.x(K)) + 0.5;
      ctx.save();
      ctx.strokeStyle = COLOR.ink;
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(kx, s.box.y);
      ctx.lineTo(kx, s.box.y + s.box.h);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = COLOR.ink;
      ctx.font = TICK_FONT;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('strike K = ' + K, kx + 4, s.box.y);
      legend(ctx, { box: { x: s.box.x, y: s.box.y + 16, w: s.box.w, h: s.box.h } }, [['low', COLOR.standard], ['high', COLOR.ours]]);
    };

    var advance = function () {
      st.day = Math.min(DAYS, st.clock * RATE);
      st.grow = Math.max(0, Math.min(1, (st.clock - DAYS / RATE) / GROW));
    };
    return {
      reset: function () { prepare(); st = { clock: 0, day: 0, grow: 0 }; },
      update: function (dt) { st.clock = Math.min(st.clock + dt, DAYS / RATE + GROW); advance(); },
      finish: function () { st.clock = DAYS / RATE + GROW; advance(); },
      done: function () { return st.grow >= 1; },
      draw: function () {
        drawPaths('lo', drawn.lo, COLOR.standard);
        drawPaths('hi', drawn.hi, COLOR.ours);
        drawHist();
      },
      status: function () { return 'Day ' + Math.floor(st.day) + ' of ' + DAYS; },
      summary: function () {
        return 'Expected payoff max(H − K, 0) with K = ' + K + ': ' + pay.lo.toFixed(1) + ' degree-days at the low volatility and ' +
          pay.hi.toFixed(1) + ' at the high volatility (' + NSIM.toLocaleString('en-US') + ' simulated months each), ' +
          'so the upper price over the whole range is ' + pay.hi.toFixed(1) + '.';
      }
    };
  };

  /* =====================================================================
     Running a figure: play while on screen, pause when scrolled away.
     ===================================================================== */
  var SCENES = { nrald: nrald, pnsgld: pnsgld, hfhr: hfhr, weather: weather };

  var attach = function (fig) {
    var make = SCENES[fig.getAttribute('data-pubviz')];
    var toggle = fig.querySelector('[data-pv-toggle]'), restart = fig.querySelector('[data-pv-restart]');
    if (!make || !toggle || !restart) { return; }
    var canvases = {};
    each(fig.querySelectorAll('canvas[data-pv]'), function (cv) { canvases[cv.getAttribute('data-pv')] = cv; });
    var scene = make(function (key) { return canvases[key]; });
    var status = fig.querySelector('[data-pv-status]'), readout = fig.querySelector('[data-pv-readout]');
    var choices = fig.querySelectorAll('[data-pv-choice]');
    var ready = false, playing = false, userPaused = false, frameId = 0, last = 0;

    var render = function (full) {
      if (!ready) { return; }
      scene.draw(!!full);
      if (status) { status.textContent = scene.status(); }
    };
    var label = function () {
      var text = ready && scene.done() ? 'Replay' : (playing ? 'Pause' : 'Play');
      toggle.textContent = text;
      toggle.setAttribute('aria-label', text + ' the animation');
    };
    var report = function () {
      if (readout) { readout.textContent = ready && scene.done() ? scene.summary() : ''; }
    };
    var prepare = function () {
      if (ready) { return; }
      scene.reset();
      ready = true;
      if (reduceMotion) { scene.finish(); }
      report();
      render(true);
      label();
    };
    var tick = function (now) {
      if (!playing) { return; }
      var dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      scene.update(dt);
      render(false);
      if (scene.done()) {
        playing = false;
        label();
        report();
        return;
      }
      frameId = window.requestAnimationFrame(tick);
    };
    var play = function () {
      if (playing) { return; }
      prepare();
      if (scene.done()) {
        scene.reset();
        report();
        render(true);
      }
      playing = true;
      last = 0;
      label();
      frameId = window.requestAnimationFrame(tick);
    };
    var pause = function () {
      playing = false;
      window.cancelAnimationFrame(frameId);
      label();
    };
    var restartRun = function () {
      pause();
      prepare();
      scene.reset();
      report();
      render(true);
      userPaused = false;
      play();
    };

    toggle.addEventListener('click', function () {
      if (playing) {
        userPaused = true;
        pause();
      } else {
        userPaused = false;
        play();
      }
    });
    restart.addEventListener('click', restartRun);
    each(choices, function (btn) {
      btn.addEventListener('click', function () {
        each(choices, function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
        if (scene.choose) { scene.choose(btn.getAttribute('data-pv-choice')); }
        restartRun();
      });
    });

    fig.hidden = false;
    label();
    if (window.IntersectionObserver) {
      // get ready shortly before the figure comes into view
      new window.IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) { prepare(); }
      }, { rootMargin: '300px 0px' }).observe(fig);
      new window.IntersectionObserver(function (entries) {
        var inView = entries[0].isIntersecting;
        if (inView && !playing && !userPaused && !reduceMotion && !(ready && scene.done())) { play(); }
        if (!inView && playing) { pause(); }
      }, { threshold: 0.35 }).observe(fig);
    } else {
      prepare();
      if (!reduceMotion) { play(); }
    }
    if (window.ResizeObserver) {
      new window.ResizeObserver(function () { if (!playing) { render(true); } }).observe(fig);
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { if (!playing) { render(true); } });
    }
  };

  each(figures, attach);
})();
