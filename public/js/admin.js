let allReservas = [];
let apartamentos = [];
let currentTab = 'pendientes';
let currentMonth = new Date();

async function checkSession() {
  const res = await fetch('/api/me');
  const data = await res.json();
  if (data.loggedIn && data.isAdmin) {
    showApp();
    loadData();
  }
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('username').value;
  const password = document.getElementById('password').value;
  const errEl = document.getElementById('loginError');

  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });

  if (res.ok) {
    showApp();
    loadData();
  } else {
    const data = await res.json();
    errEl.textContent = data.error || 'Credenciales incorrectas';
    errEl.style.display = 'block';
  }
});

async function logout() {
  await fetch('/api/logout', { method: 'POST' });
  location.reload();
}

function showApp() {
  document.getElementById('loginPage').style.display = 'none';
  document.getElementById('appPage').style.display = 'block';
}

async function loadData() {
  await loadApartamentos();
  await loadReservas();
  await loadStats();
  populateApartamentoSelect();
}

async function loadApartamentos() {
  const res = await fetch('/api/apartamentos');
  apartamentos = await res.json();
  const opts = '<option value="">Todos</option>' + apartamentos.map(a => `<option value="${a}">${a}</option>`).join('');
  document.getElementById('filterApto').innerHTML = opts;
  document.getElementById('filterAptoTodas').innerHTML = opts;
}

async function loadReservas() {
  const res = await fetch('/api/reservas/todas');
  allReservas = await res.json();
  renderPendientes();
  renderTodas();
  renderCalendar();
}

async function loadStats() {
  const res = await fetch('/api/stats');
  const s = await res.json();
  document.getElementById('statsGrid').innerHTML = `
    <div class="stat-card"><div class="number">${s.total}</div><div class="label">Total reservas</div></div>
    <div class="stat-card"><div class="number alert">${s.pendientes}</div><div class="label">Pendientes</div></div>
    <div class="stat-card"><div class="number success">${s.confirmadas}</div><div class="label">Confirmadas</div></div>
    <div class="stat-card"><div class="number">${s.delMes}</div><div class="label">Este mes</div></div>
  `;

  if (s.topApts.length > 0) {
    document.getElementById('statsTop').innerHTML = `
      <h3>Top Apartments más activos</h3>
      <table>
        <thead><tr><th>Apartamento</th><th>Cant. reservas</th></tr></thead>
        <tbody>
          ${s.topApts.map(a => `<tr><td>Apto ${a.apartamento}</td><td>${a.count}</td></tr>`).join('')}
        </tbody>
      </table>
    `;
  }
}

function showTab(tab, event) {
  if (event) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');
  }
  currentTab = tab;
  document.getElementById('tab-pendientes').style.display = tab === 'pendientes' ? 'block' : 'none';
  document.getElementById('tab-todas').style.display = tab === 'todas' ? 'block' : 'none';
}

function formatDate(dateStr) {
  const p = dateStr.split('-');
  return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
}

const labels = { matutino: 'Matutino', vespertino: 'Vespertino' };
const estadoLabels = { pendiente: 'Pendiente', confirmada: 'Confirmada', rechazada: 'Rechazada' };

function renderReservaItem(r) {
  return `<div class="reserva-item">
    <div class="reserva-info">
      <span class="apt">Apto ${r.apartamento}</span>
      <span>📅 ${formatDate(r.fecha)}</span>
      <span>🕐 ${labels[r.turno] || r.turno}</span>
      <span class="estado-badge ${r.estado}">${estadoLabels[r.estado]}</span>
      ${r.notas ? `<span class="notas">📝 ${r.notas}</span>` : ''}
    </div>
    <div class="actions">
      ${r.estado === 'pendiente' ? `
        <button class="btn btn-success btn-small" onclick="cambiarEstado(${r.id}, 'confirmada')">✓ Confirmar</button>
        <button class="btn btn-danger btn-small" onclick="cambiarEstado(${r.id}, 'rechazada')">✗ Rechazar</button>
      ` : `
        <button class="btn btn-danger btn-small" onclick="eliminarReserva(${r.id})">🗑 Eliminar</button>
      `}
    </div>
  </div>`;
}

