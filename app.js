'use strict';
const $ = id => document.getElementById(id);

/* ================= CONFIGURACIÓN ================= */
const IDIOMA = 'es-EC';
const UMBRAL = 0.68;          // 0 a 1: más alto = más estricto
const VENTANA_MS = 10000;     // tiempo para preguntar sin repetir el nombre
const NOMBRES_BASE = 'Verónica, veronika, berónica\nBilly, bili, billi, billie, vili, willy';

let nombres = [];
let respuestas = [];

/* ================= TEXTO Y COINCIDENCIAS ================= */
const limpiar = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const VACIAS = new Set('el la los las un una de del al a por favor me te lo y o porfa oye puedes podrias que'.split(' '));
const claves = t => { const p = t.split(' ').filter(Boolean); const u = p.filter(x => !VACIAS.has(x)); return u.length ? u : p; };

// Compara por sonido: "ahí" = "hay", "v" = "b", "z" = "s"
const sonido = p => p.replace(/h/g, '').replace(/v/g, 'b').replace(/z/g, 's')
  .replace(/ll/g, 'y').replace(/y$/, 'i');

function parecido(a, b) {
  a = sonido(a); b = sonido(b);
  if (a === b) return 1;
  const fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = fila[0]; fila[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const arriba = fila[j];
      fila[j] = Math.min(arriba + 1, fila[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = arriba;
    }
  }
  return 1 - fila[b.length] / Math.max(a.length, b.length, 1);
}

function puntuar(oido, frase) {
  const o = claves(oido), f = claves(frase);
  if (!o.length || !f.length) return 0;
  const mejor = (p, lista) => Math.max(...lista.map(q => parecido(p, q)));
  const cubre = (x, y) => x.reduce((s, p) => { const m = mejor(p, y); return s + (m >= 0.7 ? m : 0); }, 0) / x.length;
  // Pesa más que aparezcan las palabras de TU frase que las palabras de relleno que digas
  return 0.7 * cubre(f, o) + 0.3 * cubre(o, f);
}

/* Devuelve { quien, resto } si la frase contiene un nombre de activación */
function buscarNombre(texto) {
  const palabras = texto.split(' ');
  for (let i = 0; i < palabras.length; i++) {
    for (const n of nombres) {
      if (n.variantes.some(v => parecido(palabras[i], v) >= 0.75)) {
        return { quien: n.nombre, pos: i, resto: palabras.filter((_, k) => k !== i).join(' ') };
      }
    }
  }
  return null;
}

function buscarRespuesta(texto, quien) {
  let ganadoras = [], max = 0;
  for (const r of respuestas) {
    if (r.quien && quien && r.quien !== quien) continue;
    for (const linea of r.frases.split('\n')) {
      let frase = limpiar(linea);
      const conNombre = buscarNombre(frase);
      if (conNombre) frase = conNombre.resto;
      const p = puntuar(texto, frase) + (r.quien && r.quien === quien ? 0.01 : 0);
      if (p > max + 1e-9) { max = p; ganadoras = [r]; }
      else if (p > max - 1e-9 && !ganadoras.includes(r)) ganadoras.push(r);
    }
  }
  return max >= UMBRAL ? ganadoras[Math.floor(Math.random() * ganadoras.length)] : null;
}

/* ================= CEREBRO: PARTÍCULAS ================= */
const lienzo = $('red'), ctx = lienzo.getContext('2d');
const AZUL = '#7fa8c9', BLANCO = '#ffffff';
const PULPOS = [4, 5];          // cuántos puntos "piensan" (mínimo y máximo)
const BRAZOS = [5, 8];          // tentáculos de cada uno (mínimo y máximo, al azar)
const DURACION_MS = 3000;       // cuánto dura la animación
let ancho, alto, puntos = [], pulpos = [], color = '#4cc9ff', inicioPulpos = -Infinity;

function ajustar() {
  const e = devicePixelRatio || 1;
  ancho = innerWidth; alto = innerHeight;
  lienzo.width = ancho * e; lienzo.height = alto * e;
  ctx.setTransform(e, 0, 0, e, 0, 0);
}
addEventListener('resize', ajustar); ajustar();

function nuevaParticula(i, extra = false) {
  return { x: Math.random() * ancho, y: Math.random() * alto,
    vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35,
    base: i % 2 ? BLANCO : AZUL, extra };
}
for (let i = 0; i < 60; i++) puntos.push(nuevaParticula(i));

const distancia = (a, b) => Math.hypot(puntos[a].x - puntos[b].x, puntos[a].y - puntos[b].y);

function pensar(nuevoColor) {
  quitarExtras();
  color = nuevoColor;
  inicioPulpos = performance.now();
  const cuantos = PULPOS[0] + Math.floor(Math.random() * (PULPOS[1] - PULPOS[0] + 1));
  const cabezas = [];
  // Cabezas al azar, separadas entre sí para que se repartan por la pantalla
  for (let intento = 0; cabezas.length < cuantos && intento < 400; intento++) {
    const i = Math.floor(Math.random() * puntos.length);
    const separacion = Math.min(ancho, alto) * (intento < 200 ? .3 : .12);
    if (cabezas.every(c => c !== i && distancia(c, i) > separacion)) cabezas.push(i);
  }
  pulpos = cabezas.map(cabeza => ({ cabeza, brazos: [],
    total: BRAZOS[0] + Math.floor(Math.random() * (BRAZOS[1] - BRAZOS[0] + 1)) }));
}
const reposar = () => { inicioPulpos = -Infinity; pulpos = []; soltar(); };

/* Cada brazo sigue a uno de los puntos más cercanos; si uno se aleja, toma el que se acerca */
function actualizarBrazos(p, edad, paso) {
  const orden = puntos.map((_, i) => i).filter(i => i !== p.cabeza)
    .sort((a, b) => distancia(p.cabeza, a) - distancia(p.cabeza, b));
  const limite = distancia(p.cabeza, orden[p.total - 1]) * 1.12; // margen para que no parpadee
  p.brazos.forEach(brazo => {
    if (distancia(p.cabeza, brazo.destino) <= limite) return;
    brazo.destino = orden.find(i => !p.brazos.some(o => o.destino === i));
    brazo.largo = 0;
  });
  // Salen uno por uno
  if (p.brazos.length < p.total && edad >= p.brazos.length * 220) {
    p.brazos.push({ destino: orden.find(i => !p.brazos.some(o => o.destino === i)), largo: 0 });
  }
  p.brazos.forEach(brazo => { brazo.largo = Math.min(1, brazo.largo + paso / 500); });
}

function punto(x, y, radio, relleno) {
  ctx.fillStyle = relleno;
  ctx.beginPath(); ctx.arc(x, y, radio, 0, Math.PI * 2); ctx.fill();
}

let anterior = performance.now();
function dibujar() {
  const ahora = performance.now();
  const paso = Math.min(50, ahora - anterior); anterior = ahora;
  ctx.clearRect(0, 0, ancho, alto);

  for (const p of puntos) {
    p.x += p.vx; p.y += p.vy;
    if (p.x < 0 || p.x > ancho) p.vx *= -1;
    if (p.y < 0 || p.y > alto) p.vy *= -1;
    p.x = Math.max(0, Math.min(ancho, p.x)); p.y = Math.max(0, Math.min(alto, p.y));
  }
  if (figura) moverFigura(ahora);
  for (const p of puntos) punto(p.x, p.y, 1.8, p.base);
  if (figura) trazarFigura(ahora);
  dibujarOnda(ahora);

  const edad = ahora - inicioPulpos;
  if (edad < DURACION_MS) {
    ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.lineWidth = 1.3;
    ctx.globalAlpha = Math.min(1, (DURACION_MS - edad) / 500); // se desvanece al final
    for (const p of pulpos) {
      actualizarBrazos(p, edad, paso);
      const c = puntos[p.cabeza];
      for (const brazo of p.brazos) {
        const d = puntos[brazo.destino];
        const x = c.x + (d.x - c.x) * brazo.largo, y = c.y + (d.y - c.y) * brazo.largo;
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(x, y); ctx.stroke();
        punto(x, y, brazo.largo === 1 ? 3 : 1.5, color);
      }
      punto(c.x, c.y, 4.5, color);
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  }
  requestAnimationFrame(dibujar);
}
requestAnimationFrame(dibujar);

/* ================= FIGURAS CON PUNTOS ================= */
const BASE = 60;                // partículas normales
const MAX_FIGURA = 200;         // partículas mientras dibuja (se quitan al terminar)
const FIGURA_MIN_MS = 7000;     // tiempo mínimo que se ve la figura
let figura = null, pedido = 0;

const cargarImagen = src => new Promise((ok, mal) => {
  const img = new Image(); img.onload = () => ok(img); img.onerror = mal; img.src = src;
});

/* Lee el PNG en un lienzo oculto y elige puntos repartidos por su contorno */
function puntosDeImagen(img) {
  const escala = 160 / Math.max(img.width, img.height);
  const w = Math.max(1, Math.round(img.width * escala)), h = Math.max(1, Math.round(img.height * escala));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x2 = c.getContext('2d', { willReadFrequently: true });
  x2.drawImage(img, 0, 0, w, h);
  const d = x2.getImageData(0, 0, w, h).data;
  const lleno = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 100;
  // Borde de la silueta, más los cambios fuertes de color del interior (ojos, detalles)
  const luz = (x, y) => { const i = (y * w + x) * 4; return .3 * d[i] + .6 * d[i + 1] + .1 * d[i + 2]; };
  const borde = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!lleno(x, y)) continue;
    const vecinos = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
    if (vecinos.some(([a, b]) => !lleno(a, b) || Math.abs(luz(a, b) - luz(x, y)) > 70)) borde.push({ x, y });
  }
  if (!borde.length) return [];
  // Reparto uniforme: cada punto nuevo es el más alejado de los ya elegidos
  const elegidos = [borde[0]], lejos = borde.map(p => Math.hypot(p.x - borde[0].x, p.y - borde[0].y));
  while (elegidos.length < Math.min(MAX_FIGURA, borde.length)) {
    let m = 0; for (let i = 1; i < borde.length; i++) if (lejos[i] > lejos[m]) m = i;
    if (lejos[m] < 2) break;
    const n = borde[m]; elegidos.push(n);
    borde.forEach((p, i) => { lejos[i] = Math.min(lejos[i], Math.hypot(p.x - n.x, p.y - n.y)); });
  }
  // Ordenarlos como un recorrido de lápiz: siempre al vecino más cercano
  const ruta = [elegidos.shift()];
  while (elegidos.length) {
    const u = ruta[ruta.length - 1];
    let m = 0, min = Infinity;
    elegidos.forEach((p, i) => { const k = Math.hypot(p.x - u.x, p.y - u.y); if (k < min) { min = k; m = i; } });
    ruta.push(elegidos.splice(m, 1)[0]);
  }
  const lado = Math.min(ancho * .8, alto * .55), e = lado / Math.max(w, h);
  return ruta.map(p => ({ x: ancho / 2 + (p.x - w / 2) * e, y: alto * .43 + (p.y - h / 2) * e }));
}

