/* ERP To-Do – front-end logic (vanilla JS, no build step) */
import { createStore } from './store.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const LABELS = {
  category: { sage: 'Sage', exact: 'Exact', network: 'Network', account: 'Account / access', email: 'Email', printer: 'Printer', erp: 'ERP', other: 'Other', hardware: 'Hardware', software: 'Software' }, // last two: labels for tasks created before the rename
  priority: { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' },
  status: { upcoming: 'Pending', current: 'Current', done: 'Done' },
};
const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };

const state = {
  members: [],
  tasks: [],
  tab: localStorage.getItem('tab') || 'current',
  assignee: localStorage.getItem('filterAssignee') || '',
  search: '',
  date: '',
  me: localStorage.getItem('me') || '',
  online: true,
  error: null,
};

let store;

// ---------- rendering ----------
function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
}

function dueClass(task) {
  if (!task.dueDate || task.status === 'done') return '';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const due = new Date(task.dueDate + 'T00:00:00');
  if (due < today) return 'overdue';
  if (due.getTime() === today.getTime()) return 'today';
  return '';
}

// A task matches the date filter if it is due, was added, or was completed on that day.
function matchesDate(task, day) {
  const toDay = (iso) => (iso ? iso.slice(0, 10) : '');
  const local = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  return toDay(task.dueDate) === day || local(task.createdAt) === day || local(task.completedAt) === day;
}

function visibleTasks(status) {
  const q = state.search.trim().toLowerCase();
  let list = state.tasks.filter((t) => t.status === status);
  if (state.assignee) list = list.filter((t) => t.assignee === state.assignee);
  if (state.date) list = list.filter((t) => matchesDate(t, state.date));
  if (q) {
    list = list.filter((t) => [t.title, t.details, t.requester, t.assignee, LABELS.category[t.category]]
      .some((v) => (v || '').toLowerCase().includes(q)));
  }
  if (status === 'done') {
    list.sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  } else {
    list.sort((a, b) => {
      const p = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (p) return p;
      if (a.dueDate !== b.dueDate) return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }
  return list;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

function renderCard(task) {
  const moveBtn = (status, label) => task.status === status ? null
    : el('button', { class: 'btn btn-sm', type: 'button', onclick: () => moveTask(task, status) }, label);

  return el('div', { class: `card prio-${task.priority} ${task.status === 'done' ? 'is-done' : ''}` },
    el('div', { class: 'card-head' },
      el('div', { class: 'card-title', onclick: () => openTaskDialog(task) }, task.title),
      task.assignee ? el('span', { class: 'avatar', title: task.assignee }, initials(task.assignee)) : null,
    ),
    task.details ? el('p', { class: 'card-details' }, task.details) : null,
    task.status === 'upcoming' && task.holdReason ? el('p', { class: 'hold-reason' }, `Reason: ${task.holdReason}`) : null,
    el('div', { class: 'meta' },
      el('span', { class: 'tag' }, LABELS.category[task.category] || task.category),
      el('span', { class: `tag prio-${task.priority}` }, LABELS.priority[task.priority]),
      task.assignee ? el('span', {}, `👤 ${task.assignee}`) : el('span', {}, 'Unassigned'),
      task.requester ? el('span', {}, `From: ${task.requester}`) : null,
      task.dueDate ? el('span', { class: `due ${dueClass(task)}` }, `Due ${fmtDate(task.dueDate)}`) : null,
      task.status === 'done' && task.completedAt ? el('span', {}, `Done ${fmtDate(task.completedAt)}`) : el('span', {}, `Added ${fmtDate(task.createdAt)}${task.createdBy ? ' by ' + task.createdBy : ''}`),
    ),
    el('div', { class: 'card-actions' },
      moveBtn('current', '▶ Start'),
      moveBtn('done', '✓ Done'),
      moveBtn('upcoming', '⏸ Pending'),
      el('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => openTaskDialog(task) }, 'Edit'),
    ),
  );
}

function render() {
  for (const s of Object.keys(LABELS.status)) {
    $(`#count-${s}`).textContent = state.tasks.filter((t) => t.status === s).length;
  }
  $$('.tab').forEach((b) => b.setAttribute('aria-selected', b.dataset.status === state.tab));

  const chips = $('#assigneeChips');
  chips.replaceChildren(
    el('button', { class: `chip ${state.assignee === '' ? 'active' : ''}`, type: 'button', onclick: () => setAssignee('') }, 'Everyone'),
    ...state.members.map((m) => el('button', { class: `chip ${state.assignee === m ? 'active' : ''}`, type: 'button', onclick: () => setAssignee(m) }, m)),
  );

  fillMemberSelect($('#meSelect'), state.me, 'Choose…');
  fillMemberSelect($('#assigneeSelect'), $('#assigneeSelect').value, 'Unassigned');

  const filtered = Boolean(state.search.trim() || state.assignee || state.date);
  for (const status of Object.keys(LABELS.status)) {
    const list = visibleTasks(status);
    $(`#list-${status}`).replaceChildren(...list.map(renderCard));
    $(`#colcount-${status}`).textContent = list.length;
    const empty = $(`#empty-${status}`);
    empty.hidden = list.length > 0;
    if (!list.length) {
      empty.textContent = state.error
        ? `Cannot load tasks: ${state.error}`
        : state.tasks.length === 0
          ? (state.members.length === 0
            ? 'No tasks yet. Tap + to add the first one. Tip: use the Team button to add your names so tasks can be assigned.'
            : 'No tasks yet. Tap + to add the first one.')
          : filtered ? `Nothing in “${LABELS.status[status]}” for this filter.` : `Nothing in “${LABELS.status[status]}”.`;
    }
  }
  $$('.column').forEach((c) => c.classList.toggle('active', c.dataset.status === state.tab));
  $('#dateClear').hidden = !state.date;

  const sync = $('#syncState');
  sync.textContent = state.online ? '● live' : '● offline';
  sync.title = state.error || (state.online ? 'Connected' : 'No connection');
  sync.classList.toggle('offline', !state.online);
}

function fillMemberSelect(select, selected, placeholder) {
  select.replaceChildren(
    el('option', { value: '' }, placeholder),
    ...state.members.map((m) => el('option', { value: m }, m)),
  );
  select.value = state.members.includes(selected) ? selected : '';
}

function setAssignee(name) {
  state.assignee = name;
  localStorage.setItem('filterAssignee', name);
  render();
}

// ---------- actions ----------
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2200);
}

async function moveTask(task, status) {
  const changes = { ...task, status };
  if (status === 'upcoming') {
    const reason = prompt('Why is this task pending?', task.holdReason || '');
    if (reason === null) return;
    if (!reason.trim()) { toast('A reason is required to mark a task as pending'); return; }
    changes.holdReason = reason.trim();
  }
  try {
    await store.updateTask(task.id, changes, state.me);
    toast(`Moved to ${LABELS.status[status]}`);
  } catch (err) { toast(`Error: ${err.message}`); }
}

const taskDialog = $('#taskDialog');
const taskForm = $('#taskForm');

function openTaskDialog(task, presetStatus) {
  taskForm.reset();
  $('#dialogTitle').textContent = task ? 'Edit task' : 'New task';
  $('#deleteBtn').hidden = !task;
  fillMemberSelect($('#assigneeSelect'), task ? task.assignee : state.me, 'Unassigned');
  taskForm.elements.id.value = task ? task.id : '';
  if (task) {
    for (const k of ['title', 'details', 'status', 'priority', 'category', 'requester', 'dueDate', 'holdReason']) {
      taskForm.elements[k].value = task[k] || '';
    }
  } else {
    const preset = presetStatus || state.tab;
    taskForm.elements.status.value = preset === 'done' ? 'current' : preset;
  }
  syncHoldReasonField();
  taskDialog.showModal();
  taskForm.elements.title.focus();
}

// Show the "Reason for pending" field only when the status is Pending, and require it then.
function syncHoldReasonField() {
  const onHold = taskForm.elements.status.value === 'upcoming';
  $('#holdReasonField').hidden = !onHold;
  taskForm.elements.holdReason.required = onHold;
}
taskForm.elements.status.addEventListener('change', syncHoldReasonField);

taskForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(taskForm).entries());
  try {
    if (data.id) await store.updateTask(data.id, data, state.me);
    else await store.addTask(data, state.me);
    taskDialog.close();
    toast(data.id ? 'Task updated' : 'Task added');
  } catch (err) { toast(`Error: ${err.message}`); }
});

