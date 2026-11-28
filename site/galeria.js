// Galeria 3D — exposição virtual de quadros
// Feito com Three.js (lib/three.module.min.js)
import * as THREE from './lib/three.module.min.js';

// ------------------------------------------------------------------
// Dados
// ------------------------------------------------------------------
const CFG = Object.assign({ titulo: 'Exposição Virtual', subtitulo: '', escola: '', turma: '', salas: [], apresentacao: '' }, window.EXPOSICAO || {});
let OBRAS = Array.isArray(window.OBRAS) ? window.OBRAS.slice() : [];
if (!OBRAS.length) OBRAS = Array.from({ length: 300 }, () => ({}));
// Se as obras têm o campo "sala" (ex.: "8º ano A"), cada sala do museu recebe um grupo
const GRUPOS = [];
if (OBRAS.some(o => o && o.sala)) {
  const mapa = new Map();
  for (const o of OBRAS) {
    const k = (o && o.sala) || 'Outras obras';
    if (!mapa.has(k)) { mapa.set(k, { nome: k, itens: [] }); GRUPOS.push(mapa.get(k)); }
    mapa.get(k).itens.push(o);
  }
  OBRAS = GRUPOS.flatMap(g => g.itens); // deixa cada turma em sequência
}
const N = OBRAS.length;
const [TIT1, TIT2] = (() => { const t = String(CFG.titulo || ''); const i = t.indexOf(':'); return i > 0 ? [t.slice(0, i).trim(), t.slice(i + 1).trim()] : [t, '']; })();
function caber(g, texto, maxW, tam, molde) { // diminui a fonte até o texto caber
  let t = tam; do { g.font = molde.replace('{}', t); } while (g.measureText(texto).width > maxW && (t -= 2) > 10); return t;
}
const pad = n => String(n).padStart(3, '0');
const temImagem = o => !!(o && o.arquivo);
function info(i) {
  const o = OBRAS[i] || {};
  const vazio = !temImagem(o) && !o.titulo && !o.autor;
  return {
    num: `Nº ${pad(i + 1)}`,
    titulo: o.titulo || (vazio ? `Obra ${pad(i + 1)}` : 'Sem título'),
    autor: o.autor || (vazio ? 'Aguardando digitalização' : ''),
    descricao: o.descricao || '',
    vazio,
  };
}

// ------------------------------------------------------------------
// Medidas do museu (metros)
// ------------------------------------------------------------------
const W = 22;            // lado de cada sala
const H = 5.6;           // altura do teto
const T = 0.3;           // espessura das paredes
const DOOR_W = 3.6, DOOR_H = 3.5;
const PART_LEN = 9, PART_X = 5, PART_H = 3.7; // painéis soltos no meio da sala
const CM = 1.1, DM = 0.6; // margens: canto e porta
const SPACING = 2.3;     // distância mínima entre centros de quadros
const ART_Y = 1.62;      // altura do centro dos quadros
const MAX_W = 1.4, MAX_H = 1.3;
const MAT = 0.07, BORDER = 0.045; // passe-partout e moldura
const EYE = 1.62, RADIUS = 0.38;
const LOAD_R = 17, UNLOAD_R = 30, MAX_PARALELO = 4;
const HX = 0, HZ = 0;          // centro do hall (no meio da planta)

// ------------------------------------------------------------------
// Planta: 8º ano de um lado, 9º ano do outro, hall e ranking no meio
// ------------------------------------------------------------------
function distribuir(total, caps) {
  const soma = caps.reduce((a, b) => a + b, 0);
  if (!soma) return caps.map(() => 0);
  const livre = total > soma; // mais obras que vagas: aperta o espaçamento em vez de perder obras
  const bruto = caps.map(c => total * c / soma);
  const res = bruto.map(Math.floor);
  let resto = total - res.reduce((a, b) => a + b, 0);
  const ordem = bruto.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; resto > 0 && k < ordem.length; k++) { const i = ordem[k][1]; if (livre || res[i] < caps[i]) { res[i]++; resto--; } }
  return res;
}
if (!GRUPOS.length) { // sem turmas: salas de até 20 obras
  for (let i = 0; i < N; i += 20) GRUPOS.push({ nome: `Sala ${GRUPOS.length + 1}`, itens: OBRAS.slice(i, i + 20) });
}
// alas pelo começo do nome da sala ("8º ano A" -> "8º ano")
const ALAS = [];
for (const g of GRUPOS) {
  const nomeAla = (/^(\d+\s*º\s*ano)/i.exec(g.nome) || [])[1] || 'Exposição';
  let a = ALAS.find(x => x.nome === nomeAla);
  if (!a) { a = { nome: nomeAla, grupos: [] }; ALAS.push(a); }
  a.grupos.push(g);
}
const LINHAS = 3;
const CELS = new Map();
const ck = (c, r) => c + ',' + r;
function addCel(c, r, tipo, extra = {}) { const cel = { c, r, cx: c * W, cz: -r * W, tipo, ...extra }; CELS.set(ck(c, r), cel); return cel; }
addCel(0, 0, 'hall');
addCel(0, 1, 'ranking');
const ORDEM_SALAS = []; // células das salas, na ordem de visita
{
  let proxDireita = 1;
  ALAS.forEach((ala, ai) => {
    const lado = ai === 0 ? -1 : 1, inicio = ai === 0 ? 1 : proxDireita;
    const n = ala.grupos.length, colsA = Math.max(1, Math.ceil(n / LINHAS));
    ala.lado = lado; ala.obras = ala.grupos.reduce((t, g) => t + g.itens.length, 0);
    let k = 0;
    for (let r = 0; r < LINHAS && k < n; r++) {
      const cs = [...Array(colsA).keys()].map(j => lado * (inicio + j));
      if (r % 2) cs.reverse();
      for (const c of cs) { if (k >= n) break; ORDEM_SALAS.push(addCel(c, r, 'sala', { grupo: ala.grupos[k++], ala, alaIdx: ai })); }
    }
    if (ai > 0) proxDireita += colsA;
  });
}
const celEm = (c, r) => CELS.get(ck(c, r));
let CMIN = 0, CMAX = 0, RMAX = 0;
for (const cel of CELS.values()) { CMIN = Math.min(CMIN, cel.c); CMAX = Math.max(CMAX, cel.c); RMAX = Math.max(RMAX, cel.r); }
const COLS = CMAX - CMIN + 1, ROWS = RMAX + 1;
// cada sala com uma disposição diferente das vizinhas
const DISPOSICOES = ['aberta', 'duas', 'paralelas', 'ilhas'];
const CORES_PAINEL = [0xdfe6d8, 0xeadbd0, 0xd9e1ea, 0xece3cf, 0xe2dbea, 0xe6e0d2, 0xd8e4e0];
ORDEM_SALAS.forEach((cel, k) => { cel.disp = DISPOSICOES[(k + cel.alaIdx) % DISPOSICOES.length]; cel.corPainel = CORES_PAINEL[k % CORES_PAINEL.length]; });
function paineisDe(cel) { // caixas {x0,x1,z0,z1} dos painéis soltos da sala
  const { cx, cz } = cel, h = T / 2, P = [];
  const aoLongoZ = (x, z, L) => P.push({ x0: x - h, x1: x + h, z0: z - L / 2, z1: z + L / 2 });
  const aoLongoX = (x, z, L) => P.push({ x0: x - L / 2, x1: x + L / 2, z0: z - h, z1: z + h });
  if (cel.disp === 'duas') { aoLongoZ(cx - 5, cz, 9); aoLongoZ(cx + 5, cz, 9); }
  else if (cel.disp === 'paralelas') { aoLongoX(cx, cz - 5, 9); aoLongoX(cx, cz + 5, 9); }
  else if (cel.disp === 'ilhas') { aoLongoZ(cx - 5.6, cz - 5.6, 4.6); aoLongoX(cx + 5.6, cz - 5.6, 4.6); aoLongoZ(cx + 5.6, cz + 5.6, 4.6); aoLongoX(cx - 5.6, cz + 5.6, 4.6); }
  return P;
}
function segmentosCelula(cel) {
  const { c, r, cx, cz } = cel, L = W - T;
  // Ordem de visita (girando para a direita): sul, oeste, norte, leste, depois painéis
  const faces = [
    { px: cx, pz: cz + W / 2 - T / 2, nx: 0, nz: -1, L, porta: !!celEm(c, r - 1) },
    { px: cx - W / 2 + T / 2, pz: cz, nx: 1, nz: 0, L, porta: !!celEm(c - 1, r) },
    { px: cx, pz: cz - W / 2 + T / 2, nx: 0, nz: 1, L, porta: !!celEm(c, r + 1) },
    { px: cx + W / 2 - T / 2, pz: cz, nx: -1, nz: 0, L, porta: !!celEm(c + 1, r) },
  ];
  for (const p of paineisDe(cel)) {
    const lx = p.x1 - p.x0, lz = p.z1 - p.z0, mx = (p.x0 + p.x1) / 2, mz = (p.z0 + p.z1) / 2;
    if (lz > lx) { faces.push({ px: p.x0, pz: mz, nx: -1, nz: 0, L: lz, painel: true }, { px: p.x1, pz: mz, nx: 1, nz: 0, L: lz, painel: true }); }
    else { faces.push({ px: mx, pz: p.z0, nx: 0, nz: -1, L: lx, painel: true }, { px: mx, pz: p.z1, nx: 0, nz: 1, L: lx, painel: true }); }
  }
  const segs = [];
  for (const f of faces) {
    const rx = f.nz, rz = -f.nx; // direita de quem olha para a parede
    const ints = f.painel ? [[-f.L / 2 + 0.5, f.L / 2 - 0.5]]
      : f.porta ? [[-f.L / 2 + CM, -DOOR_W / 2 - DM], [DOOR_W / 2 + DM, f.L / 2 - CM]]
      : [[-f.L / 2 + CM, f.L / 2 - CM]];
    for (const [a, b] of ints) segs.push({ ...f, rx, rz, a, b, cap: Math.max(0, Math.floor((b - a) / SPACING)) });
  }
  return segs;
}

// ------------------------------------------------------------------
// Three.js básico
// ------------------------------------------------------------------
const canvas = document.getElementById('cena');
const toque = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (toque) document.body.classList.add('toque');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, toque ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd9d4cc);
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 220);
camera.rotation.order = 'YXZ';
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

scene.add(new THREE.HemisphereLight(0xfffdf9, 0xd9cfc1, 3.0));
const sol = new THREE.DirectionalLight(0xfff4e6, 1.1);
sol.position.set(0.45, 1, 0.3);
scene.add(sol);