async function formar(origen, nuevoColor) {
  const miPedido = ++pedido;
  const url = origen instanceof Blob ? URL.createObjectURL(origen) : origen;
  try {
    const objetivos = puntosDeImagen(await cargarImagen(url));
    if (miPedido !== pedido || !objetivos.length) return;
    quitarExtras(); pulpos = []; color = nuevoColor;
    while (puntos.length < objetivos.length) puntos.push(nuevaParticula(puntos.length, true));
    const libres = new Set(puntos);
    const destinos = objetivos.map(o => {
      let mejor, min = Infinity;
      for (const p of libres) { const k = Math.hypot(p.x - o.x, p.y - o.y); if (k < min) { min = k; mejor = p; } }
      libres.delete(mejor);
      mejor.ox = mejor.x; mejor.oy = mejor.y;
      return { p: mejor, x: o.x, y: o.y };
    });
    const saltos = destinos.slice(1).map((d, i) => Math.hypot(d.x - destinos[i].x, d.y - destinos[i].y)).sort((a, b) => a - b);
    figura = { destinos, corte: (saltos[saltos.length >> 1] || 20) * 2.5, inicio: performance.now(), volviendo: 0 };
  } catch { $('oido').textContent = 'No pude leer la imagen de la figura'; }
  finally { if (origen instanceof Blob) URL.revokeObjectURL(url); }
}

