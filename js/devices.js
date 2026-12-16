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
import { BUILDERS, inkMat } from "./models.js?v=4";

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
  const hint = el("div", "dv-hint", root);
  hint.textContent = "arrastar para mover, clicar para abrir";

  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(DPR);
  renderer.setClearColor(0xffffff, 1);

  // Desenho técnico em duas passagens: a cena é desenhada a 2x numa textura com
  // profundidade; depois, no ecrã, cada mudança brusca de profundidade (o
  // laplaciano) vira um traço de contorno, com espessura constante em píxeis.
  // As arestas vivas das peças vêm das linhas do modelo, mais finas: dá a
  // hierarquia de traço de um desenho técnico (contorno grosso, aresta fina).
  const SS = 2;
  const rt = new THREE.WebGLRenderTarget(2, 2, {
    depthTexture: new THREE.DepthTexture(2, 2),
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter
  });
  const post = new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: rt.texture }, tDepth: { value: rt.depthTexture },
      texel: { value: new THREE.Vector2() }, range: { value: 1 }, thresh: { value: 1 },
      ink: { value: new THREE.Color(0x1e1e1e) }
    },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: [
      "uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 texel; uniform float range; uniform float thresh; uniform vec3 ink;",
      "varying vec2 vUv;",
      "float d(vec2 p){ return texture2D(tDepth, p).x * range; }",
      "float edge(vec2 p){",
      "  float c = d(p);",
      "  float l = d(p - vec2(texel.x, 0.0)), r = d(p + vec2(texel.x, 0.0));",
      "  float u = d(p - vec2(0.0, texel.y)), w = d(p + vec2(0.0, texel.y));",
      "  float lap = abs(4.0 * c - l - r - u - w);",
      "  return smoothstep(thresh, thresh * 2.0, lap);",
      "}",
      "void main(){",
      "  vec4 col = texture2D(tColor, vUv);",
      "  vec2 h = texel * 0.5;",
      "  float e = 0.25 * (edge(vUv + vec2(-h.x, -h.y)) + edge(vUv + vec2(h.x, -h.y)) + edge(vUv + vec2(-h.x, h.y)) + edge(vUv + vec2(h.x, h.y)));",
      "  gl_FragColor = vec4(mix(col.rgb, ink, clamp(e * 1.15, 0.0, 1.0)), 1.0);",
      "  #include <colorspace_fragment>",
      "}"
    ].join("\n"),
    depthTest: false, depthWrite: false
  });
  const postScene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post);
  quad.frustumCulled = false;
  postScene.add(quad);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasWrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const NEAR = -12000, FAR = 12000;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, NEAR, FAR);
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
    if (p.ry != null) pos.ry = p.ry;
    const holder = new THREE.Group();
    holder.position.set(pos.x, 0, pos.z);
    const spin = new THREE.Group();
    spin.rotation.y = pos.ry || 0;
    holder.add(spin);
    scene.add(holder);
    const d = { p: p, index: i, holder: holder, spin: spin, size: [240, 10, 240], modelled: false, hover: 0 };

    const build = p.device && BUILDERS[p.device];
    if (build) {
      const m = build({ photo: p.devicePhoto, onload: invalidate });
      spin.add(m.group);
      d.size = m.size;
      d.modelled = true;
    } else {
      // planta tracejada à espera do dispositivo
      const s = 220;
      const pts = [[-s, -s], [s, -s], [s, s], [-s, s], [-s, -s]].map(q => new THREE.Vector3(q[0], 0, q[1]));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineDashedMaterial({ color: 0x3a3a3a, dashSize: 14, gapSize: 10, depthWrite: false }));
      line.computeLineDistances();
      line.renderOrder = 1;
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
    lab.innerHTML = '<span class="dv-l-title"></span><span class="dv-l-role"></span><span class="dv-l-meta"></span>';
    lab.querySelector(".dv-l-title").textContent = shortTitle(p.title);
    lab.querySelector(".dv-l-role").textContent = p.role;
    lab.querySelector(".dv-l-meta").textContent = p.date;
    lab.addEventListener("click", () => open(i));
    lab.addEventListener("pointerenter", () => setHover(d));
    lab.addEventListener("pointerleave", () => setHover(null));
    d.label = lab;
    devices.push(d);
  });

  // câmara
  let W = 1, H = 1;
  function resize() {
    W = root.clientWidth; H = root.clientHeight;
    renderer.setSize(W, H, false);
    const rw = Math.round(W * Math.max(SS, DPR)), rh = Math.round(H * Math.max(SS, DPR));
    rt.setSize(rw, rh);
    post.uniforms.texel.value.set(1 / rw, 1 / rh);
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
    const info = el("div", "dv-s-info", sheet);
    if (p.text) {
      const t = el("div", "dv-s-text", info);
      p.text.forEach(line => {
        const row = el("div", "", t);
        const m = line.match(/^([^:]{2,40}):\s*(.*)$/);
        if (m) { el("b", "", row).textContent = m[1] + ": "; row.appendChild(document.createTextNode(m[2])); }
        else row.textContent = line;
      });
    } else if (p.place) {
      el("div", "dv-s-text", info).textContent = p.place;
    }
    if (p.link) {
      const a = el("a", "dv-s-link", info);
      a.href = p.link; a.target = "_blank"; a.rel = "noopener";
      a.textContent = p.link.replace(/^https?:\/\//, "").replace(/\/$/, "");
    }
    const gal = el("div", "dv-s-images", sheet);
    gal.addEventListener("wheel", e => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && gal.scrollWidth > gal.clientWidth && !root.classList.contains("dv-narrow")) {
        gal.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    }, { passive: false });
    (p.images || []).forEach(src => {
      const im = el("img", "", gal);
      im.loading = "lazy"; im.decoding = "async"; im.src = src; im.alt = "";
    });
    sheet.scrollTop = 0;
    gal.scrollLeft = 0;
    root.classList.add("dv-open");
    devices.forEach(x => {
      x.label.classList.toggle("dv-current", x === d);
      x.label.querySelector(".dv-l-title").textContent = x === d ? x.p.title : shortTitle(x.p.title);
    });
    const sheetH = sheet.offsetHeight || H * 0.5;
    // enquadrar o dispositivo na parte do ecrã acima da ficha
    const free = H - sheetH;
    const a = d.spin.rotation.y, ca = Math.cos(a), sa = Math.sin(a);
    const hx = d.size[0] / 2, hz = d.size[2] / 2;
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].forEach(c => {
      const x = d.holder.position.x + c[0] * ca + c[1] * sa;
      const z = d.holder.position.z - c[0] * sa + c[1] * ca;
      [0, d.size[1]].forEach(y => {
        const q = toScreen(x, y, z);
        minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minY = Math.min(minY, q[1]); maxY = Math.max(maxY, q[1]);
      });
    });
    const capH = W < 700 ? 62 : 74, top = W < 700 ? 70 : 64;
    goalZoom = Math.min(1.2, zoom * Math.min((W * (W < 700 ? 0.86 : 0.6)) / (maxX - minX), (free - top - capH - 24) / (maxY - minY)));
    // o centro da caixa do objeto no ecrã, à escala final
    const k = goalZoom / zoom;
    const devH = (maxY - minY) * k;
    const block = devH + capH;
    const blockTop = top + (free - top - block) / 2;
    const wantCy = blockTop + devH / 2;
    goalTarget.set(d.holder.position.x, d.size[1] / 2, d.holder.position.z);
    goalTarget.add(screenToWorldDelta(0, wantCy - H / 2, goalZoom));
    invalidate();
  }
  function closeSheet() {
    opened = -1;
    devices.forEach(x => {
      x.label.classList.remove("dv-current");
      x.label.querySelector(".dv-l-title").textContent = shortTitle(x.p.title);
    });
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
    // a pinça só conta com dedos; o rato nunca entra no mapa de ponteiros
    if (e.pointerType === "touch") pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    else pointers.clear();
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
    const dl = screenToWorldDelta(dx, dy);
    target.add(dl); goalTarget.add(dl);
    cv.style.cursor = "grabbing";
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
    if (moving || dirty) {
      dirty = false;
      placeCamera();
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      // limiar em cm: cerca de 2,5 vezes o tamanho de um texel no chão
      post.uniforms.range.value = FAR - NEAR;
      post.uniforms.thresh.value = 2.5 / (zoom * Math.max(SS, DPR));
      renderer.render(postScene, postCam);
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
