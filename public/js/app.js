let currentUser = null;
let currentMonth = new Date();
let allReservas = [];
let isAdmin = false;

async function checkSession() {
  const res = await fetch('/api/me');
  const data = await res.json();
  if (data.loggedIn) {
    currentUser = data.user;
    isAdmin = data.isAdmin;
    showApp();
    loadData();
  }
}

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const apartamento = document.getElementById('apartamento').value;
  const password = document.getElementById('password').value;
  const errEl = document.getElementById('loginError');

  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apartamento, password })
  });

  if (res.ok) {
    currentUser = apartamento;
    isAdmin = false;
    showApp();
    loadData();
  } else {
    const data = await res.json();
    errEl.textContent = data.error || 'Error al iniciar sesión';
    errEl.style.display = 'block';
  }
});

async function logout() {
  await fetch('/api/logout', { method: 'POST' });
  currentUser = null;
  location.reload();
}

function showApp() {
  document.getElementById('loginPage').style.display = 'none';
  document.getElementById('appPage').style.display = 'block';
  document.getElementById('aptBadge').textContent = 'Apto ' + currentUser;
}

async function loadData() {
  await loadHorarios();
  await loadReservas();
  renderCalendar();
}

async function loadHorarios() {
  const res = await fetch('/api/horarios');
  const h = await res.json();
  const tbody = document.querySelector('#horariosTable tbody');
  tbody.innerHTML = `
    <tr><td>Lunes a Viernes</td><td>${h.weekdays.matutino}</td><td>${h.weekdays.vespertino}</td></tr>
    <tr><td>Sábados</td><td>${h.saturday.matutino}</td><td>${h.saturday.vespertino}</td></tr>
    <tr><td>Domingos/Feriados</td><td>${h.sunday.matutino}</td><td>${h.sunday.vespertino || 'No disponible'}</td></tr>
  `;
}

async function loadReservas() {
  const res = await fetch('/api/reservas');
  allReservas = await res.json();
  renderCalendar();
  renderMisReservas();
}

function showTab(tab) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  event.target.classList.add('active');
  document.getElementById('tab-calendario').style.display = tab === 'calendario' ? 'block' : 'none';
  document.getElementById('tab-mis-reservas').style.display = tab === 'mis-reservas' ? 'block' : 'none';
  if (tab === 'mis-reservas') renderMisReservas();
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

async function showReservaDetalle(id, event) {
  event.stopPropagation();
  const r = allReservas.find(x => x.id === id);
  if (!r) return;

  const dateParts = r.fecha.split('-');
  const fechaFmt = new Date(dateParts[0], dateParts[1] - 1, dateParts[2]).toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const turnoLabels = { matutino: 'Matutino', vespertino: 'Vespertino' };
  const estadoLabels = { pendiente: 'Pendiente de confirmación', confirmada: 'Confirmada', rechazada: 'Rechazada' };

  document.getElementById('modalTitle').textContent = 'Detalle de Reserva';
  document.getElementById('modalContent').innerHTML = `
    <div class="modal-detail"><span class="label">Apartamento</span><span>${r.apartamento}</span></div>
    <div class="modal-detail"><span class="label">Fecha</span><span>${fechaFmt}</span></div>
    <div class="modal-detail"><span class="label">Turno</span><span>${turnoLabels[r.turno] || r.turno}</span></div>
    <div class="modal-detail"><span class="label">Estado</span><span class="estado-badge ${r.estado}">${estadoLabels[r.estado]}</span></div>
    ${r.notas ? `<div class="modal-detail"><span class="label">Notas</span><span>${r.notas}</span></div>` : ''}
    <button class="modal-close" onclick="closeModalDetalle()">Cerrar</button>
  `;
  document.getElementById('modalReserva').style.display = 'flex';
}

function closeModalDetalle() {
  document.getElementById('modalReserva').style.display = 'none';
}

async function openNewReservation() {
  const errEl = document.getElementById('nuevaReservaError');
  errEl.style.display = 'none';

  const res = await fetch('/api/reservas/disponibles');
  const disponibles = await res.json();

  const fechaSelect = document.getElementById('resFecha');
  const turnoSelect = document.getElementById('resTurno');
  document.getElementById('resNotas').value = '';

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
    const fecha = fechaSelect.value;
    const turno = turnoSelect.value;
    const notas = document.getElementById('resNotas').value.trim();

    if (!fecha || !turno) {
      errEl.textContent = 'Completá fecha y turno';
      errEl.style.display = 'block';
      return;
    }

    try {
      const resp = await fetch(`/api/reservas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apartamento: currentUser, fecha, turno, notas })
      });
      if (resp.ok) {
        closeModalNueva();
        showMsg('Reserva solicitada. Queda pendiente de confirmación.', 'success');
        await loadReservas();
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

async function renderMisReservas() {
  const res = await fetch('/api/reservas/mis-reservas');
  const reservas = await res.json();
  const container = document.getElementById('misReservas');

  if (reservas.length === 0) {
    container.innerHTML = '<div class="empty-state">Aún no hiciste ninguna reserva</div>';
    return;
  }

  const labels = { matutino: 'Matutino', vespertino: 'Vespertino' };
  const estadoLabels = { pendiente: 'Pendiente', confirmada: 'Confirmada', rechazada: 'Rechazada' };

  container.innerHTML = '<div class="reservas-list">' +
    reservas.map(r => {
      const dateParts = r.fecha.split('-');
      const fechaFmt = new Date(dateParts[0], dateParts[1] - 1, dateParts[2]).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
      return `<div class="reserva-item">
        <div class="reserva-info">
          <span>📅 ${fechaFmt}</span>
          <span>🕐 ${labels[r.turno] || r.turno}</span>
          <span class="estado-badge ${r.estado}">${estadoLabels[r.estado]}</span>
          ${r.notas ? `<span class="notas">📝 ${r.notas}</span>` : ''}
        </div>
      </div>`;
    }).join('') + '</div>';
}

function showMsg(text, type) {
  const el = document.getElementById('msgArea');
  el.innerHTML = `<div class="${type}-msg">${text}</div>`;
  setTimeout(() => { el.innerHTML = ''; }, 5000);
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.modal')) {
    closeModalDetalle();
  }
});

checkSession();