function quitarExtras() {
  puntos.length = BASE;
  figura = null;
}
function soltar() {
  pedido++;
  if (figura && !figura.volviendo) figura.volviendo = performance.now();
}

function moverFigura(ahora) {
  if (!figura.volviendo && !reproduciendo && ahora - figura.inicio > FIGURA_MIN_MS) soltar();
  if (figura.volviendo && ahora - figura.volviendo > 1500) return quitarExtras();
  for (const d of figura.destinos) {
    const tx = figura.volviendo ? d.p.ox : d.x, ty = figura.volviendo ? d.p.oy : d.y;
    d.p.x += (tx - d.p.x) * .05; d.p.y += (ty - d.p.y) * .05;
  }
}

function trazarFigura(ahora) {
  const { destinos, corte, inicio, volviendo } = figura;
  // Los hilos empiezan cuando los puntos ya llegaron, y avanzan como un dibujo
  const hasta = Math.min(1, Math.max(0, (ahora - inicio - 900) / 2200)) * destinos.length;
  ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.lineWidth = 1.3;
  ctx.globalAlpha = volviendo ? Math.max(0, 1 - (ahora - volviendo) / 600) : 1;
  ctx.beginPath();
  for (let i = 1; i < hasta; i++) {
    const a = destinos[i - 1], b = destinos[i];
    if (Math.hypot(a.x - b.x, a.y - b.y) > corte) continue;
    ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
  }
  ctx.stroke();
  for (const d of destinos) punto(d.p.x, d.p.y, 2.4, color);
  ctx.globalAlpha = 1; ctx.shadowBlur = 0;
}