function renderPendientes() {
  const filterApto = document.getElementById('filterApto').value;
  const pendientes = allReservas.filter(r =>
    r.estado === 'pendiente' && (!filterApto || r.apartamento === filterApto)
  );
  pendientes.sort((a, b) => a.fecha.localeCompare(b.fecha));

  const container = document.getElementById('reservasPendientes');
  if (pendientes.length === 0) {
    container.innerHTML = '<div class="empty-state">No hay reservas pendientes</div>';
  } else {
    container.innerHTML = '<div class="reservas-list">' +
      pendientes.map(r => renderReservaItem(r)).join('') + '</div>';
  }
}

function renderTodas() {
  const filterEstado = document.getElementById('filterEstado').value;
  const filterApto = document.getElementById('filterAptoTodas').value;
  const filtradas = allReservas.filter(r => {
    if (filterEstado && r.estado !== filterEstado) return false;
    if (filterApto && r.apartamento !== filterApto) return false;
    return true;
  });
  filtradas.sort((a, b) => b.fecha.localeCompare(a.fecha));

  const container = document.getElementById('reservasTodas');
  if (filtradas.length === 0) {
    container.innerHTML = '<div class="empty-state">No hay reservas</div>';
  } else {
    container.innerHTML = '<div class="reservas-list">' +
      filtradas.map(r => renderReservaItem(r)).join('') + '</div>';
  }
}

document.getElementById('filterApto').addEventListener('change', renderPendientes);
document.getElementById('filterEstado').addEventListener('change', renderTodas);
document.getElementById('filterAptoTodas').addEventListener('change', renderTodas);

async function cambiarEstado(id, estado) {
  const res = await fetch(`/api/reservas/${id}/estado`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ estado })
  });
  if (res.ok) {
    showMsg(`Reserva ${estado === 'confirmada' ? 'confirmada' : 'rechazada'} correctamente`);
    await loadReservas();
    await loadStats();
  } else {
    const data = await res.json();
    showMsg(data.error || 'Error', 'error');
  }
}

async function eliminarReserva(id) {
  if (!confirm('¿Eliminar esta reserva?')) return;
  const res = await fetch(`/api/reservas/${id}`, { method: 'DELETE' });
  if (res.ok) {
    showMsg('Reserva eliminada');
    await loadReservas();
    await loadStats();
  }
}

function showMsg(text, type = 'success') {
  const el = document.getElementById('msgArea');
  el.innerHTML = `<div class="${type === 'success' ? 'success' : 'error'}-msg">${text}</div>`;
  setTimeout(() => { el.innerHTML = ''; }, 4000);
}

function populateApartamentoSelect() {
  const select = document.getElementById('resApartamento');
  if (select) {
    select.innerHTML = '<option value="">Seleccionar...</option>' +
      apartamentos.map(a => `<option value="${a}">${a}</option>`).join('');
  }
}

function renderCalendar() {
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  document.getElementById('calendarTitle').textContent =
    currentMonth.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

  const grid = document.getElementById('calendarGrid');
  grid.innerHTML = '';

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startDow = firstDay.getDay();
  const today = new Date().toISOString().split('T')[0];

  for (let i = 0; i < startDow; i++) {
    const d = new Date(year, month, -startDow + i + 1);
    grid.innerHTML += `<div class="calendar-day other-month"><span class="day-num">${d.getDate()}</span></div>`;
  }

  for (let d = 1; d <= lastDay.getDate(); d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dayReservas = allReservas.filter(r => r.fecha === dateStr && r.estado !== 'rechazada');
    const isToday = dateStr === today;
    grid.innerHTML += `<div class="calendar-day${isToday ? ' today' : ''}" data-date="${dateStr}">
      <span class="day-num">${d}</span>
      <div class="day-indicator">
        ${dayReservas.map(r => `<div class="indicator ${r.estado}" onclick="showReservaDetalle(${r.id}, event)" title="${r.apartamento} - ${r.turno}"></div>`).join('')}
      </div>
    </div>`;
  }

  const remaining = 42 - grid.children.length;
  for (let i = 1; i <= remaining; i++) {
    grid.innerHTML += `<div class="calendar-day other-month"><span class="day-num">${i}</span></div>`;
  }
}