$('#deleteBtn').addEventListener('click', async () => {
  const id = taskForm.elements.id.value;
  if (!id || !confirm('Delete this task permanently?')) return;
  try {
    await store.deleteTask(id);
    taskDialog.close();
    toast('Task deleted');
  } catch (err) { toast(`Error: ${err.message}`); }
});

$('#cancelBtn').addEventListener('click', () => taskDialog.close());
$('#addBtn').addEventListener('click', () => openTaskDialog(null));
$$('.column-add').forEach((b) => b.addEventListener('click', () => openTaskDialog(null, b.dataset.status)));

$('#dateFilter').addEventListener('change', (e) => { state.date = e.target.value; render(); });
$('#dateClear').addEventListener('click', () => { state.date = ''; $('#dateFilter').value = ''; render(); });

const teamDialog = $('#teamDialog');
const teamForm = $('#teamForm');
$('#teamBtn').addEventListener('click', () => {
  teamForm.elements.members.value = state.members.join('\n');
  teamDialog.showModal();
});
$('#teamCancelBtn').addEventListener('click', () => teamDialog.close());
teamForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const names = teamForm.elements.members.value.split('\n').map((s) => s.trim()).filter(Boolean);
  try {
    await store.saveMembers(names);
    teamDialog.close();
    toast('Team saved');
  } catch (err) { toast(`Error: ${err.message}`); }
});

$('#meSelect').addEventListener('change', (e) => {
  state.me = e.target.value;
  localStorage.setItem('me', state.me);
});

$$('.tab').forEach((b) => b.addEventListener('click', () => {
  state.tab = b.dataset.status;
  localStorage.setItem('tab', state.tab);
  render();
}));

$('#search').addEventListener('input', (e) => { state.search = e.target.value; render(); });

// ---------- boot ----------
async function boot() {
  try {
    store = await createStore();
  } catch (err) {
    state.online = false;
    state.error = `Could not start data store (${err.message})`;
    render();
    return;
  }
  store.subscribe(({ members, tasks, online, error }) => {
    state.members = members;
    state.tasks = tasks;
    state.online = online;
    state.error = error;
    render();
  });
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

boot();
