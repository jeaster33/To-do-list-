/* Data layer. Two interchangeable back-ends:
 *  - server:   the Node/Express API in server.js (polls every 5 s)
 *  - firebase: Firestore, real-time, no server needed (free hosting on GitHub Pages)
 * Both expose: subscribe(cb), saveMembers(names), addTask(data, by), updateTask(id, data, by), deleteTask(id)
 * cb receives { members, tasks, online, error }.
 */

export const STATUSES = ['upcoming', 'current', 'done'];
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
// Current categories first; the rest are kept so tasks saved under an old category can still be edited.
export const CATEGORIES = ['sage', 'globe', 'synergy', 'network', 'account', 'email', 'uzmacloud', 'other', 'exact', 'erp', 'hardware', 'software', 'printer'];

const now = () => new Date().toISOString();
const clean = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
}));

export function sanitizeTask(input, existing, by) {
  const base = existing || {};
  const status = oneOf(input.status, STATUSES, base.status || 'upcoming');
  const task = {
    id: base.id || uuid(),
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
    createdBy: base.createdBy || clean(by, 60),
    updatedAt: now(),
    updatedBy: clean(by, 60),
    completedAt: base.completedAt || null,
  };
  if (status === 'done' && !task.completedAt) task.completedAt = now();
  if (status !== 'done') task.completedAt = null;
  if (status === 'done' && !task.resolution) task.resolution = 'NA'; // every done task has a resolve method
  if (status !== 'upcoming') task.holdReason = '';
  return task;
}

export async function createStore() {
  const cfg = (window.APP_CONFIG && window.APP_CONFIG.firebase) || null;
  if (cfg && cfg.apiKey && cfg.projectId) return firebaseStore(cfg);
  return serverStore();
}

/* ---------------- Node server back-end ---------------- */
function serverStore() {
  const POLL_MS = 5000;
  let version = 0;
  let snapshot = { members: [], tasks: [], online: true, error: null };
  const listeners = [];
  const emit = () => listeners.forEach((cb) => cb(snapshot));

  async function api(path, options = {}) {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    if (res.status === 304) return null;
    if (!res.ok) {
      let msg = res.statusText;
      try { msg = (await res.json()).error || msg; } catch (_) { /* ignore */ }
      throw new Error(msg);
    }
    return res.status === 204 ? null : res.json();
  }

  async function poll(force = false) {
    try {
      const data = await api(`api/state?v=${force ? 0 : version}`);
      const wasOffline = !snapshot.online;
      if (data) {
        version = data.version;
        snapshot = { members: data.members, tasks: data.tasks, online: true, error: null };
        emit();
      } else if (wasOffline) {
        snapshot = { ...snapshot, online: true, error: null };
        emit();
      }
    } catch (err) {
      if (snapshot.online) { snapshot = { ...snapshot, online: false, error: null }; emit(); }
    }
  }

  return {
    mode: 'server',
    subscribe(cb) {
      listeners.push(cb);
      poll(true);
      setInterval(() => { if (!document.hidden) poll(); }, POLL_MS);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
      window.addEventListener('online', () => poll(true));
    },
    async saveMembers(names) { await api('api/members', { method: 'PUT', body: names }); await poll(true); },
    async addTask(data, by) { await api('api/tasks', { method: 'POST', body: { ...data, by } }); await poll(true); },
    async updateTask(id, data, by) { await api(`api/tasks/${id}`, { method: 'PUT', body: { ...data, by } }); await poll(true); },
    async deleteTask(id) { await api(`api/tasks/${id}`, { method: 'DELETE' }); await poll(true); },
  };
}

/* ---------------- Firebase Firestore back-end ---------------- */
async function firebaseStore(config) {
  const V = '10.14.1';
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
  const fs = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);

  const app = initializeApp(config);
  const db = fs.getFirestore(app);
  const tasksCol = fs.collection(db, 'tasks');
  const membersRef = fs.doc(db, 'meta', 'members');

  let snapshot = { members: [], tasks: [], online: true, error: null };
  const listeners = [];
  const emit = () => listeners.forEach((cb) => cb(snapshot));
  const fail = (err) => {
    const msg = /permission/i.test(err.message) ? 'Firestore rules block access. Publish the rules from firestore.rules.' : err.message;
    snapshot = { ...snapshot, online: false, error: msg };
    emit();
  };

  return {
    mode: 'firebase',
    subscribe(cb) {
      listeners.push(cb);
      fs.onSnapshot(membersRef, (snap) => {
        snapshot = { ...snapshot, members: snap.exists() ? (snap.data().names || []) : [], online: true, error: null };
        emit();
      }, fail);
      fs.onSnapshot(tasksCol, (snap) => {
        snapshot = { ...snapshot, tasks: snap.docs.map((d) => d.data()), online: true, error: null };
        emit();
      }, fail);
    },
    async saveMembers(names) {
      const list = [...new Set(names.map((n) => clean(n, 60)).filter(Boolean))].slice(0, 20);
      await fs.setDoc(membersRef, { names: list });
    },
    async addTask(data, by) {
      const task = sanitizeTask(data, null, by);
      if (!task.title) throw new Error('Title is required');
      await fs.setDoc(fs.doc(tasksCol, task.id), task);
    },
    async updateTask(id, data, by) {
      const existing = snapshot.tasks.find((t) => t.id === id);
      if (!existing) throw new Error('Task not found');
      const task = sanitizeTask(data, existing, by);
      if (!task.title) throw new Error('Title is required');
      await fs.setDoc(fs.doc(tasksCol, id), task);
    },
    async deleteTask(id) { await fs.deleteDoc(fs.doc(tasksCol, id)); },
  };
}