// ------------------------------------------------------------------
// Texturas geradas (sem arquivos externos)
// ------------------------------------------------------------------
function canvasTex(w, h, desenhar, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  desenhar(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const texPiso = canvasTex(1024, 1024, (g, w, h) => {
  const R = rng(7), linhas = 8, alt = h / linhas;
  for (let i = 0; i < linhas; i++) {
    let x = -R() * 300;
    while (x < w) {
      const comp = 260 + R() * 260;
      const l = 64 + R() * 9, tom = 30 + R() * 6;
      g.fillStyle = `hsl(${tom}, 38%, ${l}%)`;
      g.fillRect(x, i * alt, comp, alt);
      g.globalAlpha = 0.07;
      for (let k = 0; k < 14; k++) { // veios
        g.fillStyle = R() > .5 ? '#7a5634' : '#fff';
        g.fillRect(x, i * alt + R() * alt, comp, 1 + R() * 2);
      }
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(70,45,25,.35)'; g.fillRect(x, i * alt, 2, alt);
      x += comp;
    }
    g.fillStyle = 'rgba(70,45,25,.3)'; g.fillRect(0, i * alt, w, 2);
  }
}, true);
texPiso.repeat.set(W / 4.5, W / 4.5);

const texLuz = canvasTex(256, 384, (g, w, h) => {
  // mancha de luz elíptica que some antes das bordas
  g.save(); g.translate(w / 2, h * 0.47); g.scale(1, h / w * 0.92);
  const gr = g.createRadialGradient(0, -w * 0.08, 2, 0, 0, w * 0.49);
  gr.addColorStop(0, 'rgba(255,238,210,.34)'); gr.addColorStop(.45, 'rgba(255,234,204,.17)'); gr.addColorStop(1, 'rgba(255,230,200,0)');
  g.fillStyle = gr; g.fillRect(-w, -w, 2 * w, 2 * w); g.restore();
});

// ------------------------------------------------------------------
// Materiais
// ------------------------------------------------------------------
const matParede = new THREE.MeshStandardMaterial({ color: 0xf3f0ea, roughness: 0.95 });
const matPainel = new THREE.MeshStandardMaterial({ color: 0xece6dc, roughness: 0.95 });
const matRodape = new THREE.MeshStandardMaterial({ color: 0x3a342e, roughness: 0.7 });
const matPiso = new THREE.MeshStandardMaterial({ map: texPiso, roughness: 0.62, metalness: 0.0 });
const matTeto = new THREE.MeshBasicMaterial({ color: 0xd6d1c9 });
const matClaraboia = new THREE.MeshBasicMaterial({ color: 0xfffdf8 });
const matMoldura = new THREE.MeshStandardMaterial({ color: 0x1f1c19, roughness: 0.45, metalness: 0.1 });
const matPasse = new THREE.MeshBasicMaterial({ color: 0xfbfaf6, toneMapped: false });
const matCarregando = new THREE.MeshBasicMaterial({ color: 0xe4ded4, toneMapped: false });
const matPlacaVazia = new THREE.MeshBasicMaterial({ color: 0xfbfaf6, toneMapped: false });
const matLuz = new THREE.MeshBasicMaterial({ map: texLuz, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
const matLuminaria = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: .5, metalness: .4 });
const geoLuz = new THREE.PlaneGeometry(2.3, 3.2);
const geoLuminaria = new THREE.CylinderGeometry(0.07, 0.09, 0.22, 12);
const PLACA_W = 0.34, PLACA_H = 0.193;
const geoPlaca = new THREE.PlaneGeometry(PLACA_W, PLACA_H);
const semRaio = () => {};

// ------------------------------------------------------------------
// Construção do prédio
// ------------------------------------------------------------------
const colisores = []; // caixas no plano XZ
const grupoPredio = new THREE.Group(); scene.add(grupoPredio);
function caixa(x0, x1, y0, y1, z0, z1, mat, colide = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  grupoPredio.add(m);
  if (colide) colisores.push({ x0, x1, z0, z1 });
  return m;
}
function trechoParede(x0, x1, z0, z1) {
  caixa(x0, x1, 0, H, z0, z1, matParede);
  const e = 0.018; caixa(x0 - e, x1 + e, 0, 0.13, z0 - e, z1 + e, matRodape, false);
}
function linhaParede(horizontal, fixo, a, b, porta) {
  // horizontal: parede ao longo de X em z = fixo, de x=a até x=b
  const h = T / 2, ini = a - h, fim = b + h, meio = (a + b) / 2;
  const partes = porta ? [[ini, meio - DOOR_W / 2], [meio + DOOR_W / 2, fim]] : [[ini, fim]];
  for (const [p, q] of partes) horizontal ? trechoParede(p, q, fixo - h, fixo + h) : trechoParede(fixo - h, fixo + h, p, q);
  if (porta) {
    if (horizontal) caixa(meio - DOOR_W / 2, meio + DOOR_W / 2, DOOR_H, H, fixo - h, fixo + h, matParede, false);
    else caixa(fixo - h, fixo + h, DOOR_H, H, meio - DOOR_W / 2, meio + DOOR_W / 2, matParede, false);
  }
}
// paredes: cada lado de cada célula; a parede entre duas células é feita uma vez só, com porta
for (const cel of CELS.values()) {
  const { c, r, cx, cz } = cel;
  for (const [dc, dr] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) {
    const viz = celEm(c + dc, r + dr);
    if (viz && (dc < 0 || dr < 0)) continue; // já foi feita pela vizinha
    if (dr) linhaParede(true, cz - dr * W / 2, cx - W / 2, cx + W / 2, !!viz);
    else linhaParede(false, cx + dc * W / 2, cz - W / 2, cz + W / 2, !!viz);
  }
}
// chão, teto e claraboias de cada célula
texPiso.repeat.set(W / 4.5, W / 4.5);
const grupoPisos = new THREE.Group(); scene.add(grupoPisos);
const geoCel = new THREE.PlaneGeometry(W, W), geoClaraboia = new THREE.PlaneGeometry(4.2, 4.2), geoClaraboiaG = new THREE.PlaneGeometry(12, 12);
for (const cel of CELS.values()) {
  const p = new THREE.Mesh(geoCel, matPiso); p.rotation.x = -Math.PI / 2; p.position.set(cel.cx, 0, cel.cz); p.userData.piso = true; grupoPisos.add(p);
  const t = new THREE.Mesh(geoCel, matTeto); t.rotation.x = Math.PI / 2; t.position.set(cel.cx, H, cel.cz); t.raycast = semRaio; scene.add(t);
  const pos = cel.tipo === 'sala' ? [[-5.5, -5.5], [5.5, -5.5], [-5.5, 5.5], [5.5, 5.5]] : [[0, 0]];
  for (const [ox, oz] of pos) {
    const cl = new THREE.Mesh(cel.tipo === 'sala' ? geoClaraboia : geoClaraboiaG, matClaraboia);
    cl.rotation.x = Math.PI / 2; cl.position.set(cel.cx + ox, H - 0.01, cel.cz + oz); cl.raycast = semRaio; grupoPredio.add(cl);
  }
}
// totem com o título, no meio do hall
const TOTEM = { x0: HX - 4.6, x1: HX + 4.6, z0: HZ + 1.8, z1: HZ + 2.2, h: 3.7 };
const matTotem = new THREE.MeshStandardMaterial({ color: 0x2b4541, roughness: 0.85 });
caixa(TOTEM.x0, TOTEM.x1, 0, TOTEM.h, TOTEM.z0, TOTEM.z1, matTotem);
caixa(TOTEM.x0 - .02, TOTEM.x1 + .02, 0, 0.13, TOTEM.z0 - .02, TOTEM.z1 + .02, matRodape, false);

// salas: painéis, quadros
const salas = [];
const quadros = [];
const grupoQuadros = new THREE.Group(); scene.add(grupoQuadros);
let idx = 0;
ORDEM_SALAS.forEach((cel, k) => {
  const g = cel.grupo;
  const paineis = paineisDe(cel);
  if (paineis.length) {
    const matP = new THREE.MeshStandardMaterial({ color: cel.corPainel, roughness: 0.95 });
    for (const p of paineis) {
      caixa(p.x0, p.x1, 0, PART_H, p.z0, p.z1, matP);
      caixa(p.x0 - .015, p.x1 + .015, 0, 0.13, p.z0 - .015, p.z1 + .015, matRodape, false);
    }
  }
  const sala = { k, c: cel.c, r: cel.r, cx: cel.cx, cz: cel.cz, primeiro: idx, ultimo: idx - 1, paineis, disp: cel.disp,
    ala: cel.ala, nome: g.nome, codigo: g.itens[0] && g.itens[0].turma ? g.itens[0].turma : '' };
  cel.sala = sala;
  const segs = segmentosCelula(cel);
  const nos = distribuir(g.itens.length, segs.map(s => s.cap));
  segs.forEach((s, j) => {
    const n = nos[j]; if (!n) return;
    const u = s.b - s.a;
    for (let q = 0; q < n; q++) {
      const t = s.a + u * (q + 0.5) / n;
      quadros.push(criarQuadro(idx++, s.px + s.rx * t, s.pz + s.rz * t, s.nx, s.nz, k));
    }
  });
  sala.ultimo = idx - 1;
  salas.push(sala);
});
const salaEm = (c, r) => salas.find(s => s.c === c && s.r === r);
const RANK = celEm(0, 1);

// ------------------------------------------------------------------
// Plantas e bancos (instanciados: poucas chamadas de desenho, leve no celular)
// ------------------------------------------------------------------
const PARTES = { vaso: [], terra: [], tronco: [], copa: [], lamina: [], folha: [], sombra: [], assento: [], pe: [] };
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function parte(tipo, x, y, z, rx, ry, rz, sx, sy, sz, cor, ordem = 'XYZ') {
  _e.set(rx, ry, rz, ordem); _q.setFromEuler(_e);
  PARTES[tipo].push([new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz)), new THREE.Color(cor)]);
}
const VASOS = ['#b8643e', '#e9e3d8', '#34312d', '#c9b8a2', '#8f9a86'];
const verde = (R, l0 = 22, l1 = 36) => `hsl(${(105 + R() * 35) | 0}, ${(34 + R() * 22) | 0}%, ${(l0 + R() * (l1 - l0)) | 0}%)`;
function vaso(x, z, r, h, R) {
  const cor = VASOS[(R() * VASOS.length) | 0];
  parte('vaso', x, h / 2, z, 0, 0, 0, r, h, r, cor);
  parte('terra', x, h - 0.03, z, 0, 0, 0, r * 0.9, 0.02, r * 0.9, '#3b2a1e');
  parte('sombra', x, 0.006, z, -Math.PI / 2, 0, 0, r * 3.2, r * 3.2, 1, '#000');
  colisores.push({ x0: x - r - 0.05, x1: x + r + 0.05, z0: z - r - 0.05, z1: z + r + 0.05 });
}
function arvore(x, z, R, escala = 1) {
  const h = 0.55 * escala; vaso(x, z, 0.34 * escala, h, R);
  const alt = 1.05 * escala;
  parte('tronco', x, h + alt / 2, z, (R() - .5) * 0.12, 0, (R() - .5) * 0.12, 0.045 * escala, alt, 0.045 * escala, '#5a4330');
  const cy = h + alt + 0.25 * escala;
  for (let k = 0; k < 8; k++) {
    const a = R() * Math.PI * 2, d = (0.15 + R() * 0.3) * escala, s = (0.2 + R() * 0.17) * escala;
    parte('copa', x + Math.cos(a) * d, cy + (R() - .4) * 0.45 * escala, z + Math.sin(a) * d, R() * 3, R() * 3, R() * 3, s, s * 0.85, s, verde(R));
  }
}
function espada(x, z, R) { // espada-de-são-jorge
  vaso(x, z, 0.24, 0.4, R);
  const n = 9 + ((R() * 5) | 0);
  for (let k = 0; k < n; k++) {
    const a = R() * Math.PI * 2, d = R() * 0.1, hh = 0.6 + R() * 0.55;
    parte('lamina', x + Math.cos(a) * d, 0.38 + hh / 2, z + Math.sin(a) * d, (R() - .5) * 0.25, R() * Math.PI, (R() - .5) * 0.25, 0.07, hh, 0.022, R() > .5 ? '#2f5a34' : '#46703a');
  }
}
function folhosa(x, z, R) { // costela-de-adão / folhagem grande
  const h = 0.45; vaso(x, z, 0.3, h, R);
  const n = 8 + ((R() * 4) | 0);
  for (let k = 0; k < n; k++) {
    const th = (k / n) * Math.PI * 2 + R() * 0.4, fi = 0.35 + R() * 0.45, L = 0.45 + R() * 0.45;
    const dx = Math.sin(th) * Math.sin(fi), dy = Math.cos(fi), dz = Math.cos(th) * Math.sin(fi);
    parte('tronco', x + dx * L / 2, h + dy * L / 2, z + dz * L / 2, fi, th, 0, 0.012, L, 0.012, '#4f7a3a', 'YXZ');
    const tam = 0.42 + R() * 0.25;
    parte('folha', x + dx * L, h + dy * L, z + dz * L, fi + 0.5 + R() * 0.3, th, 0, tam * 0.75, tam, tam, verde(R, 24, 34), 'YXZ');
  }
}
function planta(x, z, R, tipo) {
  tipo = tipo ?? ((R() * 3) | 0);
  if (tipo === 0) arvore(x, z, R); else if (tipo === 1) espada(x, z, R); else folhosa(x, z, R);
}
function banco(x, z, giro) {
  const ry = giro ? Math.PI / 2 : 0, cx = giro ? 0 : 1, cz = giro ? 1 : 0;
  parte('assento', x, 0.45, z, 0, ry, 0, 1.9, 0.07, 0.5, '#8a6a4a');
  for (const d of [-0.78, 0.78]) parte('pe', x + cx * d, 0.21, z + cz * d, 0, ry, 0, 0.06, 0.42, 0.44, '#2a2724');
  parte('sombra', x, 0.005, z, -Math.PI / 2, 0, giro ? Math.PI / 2 : 0, 2.6, 1.1, 1, '#000');
  const hx = giro ? 0.3 : 0.98, hz = giro ? 0.98 : 0.3;
  colisores.push({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz });
}
{
  const canto = W / 2 - T / 2 - 0.78;
  for (const sala of salas) {
    const R = rng(sala.k * 131 + 7);
    let t = sala.k % 3;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) planta(sala.cx + sx * canto, sala.cz + sz * canto, R, (t++) % 3);
    const { cx, cz } = sala;
    if (sala.disp === 'aberta') { banco(cx - 4.5, cz + 4.5, false); banco(cx + 4.5, cz - 4.5, false); }
    else if (sala.disp === 'duas') { banco(cx - 2.6, cz, true); banco(cx + 2.6, cz, true); }
    else if (sala.disp === 'paralelas') { banco(cx, cz - 2.6, false); banco(cx, cz + 2.6, false); }
    else if (sala.disp === 'ilhas') arvore(cx, cz, R, 1.15);
  }
  // hall: árvores nos cantos, espadas ladeando as portas, folhagens nas pontas do totem
  const R = rng(99);
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) arvore(HX + sx * canto, HZ + sz * canto, R, 1.2);
  espada(HX - 2.7, HZ - W / 2 + 0.9, R); espada(HX + 2.7, HZ - W / 2 + 0.9, R);
  for (const sx of [-1, 1]) if (celEm(sx, 0)) { espada(HX + sx * (W / 2 - 0.9), HZ - 2.7, R); espada(HX + sx * (W / 2 - 0.9), HZ + 2.7, R); }
  folhosa(HX - 5.5, HZ + 2, R); folhosa(HX + 5.5, HZ + 2, R);
  banco(HX - 8.3, HZ + 6.2, true); banco(HX + 8.3, HZ + 6.2, true);
  // ranking: árvores no fundo, espadas na entrada
  const R2 = rng(7);
  for (const sx of [-1, 1]) { arvore(RANK.cx + sx * canto, RANK.cz - canto, R2, 1.1); folhosa(RANK.cx + sx * canto, RANK.cz + canto, R2); }
}
{
  // geometrias base
  const folhaForma = new THREE.Shape();
  folhaForma.moveTo(0, 0);
  folhaForma.bezierCurveTo(0.55, 0.15, 0.6, 0.75, 0, 1);
  folhaForma.bezierCurveTo(-0.6, 0.75, -0.55, 0.15, 0, 0);
  const geos = {
    vaso: new THREE.CylinderGeometry(1, 0.78, 1, 20), terra: new THREE.CylinderGeometry(1, 1, 1, 16),
    tronco: new THREE.CylinderGeometry(0.6, 1, 1, 6), copa: new THREE.IcosahedronGeometry(1, 1),
    lamina: new THREE.ConeGeometry(1, 1, 4, 1), folha: new THREE.ShapeGeometry(folhaForma, 6),
    sombra: new THREE.CircleGeometry(0.5, 24), assento: new THREE.BoxGeometry(1, 1, 1), pe: new THREE.BoxGeometry(1, 1, 1),
  };
  const texSombra = canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(0,0,0,.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const mats = {
    vaso: new THREE.MeshStandardMaterial({ roughness: 0.75 }), terra: new THREE.MeshStandardMaterial({ roughness: 1 }),
    tronco: new THREE.MeshStandardMaterial({ roughness: 0.9 }), copa: new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true }),
    lamina: new THREE.MeshStandardMaterial({ roughness: 0.6, flatShading: true }),
    folha: new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide }),
    sombra: new THREE.MeshBasicMaterial({ map: texSombra, transparent: true, depthWrite: false, color: 0xffffff }),
    assento: new THREE.MeshStandardMaterial({ roughness: 0.55 }), pe: new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.4 }),
  };
  for (const [tipo, lista] of Object.entries(PARTES)) {
    if (!lista.length) continue;
    const im = new THREE.InstancedMesh(geos[tipo], mats[tipo], lista.length);
    lista.forEach(([m, cor], i) => { im.setMatrixAt(i, m); if (tipo !== 'sombra') im.setColorAt(i, cor); });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.raycast = semRaio; im.frustumCulled = false;
    scene.add(im);
  }
}

