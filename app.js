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
        return { quien: n.nombre, resto: palabras.filter((_, k) => k !== i).join(' ') };
      }
    }
  }
  return null;
}

function buscarRespuesta(texto, quien) {
  let ganadora = null, max = 0;
  for (const r of respuestas) {
    if (r.quien && quien && r.quien !== quien) continue;
    for (const linea of r.frases.split('\n')) {
      let frase = limpiar(linea);
      const conNombre = buscarNombre(frase);
      if (conNombre) frase = conNombre.resto;
      const p = puntuar(texto, frase) + (r.quien && r.quien === quien ? 0.01 : 0);
      if (p > max) { max = p; ganadora = r; }
    }
  }
  return max >= UMBRAL ? ganadora : null;
}

/* ================= CEREBRO: PARTÍCULAS ================= */
const lienzo = $('red'), ctx = lienzo.getContext('2d');
const AZUL = '#7fa8c9', BLANCO = '#ffffff';
const PULPOS = [4, 5];          // cuántos puntos "piensan" (mínimo y máximo)
const BRAZOS = 3;               // conexiones de cada uno
const DURACION_MS = 3000;       // cuánto dura la animación
let ancho, alto, puntos = [], pulpos = [], color = '#4cc9ff', inicioPulpos = -Infinity;

function ajustar() {
  const e = devicePixelRatio || 1;
  ancho = innerWidth; alto = innerHeight;
  lienzo.width = ancho * e; lienzo.height = alto * e;
  ctx.setTransform(e, 0, 0, e, 0, 0);
}
addEventListener('resize', ajustar); ajustar();

for (let i = 0; i < 60; i++) {
  puntos.push({ x: Math.random() * ancho, y: Math.random() * alto,
    vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35,
    base: i % 2 ? BLANCO : AZUL });
}

const distancia = (a, b) => Math.hypot(puntos[a].x - puntos[b].x, puntos[a].y - puntos[b].y);

function pensar(nuevoColor) {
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
  pulpos = cabezas.map(cabeza => ({ cabeza, brazos: [] }));
}
const reposar = () => { inicioPulpos = -Infinity; pulpos = []; };