/* ================= REPRODUCCIÓN ================= */
const audio = new Audio();
let video = null, urlActual = null, urlRefuerzo = null, reproduciendo = false, turno = 0, reloj, voz = null;

function detener() {
  turno++;
  clearTimeout(reloj);
  audio.pause(); audio.onended = audio.onerror = null;
  if (video) { video.pause(); video = null; }
  speechSynthesis.cancel();
  if (urlActual) { URL.revokeObjectURL(urlActual); urlActual = null; }
  $('escenario').querySelector('video')?.pause();
  $('escenario').hidden = true; $('contenido').innerHTML = '';
  if (urlRefuerzo) { URL.revokeObjectURL(urlRefuerzo); urlRefuerzo = null; }
  $('subtitulo').textContent = '';
  reproduciendo = false;
  reposar();
}

function tipoDe(r) {
  if (!r.media) return 'texto';
  const s = r.media instanceof Blob ? r.media.type : String(r.media);
  if (/^(data:)?video|\.(mp4|webm|mov)$/i.test(s)) return 'video';
  if (/^(data:)?image|\.(jpe?g|png|gif|webp|svg)$/i.test(s)) return 'imagen';
  return 'audio';
}

function responder(r) {
  detener();
  const miTurno = turno;
  pensar(r.color);
  $('tituloVentana').textContent = r.quien || ventanaQuien || 'Sistema';
  estado('pensando');
  reloj = setTimeout(() => ejecutar(r, miTurno), 2000);
}

function abrirEmergente(elemento) {
  $('contenido').append(elemento);
  $('escenario').hidden = false;
}
$('cerrarVentana').onclick = () => { detener(); estado(); };

/* Foto o video que acompaña a la respuesta (el video va sin sonido) */
function mostrarRefuerzo(origen) {
  const s = origen instanceof Blob ? origen.type : origen;
  const esVideo = /^(data:)?video|\.(mp4|webm|mov)$/i.test(s);
  const el = document.createElement(esVideo ? 'video' : 'img');
  if (esVideo) Object.assign(el, { muted: true, loop: true, autoplay: true, playsInline: true });
  el.src = origen instanceof Blob ? (urlRefuerzo = URL.createObjectURL(origen)) : origen;
  abrirEmergente(el);
}

function ejecutar(r, miTurno) {
  const fin = () => {
    if (miTurno !== turno) return;
    reproduciendo = false; estado();
    reloj = setTimeout(() => { $('subtitulo').textContent = ''; $('contenido').innerHTML = ''; $('escenario').hidden = true; }, 4000);
  };
  const falla = () => { if (miTurno === turno) { $('subtitulo').textContent = 'No pude reproducir ese archivo'; fin(); } };

  reproduciendo = true;
  estado('respondiendo');
  $('subtitulo').textContent = r.texto || '';
  if (r.figura) formar(r.figura, r.color);
  if (r.refuerzo) mostrarRefuerzo(r.refuerzo);
  const tipo = tipoDe(r);
  let src = r.media;
  if (r.media instanceof Blob) src = urlActual = URL.createObjectURL(r.media);

  if (tipo === 'audio') {
    analizar(audio);
    audio.src = src; audio.loop = !!r.repetir;
    audio.onended = fin; audio.onerror = falla;
    audio.play().catch(falla);
  } else if (tipo === 'video') {
    video = document.createElement('video');
    Object.assign(video, { src, loop: !!r.repetir, playsInline: true, controls: true, onended: fin, onerror: falla });
    abrirEmergente(video);
    analizar(video);
    video.play().catch(falla);
  } else if (tipo === 'imagen') {
    const img = new Image(); img.src = src; img.onerror = falla;
    abrirEmergente(img);
    reloj = setTimeout(() => { if (miTurno === turno) { detener(); estado(); } }, 12000);
    reproduciendo = false;
  } else if (r.leer && r.texto) {
    voz = new SpeechSynthesisUtterance(r.texto);
    voz.lang = 'es-US'; voz.onend = fin; voz.onerror = fin;
    speechSynthesis.speak(voz);
  } else {
    reloj = setTimeout(fin, 2500);
  }
}

/* ================= ENTENDER ÓRDENES ================= */
const PARAR = /\b(detente|detener|deten|para|parar|silencio|callate|basta|apaga|cierra|quita)\b/;
let ventanaHasta = 0, ventanaQuien = null, relojVentana;

function abrirVentana(quien = ventanaQuien) {
  ventanaQuien = quien;
  ventanaHasta = Date.now() + VENTANA_MS;
  clearTimeout(relojVentana);
  relojVentana = setTimeout(() => estado(), VENTANA_MS + 100);
  estado();
}