// ------------------------------------------------------------------
// Quadros
// ------------------------------------------------------------------
function tamanho(aspecto) {
  if (aspecto >= MAX_W / MAX_H) return [MAX_W, MAX_W / aspecto];
  return [MAX_H * aspecto, MAX_H];
}
function criarQuadro(i, x, z, nx, nz, sala) {
  const o = OBRAS[i] || {};
  const aspecto = (o.largura && o.altura) ? o.largura / o.altura : 0.75;
  const [w, h] = tamanho(aspecto);
  const f = { i, x, z, nx, nz, sala, w, h, aspecto, estado: 0, tex: null, texPlaca: null, blobURL: null, conhecido: !!(o.largura && o.altura) };
  f.grupo = new THREE.Group();
  f.grupo.position.set(x + nx * 0.012, ART_Y, z + nz * 0.012);
  f.grupo.rotation.y = Math.atan2(nx, nz);
  grupoQuadros.add(f.grupo);
  montarMoldura(f);
  // luz no chão/parede e luminária
  const luz = new THREE.Mesh(geoLuz, matLuz);
  luz.position.set(x + nx * 0.008, ART_Y + 0.3, z + nz * 0.008); luz.rotation.y = f.grupo.rotation.y; luz.raycast = semRaio;
  grupoPredio.add(luz);
  const lum = new THREE.Mesh(geoLuminaria, matLuminaria);
  lum.position.set(x + nx * 1.6, H - 0.12, z + nz * 1.6); lum.rotation.x = 0; lum.raycast = semRaio;
  grupoPredio.add(lum);
  return f;
}
function montarMoldura(f) {
  const g = f.grupo;
  for (const ch of [...g.children]) { g.remove(ch); if (ch.geometry !== geoPlaca) ch.geometry.dispose(); }
  const bw = f.w + 2 * (MAT + BORDER), bh = f.h + 2 * (MAT + BORDER);
  const borda = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.05), matMoldura); borda.position.z = 0.025;
  const passe = new THREE.Mesh(new THREE.PlaneGeometry(f.w + 2 * MAT, f.h + 2 * MAT), matPasse); passe.position.z = 0.0505;
  const arte = new THREE.Mesh(new THREE.PlaneGeometry(f.w, f.h), f.matArte || matCarregando); arte.position.z = 0.052;
  const placa = new THREE.Mesh(geoPlaca, f.matPlaca || matPlacaVazia);
  placa.position.set(bw / 2 + 0.1 + PLACA_W / 2, 1.33 - ART_Y, 0.004);
  for (const m of [borda, passe, arte, placa]) { m.userData.quadro = f; g.add(m); }
  f.arte = arte; f.placa = placa; f.bh = bh;
}

