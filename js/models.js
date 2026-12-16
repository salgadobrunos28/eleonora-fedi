/*
  Dispositivos: um modelo 3D por projeto, desenhado como peça técnica.

  Convenções (as do desenho da cápsula da Eleonora):
  - unidades em centímetros, y para cima, chão em y = 0;
  - arquitetura e dispositivos a branco, com arestas a traço;
  - objetos expostos a cinzento claro, sem arestas (como os manequins);
  - superfícies curvas ganham linhas de contorno calculadas a cada imagem
    (ver silhouettes em devices.js), porque as arestas de uma malha não as têm.

  Cada construtor devolve { group, silhouettes, size: [largura, altura, profundidade] }.
*/
import * as THREE from "../vendor/three.module.min.js";

export const COLORS = {
  ink: 0x1e1e1e,
  white: 0xffffff,
  object: 0xcdcdcd,
  dark: 0x7c7c7c
};

const fills = {};
function fillMat(color, map) {
  if (map) {
    return new THREE.MeshBasicMaterial({
      color: 0xffffff, map: map, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
    });
  }
  if (!fills[color]) {
    fills[color] = new THREE.MeshBasicMaterial({
      color: color, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
    });
  }
  return fills[color];
}
export const inkMat = new THREE.LineBasicMaterial({ color: COLORS.ink });
const hangerMat = new THREE.LineBasicMaterial({ color: COLORS.ink, transparent: true, opacity: 0.55 });

// sólido com preenchimento e arestas acima de um ângulo
function solid(geo, opts) {
  opts = opts || {};
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(geo, fillMat(opts.fill == null ? COLORS.white : opts.fill, opts.map));
  g.add(mesh);
  if (opts.edges !== false) {
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, opts.edges || 20), inkMat);
    g.add(e);
  }
  return g;
}
function at(obj, x, y, z, ry) {
  obj.position.set(x, y, z);
  if (ry) obj.rotation.y = ry;
  return obj;
}
function box(w, h, d, opts) {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(0, h / 2, 0);
  return solid(geo, opts);
}
function cyl(r, h, opts) {
  const geo = new THREE.CylinderGeometry(r, r, h, 48, 1, !!(opts && opts.open));
  geo.translate(0, h / 2, 0);
  return solid(geo, Object.assign({ edges: 30 }, opts));
}
function tube(points, r, opts) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  const geo = new THREE.TubeGeometry(curve, 48, r, 8, false);
  return solid(geo, Object.assign({ fill: COLORS.object, edges: false }, opts));
}
function lines(segments, mat) {
  const pos = [];
  segments.forEach(s => pos.push(s[0], s[1], s[2], s[3], s[4], s[5]));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(geo, mat || inkMat);
}

// parede de espessura t ao longo de uma linha no chão (pontos [x, z])
function wallAlong(path, height, t, y0) {
  const left = [], right = [];
  for (let i = 0; i < path.length; i++) {
    const p = path[i];
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    left.push(new THREE.Vector2(p[0] - dz * t / 2, -(p[1] + dx * t / 2)));
    right.push(new THREE.Vector2(p[0] + dz * t / 2, -(p[1] - dx * t / 2)));
  }
  const shape = new THREE.Shape(left.concat(right.reverse()));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y0 || 0, 0);
  return geo;
}

