const express = require('express');
const initSqlJs = require('sql.js');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3001;
const DB_PATH = path.join(__dirname, 'database.sqlite');

let db;

const APARTAMENTOS = [
  '001', '101', '102', '103', '104',
  '201', '202', '203', '204',
  '301', '302', '303', '304',
  '401', '402', '403', '404',
  '501', '502', '503'
];

const SHIFT_SCHEDULES = {
  weekdays: { matutino: '08:00 - 14:00', vespertino: '14:00 - 20:00' },
  saturday: { matutino: '09:00 - 13:00', vespertino: '13:00 - 18:00' },
  sunday: { matutino: '10:00 - 14:00', vespertino: null }
};

const MAX_ADVANCE_DAYS = 30;

function saveDb() {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length) stmt.bind(params);
  const results = [];
  while (stmt.step()) results.push(stmt.getAsObject());
  stmt.free();
  return results;
}

function queryOne(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length) stmt.bind(params);
  let result = null;
  if (stmt.step()) result = stmt.getAsObject();
  stmt.free();
  return result;
}

function run(sql, params = []) {
  db.run(sql, params);
  saveDb();
}

function getDayType(date) {
  const day = new Date(date + 'T12:00:00').getDay();
  if (day === 0) return 'sunday';
  if (day === 6) return 'saturday';
  return 'weekdays';
}

function getShiftsForDate(date) {
  const type = getDayType(date);
  const schedule = SHIFT_SCHEDULES[type];
  const shifts = [];
  shifts.push({ id: 'matutino', label: 'Matutino', horario: schedule.matutino });
  if (schedule.vespertino) shifts.push({ id: 'vespertino', label: 'Vespertino', horario: schedule.vespertino });
  return shifts;
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.use(session({
  secret: 'covitv2-secret-key-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

async function initDb() {
  const SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
    db.run(`
      CREATE TABLE reservas (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        apartamento TEXT NOT NULL,
        fecha TEXT NOT NULL,
        turno TEXT NOT NULL,
        notas TEXT DEFAULT '',
        estado TEXT DEFAULT 'pendiente',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(fecha, turno)
      );
    `);
    db.run(`
      CREATE TABLE admin (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        username TEXT NOT NULL DEFAULT 'admin',
        password TEXT NOT NULL
      );
    `);
    const hash = bcrypt.hashSync('covitv2024', 10);
    db.run("INSERT INTO admin (id, username, password) VALUES (1, ?, ?)", ['admin', hash]);
    saveDb();
  }
}

app.get('/api/me', (req, res) => {
  if (!req.session.user) return res.json({ loggedIn: false });
  res.json({ loggedIn: true, user: req.session.user, isAdmin: !!req.session.isAdmin });
});

app.post('/api/login', (req, res) => {
  const { apartamento, password } = req.body;
  if (!APARTAMENTOS.includes(apartamento) || password !== 'covitv2024') {
    return res.status(401).json({ error: 'Credenciales incorrectas' });
  }
  req.session.user = apartamento;
  req.session.isAdmin = false;
  res.json({ ok: true, apartamento });
});

app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  const admin = queryOne('SELECT * FROM admin WHERE id = 1');
  if (username !== admin.username || !bcrypt.compareSync(password, admin.password)) {
    return res.status(401).json({ error: 'Credenciales incorrectas' });
  }
  req.session.user = 'admin';
  req.session.isAdmin = true;
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ ok: true });
});

app.get('/api/reservas', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'No autorizado' });
  const today = new Date().toISOString().split('T')[0];
  const reservas = queryAll('SELECT * FROM reservas WHERE fecha >= ? ORDER BY fecha, turno', [today]);
  res.json(reservas);
});

app.get('/api/reservas/todas', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'No autorizado' });
  const reservas = queryAll('SELECT * FROM reservas ORDER BY fecha DESC, turno');
  res.json(reservas);
});

app.get('/api/reservas/mis-reservas', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'No autorizado' });
  const reservas = queryAll('SELECT * FROM reservas WHERE apartamento = ? ORDER BY fecha DESC', [req.session.user]);
  res.json(reservas);
});