function texturaEspera(f, faltando) {
  const i = f.i, base = 384, w = Math.round(f.aspecto >= 1 ? base : base * f.aspecto), h = Math.round(f.aspecto >= 1 ? base / f.aspecto : base);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), R = rng(i * 7919 + 13);
  const paletas = [['#e9dfcf', '#c8553d', '#2f4858', '#f2b134'], ['#efe8dc', '#386641', '#a7c957', '#bc4749'], ['#f1ebe2', '#3d405b', '#e07a5f', '#81b29a'],
    ['#ece4d6', '#264653', '#e9c46a', '#e76f51'], ['#f3eee6', '#6d597a', '#b56576', '#eaac8b'], ['#eee7da', '#1d3557', '#457b9d', '#e63946']];
  const p = paletas[i % paletas.length];
  g.fillStyle = p[0]; g.fillRect(0, 0, w, h);
  g.globalAlpha = 0.85;
  const n = 4 + Math.floor(R() * 5);
  for (let k = 0; k < n; k++) {
    g.fillStyle = p[1 + Math.floor(R() * 3)];
    const x = R() * w, y = R() * h, s = (0.12 + R() * 0.35) * Math.min(w, h);
    const tipo = R();
    g.beginPath();
    if (tipo < .45) g.arc(x, y, s / 2, 0, Math.PI * 2);
    else if (tipo < .8) g.rect(x - s / 2, y - s / 3, s, s * (0.3 + R() * .8));
    else { g.moveTo(x, y - s / 2); g.lineTo(x + s / 2, y + s / 2); g.lineTo(x - s / 2, y + s / 2); g.closePath(); }
    g.fill();
  }
  g.globalAlpha = 0.9; g.fillStyle = 'rgba(251,250,246,.86)';
  g.fillRect(0, h - 64, w, 64);
  g.globalAlpha = 1; g.fillStyle = '#2a2622'; g.textAlign = 'center';
  g.font = '600 26px "Cormorant Garamond", Georgia, serif';
  g.fillText(`Obra ${pad(i + 1)}`, w / 2, h - 34);
  g.font = '500 13px Inter, system-ui, sans-serif'; g.fillStyle = '#7a736a';
  g.fillText(faltando ? 'imagem não encontrada' : 'aguardando digitalização', w / 2, h - 14);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
  t.userData = { canvas: c };
  return t;
}
function quebrar(g, texto, maxW, maxLinhas) {
  const palavras = String(texto).split(/\s+/); const linhas = []; let atual = '';
  for (const p of palavras) {
    const teste = atual ? atual + ' ' + p : p;
    if (g.measureText(teste).width > maxW && atual) { linhas.push(atual); atual = p; } else atual = teste;
  }
  if (atual) linhas.push(atual);
  if (linhas.length > maxLinhas) { linhas.length = maxLinhas; linhas[maxLinhas - 1] = linhas[maxLinhas - 1].replace(/.{0,2}$/, '…'); }
  return linhas;
}
function texturaPlaca(f) {
  const inf = info(f.i);
  return canvasTex(360, 204, (g, w, h) => {
    g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9a9187'; g.font = '600 15px Inter, system-ui, sans-serif';
    g.fillText(inf.num.toUpperCase(), 20, 34);
    g.fillStyle = '#1f1c19'; g.font = '600 34px "Cormorant Garamond", Georgia, serif';
    const ls = quebrar(g, inf.titulo, w - 40, 2);
    ls.forEach((l, k) => g.fillText(l, 20, 76 + k * 34));
    g.fillStyle = '#5c564f'; g.font = '500 17px Inter, system-ui, sans-serif';
    quebrar(g, inf.autor, w - 40, 2).forEach((l, k) => g.fillText(l, 20, 82 + ls.length * 34 + k * 22));
  });
}
function textoParede(linhas, w, h, opts = {}) {
  const t = canvasTex(Math.round(w * 200), Math.round(h * 200), (g, cw, ch) => {
    g.clearRect(0, 0, cw, ch); g.textAlign = 'center'; g.textBaseline = 'middle';
    let y = ch * (opts.y0 || 0.3);
    for (const [txt, font, cor, dy] of linhas) { g.font = font; g.fillStyle = cor; g.fillText(txt, cw / 2, y); y += dy; }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  m.raycast = semRaio;
  return m;
}

// ------------------------------------------------------------------
// Carregamento sob demanda das imagens
// ------------------------------------------------------------------
const loader = new THREE.TextureLoader();
let ativos = 0;
function carregarTex(url) {
  return new Promise((ok, erro) => loader.load(url, ok, undefined, erro));
}
async function obterURL(f) {
  if (f.blobURL) return f.blobURL;
  const caminho = encodeURI(OBRAS[f.i].arquivo);
  try {
    const r = await fetch(caminho);
    if (!r.ok) throw new Error('404');
    f.blobURL = URL.createObjectURL(await r.blob());
    return f.blobURL;
  } catch (e) {
    if (String(e.message) === '404') throw e;
    return caminho; // ex.: aberto direto do disco
  }
}
function aplicar(f, tex) {
  if (f.estado === 0) { tex.dispose(); return; } // foi descarregado no meio do caminho
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = ANISO;
  f.tex = tex;
  const img = tex.image;
  if (!f.conhecido && img && img.width && img.height) {
    const a = img.width / img.height;
    if (Math.abs(a - f.aspecto) > 0.01) { f.aspecto = a; [f.w, f.h] = tamanho(a); }
    f.conhecido = true;
  }
  f.matArte = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  f.texPlaca = texturaPlaca(f);
  f.matPlaca = new THREE.MeshBasicMaterial({ map: f.texPlaca, toneMapped: false });
  montarMoldura(f);
  f.estado = 2;
}
function carregar(f) {
  f.estado = 1; ativos++;
  const fim = () => { ativos--; };
  if (!temImagem(OBRAS[f.i])) { aplicar(f, texturaEspera(f, false)); fim(); return; }
  obterURL(f).then(carregarTex).then(t => aplicar(f, t))
    .catch(() => { if (f.estado === 1) aplicar(f, texturaEspera(f, true)); })
    .finally(fim);
}
function descarregar(f) {
  if (f.tex) f.tex.dispose();
  if (f.texPlaca) f.texPlaca.dispose();
  if (f.matArte) f.matArte.dispose();
  if (f.matPlaca) f.matPlaca.dispose();
  if (f.blobURL && f.blobURL.startsWith('blob:')) { URL.revokeObjectURL(f.blobURL); f.blobURL = null; }
  f.tex = f.texPlaca = f.matArte = f.matPlaca = null;
  f.arte.material = matCarregando; f.placa.material = matPlacaVazia;
  f.estado = 0;
}
let prioridade = -1;
function atualizarCarga() {
  const fila = [];
  for (const f of quadros) {
    const d = Math.hypot(f.x - jog.x, f.z - jog.z);
    if (f.estado === 0 && (d < LOAD_R || f.i === prioridade)) fila.push([f.i === prioridade ? -1 : d, f]);
    else if (f.estado === 2 && d > UNLOAD_R && f.i !== prioridade) descarregar(f);
  }
  fila.sort((a, b) => a[0] - b[0]);
  for (const [, f] of fila) { if (ativos >= MAX_PARALELO) break; carregar(f); }
}

// ------------------------------------------------------------------
// Placas das salas e título
// ------------------------------------------------------------------
const SERIF = '"Cormorant Garamond", Georgia, serif', SANS = 'Inter, system-ui, sans-serif';
function faixaSala(s) { return s.ultimo >= s.primeiro ? `Obras ${s.primeiro + 1} – ${s.ultimo + 1}` : 'Sem obras'; }
function nomeSala(s) { return `Sala ${s.k + 1}`; }
function contagem(s) { const n = s.ultimo - s.primeiro + 1; return n > 0 ? `${n} ${n === 1 ? 'obra' : 'obras'}` : 'Sem obras'; }
function tituloSala(s) { return GRUPOS.length ? (s.nome || nomeSala(s)) : nomeSala(s) + (s.nome ? ` · ${s.nome}` : ''); }
function subSala(s) { return GRUPOS.length ? `${contagem(s)} · ${nomeSala(s)}` : faixaSala(s); }
function painelTexto(w, h, desenhar) {
  const t = canvasTex(Math.round(w * 200), Math.round(h * 200), (g, cw, ch) => { g.clearRect(0, 0, cw, ch); desenhar(g, cw, ch); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
  m.raycast = semRaio; scene.add(m); return m;
}
function textoQuebrado(g, texto, x, y, maxW, alturaLinha, maxLinhas = 99) {
  let n = 0;
  for (const par of String(texto || '').split(/\n/)) {
    for (const l of quebrar(g, par, maxW, maxLinhas - n)) { if (n >= maxLinhas) return y; g.fillText(l, x, y); y += alturaLinha; n++; }
    y += alturaLinha * 0.35;
  }
  return y;
}
function montarHall() {
  const CREME = '#f3ece0', OURO = '#d9b67a';
  // frente do totem: título
  const frente = painelTexto(9.0, 3.5, (g, w, h) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const mw = w * 0.9;
    g.fillStyle = OURO; caber(g, (CFG.escola || '').toUpperCase(), mw, 40, `600 {}px ${SANS}`);
    g.fillText((CFG.escola || '').toUpperCase().split('').join('\u200A'), w / 2, h * 0.11);
    g.fillStyle = CREME; caber(g, TIT1, mw, 190, `500 {}px ${SERIF}`); g.fillText(TIT1, w / 2, TIT2 ? h * 0.32 : h * 0.4);
    if (TIT2) { caber(g, TIT2, mw, 92, `italic 500 {}px ${SERIF}`); g.fillText(TIT2, w / 2, h * 0.5); }
    g.fillStyle = OURO; g.fillRect(w / 2 - 70, h * 0.6, 140, 4);
    g.fillStyle = CREME; g.globalAlpha = .9;
    if (CFG.subtitulo) { caber(g, CFG.subtitulo, mw, 56, `500 {}px ${SANS}`); g.fillText(CFG.subtitulo, w / 2, h * 0.71); }
    g.fillStyle = OURO;
    if (CFG.turma) { caber(g, CFG.turma, mw, 60, `italic 500 {}px ${SERIF}`); g.fillText(CFG.turma, w / 2, h * 0.84); }
  });
  frente.position.set(HX, TOTEM.h / 2, TOTEM.z1 + 0.012);
  // arte da exposição (capa.jpg) por cima do texto, se a imagem existir
  loader.load('capa.jpg', tex => {
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = ANISO;
    const fundo = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 3.5), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    const ah = 3.5, aw = Math.min(9.0, ah * tex.image.width / tex.image.height);
    const arte = new THREE.Mesh(new THREE.PlaneGeometry(aw, aw * tex.image.height / tex.image.width), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    fundo.position.set(HX, TOTEM.h / 2, TOTEM.z1 + 0.016); arte.position.set(HX, TOTEM.h / 2, TOTEM.z1 + 0.02);
    fundo.raycast = semRaio; arte.raycast = semRaio;
    scene.add(fundo, arte); frente.visible = false;
  }, undefined, () => {});
  // verso do totem: as salas
  const verso = painelTexto(9.0, 3.5, (g, w, h) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = OURO; g.font = `600 46px ${SANS}`; g.fillText('SALAS DA EXPOSIÇÃO', w / 2, h * 0.11);
    const lista = salas.filter(s => s.ultimo >= s.primeiro);
    const cols = lista.length > 10 ? 3 : lista.length > 5 ? 2 : 1, porCol = Math.ceil(lista.length / cols);
    const lw = w * 0.86 / cols, x0 = w * 0.07, top = h * 0.22, lh = Math.min(95, (h * 0.62) / porCol);
    g.textAlign = 'left';
    lista.forEach((s, i) => {
      const c = Math.floor(i / porCol), r = i % porCol, x = x0 + c * lw + 30, y = top + r * lh + lh / 2;
      g.fillStyle = CREME; g.font = `500 ${Math.round(lh * 0.62)}px ${SERIF}`; g.fillText(tituloSala(s), x, y);
      g.fillStyle = OURO; g.font = `500 ${Math.round(lh * 0.3)}px ${SANS}`; g.textAlign = 'right';
      g.fillText(contagem(s).toUpperCase(), x + lw - 70, y + 4); g.textAlign = 'left';
    });
    g.textAlign = 'center'; g.fillStyle = CREME; g.globalAlpha = .7; g.font = `italic 500 46px ${SERIF}`;
    const dica = ALAS.length > 1 ? `${ALAS[0].nome} à esquerda · ${ALAS[1].nome} à direita · Ranking em frente` : 'O mapa no canto da tela leva direto a cada turma';
    caber(g, dica, w * 0.9, 46, `italic 500 {}px ${SERIF}`); g.fillText(dica, w / 2, h * 0.92);
  });
  verso.position.set(HX, TOTEM.h / 2, TOTEM.z0 - 0.012); verso.rotation.y = Math.PI;
  // parede oeste: mensagem
  const msgTit = CFG.mensagemTitulo || 'Bem-vindos à exposição';
  const msg = CFG.mensagem || CFG.apresentacao || '';
  const pm = painelTexto(6.8, 3.3, (g, w, h) => {
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#a4552d'; g.fillRect(60, 70, 8, h - 140);
    g.fillStyle = '#1f1c19'; caber(g, msgTit, w - 200, 104, `600 {}px ${SERIF}`); g.fillText(msgTit, 120, 170);
    // corpo: diminui a letra até caber no painel
    const limite = h - (CFG.creditos ? 150 : 80);
    let tam = 64;
    const medir = t => { g.font = `400 ${t}px ${SANS}`; let n = 0; for (const par of msg.split(/\n/)) n += quebrar(g, par, w - 200, 99).length + 0.35; return 270 + n * t * 1.42; };
    while (tam > 26 && medir(tam) > limite) tam -= 2;
    g.fillStyle = '#4a453f'; g.font = `400 ${tam}px ${SANS}`;
    textoQuebrado(g, msg, 120, 270, w - 200, tam * 1.42);
    if (CFG.creditos) { g.fillStyle = '#8a8178'; caber(g, CFG.creditos, w - 200, 34, `italic 500 {}px ${SERIF}`); g.fillText(CFG.creditos, 120, h - 70); }
  });
  pm.position.set(HX - W / 2 + T / 2 + 0.015, 2.35, HZ + 6.2); pm.rotation.y = Math.PI / 2;
  // parede leste: como visitar
  const dicas = toque
    ? ['Deslize o dedo na tela para olhar em volta', 'Use o controle redondo para andar', 'Toque num quadro para ver de perto', 'O mapa no canto leva direto à sala de cada turma']
    : ['Clique e arraste para olhar em volta', 'Use W A S D ou clique no chão para andar', 'Clique num quadro para ver de perto', 'O mapa no canto leva direto à sala de cada turma'];
  const pd = painelTexto(6.8, 3.3, (g, w, h) => {
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#1f1c19'; g.font = `600 110px ${SERIF}`; g.fillText('Como visitar', 80, 170);
    dicas.forEach((d, i) => {
      const y = 290 + i * 100;
      g.fillStyle = '#a4552d'; g.font = `600 46px ${SANS}`; g.fillText(String(i + 1).padStart(2, '0'), 80, y);
      g.fillStyle = '#4a453f'; caber(g, d, w - 210, 50, `400 {}px ${SANS}`); g.fillText(d, 170, y);
    });
  });
  pd.position.set(HX + W / 2 - T / 2 - 0.015, 2.35, HZ + 6.2); pd.rotation.y = -Math.PI / 2;

}
function montarPlacas() {
  montarHall();
  montarRanking();
  // acima de cada porta, o que tem do outro lado
  const placa = (linha1, linha2) => [[linha1.toUpperCase(), `600 52px ${SANS}`, '#1f1c19', 70], [linha2, `italic 500 56px ${SERIF}`, '#6a6158', 0]];
  for (const cel of CELS.values()) {
    const viz = [[0, -1, 0, -1], [-1, 0, 1, 0], [0, 1, 0, 1], [1, 0, -1, 0]]; // dc, dr(norte=+1), nx, nz
    for (const [dc, dr, nx, nz] of viz) {
      const o = celEm(cel.c + dc, cel.r + dr); if (!o) continue;
      let linhas;
      if (o.tipo === 'hall') linhas = placa('Entrada', 'Hall da exposição');
      else if (o.tipo === 'ranking') linhas = placa('Ranking', 'Votação das obras');
      else if (cel.tipo !== 'sala' && o.ala && cel.tipo === 'hall') linhas = placa(o.ala.nome, `${o.ala.grupos.length} turmas · ${o.ala.obras} obras`);
      else linhas = placa(o.sala.nome, contagem(o.sala));
      const px = cel.cx + (dc ? dc * (W / 2 - T / 2 - 0.01) : 0);
      const pz = cel.cz + (dr ? -dr * (W / 2 - T / 2 - 0.01) : 0);
      const m = textoParede(linhas, 3.6, 1.0, { y0: 0.34 });
      m.position.set(px, DOOR_H + 0.62, pz); m.rotation.y = Math.atan2(nx, nz);
      scene.add(m);
    }
  }
}

// ------------------------------------------------------------------
// Jogador e colisão
// ------------------------------------------------------------------
const INICIO = () => ({ x: HX, z: HZ + W / 2 - (innerHeight > innerWidth ? 1.1 : 2.6), yaw: 0, pitch: 0.06 }); // celular em pé: mais longe do totem
const jog = INICIO();
function colidir() {
  for (let it = 0; it < 2; it++) for (const b of colisores) {
    const qx = Math.max(b.x0, Math.min(jog.x, b.x1)), qz = Math.max(b.z0, Math.min(jog.z, b.z1));
    let dx = jog.x - qx, dz = jog.z - qz; const d = Math.hypot(dx, dz);
    if (d < RADIUS) {
      if (d > 1e-6) { jog.x += dx / d * (RADIUS - d); jog.z += dz / d * (RADIUS - d); }
      else { // dentro da caixa: empurra para a borda mais próxima
        const op = [[jog.x - b.x0, -1, 0], [b.x1 - jog.x, 1, 0], [jog.z - b.z0, 0, -1], [b.z1 - jog.z, 0, 1]].sort((a, b) => a[0] - b[0])[0];
        jog.x += op[1] * (op[0] + RADIUS); jog.z += op[2] * (op[0] + RADIUS);
      }
    }
  }
}
function caminhoLivre(x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.2), r = RADIUS * 0.7;
  for (let k = 0; k <= n; k++) {
    const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n;
    for (const b of colisores) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return false;
  }
  return true;
}

// ------------------------------------------------------------------
// Transições (deslizar ou escurecer-e-teleportar)
// ------------------------------------------------------------------
const elFade = document.getElementById('fade');
let trans = null, alvoAndar = null;
const suave = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function difAng(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
function irPara(dest, aoChegar) {
  alvoAndar = null;
  const d = Math.hypot(dest.x - jog.x, dest.z - jog.z);
  if (d < 13 && caminhoLivre(jog.x, jog.z, dest.x, dest.z)) {
    trans = { tipo: 'deslizar', de: { ...jog }, para: dest, t: 0, dur: Math.max(0.7, Math.min(2.4, d / 4.5 + Math.abs(difAng(jog.yaw, dest.yaw)) * 0.25)), aoChegar };
  } else {
    trans = { tipo: 'fade', para: dest, t: 0, dur: 0.75, trocou: false, aoChegar };
  }
}
function passoTrans(dt) {
  if (!trans) return;
  trans.t += dt;
  const k = Math.min(1, trans.t / trans.dur);
  if (trans.tipo === 'deslizar') {
    const e = suave(k), a = trans.de, b = trans.para;
    jog.x = a.x + (b.x - a.x) * e; jog.z = a.z + (b.z - a.z) * e;
    jog.yaw = a.yaw + difAng(a.yaw, b.yaw) * e; jog.pitch = a.pitch + (b.pitch - a.pitch) * e;
  } else {
    elFade.style.opacity = String(k < .5 ? k * 2 : (1 - k) * 2);
    if (k >= .5 && !trans.trocou) { Object.assign(jog, trans.para); trans.trocou = true; atualizarCarga(); }
  }
  if (k >= 1) { const cb = trans.aoChegar; elFade.style.opacity = '0'; trans = null; cb && cb(); }
}
function posicaoDiante(f) {
  const dist = Math.max(2.1, Math.min(3.2, 1.0 + f.bh * 1.35));
  return { x: f.x + f.nx * dist, z: f.z + f.nz * dist, yaw: Math.atan2(f.nx, f.nz), pitch: 0 };
}
let atual = -1;
function irParaObra(i, abrir) {
  i = ((i % N) + N) % N;
  atual = i; prioridade = i;
  const f = quadros[i];
  atualizarCarga();
  irPara(posicaoDiante(f), abrir ? () => abrirDetalhe(i) : null);
}

// ------------------------------------------------------------------
// Entrada: teclado, mouse/toque, joystick
// ------------------------------------------------------------------
const teclas = new Set();
let passeio = false, esperaPasseio = 0;
function pararPasseio() { if (passeio) { passeio = false; document.getElementById('bTour').classList.remove('ativo'); } }
addEventListener('keydown', e => {
  if (zoomAberto) { if (e.key === 'Escape') fecharZoom(); return; }
  if (sl.ativo) {
    if (e.key === 'Escape') fecharSlides();
    else if (e.key === 'ArrowRight') { mostrarSlide(sl.pos + 1); }
    else if (e.key === 'ArrowLeft') { mostrarSlide(sl.pos - 1); }
    else if (e.key === ' ') { alternarPausa(); }
    e.preventDefault(); mexeu(); return;
  }
  if (e.target && e.target.tagName === 'INPUT') { if (e.key === 'Escape') fecharTelas(); return; }
  if (e.key === 'Escape') { fecharTelas(); return; }
  if (modalAberto) {
    if (e.key === 'ArrowRight') navDetalhe(1);
    if (e.key === 'ArrowLeft') navDetalhe(-1);
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'n' || k === 'pagedown') { pararPasseio(); irParaObra(atual + 1); return; }
  if (k === 'b' || k === 'pageup') { pararPasseio(); irParaObra(atual - 1); return; }
  if ((k === 'enter' || k === ' ') && focoAtual >= 0) { abrirDetalhe(focoAtual); e.preventDefault(); return; }
  if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
    teclas.add(k); trans = null; alvoAndar = null; elFade.style.opacity = '0'; pararPasseio(); e.preventDefault();
  }
});
addEventListener('keyup', e => teclas.delete(e.key.toLowerCase()));
addEventListener('blur', () => teclas.clear());

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const alvosRaio = [grupoPisos, grupoPredio, grupoQuadros];
function raio(cx, cy) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(alvosRaio, true);
  return hits[0] || null;
}
// marcador no chão
const anel = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }));
anel.rotation.x = -Math.PI / 2; anel.visible = false; anel.raycast = semRaio; scene.add(anel);