/* Cada brazo sigue a uno de los puntos más cercanos; si uno se aleja, toma el que se acerca */
function actualizarBrazos(p, edad, paso) {
  const orden = puntos.map((_, i) => i).filter(i => i !== p.cabeza)
    .sort((a, b) => distancia(p.cabeza, a) - distancia(p.cabeza, b));
  const limite = distancia(p.cabeza, orden[BRAZOS - 1]) * 1.12; // margen para que no parpadee
  p.brazos.forEach(brazo => {
    if (distancia(p.cabeza, brazo.destino) <= limite) return;
    brazo.destino = orden.find(i => !p.brazos.some(o => o.destino === i));
    brazo.largo = 0;
  });
  // Salen uno por uno: primero, segundo y tercero
  if (p.brazos.length < BRAZOS && edad >= p.brazos.length * 500) {
    p.brazos.push({ destino: orden.find(i => !p.brazos.some(o => o.destino === i)), largo: 0 });
  }
  p.brazos.forEach(brazo => { brazo.largo = Math.min(1, brazo.largo + paso / 600); });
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
  for (const p of puntos) punto(p.x, p.y, 1.8, p.base);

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

/* ================= REPRODUCCIÓN ================= */
const audio = new Audio();
let video = null, urlActual = null, reproduciendo = false, turno = 0, reloj, voz = null;

function detener() {
  turno++;
  clearTimeout(reloj);
  audio.pause(); audio.onended = audio.onerror = null;
  if (video) { video.pause(); video = null; }
  speechSynthesis.cancel();
  if (urlActual) { URL.revokeObjectURL(urlActual); urlActual = null; }
  $('escenario').hidden = true; $('escenario').innerHTML = '';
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
  estado('pensando');
  reloj = setTimeout(() => ejecutar(r, miTurno), 2000);
}

function ejecutar(r, miTurno) {
  const fin = () => {
    if (miTurno !== turno) return;
    reproduciendo = false; estado();
    abrirVentana();
    reloj = setTimeout(() => { $('subtitulo').textContent = ''; }, 5000);
  };
  const falla = () => { if (miTurno === turno) { $('subtitulo').textContent = 'No pude reproducir ese archivo'; fin(); } };

  reproduciendo = true;
  estado('respondiendo');
  $('subtitulo').textContent = r.texto || '';
  const tipo = tipoDe(r);
  let src = r.media;
  if (r.media instanceof Blob) src = urlActual = URL.createObjectURL(r.media);

  if (tipo === 'audio') {
    audio.src = src; audio.loop = !!r.repetir;
    audio.onended = fin; audio.onerror = falla;
    audio.play().catch(falla);
  } else if (tipo === 'video') {
    video = document.createElement('video');
    Object.assign(video, { src, loop: !!r.repetir, playsInline: true, controls: true, onended: fin, onerror: falla });
    $('escenario').append(video); $('escenario').hidden = false;
    video.play().catch(falla);
  } else if (tipo === 'imagen') {
    const img = new Image(); img.src = src; img.onerror = falla;
    $('escenario').append(img); $('escenario').hidden = false;
    reloj = setTimeout(() => { if (miTurno === turno) { detener(); estado(); abrirVentana(); } }, 12000);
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
function procesar(opciones, escrito = false) {
  const lista = opciones.map(limpiar).filter(Boolean);
  if (!lista.length) return;
  const activada = lista.map(buscarNombre).find(Boolean);
  const enVentana = Date.now() < ventanaHasta && !reproduciendo;
  if (!activada && !enVentana && !escrito) return;   // no me hablaban a mí

  const quien = activada ? activada.quien : ventanaQuien;
  const ordenes = lista.map(t => { const n = buscarNombre(t); return n ? n.resto : t; });

  for (const orden of ordenes) {
    const r = orden && buscarRespuesta(orden, quien);
    if (r) { ventanaQuien = quien; ventanaHasta = 0; responder(r); return; }
  }
  if (PARAR.test(ordenes[0]) && ordenes[0].split(' ').length <= 3) { detener(); abrirVentana(quien); return; }
  if (!ordenes[0]) { abrirVentana(quien); pensar('#4cc9ff'); return; }
  $('oido').textContent = 'No tengo respuesta para: ' + ordenes[0];
}

$('formTexto').onsubmit = e => {
  e.preventDefault();
  procesar([$('entrada').value], true);
  $('entrada').value = '';
};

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
      if (res.isFinal) procesar(Array.from(res, a => a.transcript));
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
    await bd('readwrite', s => s.put({ nombres: textoNombres(), respuestas }, 'paquete'));
  } catch { alert('No se pudo guardar. El archivo puede ser muy pesado: usa una ruta como media/video.mp4'); }
}

const EJEMPLOS = [
  { id: 'e1', quien: 'Verónica', frases: 'estás ahí\nme escuchas', texto: 'Aquí estoy. ¿En qué te ayudo?', leer: true, color: '#4cc9ff' },
  { id: 'e2', quien: 'Billy', frases: 'estás ahí\nme escuchas', texto: 'Billy en línea, jefe.', leer: true, color: '#39ff6a' },
  { id: 'e3', quien: '', frases: 'activa la alerta\nprotocolo de emergencia', texto: 'Protocolo de emergencia activado.', leer: true, color: '#ff3b3b' }
];

async function cargar() {
  let paquete = await bd('readonly', s => s.get('paquete')).catch(() => null);
  if (!paquete) paquete = await fetch('respuestas.json', { cache: 'no-store' })
    .then(r => r.ok ? r.json() : null).catch(() => null);
  ponerNombres(paquete?.nombres || NOMBRES_BASE);
  respuestas = paquete?.respuestas || EJEMPLOS.map(x => ({ ...x }));
  pintarLista();
}

/* ================= PANEL SECRETO ================= */
let toques = [], editando = null;
const abrirPanel = () => { $('panel').hidden = false; pausado = true; rec?.abort(); detener(); };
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

$('guardarNombres').onclick = async () => { ponerNombres($('nombres').value); await guardar(); };

function nueva() { editando = null; $('formResp').reset(); }
$('limpiar').onclick = nueva;

$('formResp').onsubmit = async e => {
  e.preventDefault();
  const r = {
    id: editando?.id || String(Date.now()),
    frases: $('fFrases').value.trim(), quien: $('fQuien').value,
    texto: $('fTexto').value.trim(), leer: $('fLeer').checked,
    repetir: $('fRepetir').checked, color: $('fColor').value,
    media: $('fArchivo').files[0] || $('fRuta').value.trim() || editando?.media || null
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
    span.textContent = `${r.quien || 'Cualquiera'} · ${tipoDe(r)} · ${r.frases.split('\n')[0]}`;
    const boton = (t, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = f; return b; };
    li.append(span,
      boton('Editar', () => {
        nueva(); editando = r;
        $('fFrases').value = r.frases; $('fQuien').value = r.quien || ''; $('fTexto').value = r.texto || '';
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
    ({ ...r, media: r.media instanceof Blob ? await aDataURL(r.media) : r.media })));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ nombres: textoNombres(), respuestas: lista })], { type: 'application/json' }));
  a.download = 'respuestas.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

$('importar').onchange = async e => {
  try {
    const p = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(p.respuestas)) throw new Error();
    ponerNombres(p.nombres || NOMBRES_BASE); respuestas = p.respuestas;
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
