// Web de reservas de Proyecto Ser.
// Las fechas y las reservas viven en una planilla privada; esta página solo
// recibe los días libres y manda la reserva. Acá no se guarda ningún dato.
const API = 'https://script.google.com/macros/s/AKfycbwFAVQlGlSW0fk8dBTDkCFfNY-XMk6EoKQHl7rwkFXCVYwIkZ4lEQsiBUIzpXQ9V6I/exec';

const $ = id => document.getElementById(id);
const form = $('reserva');
const enviar = $('enviar');
const SIN_DIAS = 'Por ahora no tenemos días libres. Respondé el mail de la invitación y lo coordinamos.';

/** 'YYYY-MM-DD' a sus partes en castellano, sin corrimientos de zona horaria. */
function partes(iso) {
  const f = new Date(iso + 'T12:00:00Z');
  const p = o => new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', ...o }).format(f);
  return { semana: p({ weekday: 'long' }), numero: String(f.getUTCDate()), mes: p({ month: 'long' }) };
}
function enPalabras(d) {
  const p = partes(d.fecha);
  return `${p.semana} ${p.numero} de ${p.mes}` + (d.horario ? `, ${d.horario}` : '');
}

function pedir(opciones) {
  return fetch(API, { ...opciones, redirect: 'follow', signal: AbortSignal.timeout(45000) }).then(r => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  });
}

let dias = [];
const elegido = () => dias.find(d => d.id === new FormData(form).get('dia'));

function mostrarDias(lista) {
  dias = lista;
  const caja = $('lista-dias');
  caja.replaceChildren(...dias.map(d => {
    const p = partes(d.fecha);
    const label = document.createElement('label');
    label.className = 'dia';
    const radio = Object.assign(document.createElement('input'), { type: 'radio', name: 'dia', value: d.id });
    radio.setAttribute('aria-label', enPalabras(d));
    const cara = document.createElement('span');
    cara.className = 'dia-cara';
    cara.setAttribute('aria-hidden', 'true');
    for (const [clase, texto] of [['semana', p.semana], ['numero', p.numero], ['mes', p.mes], ['hora', d.horario]]) {
      if (texto) cara.append(Object.assign(document.createElement('span'), { className: 'dia-' + clase, textContent: texto }));
    }
    label.append(radio, cara);
    return label;
  }));
  caja.setAttribute('aria-busy', 'false');
  $('datos').hidden = !dias.length;
  $('otro-dia').hidden = !dias.length;
  actualizarBoton();
}

function actualizarBoton() {
  const d = elegido();
  enviar.textContent = d ? `Reservar el ${enPalabras(d)}` : 'Reservar';
}

async function cargar() {
  $('reintentar').hidden = true;
  $('aviso-dias').textContent = 'Buscando los días libres…';
  try {
    const r = await pedir();
    if (!r.ok) throw new Error(r.error);
    mostrarDias(r.dias);
    $('aviso-dias').textContent = r.dias.length ? '' : SIN_DIAS;
  } catch (e) {
    console.error(e);
    mostrarDias([]);
    $('aviso-dias').textContent = 'No pudimos cargar los días. Revisá tu conexión y probá de nuevo.';
    $('reintentar').hidden = false;
  }
}

function marcar(campo, mal) {
  campo.setAttribute('aria-invalid', String(mal));
  $('error-' + campo.id).hidden = !mal;
  return mal;
}
const mailMal = () => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test($('mail').value.trim());

function avisar(texto) {
  $('aviso-envio').textContent = texto;
  $('aviso-envio').hidden = !texto;
}

form.addEventListener('change', e => {
  if (e.target.name !== 'dia') return;
  actualizarBoton();
  $('aviso-dias').textContent = '';
});
$('nombre').addEventListener('input', e => { if (e.target.value.trim()) marcar(e.target, false); });
$('mail').addEventListener('input', () => { if (!mailMal()) marcar($('mail'), false); });
$('reintentar').addEventListener('click', cargar);

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (enviar.disabled) return;
  avisar('');
  const dia = elegido();
  const mal = [
    !dia && form.querySelector('[name=dia]'),
    marcar($('nombre'), !$('nombre').value.trim()) && $('nombre'),
    marcar($('mail'), mailMal()) && $('mail'),
  ].filter(Boolean);
  if (!dia) $('aviso-dias').textContent = 'Elegí un día para reservar.';
  if (mal.length) { mal[0].focus(); return; }

  enviar.disabled = true;
  enviar.textContent = 'Reservando…';
  try {
    // text/plain evita la consulta previa (CORS) que Apps Script no responde.
    const r = await pedir({
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        dia: dia.id,
        nombre: $('nombre').value.trim(),
        mail: $('mail').value.trim(),
        comentario: $('comentario').value.trim(),
        sitio: $('sitio').value,
      }),
    });
    if (r.ok) {
      $('listo-dia').textContent = enPalabras(dia);
      form.hidden = true;
      $('otro-dia').hidden = true;
      $('listo').hidden = false;
      $('listo').focus();
      scrollTo({ top: $('listo').offsetTop - 40 });
      return;
    }
    if (r.error === 'ocupado') {
      mostrarDias(r.dias);
      $('aviso-dias').textContent = r.dias.length ? 'Ese día se acaba de ocupar. Elegí otro, tus datos siguen acá.' : SIN_DIAS;
      $('lista-dias').scrollIntoView({ block: 'center' });
      return;
    }
    throw new Error(r.error);
  } catch (err) {
    console.error(err);
    avisar('No pudimos confirmar si la reserva quedó hecha. Respondé el mail de la invitación y lo vemos.');
  } finally {
    enviar.disabled = false;
    actualizarBoton();
  }
});

cargar();