const ponteiros = new Map();
const OLHAR = 0.0042;
canvas.addEventListener('pointerdown', e => {
  if (e.button && e.button !== 0) return;
  canvas.focus({ preventScroll: true });
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  ponteiros.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moveu: false, t: performance.now() });
});
canvas.addEventListener('pointermove', e => {
  const p = ponteiros.get(e.pointerId);
  if (!p) { if (e.pointerType === 'mouse') pairar(e); return; }
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (!p.moveu && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 6) { p.moveu = true; canvas.classList.add('arrastando'); anel.visible = false; }
  if (p.moveu) {
    if (trans && trans.tipo === 'deslizar') trans = null;
    pararPasseio();
    jog.yaw += dx * OLHAR; jog.pitch = Math.max(-1.0, Math.min(1.0, jog.pitch + dy * OLHAR));
  }
});
function soltar(e) {
  const p = ponteiros.get(e.pointerId); if (!p) return;
  ponteiros.delete(e.pointerId); canvas.classList.remove('arrastando');
  if (!p.moveu && performance.now() - p.t < 600) clique(e.clientX, e.clientY);
}
canvas.addEventListener('pointerup', soltar);
canvas.addEventListener('pointercancel', e => { ponteiros.delete(e.pointerId); canvas.classList.remove('arrastando'); });
canvas.addEventListener('pointerleave', () => { anel.visible = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());

let ultimoPairar = 0;
function pairar(e) {
  const t = performance.now(); if (t - ultimoPairar < 40) return; ultimoPairar = t;
  const h = raio(e.clientX, e.clientY);
  const q = h && h.object.userData.quadro;
  canvas.classList.toggle('sobreObra', !!q);
  if (h && h.object.userData.piso && h.distance < 30) { anel.visible = true; anel.position.set(h.point.x, 0.01, h.point.z); }
  else anel.visible = false;
}
function clique(cx, cy) {
  const h = raio(cx, cy); if (!h) return;
  pararPasseio();
  if (h.object.userData.podio !== undefined) { if (h.object.userData.podio >= 0) abrirDetalhe(h.object.userData.podio); return; }
  const f = h.object.userData.quadro;
  if (f) {
    const perto = Math.hypot(jog.x - f.x, jog.z - f.z) < 4.2 && focoAtual === f.i;
    if (perto) abrirDetalhe(f.i); else irParaObra(f.i);
    return;
  }
  if (h.object.userData.piso) { trans = null; alvoAndar = { x: h.point.x, z: h.point.z, preso: 0 }; }
}

// joystick
const elJoy = document.getElementById('joy'), elBola = elJoy.querySelector('i');
const joy = { id: null, x: 0, y: 0 };
elJoy.addEventListener('pointerdown', e => {
  joy.id = e.pointerId; try { elJoy.setPointerCapture(e.pointerId); } catch (_) {}
  trans = null; alvoAndar = null; pararPasseio(); moverJoy(e);
});
elJoy.addEventListener('pointermove', e => { if (e.pointerId === joy.id) moverJoy(e); });
const soltarJoy = e => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; elBola.style.transform = ''; };
elJoy.addEventListener('pointerup', soltarJoy); elJoy.addEventListener('pointercancel', soltarJoy);
function moverJoy(e) {
  const r = elJoy.getBoundingClientRect(), raioJ = r.width / 2;
  let dx = e.clientX - (r.left + raioJ), dy = e.clientY - (r.top + raioJ);
  const d = Math.hypot(dx, dy), m = raioJ - 14;
  if (d > m) { dx *= m / d; dy *= m / d; }
  joy.x = dx / m; joy.y = dy / m;
  elBola.style.transform = `translate(${dx}px, ${dy}px)`;
}

// ------------------------------------------------------------------
// Atualização por quadro
// ------------------------------------------------------------------
function passo(dt) {
  passoTrans(dt);
  if (!trans) {
    let f = 0, l = 0, giro = 0;
    if (teclas.has('w') || teclas.has('arrowup')) f += 1;
    if (teclas.has('s') || teclas.has('arrowdown')) f -= 1;
    if (teclas.has('d')) l += 1;
    if (teclas.has('a')) l -= 1;
    if (teclas.has('arrowleft') || teclas.has('q')) giro += 1;
    if (teclas.has('arrowright') || teclas.has('e')) giro -= 1;
    if (joy.id !== null) { f += -joy.y; l += joy.x * 0.8; }
    jog.yaw += giro * 1.9 * dt;
    const vel = teclas.has('shift') ? 6.5 : 3.4;
    const sx = -Math.sin(jog.yaw), sz = -Math.cos(jog.yaw); // frente
    const rx = Math.cos(jog.yaw), rz = -Math.sin(jog.yaw);   // direita
    let mx = sx * f + rx * l, mz = sz * f + rz * l;
    const m = Math.hypot(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }
    if (m > 0.01) {
      const passos = Math.max(1, Math.ceil(vel * dt / 0.12)); // passos pequenos: nunca atravessa parede
      for (let k = 0; k < passos; k++) { jog.x += mx * vel * dt / passos; jog.z += mz * vel * dt / passos; colidir(); }
    } else if (alvoAndar) {
      const dx = alvoAndar.x - jog.x, dz = alvoAndar.z - jog.z, d = Math.hypot(dx, dz);
      if (d < 0.15) alvoAndar = null;
      else {
        const v = Math.min(d, 0.12, 3.8 * dt * Math.min(1, d / 0.8 + 0.3));
        const ax = jog.x, az = jog.z;
        jog.x += dx / d * v; jog.z += dz / d * v; colidir();
        const prog = Math.hypot(jog.x - ax, jog.z - az);
        alvoAndar.preso = prog < v * 0.3 ? alvoAndar.preso + dt : 0;
        if (alvoAndar.preso > 0.35) alvoAndar = null;
      }
    }
    if (passeio && !modalAberto) {
      esperaPasseio -= dt;
      if (esperaPasseio <= 0) { irParaObra(atual + 1); esperaPasseio = 6; }
    }
  }
  camera.position.set(jog.x, EYE, jog.z);
  camera.rotation.set(jog.pitch, jog.yaw, 0);
}

// foco: obra bem à frente
const elFoco = document.getElementById('foco');
let focoAtual = -1;
function atualizarFoco() {
  const fx = -Math.sin(jog.yaw), fz = -Math.cos(jog.yaw);
  let melhor = -1, nota = 1e9;
  for (const f of quadros) {
    const dx = f.x - jog.x, dz = f.z - jog.z, d = Math.hypot(dx, dz);
    if (d > 5 || d < 0.3) continue;
    const frente = (dx * fx + dz * fz) / d;           // está na direção do olhar?
    const deFrente = -(f.nx * fx + f.nz * fz);        // estamos olhando para a parede dele?
    const lado = (jog.x - f.x) * f.nx + (jog.z - f.z) * f.nz; // estamos do lado certo?
    if (frente < 0.9 || deFrente < 0.5 || lado < 0.3) continue;
    const n = d * (2 - frente);
    if (n < nota) { nota = n; melhor = f.i; }
  }
  if (melhor !== focoAtual) {
    focoAtual = melhor;
    if (melhor >= 0) {
      const inf = info(melhor);
      document.getElementById('focoNum').textContent = inf.num.toUpperCase();
      document.getElementById('focoTit').textContent = inf.titulo;
      document.getElementById('focoAut').textContent = inf.autor;
      atual = melhor;
      const ja = votos.meus.has(melhor + 1); elFocoVotar.textContent = ja ? '♥' : '♡'; elFocoVotar.classList.toggle('votado', ja);
    }
    elFoco.classList.toggle('visivel', melhor >= 0);
  }
}
document.getElementById('focoVer').onclick = () => focoAtual >= 0 && abrirDetalhe(focoAtual);

// sala atual + mini-mapa
const elSalaNome = document.getElementById('salaNome'), elSalaFaixa = document.getElementById('salaFaixa');
let salaAtual = null;
function atualizarSala() {
  const c = Math.round(jog.x / W), r = Math.round(-jog.z / W);
  const cel = celEm(c, r); if (!cel) return;
  const alvo = cel.tipo === 'sala' ? cel.sala : cel.tipo;
  if (alvo === salaAtual) return;
  salaAtual = alvo;
  if (cel.tipo === 'hall') { elSalaNome.textContent = 'Entrada'; elSalaFaixa.textContent = `Hall da exposição · ${salas.length} salas`; }
  else if (cel.tipo === 'ranking') { elSalaNome.textContent = 'Ranking'; elSalaFaixa.textContent = 'Votação das obras favoritas'; }
  else { elSalaNome.textContent = tituloSala(cel.sala); elSalaFaixa.textContent = subSala(cel.sala) + ` de ${salas.length}`; }
}
const mapaCanvas = document.querySelector('#mapa canvas'), mg = mapaCanvas.getContext('2d');
// o mapa acompanha o formato da planta (ex.: 5 x 3 fica largo e baixo)
const MAPA_W = COLS >= ROWS ? 300 : Math.round(300 * COLS / ROWS);
const MAPA_H = COLS >= ROWS ? Math.round(300 * ROWS / COLS) : 300;
mapaCanvas.width = MAPA_W + 28; mapaCanvas.height = MAPA_H + 28;
mapaCanvas.style.width = Math.round((MAPA_W + 28) / (COLS > 3 ? 1.55 : 2)) + 'px';
mapaCanvas.style.height = 'auto';
function mapaEscala() {
  const pad = 14, esc = Math.min(MAPA_W / (COLS * W), MAPA_H / (ROWS * W));
  return { esc, ox: pad, oy: pad, M: mapaCanvas.width, MH: mapaCanvas.height };
}
const X_ESQ = CMIN * W - W / 2, Z_TOPO = -RMAX * W - W / 2;
function paraMapa(x, z) { const { esc, ox, oy } = mapaEscala(); return [ox + (x - X_ESQ) * esc, oy + (z - Z_TOPO) * esc]; }
function desenharMapa() {
  const { esc, M, MH } = mapaEscala();
  mg.clearRect(0, 0, M, MH);
  for (const cel of CELS.values()) {
    const [x, y] = paraMapa(cel.cx - W / 2, cel.cz - W / 2);
    const L = W * esc;
    const ativo = cel.tipo === 'sala' ? cel.sala === salaAtual : cel.tipo === salaAtual;
    if (cel.tipo === 'sala') mg.fillStyle = ativo ? 'rgba(244,239,232,.34)' : (cel.alaIdx % 2 ? 'rgba(160,196,214,.16)' : 'rgba(230,196,160,.16)');
    else mg.fillStyle = ativo ? 'rgba(217,182,122,.5)' : 'rgba(217,182,122,.24)';
    mg.fillRect(x + 2, y + 2, L - 4, L - 4);
    const txt = cel.tipo === 'hall' ? 'HALL' : cel.tipo === 'ranking' ? '🏆' : (cel.sala.codigo || String(cel.sala.k + 1));
    mg.fillStyle = 'rgba(244,239,232,.9)'; mg.font = `600 ${Math.round(L * (cel.tipo === 'sala' ? 0.3 : 0.22))}px Inter, sans-serif`;
    mg.textAlign = 'center'; mg.textBaseline = 'middle'; mg.fillText(txt, x + L / 2, y + L / 2);
    if (cel.tipo === 'sala') {
      mg.fillStyle = 'rgba(244,239,232,.35)';
      for (const p of cel.sala.paineis) { const [a, b] = paraMapa(p.x0, p.z0); mg.fillRect(a, b, Math.max(2, (p.x1 - p.x0) * esc), Math.max(2, (p.z1 - p.z0) * esc)); }
    }
  }
  desenharPares();
  const [px, py] = paraMapa(jog.x, jog.z);
  const ang = -jog.yaw - Math.PI / 2; // direção do olhar no mapa
  mg.save(); mg.translate(px, py); mg.rotate(ang);
  mg.fillStyle = 'rgba(164,85,45,.35)'; mg.beginPath(); mg.moveTo(0, 0); mg.arc(0, 0, 34, -0.55, 0.55); mg.closePath(); mg.fill();
  mg.fillStyle = '#e8743f'; mg.beginPath(); mg.arc(0, 0, 6, 0, Math.PI * 2); mg.fill();
  mg.restore();
}
document.getElementById('mapa').addEventListener('click', e => {
  const r = mapaCanvas.getBoundingClientRect(), { esc, ox, oy, M, MH } = mapaEscala();
  const mx = (e.clientX - r.left) / r.width * M, my = (e.clientY - r.top) / r.height * MH;
  const x = X_ESQ + (mx - ox) / esc, z = Z_TOPO + (my - oy) / esc;
  const cel = celEm(Math.round(x / W), Math.round(-z / W));
  if (!cel) return;
  pararPasseio();
  if (cel.tipo === 'hall') irPara(INICIO());
  else if (cel.tipo === 'ranking') irPara({ x: cel.cx, z: cel.cz + 7, yaw: 0, pitch: 0.04 });
  else irPara({ x: cel.cx, z: cel.cz + 3, yaw: 0, pitch: 0 });
});

// ------------------------------------------------------------------
// Telas: detalhe e busca
// ------------------------------------------------------------------
const elDet = document.getElementById('detalhe'), elPainel = document.getElementById('painel');
const dImg = document.getElementById('dImg');
let modalAberto = false;
let detalheURL = null;
function caminhoGrande(i) { const o = OBRAS[i] || {}; return encodeURI(o.grande || o.arquivo); }
async function urlGrande(i) {
  const caminho = caminhoGrande(i);
  try {
    const r = await fetch(caminho);
    if (!r.ok) return null;
    return URL.createObjectURL(await r.blob());
  } catch (_) { return caminho; }
}
async function abrirDetalhe(i) {
  atual = i; modalAberto = true;
  const inf = info(i), f = quadros[i];
  document.getElementById('dNum').textContent = GRUPOS.length ? `${inf.num} de ${N}` : `${inf.num} de ${N} · ${tituloSala(salas[f.sala])}`;
  document.getElementById('dTit').textContent = inf.titulo;
  document.getElementById('dAut').textContent = inf.autor;
  document.getElementById('dDesc').textContent = inf.descricao;
  elDet.classList.add('aberta');
  atualizarUIVotos();
  dImg.removeAttribute('src');
  let src = null;
  if (temImagem(OBRAS[i])) src = await urlGrande(i);
  if (atual !== i || !modalAberto) { if (src && src.startsWith('blob:')) URL.revokeObjectURL(src); return; }
  if (detalheURL) URL.revokeObjectURL(detalheURL);
  detalheURL = src && src.startsWith('blob:') ? src : null;
  if (!src) { const t = texturaEspera(f, temImagem(OBRAS[i])); src = t.userData.canvas.toDataURL('image/png'); t.dispose(); }
  dImg.src = src;
}
function navDetalhe(d) {
  const i = ((atual + d) % N + N) % N;
  irParaObra(i);
  abrirDetalhe(i);
}
document.getElementById('dAnt').onclick = () => navDetalhe(-1);
document.getElementById('dProx').onclick = () => navDetalhe(1);
function fecharTelas() {
  if (modalAberto) { modalAberto = false; elDet.classList.remove('aberta'); dImg.removeAttribute('src'); if (detalheURL) { URL.revokeObjectURL(detalheURL); detalheURL = null; } }
  elPainel.classList.remove('aberta');
  canvas.focus({ preventScroll: true });
}
document.querySelectorAll('[data-fechar]').forEach(el => el.addEventListener('click', fecharTelas));