app.get('/api/reservas/disponibles', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'No autorizado' });
  const today = new Date();
  const maxDate = new Date(today);
  maxDate.setDate(today.getDate() + MAX_ADVANCE_DAYS);
  const start = today.toISOString().split('T')[0];
  const end = maxDate.toISOString().split('T')[0];
  const reservas = queryAll('SELECT fecha, turno FROM reservas WHERE fecha >= ? AND fecha <= ? AND estado != ?', [start, end, 'rechazada']);
  const booked = new Set(reservas.map(r => `${r.fecha}|${r.turno}`));
  const available = [];
  const cur = new Date(today);
  while (cur <= maxDate) {
    const dateStr = cur.toISOString().split('T')[0];
    const shifts = getShiftsForDate(dateStr);
    for (const shift of shifts) {
      if (!booked.has(`${dateStr}|${shift.id}`)) {
        available.push({ fecha: dateStr, turno: shift.id, label: shift.label, horario: shift.horario });
      }
    }
    cur.setDate(cur.getDate() + 1);
  }
  res.json(available);
});

app.post('/api/reservas', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'No autorizado' });
  const { apartamento, fecha, turno, notas } = req.body;
  if (!apartamento || !fecha || !turno) return res.status(400).json({ error: 'Faltan campos requeridos' });
  if (req.session.isAdmin) {
    if (!APARTAMENTOS.includes(apartamento)) return res.status(400).json({ error: 'Apartamento invalido' });
  } else {
    if (apartamento !== req.session.user) return res.status(403).json({ error: 'Solo podés reservar a tu nombre' });
  }
  const validTurnos = ['matutino', 'vespertino'];
  if (!validTurnos.includes(turno)) return res.status(400).json({ error: 'Turno invalido' });

  const existente = queryOne('SELECT id FROM reservas WHERE fecha = ? AND turno = ?', [fecha, turno]);
  if (existente) return res.status(409).json({ error: 'Ese turno ya esta reservado' });

  db.run('INSERT INTO reservas (apartamento, fecha, turno, notas, estado) VALUES (?, ?, ?, ?, ?)',
    [apartamento, fecha, turno, notas || '', 'pendiente']);
  saveDb();
  const last = queryOne('SELECT last_insert_rowid() as id');
  res.json({ ok: true, id: last.id });
});

app.put('/api/reservas/:id/estado', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'No autorizado' });
  const { estado } = req.body;
  if (!['confirmada', 'rechazada', 'pendiente'].includes(estado)) return res.status(400).json({ error: 'Estado invalido' });
  if (!req.session.isAdmin) return res.status(403).json({ error: 'Solo el admin puede cambiar estados' });
  run('UPDATE reservas SET estado = ? WHERE id = ?', [estado, req.params.id]);
  res.json({ ok: true });
});

app.delete('/api/reservas/:id', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'No autorizado' });
  if (!req.session.isAdmin) return res.status(403).json({ error: 'Solo el admin puede eliminar reservas' });
  run('DELETE FROM reservas WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

app.get('/api/horarios', (req, res) => {
  res.json(SHIFT_SCHEDULES);
});

app.get('/api/apartamentos', (req, res) => {
  res.json(APARTAMENTOS);
});

app.get('/api/stats', (req, res) => {
  if (!req.session.user) return res.status(401).json({ error: 'No autorizado' });
  const total = queryOne('SELECT COUNT(*) as count FROM reservas WHERE estado != ?', ['rechazada']);
  const confirmadas = queryOne('SELECT COUNT(*) as count FROM reservas WHERE estado = ?', ['confirmada']);
  const pendientes = queryOne('SELECT COUNT(*) as count FROM reservas WHERE estado = ?', ['pendiente']);
  const mesActual = new Date().toISOString().slice(0, 7);
  const delMes = queryOne("SELECT COUNT(*) as count FROM reservas WHERE estado != 'rechazada' AND fecha LIKE ?", [mesActual + '%']);
  const topApts = queryAll("SELECT apartamento, COUNT(*) as count FROM reservas WHERE estado != 'rechazada' GROUP BY apartamento ORDER BY count DESC LIMIT 5");
  res.json({
    total: total.count,
    confirmadas: confirmadas.count,
    pendientes: pendientes.count,
    delMes: delMes.count,
    topApts
  });
});

async function start() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`\n====================================`);
    console.log(`  COVITV 2 - Sistema de Reservas`);
    console.log(`  http://localhost:${PORT}`);
    console.log(`====================================\n`);
  });
}

start();