/* opciones = lo que el micrófono cree haber oído, de más a menos probable */
function procesar(opciones, escrito = false, estabaEnVentana = false) {
  actividad();
  const lista = opciones.map(limpiar).filter(Boolean);
  if (!lista.length) return;
  const activada = lista.map(buscarNombre).find(n => n && n.pos <= 3);   // el nombre va al principio
  const enVentana = (estabaEnVentana || Date.now() < ventanaHasta) && !reproduciendo;
  if (!activada && !enVentana && !escrito) return;   // no me hablaban a mí

  const quien = activada ? activada.quien : ventanaQuien;
  const ordenes = lista.map(t => { const n = buscarNombre(t); return n ? n.resto : t; });

  for (const orden of ordenes) {
    const r = orden && buscarRespuesta(orden, quien);
    if (r) { ventanaQuien = quien; ventanaHasta = 0; responder(r); return; }
  }
  if (PARAR.test(ordenes[0]) && ordenes[0].split(' ').length <= 3) { detener(); ventanaHasta = 0; estado(); return; }
  if (/^(hola|oye|hey|ey)?$/.test(ordenes[0])) { /* solo la saludaste: espera tu pregunta */ abrirVentana(quien); pensar('#4cc9ff'); return; }
  $('oido').textContent = 'No tengo respuesta para: ' + ordenes[0];
}

$('formTexto').onsubmit = e => {
  e.preventDefault();
  procesar([$('entrada').value], true);
  $('entrada').value = '';
};

/* ================= ESPERAR A QUE TERMINES DE HABLAR ================= */
let ajustes = { silencio: 5, min: 60, max: 120 };
let trozos = [], relojFrase, inicioFrase = 0, enVentanaAlEmpezar = false;

function escuchando() {                       // cada vez que se oye algo, se reinicia la cuenta
  if (!reproduciendo) actividad();
  if (!inicioFrase) { inicioFrase = Date.now(); enVentanaAlEmpezar = Date.now() < ventanaHasta; }
  clearTimeout(relojFrase);
  // Mientras suena algo se responde rápido, para que "para la música" no tarde
  const espera = reproduciendo ? 1000 : ajustes.silencio * 1000;
  const tope = Math.max(0, inicioFrase + (reproduciendo ? 4000 : 20000) - Date.now());
  relojFrase = setTimeout(terminarFrase, Math.min(espera, tope));
}

function terminarFrase() {
  const lista = trozos, enVentana = enVentanaAlEmpezar;
  descartarFrase();
  if (!lista.length) return;
  const opciones = [0, 1, 2, 3, 4].map(k => lista.map(t => t[k] || t[0]).join(' '));
  procesar(opciones, false, enVentana);
}
function descartarFrase() { clearTimeout(relojFrase); trozos = []; inicioFrase = 0; }

/* ================= HABLAR SOLA ================= */
let ultimaActividad = Date.now(), proximaEspera = 60000, yaDichas = [];

function actividad() {
  ultimaActividad = Date.now();
  proximaEspera = (ajustes.min + Math.random() * Math.max(0, ajustes.max - ajustes.min)) * 1000;
}

setInterval(() => {
  const ocupada = !$('inicio').hidden || !$('panel').hidden || reproduciendo || figura || inicioFrase || !$('escenario').hidden;
  if (ocupada) { actividad(); return; }
  if (Date.now() - ultimaActividad < proximaEspera) return;
  const todas = respuestas.filter(r => r.inactiva);
  if (!todas.length) return;
  let libres = todas.filter(r => !yaDichas.includes(r.id));   // no repite hasta decirlas todas
  if (!libres.length) { yaDichas = []; libres = todas; }
  const r = libres[Math.floor(Math.random() * libres.length)];
  yaDichas.push(r.id);
  ventanaQuien = r.quien || ventanaQuien;
  actividad();
  responder(r);
}, 1000);

/* ================= RECONOCIMIENTO DE VOZ ================= */
const Reconocedor = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec, encendido = false, pausado = false, espera = 250;

function estado(texto) {
  $('estado').textContent = texto || (!encendido ? 'micrófono apagado'
    : Date.now() < ventanaHasta ? 'te escucho' : 'en espera');
}