const elBusca = document.getElementById('busca'), elLista = document.getElementById('lista');
const semAcento = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
function listar() {
  const q = semAcento(elBusca.value.trim());
  elLista.innerHTML = '';
  const item = (i) => {
    const inf = info(i), b = document.createElement('button');
    b.innerHTML = `<span class="n"></span><span><span class="t"></span><br><span class="a"></span></span>`;
    b.querySelector('.n').textContent = pad(i + 1); b.querySelector('.t').textContent = inf.titulo; b.querySelector('.a').textContent = inf.autor;
    b.onclick = () => { fecharTelas(); pararPasseio(); irParaObra(i, true); };
    return b;
  };
  if (!q) {
    for (const s of salas) {
      const g = document.createElement('div'); g.className = 'grupo';
      if (s.ultimo < s.primeiro) continue;
      g.textContent = `${tituloSala(s)} — ${GRUPOS.length ? contagem(s) : faixaSala(s)}`;
      elLista.appendChild(g);
      for (let i = s.primeiro; i <= s.ultimo; i++) elLista.appendChild(item(i));
    }
    return;
  }
  const num = /^\d+$/.test(q) ? parseInt(q, 10) - 1 : -1;
  let n = 0;
  for (let i = 0; i < N && n < 80; i++) {
    const o = OBRAS[i] || {};
    const salaTxt = semAcento(o.sala), cod = semAcento(o.turma);
    if (i === num || semAcento(o.titulo).includes(q) || semAcento(o.autor).includes(q) || salaTxt.includes(q) || (cod && cod === q.replace(/[^a-z0-9]/g, ''))) { elLista.appendChild(item(i)); n++; }
  }
  if (!n) elLista.innerHTML = '<div class="vazio">Nenhuma obra encontrada.</div>';
}
elBusca.addEventListener('input', listar);
document.getElementById('bBusca').onclick = () => { elPainel.classList.add('aberta'); elBusca.value = ''; listar(); if (!toque) setTimeout(() => elBusca.focus(), 30); };
document.getElementById('bAnt').onclick = () => { pararPasseio(); irParaObra(atual - 1); };
document.getElementById('bProx').onclick = () => { pararPasseio(); irParaObra(atual + 1); };
document.getElementById('bTour').onclick = () => {
  passeio = !passeio;
  document.getElementById('bTour').classList.toggle('ativo', passeio);
  if (passeio) { irParaObra(atual < 0 ? 0 : atual + 1); esperaPasseio = 6; }
};
document.getElementById('bTela').onclick = () => {
  try {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else (document.documentElement.requestFullscreen?.() || Promise.resolve()).catch(() => {});
  } catch (_) {}
};
document.getElementById('bAjuda').onclick = () => { document.getElementById('entrar').textContent = 'Voltar à exposição'; document.getElementById('entrada').classList.add('aberta'); };



// ------------------------------------------------------------------
// Zoom: clicar na imagem aberta mostra no tamanho real, arrastando para ver os detalhes
// ------------------------------------------------------------------
const elZoom = document.getElementById('zoom'), zImg = elZoom.querySelector('img');
let zoomAberto = false;
function abrirZoom() {
  if (!dImg.src) return;
  zoomAberto = true;
  zImg.src = dImg.src;
  elZoom.classList.add('aberta');
  const centralizar = () => { elZoom.scrollLeft = (elZoom.scrollWidth - elZoom.clientWidth) / 2; elZoom.scrollTop = (elZoom.scrollHeight - elZoom.clientHeight) / 2; };
  if (zImg.complete) centralizar(); else zImg.onload = centralizar;
}
function fecharZoom() { zoomAberto = false; elZoom.classList.remove('aberta'); zImg.removeAttribute('src'); }
dImg.addEventListener('click', abrirZoom);
document.getElementById('zFechar').onclick = e => { e.stopPropagation(); fecharZoom(); };
let zArr = null;
let zTipo = 'mouse';
elZoom.addEventListener('click', () => { if (zTipo !== 'mouse') fecharZoom(); }); // toque simples fecha
elZoom.addEventListener('pointerdown', e => {
  zTipo = e.pointerType;
  if (e.pointerType !== 'mouse') return; // no toque, a rolagem nativa já arrasta
  zArr = { x: e.clientX, y: e.clientY, sl: elZoom.scrollLeft, st: elZoom.scrollTop, moveu: false };
  elZoom.classList.add('arrastando');
});
addEventListener('pointermove', e => {
  if (!zArr) return;
  const dx = e.clientX - zArr.x, dy = e.clientY - zArr.y;
  if (Math.abs(dx) + Math.abs(dy) > 4) zArr.moveu = true;
  elZoom.scrollLeft = zArr.sl - dx; elZoom.scrollTop = zArr.st - dy;
});
addEventListener('pointerup', () => {
  if (!zArr) return;
  const clique = !zArr.moveu; zArr = null; elZoom.classList.remove('arrastando');
  if (clique) fecharZoom();
});
// ------------------------------------------------------------------
// Apresentação em loop (slides em tela cheia)
// ------------------------------------------------------------------
const elSl = document.getElementById('slides');
const slImgs = [...elSl.querySelectorAll('.palco img')];
const elProg = document.getElementById('sProg');
const TEMPO_SLIDE = Math.max(2, Number(CFG.tempoSlide) || 7) * 1000;
const icPausa = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>';
const icPlay = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
const sl = { ativo: false, pos: 0, lista: [], pausado: false, timer: null, camada: 0, cache: new Map(), token: 0, telaCheia: false, ocioso: null };
document.getElementById('sMarca').textContent = [CFG.titulo, CFG.escola].filter(Boolean).join(' · ');

function listaSlides() {
  const com = []; for (let i = 0; i < N; i++) if (temImagem(OBRAS[i])) com.push(i);
  return com.length ? com : [...Array(N).keys()]; // sem imagens ainda: mostra as vagas
}
function imagemEspera(i, faltando) {
  const t = texturaEspera(quadros[i], faltando); const u = t.userData.canvas.toDataURL('image/png'); t.dispose(); return u;
}
async function urlSlide(i) {
  if (sl.cache.has(i)) return sl.cache.get(i);
  let u;
  if (!temImagem(OBRAS[i])) u = imagemEspera(i, false);
  else {
    u = (await urlGrande(i)) || imagemEspera(i, true);
  }
  sl.cache.set(i, u);
  return u;
}
function podarCache() {
  const L = sl.lista.length, manter = new Set([-1, 0, 1, 2].map(d => sl.lista[((sl.pos + d) % L + L) % L]));
  for (const [i, u] of sl.cache) if (!manter.has(i)) { if (u.startsWith('blob:')) URL.revokeObjectURL(u); sl.cache.delete(i); }
}
function barraProgresso() {
  elProg.style.transition = 'none'; elProg.style.width = '0';
  void elProg.offsetWidth;
  if (!sl.pausado) { elProg.style.transition = `width ${TEMPO_SLIDE}ms linear`; elProg.style.width = '100%'; }
}
function agendarSlide() {
  clearTimeout(sl.timer);
  barraProgresso();
  if (!sl.pausado) sl.timer = setTimeout(() => mostrarSlide(sl.pos + 1), TEMPO_SLIDE);
}
async function mostrarSlide(pos) {
  const L = sl.lista.length;
  sl.pos = ((pos % L) + L) % L;
  const i = sl.lista[sl.pos], token = ++sl.token;
  clearTimeout(sl.timer);
  const u = await urlSlide(i);
  if (token !== sl.token || !sl.ativo) return;
  const prox = slImgs[1 - sl.camada];
  prox.classList.remove('vis');
  prox.src = u;
  try { await prox.decode(); } catch (_) {}
  if (token !== sl.token || !sl.ativo) return;
  prox.classList.add('vis'); slImgs[sl.camada].classList.remove('vis'); sl.camada = 1 - sl.camada;
  const inf = info(i);
  document.getElementById('sNum').textContent = `${inf.num} · ${sl.pos + 1} de ${L}`;
  document.getElementById('sTit').textContent = inf.titulo;
  document.getElementById('sAut').textContent = inf.autor;
  atual = i;
  agendarSlide();
  urlSlide(sl.lista[(sl.pos + 1) % L]).then(podarCache); // já baixa a próxima
}
function alternarPausa() {
  sl.pausado = !sl.pausado;
  document.getElementById('sPausa').innerHTML = sl.pausado ? icPlay : icPausa;
  if (sl.pausado) { clearTimeout(sl.timer); const w = getComputedStyle(elProg).width; elProg.style.transition = 'none'; elProg.style.width = w; }
  else agendarSlide();
}
function mexeu() {
  elSl.classList.add('mexeu'); elSl.classList.remove('quieto');
  clearTimeout(sl.ocioso);
  sl.ocioso = setTimeout(() => { elSl.classList.remove('mexeu'); elSl.classList.add('quieto'); }, 2500);
}
function abrirSlides(i) {
  sl.lista = listaSlides();
  const p = sl.lista.indexOf(i);
  sl.ativo = true; sl.pausado = false; sl.camada = 0;
  slImgs.forEach(im => { im.classList.remove('vis'); im.removeAttribute('src'); });
  document.getElementById('sPausa').innerHTML = icPausa;
  pararPasseio(); fecharTelas();
  elSl.classList.add('aberta'); mexeu();
  sl.telaCheia = false;
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().then(() => { sl.telaCheia = true; }).catch(() => {});
    }
  } catch (_) {}
  mostrarSlide(p >= 0 ? p : 0);
}
function fecharSlides() {
  if (!sl.ativo) return;
  sl.ativo = false; sl.token++; clearTimeout(sl.timer); clearTimeout(sl.ocioso);
  elSl.classList.remove('aberta', 'mexeu', 'quieto');
  for (const u of sl.cache.values()) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
  sl.cache.clear();
  slImgs.forEach(im => im.removeAttribute('src'));
  if (sl.telaCheia && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (atual >= 0) { const f = quadros[atual]; Object.assign(jog, posicaoDiante(f)); prioridade = atual; atualizarCarga(); }
  canvas.focus({ preventScroll: true });
}
document.getElementById('bSlides').onclick = () => abrirSlides(atual >= 0 ? atual : 0);
document.getElementById('bLoop').onclick = () => abrirSlides(atual >= 0 ? atual : 0);
document.getElementById('sFechar').onclick = fecharSlides;
document.getElementById('sAnt').onclick = () => { mostrarSlide(sl.pos - 1); mexeu(); };
document.getElementById('sProx').onclick = () => { mostrarSlide(sl.pos + 1); mexeu(); };
document.getElementById('sPausa').onclick = () => { alternarPausa(); mexeu(); };
elSl.addEventListener('pointermove', mexeu);
elSl.addEventListener('pointerdown', mexeu);
// arrastar para o lado no celular também troca de obra
let slToque = null;
elSl.addEventListener('touchstart', e => { slToque = e.touches[0].clientX; }, { passive: true });
elSl.addEventListener('touchend', e => {
  if (slToque === null) return;
  const dx = e.changedTouches[0].clientX - slToque; slToque = null;
  if (Math.abs(dx) > 60) mostrarSlide(sl.pos + (dx < 0 ? 1 : -1));
});

// ------------------------------------------------------------------
// Tela de entrada, redimensionar e laço principal
// ------------------------------------------------------------------
document.getElementById('eSelo').textContent = CFG.escola || 'Exposição virtual';
document.getElementById('eTitulo').textContent = TIT1;
document.getElementById('eSub').textContent = TIT2;
document.getElementById('eEscola').textContent = [CFG.subtitulo, CFG.turma].filter(Boolean).join(' · ');
document.getElementById('eApr').textContent = CFG.apresentacao || CFG.creditos || '';
const comImg = OBRAS.filter(temImagem).length;
document.getElementById('eCont').textContent = `${N} obras · ${salas.length} salas` + (comImg < N ? ` · ${comImg} já digitalizadas` : '');
document.title = CFG.titulo;

function redimensionar() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 84 : 68;
  camera.updateProjectionMatrix();
}
addEventListener('resize', redimensionar);
redimensionar();

let ultimo = performance.now(), acum = 0, acumMapa = 0;
function laco(t) {
  const dt = Math.min(0.1, (t - ultimo) / 1000); ultimo = t;
  passo(dt);
  atualizarAvatares(dt);
  acum += dt; acumMapa += dt;
  if (acum > 0.2) { acum = 0; atualizarCarga(); atualizarFoco(); atualizarSala(); }
  if (acumMapa > 0.06) { acumMapa = 0; desenharMapa(); }
  renderer.render(scene, camera);
  requestAnimationFrame(laco);
}

const fontes = (document.fonts && document.fonts.load)
  ? Promise.race([Promise.all([document.fonts.load(`600 40px "Cormorant Garamond"`), document.fonts.load(`italic 500 40px "Cormorant Garamond"`), document.fonts.load(`500 40px "Cormorant Garamond"`), document.fonts.load(`600 20px Inter`)]), new Promise(r => setTimeout(r, 2500))])
  : Promise.resolve();
fontes.catch(() => {}).then(() => {
  montarPlacas();
  atualizarSala(); atualizarCarga();
  requestAnimationFrame(laco);
  const b = document.getElementById('entrar');
  b.disabled = false; b.textContent = 'Entrar na exposição';
  b.onclick = () => {
    document.getElementById('entrada').classList.remove('aberta');
    canvas.focus({ preventScroll: true });
    const m = /^#obra-(\d+)$/.exec(location.hash);
    if (m && !b.dataset.usado) { const i = parseInt(m[1], 10) - 1; if (i >= 0 && i < N) irParaObra(i, true); }
    if (location.hash === '#apresentacao' && !b.dataset.usado) abrirSlides(0);
    if (location.hash === '#professora' && !b.dataset.usado) setTimeout(abrirProfessora, 800);
    b.dataset.usado = '1';
  };
});