function changeMonth(dir) {
  currentMonth.setMonth(currentMonth.getMonth() + dir);
  renderCalendar();
}

function showReservaDetalle(id, event) {
  event.stopPropagation();
  const r = allReservas.find(x => x.id === id);
  if (!r) return;

  const dateParts = r.fecha.split('-');
  const fechaFmt = new Date(dateParts[0], dateParts[1] - 1, dateParts[2]).toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const turnoLabels = { matutino: 'Matutino', vespertino: 'Vespertino' };
  const estadoLabels = { pendiente: 'Pendiente de confirmación', confirmada: 'Confirmada', rechazada: 'Rechazada' };

  document.getElementById('modalDetalleContent').innerHTML = `
    <div class="modal-detail"><span class="label">Apartamento</span><span>${r.apartamento}</span></div>
    <div class="modal-detail"><span class="label">Fecha</span><span>${fechaFmt}</span></div>
    <div class="modal-detail"><span class="label">Turno</span><span>${turnoLabels[r.turno] || r.turno}</span></div>
    <div class="modal-detail"><span class="label">Estado</span><span class="estado-badge ${r.estado}">${estadoLabels[r.estado]}</span></div>
    ${r.notas ? `<div class="modal-detail"><span class="label">Notas</span><span>${r.notas}</span></div>` : ''}
    <button class="modal-close" onclick="closeModalDetalle()">Cerrar</button>
  `;
  document.getElementById('modalDetalle').style.display = 'flex';
}

function closeModalDetalle() {
  document.getElementById('modalDetalle').style.display = 'none';
}

async function openNuevaReservaAdmin() {
  const errEl = document.getElementById('nuevaReservaError');
  errEl.style.display = 'none';

  const res = await fetch('/api/reservas/disponibles');
  const disponibles = await res.json();

  const fechaSelect = document.getElementById('resFecha');
  const turnoSelect = document.getElementById('resTurno');
  document.getElementById('resNotas').value = '';
  document.getElementById('resApartamento').value = '';

  const today = new Date();
  const maxDate = new Date(today);
  maxDate.setDate(today.getDate() + 30);
  fechaSelect.min = today.toISOString().split('T')[0];
  fechaSelect.max = maxDate.toISOString().split('T')[0];
  fechaSelect.value = '';

  function renderTurnos(fecha) {
    if (!fecha) { turnoSelect.innerHTML = '<option value="">Seleccioná fecha primero</option>'; return; }
    const dayRes = disponibles.filter(d => d.fecha === fecha);
    if (dayRes.length === 0) {
      turnoSelect.innerHTML = '<option value="">No hay turnos disponibles</option>';
    } else {
      turnoSelect.innerHTML = '<option value="">Seleccionar...</option>' +
        dayRes.map(d => `<option value="${d.turno}">${d.label} (${d.horario})</option>`).join('');
    }
  }

  fechaSelect.onchange = () => renderTurnos(fechaSelect.value);
  document.getElementById('modalNueva').style.display = 'flex';

  document.getElementById('nuevaReservaForm').onsubmit = async (e) => {
    e.preventDefault();
    const apartamento = document.getElementById('resApartamento').value;
    const fecha = fechaSelect.value;
    const turno = turnoSelect.value;
    const notas = document.getElementById('resNotas').value.trim();

    if (!apartamento || !fecha || !turno) {
      errEl.textContent = 'Completá todos los campos';
      errEl.style.display = 'block';
      return;
    }

    try {
      const resp = await fetch('/api/reservas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apartamento, fecha, turno, notas })
      });
      if (resp.ok) {
        closeModalNueva();
        showMsg('Reserva creada correctamente');
        await loadReservas();
        await loadStats();
      } else {
        const data = await resp.json();
        errEl.textContent = data.error || 'Error al crear la reserva';
        errEl.style.display = 'block';
      }
    } catch (e) {
      errEl.textContent = 'Error de conexión';
      errEl.style.display = 'block';
    }
  };
}

function closeModalNueva() {
  document.getElementById('modalNueva').style.display = 'none';
}

document.addEventListener('click', (e) => {
  if (e.target.classList.contains('modal-overlay') && e.target.id === 'modalNueva') {
    closeModalNueva();
  }
});

checkSession();