function crearReconocedor() {
  rec = new Reconocedor();
  rec.lang = IDIOMA; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 5;
  rec.onstart = () => { encendido = true; estado(); };
  rec.onresult = e => {
    espera = 250;
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      $('oido').textContent = res[0].transcript;
      if (!reproduciendo) actividad();
      // Si no la llamaste, lo que se oiga se descarta
      const llamada = Array.from(res, a => buscarNombre(limpiar(a.transcript))).some(n => n && n.pos <= 3);
      if (!inicioFrase && !llamada && Date.now() >= ventanaHasta) continue;
      if (res.isFinal) {
        const nuevo = Array.from(res, a => a.transcript);
        const previo = trozos.length ? limpiar(trozos[trozos.length - 1][0]) : '';
        if (previo && limpiar(nuevo[0]).startsWith(previo)) trozos.pop();
        trozos.push(nuevo);
      }
      // "para" o "silencio" cortan de inmediato lo que está sonando
      if (res.isFinal && reproduciendo && PARAR.test(limpiar(res[0].transcript))) { escuchando(); terminarFrase(); continue; }
      escuchando();
    }
  };
  rec.onerror = e => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      pausado = true; $('oido').textContent = 'Permite el micrófono y recarga la página';
    } else if (e.error === 'network') {
      espera = 2000; $('oido').textContent = 'Sin conexión para el reconocimiento de voz';
    }
  };
  // El navegador corta la escucha cada cierto tiempo: la reiniciamos siempre
  rec.onend = () => { encendido = false; if (!pausado) setTimeout(escuchar, espera); };
}

function escuchar() {
  if (pausado || encendido) return;
  try { rec.start(); } catch { /* ya estaba iniciando */ }
}

$('inicio').onclick = async () => {
  $('inicio').hidden = true;
  prepararSonido();
  setTimeout(saludar, 600);
  actividad();
  navigator.wakeLock?.request('screen').catch(() => {});
  if (!Reconocedor) { $('oido').textContent = 'Este navegador no reconoce voz. Usa Google Chrome.'; return estado(); }
  crearReconocedor(); escuchar();
};

/* ================= ALMACENAMIENTO ================= */
function abrirBD() {
  return new Promise((ok, mal) => {
    const p = indexedDB.open('jarvis', 1);
    p.onupgradeneeded = () => p.result.createObjectStore('datos');
    p.onsuccess = () => ok(p.result); p.onerror = () => mal(p.error);
  });
}
async function bd(modo, accion) {
  const base = await abrirBD();
  return new Promise((ok, mal) => {
    const tx = base.transaction('datos', modo);
    const pet = accion(tx.objectStore('datos'));
    tx.oncomplete = () => ok(pet.result); tx.onerror = tx.onabort = () => mal(tx.error);
  });
}

const textoNombres = () => nombres.map(n => n.original.join(', ')).join('\n');
function ponerNombres(texto) {
  nombres = texto.split('\n').map(l => l.split(',').map(x => x.trim()).filter(Boolean))
    .filter(l => l.length).map(l => ({ nombre: l[0], original: l, variantes: l.map(limpiar) }));
  const sel = $('fQuien');
  sel.innerHTML = '';
  sel.add(new Option('Cualquiera', ''));
  nombres.forEach(n => sel.add(new Option(n.nombre, n.nombre)));
  $('nombres').value = textoNombres();
}

async function guardar() {
  try {
    await bd('readwrite', s => s.put({ nombres: textoNombres(), ajustes, respuestas }, 'paquete'));
  } catch { alert('No se pudo guardar. El archivo puede ser muy pesado: usa una ruta como media/video.mp4'); }
}

const EJEMPLOS = [
  { id: 'e1', quien: 'Verónica', frases: 'estás ahí\nme escuchas', texto: 'Aquí estoy. ¿En qué te ayudo?', leer: true, color: '#4cc9ff' },
  { id: 'e2', quien: 'Billy', frases: 'estás ahí\nme escuchas', texto: 'Billy en línea, jefe.', leer: true, color: '#39ff6a' },
  { id: 'e3', quien: '', frases: 'activa la alerta\nprotocolo de emergencia', texto: 'Protocolo de emergencia activado.', leer: true, color: '#ff3b3b' }
];

function ponerAjustes(a) {
  ajustes = { ...ajustes, ...a };
  $('aSilencio').value = ajustes.silencio; $('aMin').value = ajustes.min; $('aMax').value = ajustes.max;
  actividad();
}