// ------------------------------------------------------------------
// Visitantes online (bonequinhos) — funciona quando o site é aberto pelo
// programa "exposicao.exe" (servidor próprio com WebSocket em /ws).
// Sem servidor, o museu funciona normalmente, só que sozinho.
// ------------------------------------------------------------------
const NOMES_A = ['Girassol', 'Pincel', 'Aquarela', 'Cometa', 'Colibri', 'Ipê', 'Vagalume', 'Origami', 'Mosaico', 'Cavalete', 'Lápis', 'Tinta', 'Estrela', 'Lua', 'Sol', 'Pena', 'Cacto', 'Arco-íris', 'Beija-flor', 'Cata-vento'];
const NOMES_B = ['Azul', 'Verde', 'Lilás', 'Turquesa', 'Coral', 'Violeta', 'Feliz', 'Gentil', 'Veloz', 'Brilhante', 'Alegre', 'Sorridente'];
const FRASES = ['Que obra linda!', 'Olha essa aqui!', 'Vem ver esta sala!', 'Parabéns aos artistas!', 'Essa é a minha favorita!', 'Uau, que cores!', 'Oi, pessoal!', 'Tchau, até mais!'];
const CORES = ['#e4572e', '#f3a712', '#29335c', '#669bbc', '#2a9d8f', '#8338ec', '#ff006e', '#3a86ff', '#06a77d', '#d62828', '#f77f00', '#6a4c93'];
const sorteia = a => a[(Math.random() * a.length) | 0];
const eu = { nome: '', cor: '', frase: '', ft: 0 };
try { const s = JSON.parse(localStorage.getItem('galeria-eu') || 'null'); if (s && s.nome && s.cor) Object.assign(eu, { nome: s.nome, cor: s.cor }); } catch (_) {}
if (!eu.nome) { eu.nome = `${sorteia(NOMES_A)} ${sorteia(NOMES_B)}`; eu.cor = sorteia(CORES); }
const guardarEu = () => { try { localStorage.setItem('galeria-eu', JSON.stringify({ nome: eu.nome, cor: eu.cor })); } catch (_) {} };

const online = { ws: null, id: null, ligado: false, pares: new Map(), ultimoEnvio: 0, enviado: '', tentativa: 0 };
const avatares = new Map();
const grupoAvatares = new THREE.Group(); scene.add(grupoAvatares);
const geoCorpo = new THREE.CapsuleGeometry(0.26, 0.78, 4, 14);
const geoCabeca = new THREE.SphereGeometry(0.21, 20, 14);
const geoOlho = new THREE.SphereGeometry(0.035, 8, 6);
const matCabeca = new THREE.MeshStandardMaterial({ color: 0xf3e6d6, roughness: 0.7 });
const matOlho = new THREE.MeshBasicMaterial({ color: 0x1f1c19 });
function spriteTexto(texto, opts) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  const fs = opts.fs || 44; g.font = `600 ${fs}px Inter, system-ui, sans-serif`;
  const w = Math.ceil(g.measureText(texto).width) + fs * 1.1, h = Math.ceil(fs * 1.7) + (opts.seta ? 18 : 0);
  c.width = w; c.height = h;
  g.font = `600 ${fs}px Inter, system-ui, sans-serif`;
  const r = (h - (opts.seta ? 18 : 0)) / 2;
  g.fillStyle = opts.fundo; g.beginPath(); g.roundRect(0, 0, w, h - (opts.seta ? 18 : 0), r); g.fill();
  if (opts.seta) { g.beginPath(); g.moveTo(w / 2 - 14, h - 19); g.lineTo(w / 2, h); g.lineTo(w / 2 + 14, h - 19); g.fill(); }
  g.fillStyle = opts.cor; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(texto, w / 2, r + 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, toneMapped: false }));
  const alt = opts.alt || 0.26; s.scale.set(alt * w / h, alt, 1); s.raycast = semRaio; s.renderOrder = 5;
  return s;
}
function trocarSprite(av, chave, sprite, y) {
  if (av[chave]) { av.grupo.remove(av[chave]); av[chave].material.map.dispose(); av[chave].material.dispose(); }
  av[chave] = sprite; if (sprite) { sprite.position.y = y; av.grupo.add(sprite); }
}
function criarAvatar(id) {
  const grupo = new THREE.Group();
  const matCorpo = new THREE.MeshStandardMaterial({ color: 0x888888, roughness: 0.55 });
  const corpo = new THREE.Mesh(geoCorpo, matCorpo); corpo.position.y = 0.66;
  const cabeca = new THREE.Mesh(geoCabeca, matCabeca); cabeca.position.y = 1.47;
  const o1 = new THREE.Mesh(geoOlho, matOlho), o2 = new THREE.Mesh(geoOlho, matOlho);
  o1.position.set(-0.075, 1.5, -0.19); o2.position.set(0.075, 1.5, -0.19); // olham para -z (frente)
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }));
  sombra.rotation.x = -Math.PI / 2; sombra.position.y = 0.007;
  for (const m of [corpo, cabeca, o1, o2, sombra]) { m.raycast = semRaio; grupo.add(m); }
  grupoAvatares.add(grupo);
  const av = { id, grupo, matCorpo, x: 0, z: 0, yaw: 0, alvo: null, nome: '', cor: '', fraseVista: 0, placa: null, balao: null, balaoAte: 0 };
  avatares.set(id, av);
  return av;
}
function removerAvatar(id) {
  const av = avatares.get(id); if (!av) return;
  trocarSprite(av, 'placa', null); trocarSprite(av, 'balao', null);
  av.matCorpo.dispose(); av.grupo.traverse(o => { if (o.geometry && o.geometry.type === 'CircleGeometry') o.geometry.dispose(); });
  grupoAvatares.remove(av.grupo); avatares.delete(id);
}
function aplicarPares(lista) {
  const vistos = new Set();
  for (const [id, p] of Object.entries(lista)) {
    if (id === online.id || !p || typeof p.x !== 'number') continue;
    vistos.add(id);
    let av = avatares.get(id), novo = false;
    if (!av) { av = criarAvatar(id); novo = true; }
    av.alvo = { x: p.x, z: p.z, yaw: p.yaw || 0 };
    if (novo) { av.x = p.x; av.z = p.z; av.yaw = p.yaw || 0; }
    if (p.cor !== av.cor) { av.cor = p.cor; av.matCorpo.color.set(p.cor); }
    if (p.nome !== av.nome) { av.nome = p.nome; trocarSprite(av, 'placa', spriteTexto(p.nome, { fundo: 'rgba(28,26,23,.78)', cor: '#f6f1ea', fs: 40, alt: 0.24 }), 1.98); }
    if (p.frase && p.ft && p.ft !== av.fraseVista && Date.now() - p.ft < 15000) {
      av.fraseVista = p.ft; av.balaoAte = performance.now() + 6000;
      trocarSprite(av, 'balao', spriteTexto(p.frase, { fundo: '#ffffff', cor: '#1f1c19', fs: 46, alt: 0.34, seta: true }), 2.42);
    }
  }
  for (const id of [...avatares.keys()]) if (!vistos.has(id)) removerAvatar(id);
  online.pares = new Map(Object.entries(lista).filter(([id]) => id !== online.id));
  atualizarPainelOnline();
}
function atualizarAvatares(dt) {
  const k = 1 - Math.exp(-dt * 10), agora = performance.now();
  for (const av of avatares.values()) {
    if (av.alvo) {
      av.x += (av.alvo.x - av.x) * k; av.z += (av.alvo.z - av.z) * k;
      av.yaw += difAng(av.yaw, av.alvo.yaw) * k;
    }
    av.grupo.position.set(av.x, 0, av.z); av.grupo.rotation.y = av.yaw;
    if (av.placa) av.placa.rotation.y = 0;
    if (av.balao && agora > av.balaoAte) trocarSprite(av, 'balao', null);
  }
  // envia minha posição (no máx. ~8 vezes por segundo, e só se mudou)
  if (online.ligado && online.ws && online.ws.readyState === 1) {
    const t = performance.now();
    const est = { t: 'eu', x: +jog.x.toFixed(2), z: +jog.z.toFixed(2), yaw: +jog.yaw.toFixed(2), nome: eu.nome, cor: eu.cor, frase: eu.frase, ft: eu.ft };
    const txt = JSON.stringify(est);
    if ((txt !== online.enviado && t - online.ultimoEnvio > 120) || t - online.ultimoEnvio > 4000) {
      online.ws.send(txt); online.enviado = txt; online.ultimoEnvio = t;
    }
  }
}
function desenharPares() {
  for (const av of avatares.values()) {
    const [x, y] = paraMapa(av.x, av.z);
    mg.fillStyle = av.cor || '#fff'; mg.beginPath(); mg.arc(x, y, 4.5, 0, Math.PI * 2); mg.fill();
    mg.strokeStyle = 'rgba(255,255,255,.8)'; mg.lineWidth = 1.5; mg.stroke();
  }
}
// painel na tela
const elOn = document.getElementById('online'), elOnN = document.getElementById('onN'), elOnNome = document.getElementById('onNome'), elOnCor = document.getElementById('onCor');
const elFrases = document.getElementById('frases');
FRASES.forEach(f => { const b = document.createElement('button'); b.textContent = f; b.onclick = () => falar(f); elFrases.appendChild(b); });
function atualizarPainelOnline() {
  if (!elOn) return;
  elOn.classList.toggle('visivel', online.ligado);
  const n = online.pares.size + 1;
  elOnN.textContent = n === 1 ? 'Só você aqui agora' : `${n} pessoas aqui agora`;
  elOnNome.textContent = eu.nome; elOnCor.style.background = eu.cor;
}
function falar(f) {
  eu.frase = f; eu.ft = Date.now();
  elFrases.classList.remove('aberto');
  const aviso = document.getElementById('onFalou'); aviso.textContent = `Você disse: “${f}”`; aviso.classList.add('visivel');
  clearTimeout(falar.t); falar.t = setTimeout(() => aviso.classList.remove('visivel'), 3500);
}
document.getElementById('onFalar').onclick = e => { e.stopPropagation(); elFrases.classList.toggle('aberto'); };
document.getElementById('onTrocar').onclick = () => { eu.nome = `${sorteia(NOMES_A)} ${sorteia(NOMES_B)}`; eu.cor = sorteia(CORES); guardarEu(); atualizarPainelOnline(); };
addEventListener('click', e => { if (!elFrases.contains(e.target)) elFrases.classList.remove('aberto'); });

async function iniciarOnline() {
  if (!/^https?:$/.test(location.protocol)) return;
  try {
    const r = await fetch('api/online', { cache: 'no-store' });
    if (!r.ok) return;
    const j = await r.json();
    if (!j || !j.ws) return;
  } catch (_) { return; }
  carregarVotos();
  conectarWS();
}
function conectarWS() {
  const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + location.pathname.replace(/[^/]*$/, '') + 'ws';
  let ws;
  try { ws = new WebSocket(url); } catch (_) { return; }
  online.ws = ws;
  ws.onopen = () => { online.ligado = true; online.tentativa = 0; online.enviado = ''; atualizarPainelOnline(); };
  ws.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
    if (m.t === 'oi') online.id = m.id;
    else if (m.t === 'todos' && m.p) aplicarPares(m.p);
    else if (m.t === 'votos') { votos.disponivel = true; aplicarEstadoVotos(m, false); }
  };
  ws.onclose = () => {
    online.ligado = false; online.ws = null; aplicarPares({}); atualizarPainelOnline();
    const espera = Math.min(15000, 1000 * 2 ** online.tentativa++);
    setTimeout(conectarWS, espera);
  };
  ws.onerror = () => { try { ws.close(); } catch (_) {} };
}
iniciarOnline();

