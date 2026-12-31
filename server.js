'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const STATUSES = ['upcoming', 'current', 'done'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
// Current categories first; the rest are kept so tasks saved under an old category can still be edited.
const CATEGORIES = ['sage', 'globe', 'synergy', 'network', 'account', 'email', 'uzmacloud', 'other', 'exact', 'erp', 'hardware', 'software', 'printer'];

// ---------- tiny JSON "database" ----------
let db = { version: 1, members: [], tasks: [] };

function loadDb() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      db = {
        version: Number(parsed.version) || 1,
        members: Array.isArray(parsed.members) ? parsed.members : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      };
    }
  } catch (err) {
    console.error('Could not read db.json, starting empty:', err.message);
  }
}

let saveTimer = null;
function saveDb() {
  // Debounce writes a little; write atomically via temp file + rename.
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DB_FILE);
  }, 50);
}

function bump() {
  db.version += 1;
  saveDb();
}

// ---------- helpers ----------
const now = () => new Date().toISOString();
const clean = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);

function sanitizeTask(input, existing) {
  const base = existing || {};
  const status = oneOf(input.status, STATUSES, base.status || 'upcoming');
  const task = {
    id: base.id || crypto.randomUUID(),
    title: clean(input.title, 200) || base.title || '',
    details: input.details !== undefined ? clean(input.details, 4000) : base.details || '',
    category: oneOf(input.category, CATEGORIES, base.category || 'other'),
    priority: oneOf(input.priority, PRIORITIES, base.priority || 'normal'),
    status,
    assignee: input.assignee !== undefined ? clean(input.assignee, 60) : base.assignee || '',
    requester: input.requester !== undefined ? clean(input.requester, 120) : base.requester || '',
    dueDate: input.dueDate !== undefined ? clean(input.dueDate, 10) : base.dueDate || '',
    holdReason: input.holdReason !== undefined ? clean(input.holdReason, 500) : base.holdReason || '',
    resolution: input.resolution !== undefined ? clean(input.resolution, 2000) : base.resolution || '',
    createdAt: base.createdAt || now(),
    createdBy: base.createdBy || clean(input.by, 60),
    updatedAt: now(),
    updatedBy: clean(input.by, 60),
    completedAt: base.completedAt || null,
  };
  if (status === 'done' && !task.completedAt) task.completedAt = now();
  if (status !== 'done') task.completedAt = null;
  if (status === 'done' && !task.resolution) task.resolution = 'NA'; // every done task has a resolve method
  if (status !== 'upcoming') task.holdReason = '';
  return task;
}

// ---------- app ----------
const app = express();
app.use(express.json({ limit: '200kb' }));
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});

// Full state (members + tasks). Clients poll this with ?v=<version> to detect changes.
app.get('/api/state', (req, res) => {
  const clientVersion = Number(req.query.v);
  if (clientVersion && clientVersion === db.version) return res.status(304).end();
  res.json(db);
});

// Members
app.get('/api/members', (req, res) => res.json(db.members));

app.put('/api/members', (req, res) => {
  const list = Array.isArray(req.body) ? req.body : [];
  const names = [...new Set(list.map((n) => clean(n, 60)).filter(Boolean))].slice(0, 20);
  db.members = names;
  bump();
  res.json(db.members);
});

// Tasks
app.get('/api/tasks', (req, res) => res.json(db.tasks));

app.post('/api/tasks', (req, res) => {
  const task = sanitizeTask(req.body || {});
  if (!task.title) return res.status(400).json({ error: 'Title is required' });
  db.tasks.unshift(task);
  bump();
  res.status(201).json(task);
});

app.put('/api/tasks/:id', (req, res) => {
  const idx = db.tasks.findIndex((t) => t.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Task not found' });
  const task = sanitizeTask(req.body || {}, db.tasks[idx]);
  if (!task.title) return res.status(400).json({ error: 'Title is required' });
  db.tasks[idx] = task;
  bump();
  res.json(task);
});

app.delete('/api/tasks/:id', (req, res) => {
  const before = db.tasks.length;
  db.tasks = db.tasks.filter((t) => t.id !== req.params.id);
  if (db.tasks.length === before) return res.status(404).json({ error: 'Task not found' });
  bump();
  res.status(204).end();
});

app.get('/api/health', (req, res) => res.json({ ok: true, version: db.version }));

// Static front-end (the PWA)
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

loadDb();
app.listen(PORT, () => {
  console.log(`ERP To-Do running on http://localhost:${PORT}`);
});