async function cargar() {
  let paquete = await bd('readonly', s => s.get('paquete')).catch(() => null);
  if (!paquete) paquete = await fetch('respuestas.json', { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null).catch(() => null);
  ponerNombres(paquete?.nombres || NOMBRES_BASE);
  ponerAjustes(paquete?.ajustes);
  respuestas = paquete?.respuestas || EJEMPLOS.map(x => ({ ...x }));
  pintarLista();
}

/* ================= PANEL SECRETO ================= */
let toques = [], editando = null;
const abrirPanel = () => { $('panel').hidden = false; pausado = true; rec?.abort(); descartarFrase(); detener(); };
const cerrarPanel = () => {
  $('panel').hidden = true; pausado = false;
  if (rec) escuchar();
  estado();
};

$('secreto').onclick = () => {
  const ahora = Date.now();
  toques = toques.filter(t => ahora - t < 1200).concat(ahora);
  if (toques.length >= 3) { toques = []; abrirPanel(); }
};
addEventListener('keydown', e => {
  if (e.ctrlKey && e.shiftKey && e.code === 'KeyK') { e.preventDefault(); $('panel').hidden ? abrirPanel() : cerrarPanel(); }
  if (e.key === 'Escape') { $('panel').hidden ? detener() : cerrarPanel(); }
});
$('cerrar').onclick = cerrarPanel;

$('guardarAjustes').onclick = async () => {
  const min = Math.max(10, +$('aMin').value || 60);
  ponerAjustes({ silencio: Math.min(10, Math.max(1, +$('aSilencio').value || 5)), min, max: Math.max(min, +$('aMax').value || 120) });
  await guardar();
};
$('fInactiva').onchange = $('fSaludo').onchange = () => { $('fFrases').required = !$('fInactiva').checked && !$('fSaludo').value; };

$('guardarNombres').onclick = async () => { ponerNombres($('nombres').value); await guardar(); };

function nueva() { editando = null; $('formResp').reset(); $('fFrases').required = true; }
$('limpiar').onclick = nueva;

$('formResp').onsubmit = async e => {
  e.preventDefault();
  const r = {
    id: editando?.id || String(Date.now()),
    inactiva: $('fInactiva').checked, saludo: $('fSaludo').value,
    frases: $('fFrases').value.trim(), quien: $('fQuien').value,
    texto: $('fTexto').value.trim(), leer: $('fLeer').checked,
    repetir: $('fRepetir').checked, color: $('fColor').value,
    media: $('fArchivo').files[0] || $('fRuta').value.trim() || editando?.media || null,
    figura: $('fQuitarFigura').checked ? null : $('fFigura').files[0] || editando?.figura || null,
    refuerzo: $('fQuitarRefuerzo').checked ? null : $('fRefuerzo').files[0] || editando?.refuerzo || null
  };
  const i = respuestas.findIndex(x => x.id === r.id);
  if (i >= 0) respuestas[i] = r; else respuestas.push(r);
  await guardar(); nueva(); pintarLista();
};

function pintarLista() {
  $('lista').innerHTML = '';
  for (const r of respuestas) {
    const li = document.createElement('li');
    li.style.borderColor = r.color;
    const span = document.createElement('span');
    span.textContent = `${r.quien || 'Cualquiera'} · ${tipoDe(r)} · ${r.inactiva ? '(sola) ' : ''}${r.saludo ? '(saludo) ' : ''}${r.frases.split('\n')[0] || r.texto || ''}`;
    const boton = (t, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = f; return b; };
    li.append(span,
      boton('Editar', () => {
        nueva(); editando = r;
        $('fInactiva').checked = !!r.inactiva; $('fSaludo').value = r.saludo || ''; $('fFrases').required = !r.inactiva && !r.saludo; $('fFrases').value = r.frases; $('fQuien').value = r.quien || ''; $('fTexto').value = r.texto || '';
        $('fLeer').checked = !!r.leer; $('fRepetir').checked = !!r.repetir; $('fColor').value = r.color;
        if (typeof r.media === 'string' && !r.media.startsWith('data:')) $('fRuta').value = r.media;
        $('fFrases').scrollIntoView({ behavior: 'smooth' });
      }),
      boton('Borrar', async () => {
        if (!confirm('¿Borrar esta respuesta?')) return;
        respuestas = respuestas.filter(x => x !== r); await guardar(); pintarLista();
      }));
    $('lista').append(li);
  }
}

const aDataURL = blob => new Promise((ok, mal) => {
  const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = () => mal(l.error); l.readAsDataURL(blob);
});

$('exportar').onclick = async () => {
  const lista = await Promise.all(respuestas.map(async r =>
    ({ ...r, media: r.media instanceof Blob ? await aDataURL(r.media) : r.media,
      figura: r.figura instanceof Blob ? await aDataURL(r.figura) : r.figura,
      refuerzo: r.refuerzo instanceof Blob ? await aDataURL(r.refuerzo) : r.refuerzo })));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ nombres: textoNombres(), ajustes, respuestas: lista })], { type: 'application/json' }));
  a.download = 'respuestas.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

$('importar').onchange = async e => {
  try {
    const p = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(p.respuestas)) throw new Error();
    ponerNombres(p.nombres || NOMBRES_BASE); ponerAjustes(p.ajustes); respuestas = p.respuestas;
    await guardar(); pintarLista();
  } catch { alert('Ese archivo no es válido'); }
  e.target.value = '';
};