// ------------------------------------------------------------------
// Votação e ranking (precisa do servidor: exposicao.exe ou o site no Render)
// ------------------------------------------------------------------
const votos = { disponivel: false, aberta: false, top: [], total: 0, votantes: 0, meus: new Set(), max: 3 };
const MEU_TOKEN = (() => {
  try { const t = localStorage.getItem('galeria-votante'); if (t && /^[a-f0-9]{32}$/.test(t)) return t; } catch (_) {}
  const b = new Uint8Array(16); crypto.getRandomValues(b);
  const t = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  try { localStorage.setItem('galeria-votante', t); } catch (_) {}
  return t;
})();
const elAviso = document.getElementById('aviso');
function avisar(txt) {
  elAviso.textContent = txt; elAviso.classList.add('visivel');
  clearTimeout(avisar.t); avisar.t = setTimeout(() => elAviso.classList.remove('visivel'), 3800);
}
function aplicarEstadoVotos(e, comMeus) {
  if (!e) return;
  votos.aberta = !!e.aberta; votos.top = Array.isArray(e.top) ? e.top : []; votos.total = e.total || 0; votos.votantes = e.votantes || 0;
  if (comMeus && Array.isArray(e.meus)) votos.meus = new Set(e.meus);
  if (e.max) votos.max = e.max;
  atualizarUIVotos();
}
async function carregarVotos() {
  try {
    const r = await fetch('api/votos?t=' + MEU_TOKEN, { cache: 'no-store' });
    if (!r.ok) return;
    votos.disponivel = true;
    aplicarEstadoVotos(await r.json(), true);
  } catch (_) {}
}
async function votar(i, voto) {
  if (!votos.disponivel) return;
  try {
    const r = await fetch('api/votar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: MEU_TOKEN, obra: i + 1, voto }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { if (j.estado) aplicarEstadoVotos(j.estado, true); avisar(j.erro || 'Não consegui registrar o voto.'); return; }
    aplicarEstadoVotos(j, true);
    const resta = votos.max - votos.meus.size;
    avisar(voto ? `♥ Voto registrado! ${resta > 0 ? `Você ainda tem ${resta} ${resta === 1 ? 'voto' : 'votos'}.` : 'Você usou todos os seus votos.'}` : 'Voto retirado.');
  } catch (_) { avisar('Sem conexão com o servidor.'); }
}
const elDVoto = document.getElementById('dVoto'), elDVotar = document.getElementById('dVotar'), elDVotoInfo = document.getElementById('dVotoInfo');
const elFocoVotar = document.getElementById('focoVotar');
function atualizarUIVotos() {
  document.body.classList.toggle('com-votacao', votos.disponivel);
  document.body.classList.toggle('votacao-aberta', votos.disponivel && votos.aberta);
  // botão na obra aberta
  if (modalAberto && atual >= 0) {
    const ja = votos.meus.has(atual + 1);
    elDVotar.disabled = !votos.aberta;
    elDVotar.classList.toggle('votado', ja);
    elDVotar.textContent = !votos.aberta ? 'Votação fechada' : ja ? '♥ Votado — tirar voto' : '♡ Votar nesta obra';
    const pos = votos.top.findIndex(t => t[0] === atual + 1);
    elDVotoInfo.textContent = votos.aberta ? `Seus votos: ${votos.meus.size} de ${votos.max}` + (pos >= 0 ? ` · ${pos + 1}º no ranking` : '') : (pos >= 0 ? `${pos + 1}º no ranking` : 'A votação abre durante a feira');
  }
  if (focoAtual >= 0) { const ja = votos.meus.has(focoAtual + 1); elFocoVotar.textContent = ja ? '♥' : '♡'; elFocoVotar.classList.toggle('votado', ja); }
  if (elRank.classList.contains('aberta')) listarRanking();
  desenharPlacarRanking();
}
elDVotar.onclick = () => { if (atual >= 0) votar(atual, !votos.meus.has(atual + 1)); };
elFocoVotar.onclick = e => { e.stopPropagation(); if (focoAtual >= 0) votar(focoAtual, !votos.meus.has(focoAtual + 1)); };

// painel do ranking
const elRank = document.getElementById('rankPainel'), elRankLista = document.getElementById('rankLista'), elRankStatus = document.getElementById('rankStatus');
function listarRanking() {
  elRankStatus.textContent = (votos.aberta ? 'Votação aberta' : 'Votação fechada') + ` · ${votos.total} votos de ${votos.votantes} ${votos.votantes === 1 ? 'pessoa' : 'pessoas'}` + (votos.aberta ? ` · seus votos: ${votos.meus.size} de ${votos.max}` : '');
  elRankLista.innerHTML = '';
  if (!votos.top.length) { elRankLista.innerHTML = '<div class="vazio">Ainda não há votos.</div>'; return; }
  votos.top.slice(0, 10).forEach(([obra, n], k) => {
    const i = obra - 1; if (i < 0 || i >= N) return;
    const b = document.createElement('button'); b.className = 'item';
    b.innerHTML = '<span class="pos"></span><img alt=""><span class="txt"><b></b><small></small></span><span class="qtd"></span>';
    b.querySelector('.pos').textContent = `${k + 1}º`;
    const o = OBRAS[i] || {};
    if (o.arquivo) b.querySelector('img').src = encodeURI(o.arquivo); else b.querySelector('img').remove();
    b.querySelector('b').textContent = info(i).titulo;
    b.querySelector('small').textContent = votos.meus.has(obra) ? '♥ você votou' : '';
    b.querySelector('.qtd').textContent = `${n} ${n === 1 ? 'voto' : 'votos'}`;
    b.onclick = () => { elRank.classList.remove('aberta'); irParaObra(i, true); };
    elRankLista.appendChild(b);
  });
}
document.getElementById('bRank').onclick = () => { listarRanking(); elRank.classList.add('aberta'); carregarVotos(); };
elRank.querySelectorAll('[data-fechar-rank]').forEach(el => el.onclick = () => elRank.classList.remove('aberta'));
document.getElementById('rankIr').onclick = () => { elRank.classList.remove('aberta'); pararPasseio(); irPara({ x: RANK.cx, z: RANK.cz + 7, yaw: 0, pitch: 0.04 }); };

// painel da professora
const elProf = document.getElementById('profPainel'), elProfSenha = document.getElementById('profSenha'), elProfMsg = document.getElementById('profMsg');
let confirmarZerar = 0;
async function acaoProfessora(acao) {
  const senha = elProfSenha.value;
  if (!senha) { elProfMsg.textContent = 'Digite a senha.'; return; }
  if (acao === 'zerar' && Date.now() - confirmarZerar > 5000) { confirmarZerar = Date.now(); elProfMsg.textContent = 'Clique em "Zerar votos" de novo para confirmar (apaga todos os votos).'; return; }
  elProfMsg.textContent = '…';
  try {
    const r = await fetch('api/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ senha, acao }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { elProfMsg.textContent = j.erro || 'Erro.'; return; }
    aplicarEstadoVotos(j, false);
    elProfMsg.textContent = (j.aberta ? '✅ Votação ABERTA' : '⛔ Votação FECHADA') + ` · ${j.total} votos de ${j.votantes} pessoas` + (acao === 'zerar' ? ' · votos zerados' : '');
  } catch (_) { elProfMsg.textContent = 'Sem conexão com o servidor.'; }
}
document.getElementById('profAbrir').onclick = () => acaoProfessora('abrir');
document.getElementById('profFechar').onclick = () => acaoProfessora('fechar');
document.getElementById('profZerar').onclick = () => acaoProfessora('zerar');
document.getElementById('profStatus').onclick = () => acaoProfessora('status');
elProf.querySelectorAll('[data-fechar-prof]').forEach(el => el.onclick = () => elProf.classList.remove('aberta'));
function abrirProfessora() { if (!votos.disponivel) { avisar('O painel da professora funciona no site oficial da exposição.'); return; } elProfMsg.textContent = ''; elProf.classList.add('aberta'); setTimeout(() => elProfSenha.focus(), 50); }
document.getElementById('linkProf').onclick = e => { e.preventDefault(); document.getElementById('entrada').classList.remove('aberta'); abrirProfessora(); };

// ---------------- sala do ranking (3D) ----------------
const PODIO = [];
{
  const { cx, cz } = RANK, zp = cz - W / 2 + T / 2 + 0.012;
  const cores = [0xd4af37, 0xbfc5cc, 0xc47f43];
  const lugares = [{ x: cx, w: 2.9, h: 2.4, y: 2.92 }, { x: cx - 5.8, w: 2.3, h: 2.0, y: 2.58 }, { x: cx + 5.8, w: 2.3, h: 2.0, y: 2.5 }];
  lugares.forEach((l, k) => {
    const g = new THREE.Group(); g.position.set(l.x, l.y, zp); scene.add(g); alvosRaio.push(g);
    const borda = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.06), new THREE.MeshStandardMaterial({ color: cores[k], roughness: 0.35, metalness: 0.6 }));
    const passe = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), matPasse);
    const arte = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), matCarregando);
    borda.position.z = 0.03; passe.position.z = 0.061; arte.position.z = 0.063;
    for (const m of [borda, passe, arte]) { m.userData.podio = -1; g.add(m); }
    const luz = new THREE.Mesh(geoLuz, matLuz); luz.scale.set(2.1, 1.8, 1); luz.position.set(l.x, l.y + 0.3, zp - 0.004); luz.raycast = semRaio; scene.add(luz);
    // degrau do pódio
    const alt = [0.62, 0.44, 0.3][k];
    caixa(l.x - 1.7, l.x + 1.7, 0, alt, zp, zp + 1.3, new THREE.MeshStandardMaterial({ color: cores[k], roughness: 0.5, metalness: 0.3 }));
    // placa com a posição
    const cv = document.createElement('canvas'); cv.width = 640; cv.height = 200;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const placa = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.72), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
    placa.position.set(l.x, alt + 0.5, zp + 0.01); placa.raycast = semRaio; scene.add(placa);
    PODIO.push({ ...l, k, g, borda, passe, arte, cv, tex, obra: 0, texArte: null });
    ajustarPodio(PODIO[k], 0.75);
  });
}
function ajustarPodio(p, aspecto) {
  let w = p.w, h = p.w / aspecto; if (h > p.h) { h = p.h; w = p.h * aspecto; }
  p.arte.scale.set(w, h, 1); p.passe.scale.set(w + 0.16, h + 0.16, 1); p.borda.scale.set(w + 0.3, h + 0.3, 1);
}
function desenharPlacaPodio(p, n) {
  const g = p.cv.getContext('2d'), w = p.cv.width, h = p.cv.height;
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(251,250,246,.96)'; g.beginPath(); g.roundRect(0, 0, w, h, 26); g.fill();
  g.fillStyle = ['#b08a1e', '#7d858d', '#a0612c'][p.k]; g.font = `700 92px ${SERIF}`; g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillText(`${p.k + 1}º`, 28, h / 2 + 4);
  g.fillStyle = '#1f1c19'; g.font = `600 46px ${SERIF}`;
  const tit = p.obra ? info(p.obra - 1).titulo : 'Aguardando votos';
  caber(g, tit, w - 200, 46, `600 {}px ${SERIF}`); g.fillText(tit, 170, h / 2 - 22);
  g.fillStyle = '#6a6158'; g.font = `500 34px ${SANS}`;
  g.fillText(p.obra ? `${n} ${n === 1 ? 'voto' : 'votos'}` : 'Vote nas suas favoritas!', 170, h / 2 + 36);
  p.tex.needsUpdate = true;
}
function atualizarPodio() {
  PODIO.forEach((p, k) => {
    const item = votos.top[k], obra = item ? item[0] : 0, n = item ? item[1] : 0;
    for (const m of [p.borda, p.passe, p.arte]) m.userData.podio = obra ? obra - 1 : -1;
    const mudou = obra !== p.obra;
    p.obra = obra;
    desenharPlacaPodio(p, n);
    if (!mudou) return;
    if (p.texArte) { p.texArte.dispose(); p.texArte = null; p.arte.material.dispose(); p.arte.material = matCarregando; }
    if (!obra) { ajustarPodio(p, 0.75); return; }
    const o = OBRAS[obra - 1];
    if (!o || !o.arquivo) return;
    loader.load(encodeURI(o.arquivo), tex => {
      if (p.obra !== obra) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = ANISO;
      p.texArte = tex; p.arte.material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
      ajustarPodio(p, tex.image.width / tex.image.height);
    });
  });
}
// placares na parede de entrada da sala do ranking
let placarTop = null, placarInfo = null;
function montarRanking() {
  const { cx, cz } = RANK;
  const t = textoParede([['RANKING DA EXPOSIÇÃO', `600 64px ${SANS}`, '#1f1c19', 92], ['As obras mais votadas pelos visitantes', `italic 500 66px ${SERIF}`, '#6a6158', 0]], 9, 1.3, { y0: 0.3 });
  t.position.set(cx, 4.95, cz - W / 2 + T / 2 + 0.02); scene.add(t);
  placarTop = painelTexto(6.8, 3.3, () => {}); placarTop.position.set(cx - 5.7, 2.35, cz + W / 2 - T / 2 - 0.015); placarTop.rotation.y = Math.PI;
  placarInfo = painelTexto(6.8, 3.3, () => {}); placarInfo.position.set(cx + 5.7, 2.35, cz + W / 2 - T / 2 - 0.015); placarInfo.rotation.y = Math.PI;
  desenharPlacarRanking();
}
function redesenhar(mesh, desenhar) {
  const tex = mesh.material.map, cv = tex.image, g = cv.getContext('2d');
  g.clearRect(0, 0, cv.width, cv.height); desenhar(g, cv.width, cv.height); tex.needsUpdate = true;
}
function desenharPlacarRanking() {
  if (!placarTop) return;
  atualizarPodio();
  redesenhar(placarTop, (g, w, h) => {
    g.fillStyle = 'rgba(43,69,65,.96)'; g.beginPath(); g.roundRect(0, 0, w, h, 30); g.fill();
    g.fillStyle = '#d9b67a'; g.font = `600 58px ${SANS}`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('TOP 10', 70, 90);
    const lista = votos.top.slice(0, 10);
    if (!lista.length) { g.fillStyle = '#f3ece0'; g.font = `italic 500 64px ${SERIF}`; g.fillText(votos.disponivel ? 'Ainda não há votos.' : 'O ranking aparece no site oficial da exposição.', 70, h / 2); return; }
    const lh = (h - 190) / 10;
    lista.forEach(([obra, n], k) => {
      const y = 175 + k * lh + lh / 2;
      g.fillStyle = k < 3 ? ['#e6c35c', '#d6dbe0', '#d99a62'][k] : '#d9b67a'; g.font = `700 ${Math.round(lh * 0.62)}px ${SANS}`; g.textAlign = 'left';
      g.fillText(`${k + 1}º`, 70, y);
      g.fillStyle = '#f3ece0'; caber(g, info(obra - 1).titulo, w - 520, Math.round(lh * 0.64), `500 {}px ${SERIF}`); g.fillText(info(obra - 1).titulo, 200, y);
      g.fillStyle = '#d9b67a'; g.font = `600 ${Math.round(lh * 0.48)}px ${SANS}`; g.textAlign = 'right';
      g.fillText(`${n} ${n === 1 ? 'voto' : 'votos'}`, w - 70, y);
    });
  });
  redesenhar(placarInfo, (g, w, h) => {
    g.fillStyle = '#1f1c19'; g.font = `600 104px ${SERIF}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText('Como votar', 70, 150);
    const st = !votos.disponivel ? 'Disponível no site oficial' : votos.aberta ? 'VOTAÇÃO ABERTA' : 'Votação fechada no momento';
    g.fillStyle = votos.aberta ? '#2e7d4f' : '#a4552d'; g.font = `700 54px ${SANS}`; g.fillText(st, 70, 245);
    const passos = [`Abra uma obra e toque em “♡ Votar nesta obra”`, `Cada pessoa tem ${votos.max} votos`, 'Pode trocar: toque de novo para tirar o voto', 'O ranking se atualiza sozinho, ao vivo'];
    g.fillStyle = '#4a453f';
    passos.forEach((p, k) => { caber(g, p, w - 140, 46, `400 {}px ${SANS}`); g.fillText(p, 70, 345 + k * 78); });
    if (votos.disponivel) { g.fillStyle = '#8a8178'; g.font = `italic 500 42px ${SERIF}`; g.fillText(`${votos.total} votos de ${votos.votantes} ${votos.votantes === 1 ? 'pessoa' : 'pessoas'}`, 70, h - 50); }
  });
}

// para testes
window.__galeria = { jog, quadros, salas, irParaObra, abrirSlides, sl, COLS, ROWS, N, online, avatares, votos, votar, abrirDetalhe };