// textura de painel de texto: cabeçalho entre parênteses e linhas de texto
function textTexture(head, seed) {
  const c = document.createElement("canvas");
  c.width = 360; c.height = 480;
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "#222";
  x.font = "italic 15px Georgia, serif";
  x.textAlign = "center";
  x.fillText("(   " + head + "   )", c.width / 2, 46);
  let s = seed || 1;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = "#555";
  let y = 86;
  for (let block = 0; block < 2; block++) {
    const n = 15 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      const w = i === n - 1 ? 120 + rnd() * 120 : 280 + rnd() * 30;
      x.fillRect((c.width - 300) / 2, y, w, 4);
      y += 10;
    }
    y += 24;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function photoTexture(url, onload) {
  new THREE.TextureLoader().setCrossOrigin("anonymous").load(url, tex => {
    tex.colorSpace = THREE.SRGBColorSpace;
    onload(tex);
  });
}

// painel suspenso: folha com calha no topo e dois fios até ao teto
function hungPanel(w, h, y0, ceiling, opts) {
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(w, h);
  geo.translate(0, y0 + h / 2, 0);
  g.add(solid(geo, opts));
  g.add(at(box(w + 6, 2, 3), 0, y0 + h, 0));
  g.add(lines([
    [-w / 2 + 8, y0 + h + 2, 0, -w / 2 + 8, ceiling, 0],
    [w / 2 - 8, y0 + h + 2, 0, w / 2 - 8, ceiling, 0]
  ], hangerMat));
  return g;
}

function mannequin() {
  const g = new THREE.Group();
  const prof = [[0, 0], [13, 0], [15, 8], [13, 22], [11, 34], [14, 46], [17, 56], [18, 64], [14, 70], [5, 73], [4, 80], [0, 81]]
    .map(p => new THREE.Vector2(p[0], p[1]));
  const torso = new THREE.LatheGeometry(prof, 28);
  torso.scale(1, 1, 0.72);
  torso.translate(0, 92, 0);
  g.add(solid(torso, { fill: COLORS.object, edges: false }));
  g.add(at(cyl(1.4, 92, { fill: COLORS.object, edges: false }), 0, 0, 0));
  g.add(at(cyl(22, 2, { fill: COLORS.object, edges: false }), 0, 0, 0));
  return g;
}

/* ------------------------------------------------------------------ */
/* Portugal Pop: a cápsula (model pod), a partir do desenho técnico     */
/* planta 813 x 330, raios 165, parede 227 a 5 cm do chão, teto a 565   */
/* ------------------------------------------------------------------ */
export function pod(ctx) {
  const g = new THREE.Group();
  const sil = [];
  const R = 165, A = 813 / 2 - R, H = 227, Y0 = 5, CEIL = 565, T = 3;
  const gapL = -66, gapR = 54;

  // linha da parede: da abertura da frente, à volta, até ao outro lado da abertura
  const path = [];
  const push = (x, z) => path.push([x, z]);
  for (let x = gapR; x <= A; x += 30) push(x, R);
  push(A, R);
  for (let i = 1; i <= 36; i++) { const a = Math.PI / 2 - i * Math.PI / 36; push(A + R * Math.cos(a), R * Math.sin(a)); }
  for (let x = A - 30; x > -A; x -= 30) push(x, -R);
  push(-A, -R);
  for (let i = 1; i <= 36; i++) { const a = -Math.PI / 2 - i * Math.PI / 36; push(-A + R * Math.cos(a), R * Math.sin(a)); }
  for (let x = -A + 30; x < gapL; x += 30) push(x, R);
  push(gapL, R);
  g.add(solid(wallAlong(path, H, T, Y0), { edges: 25 }));
  [[A, -Math.PI / 2, Math.PI / 2], [-A, Math.PI / 2, 3 * Math.PI / 2]].forEach(e => {
    sil.push({ cx: e[0], cz: 0, r: R + T / 2, y0: Y0, y1: Y0 + H, a0: e[1], a1: e[2] });
    sil.push({ cx: e[0], cz: 0, r: R - T / 2, y0: Y0, y1: Y0 + H, a0: e[1], a1: e[2] });
  });

  // fios que suspendem a parede
  const hang = [];
  for (let i = 4; i < path.length; i += 9) hang.push([path[i][0], Y0 + H, path[i][1], path[i][0], CEIL, path[i][1]]);
  g.add(lines(hang, hangerMat));

  // colunas
  [[-A - 20, 15], [A + 25, -10]].forEach(c => {
    g.add(at(cyl(17, CEIL), c[0], 0, c[1]));
    sil.push({ cx: c[0], cz: c[1], r: 17, y0: 0, y1: CEIL, a0: 0, a1: Math.PI * 2 });
  });

  // manequins
  g.add(at(mannequin(), -40, 0, -30, 0.4));
  g.add(at(mannequin(), 30, 0, 40, -0.3));

  // painéis: 1 e 2 de texto na abertura, 3 com fotografia, 4 escuro
  g.add(at(hungPanel(150, 170, 40, CEIL, { map: textTexture("Portugal Pop", 7) }), gapL - 85, 0, R + 14));
  g.add(at(hungPanel(150, 170, 40, CEIL, { map: textTexture("1970-2020", 11) }), gapR + 90, 0, R + 14));
  // painel 3: cinzento até a fotografia chegar (se não chegar, fica cinzento)
  const p3 = at(hungPanel(105, 150, 75, CEIL, { fill: COLORS.dark }), 150, 0, -R + 16);
  g.add(p3);
  if (ctx && ctx.photo) {
    photoTexture(ctx.photo, tex => {
      p3.children[0].children[0].material = fillMat(0, tex);
      if (ctx.onload) ctx.onload();
    });
  }
  g.add(at(hungPanel(70, 52, 115, CEIL, { fill: COLORS.dark }), -A + 45, 0, -40, Math.PI / 2.4));

  return { group: g, silhouettes: sil, size: [813, CEIL, 330] };
}

/* ------------------------------------------------------------------ */
/* Galiza: plintos e objetos, a partir da fotografia da sala            */
/* ------------------------------------------------------------------ */
export function plinths() {
  const g = new THREE.Group();
  const sil = [];

  // bengaleiro em madeira curvada sobre estrado baixo
  g.add(at(box(130, 18, 100), -390, 0, 0));
  const rack = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + 0.2, b = a + (i % 2 ? 0.5 : -0.5);
    rack.add(tube([
      [Math.cos(a) * 42, 0, Math.sin(a) * 36],
      [Math.cos(a) * 14, 50, Math.sin(a) * 12],
      [Math.cos(a) * 4, 105, Math.sin(a) * 4],
      [Math.cos(b) * 16, 150, Math.sin(b) * 16],
      [Math.cos(b) * 34, 182, Math.sin(b) * 34],
      [Math.cos(b) * 44, 192, Math.sin(b) * 44]
    ], 2.2));
  }
  g.add(at(rack, -390, 18, 0));

  // cadeira de tubo metálico sobre estrado
  g.add(at(box(72, 18, 62), -240, 0, 55));
  const ch = new THREE.Group();
  [-22, 22].forEach(x => {
    ch.add(tube([[x, 0, 22], [x, 44, 22], [x, 44, -20], [x, 82, -20], [x, 82, -16]], 1.4));
    ch.add(tube([[x, 0, -20], [x, 44, -20]], 1.4));
  });
  ch.add(at(box(44, 3, 42, { fill: COLORS.object }), 0, 44, 1));
  ch.add(tube([[-22, 82, -20], [22, 82, -20]], 1.4));
  g.add(at(ch, -240, 18, 55, 0.25));

  // plinto com candeeiro de mesa
  g.add(at(box(55, 108, 55), -165, 0, -80));
  const lamp = new THREE.Group();
  lamp.add(at(cyl(7, 1.5, { fill: COLORS.object, edges: false }), 0, 0, 0));
  lamp.add(tube([[0, 1, 0], [6, 20, 0], [12, 38, 0]], 0.8));
  const shade = new THREE.CylinderGeometry(3, 7, 9, 24, 1, true);
  shade.translate(12, 41, 0);
  lamp.add(solid(shade, { fill: COLORS.dark, edges: false }));
  g.add(at(lamp, -165, 108, -80));

  // plinto com lanterna
  g.add(at(box(66, 118, 66), -20, 0, -60));
  const lan = new THREE.Group();
  lan.add(at(cyl(10, 12, { fill: COLORS.dark, edges: false }), 0, 0, 0));
  lan.add(at(cyl(10, 26, { fill: 0xe9e9e9, edges: false }), 0, 12, 0));
  lan.add(tube([[-9, 38, 0], [-9, 52, 0], [0, 58, 0], [9, 52, 0], [9, 38, 0]], 0.8));
  g.add(at(lan, -20, 118, -60));

  // plinto com escultura cerâmica
  g.add(at(box(74, 116, 70), 120, 0, -50));
  const sculpt = new THREE.IcosahedronGeometry(22, 2);
  const p = sculpt.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.22 * Math.sin(x * 0.4 + y * 0.3) * Math.cos(z * 0.5 - y * 0.2);
    p.setXYZ(i, x * n, (y + 22) * 1.5 * n, z * n * 0.8);
  }
  sculpt.computeVertexNormals();
  g.add(at(solid(sculpt, { fill: COLORS.object, edges: 28 }), 120, 116, -50));

  // plinto com candeeiro de arame
  g.add(at(box(60, 108, 60), 270, 0, -90));
  const wl = [];
  for (let i = 0; i < 3; i++) {
    const a = i * 2 * Math.PI / 3;
    wl.push([Math.cos(a) * 14, 0, Math.sin(a) * 14, Math.cos(a + 2) * 5, 62, Math.sin(a + 2) * 5]);
  }
  let s = 3;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = 6 + rnd() * 20, q = Math.sqrt(1 - u * u);
    wl.push([0, 32, 0, Math.cos(th) * q * r, 32 + u * r * 0.7, Math.sin(th) * q * r]);
  }
  const wire = lines(wl, new THREE.LineBasicMaterial({ color: 0x4a4a4a }));
  g.add(at(wire, 270, 108, -90));

  // cadeira de braços em madeira, assento em ripas, sobre estrado
  g.add(at(box(140, 18, 110), -10, 0, 95));
  const arm = new THREE.Group();
  const o = { fill: COLORS.object, edges: false };
  [[-30, -26], [30, -26], [-30, 26], [30, 26]].forEach(l => arm.add(at(box(4, 70, 4, o), l[0], 0, l[1])));
  [-30, 30].forEach(x => {
    arm.add(at(box(4, 4, 56, o), x, 66, 0));
    arm.add(at(box(4, 4, 56, o), x, 30, 0));
  });
  arm.add(at(box(64, 4, 4, o), 0, 30, -26));
  arm.add(at(box(64, 4, 4, o), 0, 30, 26));
  for (let i = 0; i < 7; i++) arm.add(at(box(56, 1.5, 4, o), 0, 32, -21 + i * 7));
  arm.add(at(box(4, 22, 4, o), 30, 70, -26));
  arm.add(at(box(4, 4, 10, o), 30, 90, -24));
  g.add(at(arm, -10, 18, 95, -0.15));

  // cadeira de costas curvas sobre estrado
  g.add(at(box(95, 15, 78), 300, 0, 40));
  const rc = new THREE.Group();
  [[-18, -16], [18, -16], [-18, 18], [18, 18]].forEach(l => rc.add(at(cyl(1.8, 44, { fill: COLORS.object, edges: false }), l[0], 0, l[1])));
  const seat = new THREE.CylinderGeometry(22, 22, 3, 32);
  seat.scale(1, 1, 0.9);
  seat.translate(0, 45.5, 0);
  rc.add(solid(seat, { fill: COLORS.object, edges: false }));
  const back = new THREE.TorusGeometry(24, 2.2, 6, 32, Math.PI * 1.05);
  back.rotateX(Math.PI / 2);
  back.rotateY(Math.PI * 0.97);
  back.translate(0, 70, 0);
  rc.add(solid(back, { fill: COLORS.object, edges: false }));
  [[-20, -8], [20, -8], [0, -24]].forEach(l => rc.add(at(cyl(1.4, 24, { fill: COLORS.object, edges: false }), l[0], 46, l[1])));
  g.add(at(rc, 300, 15, 40, 0.35));

  // plinto cilíndrico com mesa de apoio em arame
  g.add(at(cyl(36, 46), 405, 0, -15));
  sil.push({ cx: 405, cz: -15, r: 36, y0: 0, y1: 46, a0: 0, a1: Math.PI * 2 });
  const tb = new THREE.Group();
  const top = new THREE.CylinderGeometry(26, 26, 1.5, 40);
  top.translate(0, 72, 0);
  tb.add(solid(top, { fill: COLORS.object, edges: false }));
  const tl = [];
  for (let i = 0; i < 3; i++) {
    const a = i * 2 * Math.PI / 3;
    tl.push([Math.cos(a) * 20, 0, Math.sin(a) * 20, 0, 36, 0]);
    tl.push([0, 36, 0, Math.cos(a + 1) * 22, 72, Math.sin(a + 1) * 22]);
  }
  tb.add(lines(tl, new THREE.LineBasicMaterial({ color: 0x4a4a4a })));
  g.add(at(tb, 405, 46, -15));

  // três luminárias suspensas: folhas curvas presas ao teto
  const CEIL = 360;
  [[-110, 250, -150, 0.1], [40, 235, -175, -0.05], [-40, 205, -120, 0.15]].forEach(l => {
    const lg = new THREE.Group();
    const sheet = new THREE.CylinderGeometry(140, 140, 24, 24, 1, true, -0.28, 0.56);
    sheet.translate(0, 12, -140);
    lg.add(solid(sheet, { edges: 25 }));
    lg.add(lines([[-38, 24, -5, -38, CEIL - l[1], -5], [38, 24, -5, 38, CEIL - l[1], -5]], hangerMat));
    lg.add(at(box(36, 4, 8, { fill: COLORS.ink, edges: false }), -20, CEIL - l[1], -5));
    g.add(at(lg, l[0], l[1], l[2], l[3]));
  });

  return { group: g, silhouettes: sil, size: [900, CEIL, 320] };
}

export const BUILDERS = { pod: pod, plinths: plinths };