$('restaurar').onclick = async () => {
  if (!confirm('Se borran los cambios de este navegador. ¿Continuar?')) return;
  await bd('readwrite', s => s.delete('paquete'));
  nueva(); await cargar();
};

cargar();

/* ================= APP INSTALABLE Y SIN ZOOM ================= */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
['gesturestart', 'dblclick'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
// Recupera la pantalla encendida al volver a la app
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && $('inicio').hidden) navigator.wakeLock?.request('screen').catch(() => {});
});

/* ================= SALUDO SEGÚN LA HORA ================= */
function saludar() {
  if (reproduciendo || !$('panel').hidden) return;
  const hora = new Date().getHours();
  const [momento, frase] = hora >= 5 && hora < 12 ? ['manana', 'Buenos días']
    : hora >= 12 && hora < 19 ? ['tarde', 'Buenas tardes'] : ['noche', 'Buenas noches'];
  const mios = respuestas.filter(r => r.saludo === momento);   // tus audios grabados
  responder(mios.length ? mios[Math.floor(Math.random() * mios.length)]
    : { texto: frase + ', señor. Sistemas en línea.', leer: true, color: '#4cc9ff' });
}

/* ================= ONDA DE VOZ ================= */
let onda = { estilo: 'circulo', tamano: 1, color: '' };     // se guarda en cada teléfono
try { onda = { ...onda, ...JSON.parse(localStorage.getItem('onda')) }; } catch {}
for (const [id, clave] of [['oEstilo', 'estilo'], ['oTamano', 'tamano'], ['oColor', 'color']]) {
  $(id).value = onda[clave];
  $(id).oninput = () => {
    onda[clave] = clave === 'tamano' ? +$(id).value : $(id).value;
    try { localStorage.setItem('onda', JSON.stringify(onda)); } catch {}
  };
}

let sonido_ctx, analizador, datos;
const conectados = new WeakSet();
function prepararSonido() {
  if (sonido_ctx) return;
  sonido_ctx = new AudioContext();
  analizador = sonido_ctx.createAnalyser();
  analizador.fftSize = 128; analizador.smoothingTimeConstant = .75;
  analizador.connect(sonido_ctx.destination);
  datos = new Uint8Array(analizador.frequencyBinCount);
}
function analizar(elemento) {
  if (!sonido_ctx) return;
  sonido_ctx.resume();
  if (conectados.has(elemento)) return;
  sonido_ctx.createMediaElementSource(elemento).connect(analizador);
  conectados.add(elemento);
}

function dibujarOnda(t) {
  if (!reproduciendo || onda.estilo === 'nada') return;
  const sonando = (!audio.paused && audio.src) || (video && !video.paused);
  if (sonando && analizador) analizador.getByteFrequencyData(datos);
  const hablando = sonando || speechSynthesis.speaking;
  // Con voz del navegador no se puede medir el sonido: se simula
  const nivel = i => sonando && analizador ? datos[(i * 7) % 24] / 255
    : hablando ? .25 + .35 * Math.abs(Math.sin(t / 110 + i * .7) * Math.sin(t / 370 + i)) : .04;
  const ocupado = figura || !$('escenario').hidden;          // si hay imagen, sube y se achica
  const k = onda.tamano * (ocupado ? .5 : 1), x = ancho / 2, y = ocupado ? 85 : alto * .45;
  const tono = onda.color || color;
  ctx.save();
  ctx.strokeStyle = tono; ctx.shadowColor = tono; ctx.shadowBlur = 12; ctx.lineWidth = 3 * Math.max(.6, k); ctx.lineCap = 'round';
  ctx.beginPath();
  const linea = (x1, y1, x2, y2) => { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); };
  if (onda.estilo === 'circulo') {
    for (let i = 0; i < 64; i++) {
      const a = i / 64 * Math.PI * 2, r = 60 * k, l = r + 3 + nivel(i < 32 ? i : 63 - i) * 50 * k;
      linea(x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(a) * l, y + Math.sin(a) * l);
    }
  } else if (onda.estilo === 'barras') {
    for (let i = -12; i <= 12; i++) {
      const h = 3 + nivel(Math.abs(i) * 2) * 70 * k;
      linea(x + i * 9 * k, y - h, x + i * 9 * k, y + h);
    }
  } else {
    for (let i = 0; i <= 60; i++) {
      const px = x + (i - 30) * 5 * k, py = y + Math.sin(i * .55 - t / 90) * nivel(i) * 70 * k * Math.sin(i / 60 * Math.PI);
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
  }
  ctx.stroke();
  ctx.restore();
}
