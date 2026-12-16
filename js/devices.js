/*
  Tela de dispositivos: cada projeto é representado pelo dispositivo que a
  Eleonora desenhou para ele (uma cápsula, um conjunto de plintos...),
  espalhados numa prancha em isometria, todos à mesma escala.

  - arrastar no vazio desloca a prancha; a roda também; ctrl/pinça faz zoom
  - passar por cima de um dispositivo faz-o rodar devagar; arrastá-lo roda-o
  - clicar abre a ficha do projeto (texto e imagens)

  Projetos sem dispositivo modelado ainda aparecem como uma planta tracejada.

  Uso: import { mount } from ".../js/devices.js";
       mount(elemento, { projects: [ { title, date, role, place, text, images, device } ] })
*/
import * as THREE from "../vendor/three.module.min.js";
import { BUILDERS, inkMat } from "./models.js";

const ISO = new THREE.Vector3(1, 1, 1).normalize();
const SPACING = 1250;

function el(tag, cls, parent) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
}
function shortTitle(t) { return t.split(/\s[-—–]\s/)[0].trim(); }
function rng(seed) { let s = seed * 9301 + 49297; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// posição de cada projeto na prancha: grelha em isometria com desvios fixos
function layout(i) {
  const cols = 4;
  const r = rng(i + 3);
  const c = i % cols, row = Math.floor(i / cols);
  const sx = (c - (cols - 1) / 2) * SPACING + (row % 2) * SPACING * 0.45 + (r() - 0.5) * 300;
  const sy = row * SPACING * 0.62 + (r() - 0.5) * 220;
  // coordenadas de ecrã (sx para a direita, sy para baixo) para o chão em isometria
  const x = (sx * Math.SQRT2 + sy * Math.sqrt(6)) / 2, z = (sy * Math.sqrt(6) - sx * Math.SQRT2) / 2;
  return { x: x, z: z, ry: (r() - 0.5) * 0.9 };
}

export function mount(root, data) {
  root.classList.add("dv");
  root.innerHTML = "";
  const canvasWrap = el("div", "dv-canvas", root);
  const labels = el("div", "dv-labels", root);
  const sheet = el("aside", "dv-sheet", root);
  const scale = el("div", "dv-scale", root);
  const hint = el("div", "dv-hint", root);
  hint.textContent = "arrastar para mover, passar por cima para rodar, clicar para abrir";

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasWrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -20000, 20000);
  const target = new THREE.Vector3();
  const goalTarget = new THREE.Vector3();
  let zoom = 0.3, goalZoom = 0.3;
  let dirty = true;
  const invalidate = () => { dirty = true; };

  // dispositivos
  const devices = [];
  const pickables = [];
  data.projects.forEach((p, i) => {
    const pos = p.position || layout(i);
    const holder = new THREE.Group();
    holder.position.set(pos.x, 0, pos.z);
    const spin = new THREE.Group();
    spin.rotation.y = pos.ry || 0;
    holder.add(spin);
    scene.add(holder);
    const d = { p: p, index: i, holder: holder, spin: spin, silhouettes: [], silLines: null, size: [240, 10, 240], modelled: false, hover: 0 };

    const build = p.device && BUILDERS[p.device];
    if (build) {
      const m = build({ photo: p.devicePhoto, onload: invalidate });
      spin.add(m.group);
      d.silhouettes = m.silhouettes;
      d.size = m.size;
      d.modelled = true;
      if (d.silhouettes.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(d.silhouettes.length * 12), 3));
        d.silLines = new THREE.LineSegments(geo, inkMat);
        d.silLines.frustumCulled = false;
        spin.add(d.silLines);
      }
    } else {
      // planta tracejada à espera do dispositivo
      const s = 220;
      const pts = [[-s, -s], [s, -s], [s, s], [-s, s], [-s, -s]].map(q => new THREE.Vector3(q[0], 0, q[1]));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineDashedMaterial({ color: 0x3a3a3a, dashSize: 14, gapSize: 10 }));
      line.computeLineDistances();
      spin.add(line);
      d.size = [2 * s, 0, 2 * s];
    }
    // volume invisível para apanhar o rato
    const hitGeo = new THREE.BoxGeometry(d.size[0] * 0.9, Math.max(40, d.size[1] * 0.55), d.size[2] * 0.95);
    hitGeo.translate(0, Math.max(20, d.size[1] * 0.27), 0);
    const hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData.device = d;
    spin.add(hit);
    pickables.push(hit);

    const lab = el("button", "dv-label", labels);
    lab.type = "button";
    lab.innerHTML = '<span class="dv-l-title"></span><span class="dv-l-meta"></span>';
    lab.querySelector(".dv-l-title").textContent = shortTitle(p.title);
    lab.querySelector(".dv-l-meta").textContent = p.date + (p.deviceName ? "  " + p.deviceName : d.modelled ? "" : "  (por modelar)");
    lab.addEventListener("click", () => open(i));
    lab.addEventListener("pointerenter", () => setHover(d));
    lab.addEventListener("pointerleave", () => setHover(null));
    d.label = lab;
    devices.push(d);
  });

  // linhas de contorno das superfícies curvas, para a direção de vista atual
  const tmpDir = new THREE.Vector3();
  function updateSilhouettes(d) {
    if (!d.silLines) return;
    camera.getWorldDirection(tmpDir);
    const ang = d.spin.rotation.y;
    // direção de vista no referencial do dispositivo (só interessa a horizontal)
    const lx = tmpDir.x * Math.cos(ang) - tmpDir.z * Math.sin(ang);
    const lz = tmpDir.x * Math.sin(ang) + tmpDir.z * Math.cos(ang);
    const base = Math.atan2(lz, lx);
    const arr = d.silLines.geometry.attributes.position.array;
    let k = 0;
    d.silhouettes.forEach(s => {
      [base + Math.PI / 2, base - Math.PI / 2].forEach(t => {
        let a = t;
        const TAU = Math.PI * 2;
        while (a < s.a0) a += TAU;
        while (a > s.a0 + TAU) a -= TAU;
        const inside = a <= s.a1 + 1e-6;
        const x = s.cx + s.r * Math.cos(a), z = s.cz + s.r * Math.sin(a);
        arr[k++] = x; arr[k++] = inside ? s.y0 : 0; arr[k++] = z;
        arr[k++] = x; arr[k++] = inside ? s.y1 : 0; arr[k++] = z;
        if (!inside) { arr[k - 6] = arr[k - 3] = 0; arr[k - 4] = arr[k - 1] = 0; arr[k - 5] = arr[k - 2] = 0; }
      });
    });
    d.silLines.geometry.attributes.position.needsUpdate = true;
  }

  // câmara
  let W = 1, H = 1, sheetW = 0;
  function resize() {
    W = root.clientWidth; H = root.clientHeight;
    renderer.setSize(W, H, false);
    renderer.domElement.style.width = W + "px";
    renderer.domElement.style.height = H + "px";
    root.classList.toggle("dv-narrow", W < 700);
    invalidate();
  }
  function placeCamera() {
    camera.left = -W / 2; camera.right = W / 2; camera.top = H / 2; camera.bottom = -H / 2;
    camera.zoom = zoom;
    camera.position.copy(target).addScaledVector(ISO, 5000);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  const v = new THREE.Vector3();
  function toScreen(x, y, z) {
    v.set(x, y, z).project(camera);
    return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H];
  }
  function screenToWorldDelta(dx, dy, z) {
    z = z || zoom;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    return right.multiplyScalar(-dx / z).add(up.multiplyScalar(dy / z));
  }

  // enquadrar os dispositivos (ou só os modelados) no arranque
  function fit(only) {
    const list = devices.filter(d => !only || d.modelled);
    const pts = [];
    list.forEach(d => {
      const a = d.spin.rotation.y, ca = Math.cos(a), sa = Math.sin(a);
      const hx = d.size[0] / 2, hz = d.size[2] / 2;
      [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].forEach(c => {
        const x = d.holder.position.x + c[0] * ca + c[1] * sa;
        const z = d.holder.position.z - c[0] * sa + c[1] * ca;
        pts.push([x, 0, z], [x, d.size[1], z]);
      });
    });
    const c = new THREE.Vector3();
    pts.forEach(q => c.add(new THREE.Vector3(q[0], q[1], q[2])));
    c.divideScalar(pts.length);
    target.copy(c); zoom = 0.3;
    // duas passagens: medir no ecrã, corrigir o zoom e o centro
    for (let pass = 0; pass < 2; pass++) {
      placeCamera();
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      pts.forEach(q => {
        const s2 = toScreen(q[0], q[1], q[2]);
        minX = Math.min(minX, s2[0]); maxX = Math.max(maxX, s2[0]); minY = Math.min(minY, s2[1]); maxY = Math.max(maxY, s2[1]);
      });
      if (pass === 0) {
        zoom = Math.max(0.05, Math.min(1.2, zoom * Math.min((W - 140) / (maxX - minX), (H - 230) / (maxY - minY))));
      } else {
        // centro do conjunto no centro do ecrã, 20 px abaixo por causa do cabeçalho
        target.add(screenToWorldDelta(W / 2 - (minX + maxX) / 2, H / 2 + 20 - (minY + maxY) / 2));
      }
    }
    goalTarget.copy(target); goalZoom = zoom;
  }

  // passar por cima
  let hovered = null;
  function setHover(d) {
    if (hovered === d) return;
    hovered = d;
    devices.forEach(x => x.label.classList.toggle("dv-on", x === d));
    root.classList.toggle("dv-hovering", !!d);
    invalidate();
  }

  // ficha
  let opened = -1;
  function open(i) {
    opened = i;
    const d = devices[i], p = d.p;
    sheet.innerHTML = "";
    const close = el("button", "dv-close", sheet);
    close.type = "button";
    close.textContent = "fechar";
    close.addEventListener("click", () => closeSheet());
    el("h2", "dv-s-title", sheet).textContent = p.title;
    el("div", "dv-s-meta", sheet).textContent = p.date + "  " + p.role;
    if (p.text) {
      const t = el("div", "dv-s-text", sheet);
      p.text.forEach(line => {
        const row = el("div", "", t);
        const m = line.match(/^([^:]{2,40}):\s*(.*)$/);
        if (m) { el("b", "", row).textContent = m[1] + ": "; row.appendChild(document.createTextNode(m[2])); }
        else row.textContent = line;
      });
    } else if (p.place) {
      el("div", "dv-s-text", sheet).textContent = p.place;
    }
    if (p.link) {
      const a = el("a", "dv-s-link", sheet);
      a.href = p.link; a.target = "_blank"; a.rel = "noopener";
      a.textContent = p.link.replace(/^https?:\/\//, "").replace(/\/$/, "");
    }
    const gal = el("div", "dv-s-images", sheet);
    (p.images || []).forEach(src => {
      const im = el("img", "", gal);
      im.loading = "lazy"; im.decoding = "async"; im.src = src; im.alt = "";
    });
    sheet.scrollTop = 0;
    root.classList.add("dv-open");
    devices.forEach(x => x.label.classList.toggle("dv-current", x === d));
    sheetW = W < 700 ? 0 : Math.min(460, W * 0.4);
    // centrar o dispositivo na parte livre do ecrã
    const c = d.holder.position.clone();
    c.y = d.size[1] * 0.35;
    goalTarget.copy(c);
    const span = Math.max(d.size[0], d.size[2]) * 1.2;
    goalZoom = W < 700 ? Math.min(1.2, (W * 0.85) / span, (H * 0.38) / Math.max(200, d.size[1] * 1.3))
                       : Math.min(1.2, ((W - sheetW) * 0.62) / span, (H * 0.6) / Math.max(200, d.size[1] * 1.4));
    // o dispositivo fica no centro da parte livre do ecrã (acima da ficha, em ecrãs estreitos)
    const freeCx = (W - sheetW) / 2, cy = W < 700 ? H * 0.22 : H / 2;
    goalTarget.add(screenToWorldDelta(freeCx - W / 2, cy - H / 2, goalZoom));
    invalidate();
  }
  function closeSheet() {
    opened = -1;
    root.classList.remove("dv-open");
    invalidate();
  }

  // entrada: arrastar desloca a prancha, ou roda o dispositivo onde começou
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(x, y) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, false)[0];
    return hit ? hit.object.userData.device : null;
  }
  const pointers = new Map();
  let drag = null, pinch = null;
  const cv = renderer.domElement;
  cv.addEventListener("pointerdown", e => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: goalZoom };
      drag = null;
      return;
    }
    const d = pick(e.clientX, e.clientY);
    drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, device: d, moved: false };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", e => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      goalZoom = Math.max(0.05, Math.min(2, pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.dist));
      invalidate();
      return;
    }
    if (!drag) {
      if (e.pointerType === "mouse") {
        const d = pick(e.clientX, e.clientY);
        setHover(d);
        cv.style.cursor = d ? "pointer" : "grab";
      }
      return;
    }
    const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
    drag.lx = e.clientX; drag.ly = e.clientY;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true;
    if (!drag.moved) return;
    if (drag.device) {
      drag.device.spin.rotation.y += dx * 0.01;
    } else {
      const dl = screenToWorldDelta(dx, dy);
      target.add(dl); goalTarget.add(dl);
      cv.style.cursor = "grabbing";
    }
    invalidate();
  });
  function up(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!drag) return;
    const d = drag;
    drag = null;
    cv.style.cursor = "grab";
    if (d.moved) return;
    if (d.device) open(d.device.index);
    else if (opened >= 0) closeSheet();
  }
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
  cv.addEventListener("pointerleave", () => { if (!drag) setHover(null); });
  root.addEventListener("wheel", e => {
    if (e.target.closest(".dv-sheet")) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      goalZoom = Math.max(0.05, Math.min(2, goalZoom * Math.exp(-e.deltaY * 0.01)));
    } else {
      const dl = screenToWorldDelta(-e.deltaX, -e.deltaY);
      goalTarget.add(dl);
    }
    invalidate();
  }, { passive: false });
  window.addEventListener("keydown", e => {
    if (e.key === "Escape") closeSheet();
    if (opened >= 0 && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      open((opened + (e.key === "ArrowRight" ? 1 : -1) + devices.length) % devices.length);
    }
  });
  window.addEventListener("resize", () => { resize(); });

  // barra de escala: 0 a 500 cm medidos sobre um eixo da isometria
  function drawScale() {
    const a = toScreen(0, 0, 0), b = toScreen(100, 0, 0);
    const px = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let html = '<div class="dv-sc-bar" style="width:' + (px * 5) + 'px">';
    for (let i = 0; i <= 5; i++) {
      const show = px >= 30 || i === 0 || i === 5;
      html += '<span style="left:' + (px * i) + 'px"><i></i>' + (show ? i * 100 : "") + "</span>";
    }
    html += '</div><div class="dv-sc-cap">escala métrica em cm</div>';
    if (scale.dataset.px !== px.toFixed(1)) { scale.innerHTML = html; scale.dataset.px = px.toFixed(1); }
  }

  let last = performance.now();
  function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    const k = 1 - Math.pow(0.001, dt);
    let moving = false;
    if (target.distanceTo(goalTarget) > 0.05 || Math.abs(zoom - goalZoom) > 1e-4) {
      target.lerp(goalTarget, k);
      zoom += (goalZoom - zoom) * k;
      moving = true;
    }
    if (hovered && hovered.modelled && !drag) {
      hovered.spin.rotation.y += dt * 0.35;
      moving = true;
    }
    if (moving || dirty) {
      dirty = false;
      placeCamera();
      devices.forEach(updateSilhouettes);
      renderer.render(scene, camera);
      devices.forEach(d => {
        // legenda por baixo do ponto mais baixo da planta do dispositivo
        const a = d.spin.rotation.y, ca = Math.cos(a), sa = Math.sin(a);
        const hx = d.size[0] / 2, hz = d.size[2] / 2;
        let sx = 0, my = -1e9;
        [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].forEach(c => {
          const x = d.holder.position.x + c[0] * ca + c[1] * sa;
          const z = d.holder.position.z - c[0] * sa + c[1] * ca;
          const q = toScreen(x, 0, z);
          sx += q[0] / 4; my = Math.max(my, q[1]);
        });
        d.label.style.transform = "translate(" + sx + "px," + (my + 10) + "px) translate(-50%, 0)";
      });
      drawScale();
    }
    requestAnimationFrame(frame);
  }

  resize();
  if (W < 700) {
    // telemóvel: começa no primeiro dispositivo modelado, à largura do ecrã
    const first = devices.find(d => d.modelled) || devices[0];
    zoom = goalZoom = Math.min(1, (W * 0.8) / (Math.max(first.size[0], first.size[2]) * 1.25));
    target.set(first.holder.position.x, first.size[1] * 0.3, first.holder.position.z);
    goalTarget.copy(target);
  } else {
    fit(true);
  }
  requestAnimationFrame(frame);
  return { open: open, close: closeSheet, devices: devices };
}
