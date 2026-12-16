/*
  Pavilhão: os projetos como paredes curvas numa planta circular, vista em
  axonometria. Cada anel é um período; cada parede é um projeto e leva as suas
  imagens dos dois lados. Arrastar roda o pavilhão (na vertical muda a
  inclinação), a roda do rato também roda, clicar numa parede aproxima-a.

  Uso: FediPavilion.mount(elemento, { rings: [ { label, projects: [...] } ] })
  projeto: { title, date, role, place, href, images: [url, ...] }

  Tudo em CSS 3D sobre <img>, sem WebGL: as imagens do Cargo entram tal como
  estão. A projeção ortogonal é calculada aqui para pôr as legendas e as
  linhas de chamada no ecrã.
*/
(function () {
  var TAU = Math.PI * 2;
  var WALL_H = 62;
  var RADII = [150, 268, 386];
  var OUTER = 450;
  var LABEL_R = 520;
  var MAX_PANELS = 5;

  function el(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function svg(tag, attrs, parent) {
    var e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function wrap(a) { a = a % TAU; return a < 0 ? a + TAU : a; }
  function nearest(from, to) {
    var d = wrap(to - from);
    if (d > Math.PI) d -= TAU;
    return from + d;
  }
  function shortTitle(t) { return t.split(/\s[-—–]\s/)[0].trim(); }

  function mount(root, data) {
    root.classList.add("pv");
    root.innerHTML = "";

    var stage = el("div", "pv-stage", root);
    var scene = el("div", "pv-scene", stage);
    var overlay = svg("svg", { "class": "pv-lines" }, root);
    var labels = el("div", "pv-labels", root);
    var info = el("div", "pv-info", root);
    var hint = el("div", "pv-hint", root);
    hint.textContent = "arrastar para rodar, clicar numa parede";

    // planta: anéis, graduação, anos
    var floor = svg("svg", {
      "class": "pv-floor",
      viewBox: (-OUTER - 40) + " " + (-OUTER - 40) + " " + (2 * OUTER + 80) + " " + (2 * OUTER + 80),
      width: 2 * OUTER + 80, height: 2 * OUTER + 80
    }, scene);
    floor.style.left = (-OUTER - 40) + "px";
    floor.style.top = (-OUTER - 40) + "px";
    svg("circle", { r: OUTER, "class": "pv-c-outer" }, floor);
    svg("circle", { r: OUTER - 8, "class": "pv-c-thin" }, floor);
    for (var d = 0; d < 360; d += 5) {
      var a = d * Math.PI / 180, long = d % 30 === 0;
      var r1 = OUTER, r2 = OUTER + (long ? 14 : 6);
      svg("line", {
        x1: -r1 * Math.sin(a), y1: r1 * Math.cos(a), x2: -r2 * Math.sin(a), y2: r2 * Math.cos(a),
        "class": "pv-tick"
      }, floor);
      if (long) {
        var t = svg("text", {
          x: -(OUTER + 26) * Math.sin(a), y: (OUTER + 26) * Math.cos(a) + 3,
          "class": "pv-deg", "text-anchor": "middle"
        }, floor);
        t.textContent = d;
      }
    }
    for (var s = 0; s < 12; s++) {
      var aa = s * TAU / 12;
      svg("line", { x1: 0, y1: 0, x2: -(OUTER - 8) * Math.sin(aa), y2: (OUTER - 8) * Math.cos(aa), "class": "pv-radial" }, floor);
    }
    data.rings.forEach(function (ring, i) {
      svg("circle", { r: RADII[i], "class": "pv-c-ring" }, floor);
      var yl = svg("text", { x: 6, y: -RADII[i] - 6, "class": "pv-year" }, floor);
      yl.textContent = ring.label;
    });
    svg("circle", { r: 3, "class": "pv-centre" }, floor);

    // paredes
    var projects = [];
    data.rings.forEach(function (ring, ri) {
      var R = RADII[ri];
      var n = ring.projects.length;
      var gap = [0.42, 0.26, 0.2][ri];
      var counts = ring.projects.map(function (p) { return Math.min(MAX_PANELS, p.images.length); });
      var total = counts.reduce(function (a, b) { return a + b; }, 0);
      var step = (TAU - gap * n) / total;
      var w = 2 * R * Math.sin(step / 2);
      var ang = 0;
      ring.projects.forEach(function (p, pi) {
        var c = counts[pi];
        var start = ang + gap / 2;
        var mid = start + step * c / 2;
        var wall = { p: p, R: R, mid: mid, panels: [], index: projects.length, len: 2 * R * Math.sin(step * c / 2) };
        for (var k = 0; k < c; k++) {
          var th = start + step * (k + 0.5);
          var panel = el("div", "pv-panel", scene);
          panel.style.width = w + "px";
          panel.style.height = WALL_H + "px";
          panel.style.left = (-w / 2) + "px";
          panel.style.top = (-WALL_H) + "px";
          panel.style.transform = "rotateZ(" + th + "rad) translateY(" + R + "px) rotateX(-90deg)";
          var front = el("img", "pv-face pv-front", panel);
          var back = el("img", "pv-face pv-back", panel);
          front.src = back.src = p.images[k];
          front.alt = k === 0 ? p.title : "";
          back.alt = "";
          front.draggable = back.draggable = false;
          front.decoding = back.decoding = "async";
          panel.dataset.project = wall.index;
          wall.panels.push(panel);
        }
        var lab = el("div", "pv-label", labels);
        lab.innerHTML = '<span class="pv-l-title"></span><span class="pv-l-meta"></span>';
        lab.querySelector(".pv-l-title").textContent = shortTitle(p.title);
        lab.querySelector(".pv-l-meta").textContent = p.date + "  " + p.role;
        lab.dataset.project = wall.index;
        wall.label = lab;
        wall.line = svg("polyline", { "class": "pv-leader" }, overlay);
        wall.dot = svg("circle", { r: 2, "class": "pv-dot" }, overlay);
        projects.push(wall);
        ang = start + step * c + gap / 2;
      });
    });

    // estado e câmara
    var view = { spin: -0.35, tilt: 1.02, zoom: 1, panX: 0, panY: 0 };
    var goal = { spin: view.spin, tilt: view.tilt, zoom: 1, panX: 0, panY: 0 };
    var W = 0, H = 0, base = 1, cx = 0, cy = 0;
    var focused = -1, hovered = -1, lastInput = 0;

    var narrow = false;
    function restTilt() { return narrow ? (H > W * 1.3 ? 0.62 : 0.88) : 1.02; }
    function resize() {
      W = root.clientWidth; H = root.clientHeight;
      var was = narrow;
      narrow = W < 700 || H < 500;
      root.classList.toggle("pv-narrow", narrow);
      if (narrow) {
        // sem legendas laterais: a planta ocupa a largura toda e a legenda
        // do projeto da frente fica por baixo
        var tt = restTilt();
        base = Math.min(W / (2 * OUTER + 70), H / (2 * OUTER * Math.cos(tt) + 2 * WALL_H * Math.sin(tt) + 260));
        cx = W / 2; cy = H / 2 - 10;
      } else {
        base = Math.min(W / (2 * LABEL_R + 260), H / (2 * OUTER * Math.cos(1.02) + 2 * 260));
        cx = W / 2; cy = H / 2 + 30;
      }
      if (was !== narrow && focused < 0) goal.tilt = restTilt();
    }

    function project(x, y, z, v) {
      v = v || view;
      var cs = Math.cos(v.spin), sn = Math.sin(v.spin);
      var x1 = x * cs - y * sn, y1 = x * sn + y * cs;
      var ct = Math.cos(v.tilt), st = Math.sin(v.tilt);
      var y2 = y1 * ct - z * st, z2 = y1 * st + z * ct;
      var s = base * v.zoom;
      return [cx + v.panX + s * x1, cy + v.panY + s * y2, z2];
    }
    function polar(R, a, z) { return [-R * Math.sin(a), R * Math.cos(a), z]; }

    function render() {
      var s = base * view.zoom;
      scene.style.transform =
        "translate3d(" + (cx + view.panX) + "px," + (cy + view.panY) + "px,0) scale3d(" + s + "," + s + "," + s + ") rotateX(" + view.tilt + "rad) rotateZ(" + view.spin + "rad)";
      // posição das legendas: num anel exterior ao nível do chão, depois
      // afastadas na vertical para não se sobreporem (cada lado à parte)
      var gapY = 30;
      projects.forEach(function (w) {
        var top = polar(w.R, w.mid, WALL_H);
        var lp = polar(LABEL_R, w.mid, 0);
        w.a = project(top[0], top[1], top[2]);
        w.b = project(lp[0], lp[1], lp[2]);
        w.right = w.b[0] >= cx + view.panX;
      });
      [true, false].forEach(function (side) {
        var list = projects.filter(function (w) { return w.right === side; })
          .sort(function (p, q) { return p.b[1] - q.b[1]; });
        for (var i = 1; i < list.length; i++) {
          if (list[i].b[1] - list[i - 1].b[1] < gapY) list[i].b[1] = list[i - 1].b[1] + gapY;
        }
        var over = list.length ? list[list.length - 1].b[1] - (H - 60) : 0;
        if (over > 0) list.forEach(function (w) { w.b[1] -= over; });
      });
      if (narrow) {
        // o projeto cuja parede está mais à frente (ou o que está em foco)
        var cur = focused, best = 9;
        if (cur < 0) projects.forEach(function (w) {
          var d = Math.abs(wrap(w.mid + view.spin + Math.PI) - Math.PI) + w.R / 2000;
          if (d < best) { best = d; cur = w.index; }
        });
        var fp = polar(OUTER + 34, -view.spin, 0);
        var fb = project(fp[0], fp[1], fp[2]);
        projects.forEach(function (w) {
          var on = w.index === cur && focused < 0;
          w.label.classList.toggle("pv-current", on);
          w.line.style.display = w.dot.style.display = on ? "" : "none";
          if (!on) return;
          var a = w.a, y = Math.max(fb[1], a[1] + 30);
          w.line.setAttribute("points", a[0] + "," + a[1] + " " + a[0] + "," + (y - 4));
          w.dot.setAttribute("cx", a[0]); w.dot.setAttribute("cy", a[1]);
          w.label.style.transform = "translate(" + Math.max(80, Math.min(W - 80, a[0])) + "px," + y + "px) translate(-50%, 0)";
          w.label.dataset.state = "on"; w.line.dataset.state = "on"; w.dot.dataset.state = "on";
        });
        return;
      }
      projects.forEach(function (w) {
        w.line.style.display = w.dot.style.display = "";
        w.label.classList.remove("pv-current");
        var a = w.a, b = w.b, right = w.right;
        var elbow = [b[0] + (right ? -14 : 14), b[1]];
        w.line.setAttribute("points", a[0] + "," + a[1] + " " + elbow[0] + "," + elbow[1] + " " + b[0] + "," + b[1]);
        w.dot.setAttribute("cx", a[0]); w.dot.setAttribute("cy", a[1]);
        w.label.style.transform = "translate(" + b[0] + "px," + b[1] + "px) translate(" + (right ? "6px" : "calc(-100% - 6px)") + ", -50%)";
        w.label.classList.toggle("pv-right", right);
        var behind = a[2] < -40;
        var state = focused >= 0 ? (focused === w.index ? "on" : "off") : hovered === w.index ? "on" : behind ? "far" : "";
        w.label.dataset.state = state;
        w.line.dataset.state = state;
        w.dot.dataset.state = state;
      });
    }

    function tick(t) {
      var idle = focused < 0 && t - lastInput > 4000 && !drag;
      if (idle && !reduced) goal.spin += 0.0009;
      var k = 0.12;
      view.spin += (goal.spin - view.spin) * k;
      view.tilt += (goal.tilt - view.tilt) * k;
      view.zoom += (goal.zoom - view.zoom) * k;
      view.panX += (goal.panX - view.panX) * k;
      view.panY += (goal.panY - view.panY) * k;
      render();
      requestAnimationFrame(tick);
    }

    // paredes ativas: as do projeto em foco ou, sem foco, as do projeto sob o rato
    function mark() {
      var on = focused >= 0 ? focused : hovered;
      projects.forEach(function (w) {
        w.panels.forEach(function (pn) { pn.classList.toggle("pv-active", w.index === on); });
      });
    }

    // foco num projeto
    function focus(i) {
      if (i < 0) {
        focused = -1;
        goal.zoom = 1; goal.panX = 0; goal.panY = 0; goal.tilt = restTilt();
        root.classList.remove("pv-focused");
        info.innerHTML = "";
        mark();
        return;
      }
      focused = i;
      var w = projects[i];
      goal.spin = nearest(view.spin, -w.mid);
      goal.tilt = 1.3;
      goal.zoom = Math.max(1.4, Math.min(3.2, (narrow ? 0.9 : 0.55) * W / (base * w.len)));
      var probe = { spin: goal.spin, tilt: goal.tilt, zoom: goal.zoom, panX: 0, panY: 0 };
      var m = polar(w.R, w.mid, WALL_H / 2);
      var pt = project(m[0], m[1], m[2], probe);
      goal.panX = cx - pt[0];
      goal.panY = cy - pt[1] - (narrow ? H * 0.1 : H * 0.05);
      root.classList.add("pv-focused");
      mark();
      var p = w.p;
      info.innerHTML =
        '<div class="pv-i-title"></div><div class="pv-i-meta"></div><div class="pv-i-place"></div>' +
        '<div class="pv-i-nav"><button type="button" data-go="-1">anterior</button>' +
        '<button type="button" data-go="1">seguinte</button>' +
        '<button type="button" data-go="0">fechar</button>' +
        (p.href ? '<a class="pv-i-link" href="' + p.href + '">ver projeto</a>' : "") + "</div>";
      info.querySelector(".pv-i-title").textContent = p.title;
      info.querySelector(".pv-i-meta").textContent = p.date + "  " + p.role;
      info.querySelector(".pv-i-place").textContent = p.place || "";
    }
    info.addEventListener("click", function (e) {
      var b = e.target.closest("button");
      if (!b) return;
      var go = +b.dataset.go;
      focus(go === 0 ? -1 : (focused + go + projects.length) % projects.length);
    });

    // entrada
    var drag = null;
    var reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    stage.addEventListener("pointerdown", function (e) {
      drag = { x: e.clientX, y: e.clientY, spin: goal.spin, tilt: goal.tilt, moved: false, id: e.pointerId };
      lastInput = performance.now();
    });
    window.addEventListener("pointermove", function (e) {
      if (!drag) {
        var t = e.target.closest && e.target.closest("[data-project]");
        var h = t ? +t.dataset.project : -1;
        if (h !== hovered) { hovered = h; root.classList.toggle("pv-hovering", h >= 0); mark(); }
        return;
      }
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) > 6) {
        drag.moved = true;
        try { stage.setPointerCapture(drag.id); } catch (er) {}
        root.classList.add("pv-dragging");
      }
      if (drag.moved) {
        goal.spin = drag.spin + dx * 0.006 / Math.max(1, view.zoom * 0.7);
        if (focused < 0) goal.tilt = Math.max(0.72, Math.min(1.3, drag.tilt - dy * 0.003));
        lastInput = performance.now();
      }
    });
    window.addEventListener("pointerup", function (e) {
      if (!drag) return;
      var wasDrag = drag.moved;
      drag = null;
      root.classList.remove("pv-dragging");
      if (wasDrag) return;
      var t = document.elementFromPoint(e.clientX, e.clientY);
      var hit = t && t.closest && t.closest("[data-project]");
      if (hit && root.contains(hit)) {
        var i = +hit.dataset.project;
        focus(i === focused ? -1 : i);
      } else if (focused >= 0 && !(t && t.closest(".pv-info"))) {
        focus(-1);
      }
    });
    labels.addEventListener("pointerup", function (e) {
      var l = e.target.closest(".pv-label");
      if (l) { e.stopPropagation(); }
    });
    labels.addEventListener("click", function (e) {
      var l = e.target.closest(".pv-label");
      if (l) focus(+l.dataset.project === focused ? -1 : +l.dataset.project);
    });
    root.addEventListener("wheel", function (e) {
      e.preventDefault();
      goal.spin += (e.deltaY + e.deltaX) * 0.0015;
      lastInput = performance.now();
    }, { passive: false });
    window.addEventListener("keydown", function (e) {
      if (e.key === "Escape") focus(-1);
      if (e.key === "ArrowRight") focus(focused < 0 ? 0 : (focused + 1) % projects.length);
      if (e.key === "ArrowLeft") focus(focused < 0 ? projects.length - 1 : (focused - 1 + projects.length) % projects.length);
    });
    window.addEventListener("resize", function () { resize(); if (focused >= 0) focus(focused); });

    resize();
    render();
    requestAnimationFrame(tick);
    return { focus: focus, view: view, goal: goal };
  }

  window.FediPavilion = { mount: mount };
})();
