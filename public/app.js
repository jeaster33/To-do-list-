/* ERP To-Do – front-end logic (vanilla JS, no build step) */
import { createStore } from './store.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const LABELS = {
  category: { sage: 'Sage', globe: 'Globe', synergy: 'Synergy', network: 'Network', account: 'Account / access', email: 'Email', uzmacloud: 'Uzmacloud', other: 'Other',
    exact: 'Exact', erp: 'ERP', hardware: 'Hardware', software: 'Software', printer: 'Printer' }, // second line: labels for tasks created before the category list changed
  priority: { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' },
  status: { upcoming: 'Pending', current: 'Current', done: 'Done' },
};
const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };

const state = {
  members: [],
  tasks: [],
  view: localStorage.getItem('view') || 'current', // current | upcoming | done | board (board is web only)
  assignee: localStorage.getItem('filterAssignee') || '',
  search: '',
  category: '',
  dateFrom: '',
  dateTo: '',
  expandedId: null, // task whose action buttons are shown
  me: localStorage.getItem('me') || '',
  online: true,
  error: null,
};

let store;

// ---------- rendering ----------
function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
}

// Each team member gets their own avatar colour (by position in the team list, so the first
// few members always get distinct colours; names outside the list fall back to a name hash).
const AVATAR_COLORS = ['#3182BC', '#E07A5F', '#6A994E', '#9B5DE5', '#F2A541', '#2A9D8F', '#D6457A', '#577590'];
function avatarColor(name) {
  let i = state.members.indexOf(name);
  if (i < 0) { i = 0; for (const ch of name) i = (i * 31 + ch.charCodeAt(0)) >>> 0; }
  return AVATAR_COLORS[i % AVATAR_COLORS.length];
}
const avatar = (name, extra = {}) => el('span', { class: 'avatar avatar-member', style: `background:${avatarColor(name)}`, ...extra }, initials(name));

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

// A task matches the date filter if its due, added or completed date falls inside the chosen range.
function matchesDate(task, from, to) {
  const local = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const inRange = (day) => Boolean(day) && (!from || day >= from) && (!to || day <= to);
  return inRange(task.dueDate ? task.dueDate.slice(0, 10) : '') || inRange(local(task.createdAt)) || inRange(local(task.completedAt));
}

function visibleTasks(status) {
  const q = state.search.trim().toLowerCase();
  let list = state.tasks.filter((t) => t.status === status);
  if (state.assignee) list = list.filter((t) => t.assignee === state.assignee);
  if (state.category) list = list.filter((t) => t.category === state.category);
  if (state.dateFrom || state.dateTo) list = list.filter((t) => matchesDate(t, state.dateFrom, state.dateTo));
  if (q) {
    list = list.filter((t) => [t.title, t.details, t.requester, t.assignee, LABELS.category[t.category], t.status === 'done' ? t.resolution : '']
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
  const done = task.status === 'done';
  const expanded = state.expandedId === task.id;

  return el('div', {
    class: `card prio-${task.priority} ${done ? 'is-done' : ''} ${expanded ? 'expanded' : ''}`,
    title: expanded ? '' : 'Click to show actions',
    onclick: (e) => {
      if (e.target.closest('button')) return; // buttons inside the card do their own thing
      state.expandedId = expanded ? null : task.id;
      render();
    },
  },
    el('div', { class: 'card-body' },
    el('div', { class: 'card-head' },
      el('div', { class: 'card-title-wrap' },
        el('span', { class: 'tag tag-category' }, LABELS.category[task.category] || task.category),
        el('div', { class: 'card-title' }, task.title),
      ),
      task.assignee ? avatar(task.assignee, { title: task.assignee }) : null,
    ),
    task.details ? el('p', { class: 'card-details' }, task.details) : null,
    task.status === 'upcoming' && task.holdReason ? el('p', { class: 'hold-reason' }, `Reason: ${task.holdReason}`) : null,
    done ? el('p', { class: 'hold-reason resolution only-expanded' }, `Resolve method: ${task.resolution || 'NA'}`) : null,
    // Priority, assignee, requester and "added by" are details: shown only when the card is expanded.
    el('div', { class: `meta ${!expanded && !task.dueDate && !(task.status === 'done' && task.completedAt) ? 'meta-empty' : ''}` },
      el('span', { class: `tag prio-${task.priority} only-expanded` }, LABELS.priority[task.priority]),
      el('span', { class: 'only-expanded' }, task.assignee ? `👤 ${task.assignee}` : 'Unassigned'),
      task.requester ? el('span', { class: 'only-expanded' }, `From: ${task.requester}`) : null,
      task.dueDate ? el('span', { class: `due ${dueClass(task)}` }, `Due ${fmtDate(task.dueDate)}`) : null,
      task.status === 'done' && task.completedAt
        ? el('span', {}, `Done ${fmtDate(task.completedAt)}`)
        : el('span', { class: 'only-expanded' }, `Added ${fmtDate(task.createdAt)}${task.createdBy ? ' by ' + task.createdBy : ''}`),
    ),
    el('div', { class: 'card-actions' },
      moveBtn('current', '▶ Start'),
      moveBtn('done', '✓ Done'),
      moveBtn('upcoming', '⏸ Pending'),
      el('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => openTaskDialog(task) }, 'Edit'),
    ),
    ),
  );
}

const isPhone = () => window.matchMedia('(max-width: 899px)').matches;
// On phones there is no board view; show the Current list instead.
const activeStatus = () => (state.view === 'board' && isPhone() ? 'current' : state.view);

function render() {
  for (const s of Object.keys(LABELS.status)) {
    $(`#count-${s}`).textContent = state.tasks.filter((t) => t.status === s).length;
  }
  const selected = isPhone() ? activeStatus() : state.view;
  $$('.nav-item').forEach((b) => b.setAttribute('aria-selected', b.dataset.view === selected));
  document.body.classList.toggle('view-board', state.view === 'board');

  const chips = $('#assigneeChips');
  chips.replaceChildren(
    el('button', { class: `chip ${state.assignee === '' ? 'active' : ''}`, type: 'button', onclick: () => setAssignee('') },
      el('span', { class: 'avatar' }, '∗'), el('span', { class: 'chip-label' }, 'Everyone')),
    ...state.members.map((m) => el('button', { class: `chip ${state.assignee === m ? 'active' : ''}`, type: 'button', onclick: () => setAssignee(m) },
      avatar(m), el('span', { class: 'chip-label' }, m))),
  );

  fillMemberSelect($('#meSelect'), state.me, 'Choose…');
  fillMemberSelect($('#assigneeSelect'), $('#assigneeSelect').value, 'Unassigned');

  const filtered = Boolean(state.search.trim() || state.assignee || state.category || state.dateFrom || state.dateTo);
  for (const status of Object.keys(LABELS.status)) {
    const list = visibleTasks(status);
    $(`#list-${status}`).replaceChildren(...list.map(renderCard));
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
  $$('.column').forEach((c) => c.classList.toggle('active', c.dataset.status === activeStatus()));
  renderCategoryFilter();
  const dateActive = Boolean(state.dateFrom || state.dateTo);
  $('#dateDot').hidden = !dateActive;
  $('#dateBtn').classList.toggle('active', dateActive);
  $('#dateBtn').title = dateActive
    ? `Showing ${state.dateFrom ? 'from ' + fmtDate(state.dateFrom) : ''}${state.dateFrom && state.dateTo ? ' ' : ''}${state.dateTo ? 'to ' + fmtDate(state.dateTo) : ''}`
    : 'Filter by date range';

  const sync = $('#syncState');
  sync.textContent = state.online ? '● live' : '● offline';
  sync.title = state.error || (state.online ? 'Connected' : 'No connection');
  sync.classList.toggle('offline', !state.online);
}

// The choices come from the task form's category list, plus any old categories still used by a task.
function renderCategoryFilter() {
  const current = [...$('#taskForm').elements.category.options].filter((o) => !o.dataset.legacy).map((o) => o.value);
  const old = [...new Set(state.tasks.map((t) => t.category))].filter((c) => c && !current.includes(c));
  if (state.category && ![...current, ...old].includes(state.category)) old.push(state.category);
  const choices = [
    ['', 'All categories'],
    ...current.map((c) => [c, LABELS.category[c] || c]),
    ...old.map((c) => [c, `${LABELS.category[c] || c} (old)`]),
  ];
  // web: dropdown in the sidebar
  const select = $('#categorySelect');
  select.replaceChildren(...choices.map(([value, label]) => el('option', { value }, label)));
  select.value = state.category;
  select.classList.toggle('active', Boolean(state.category));
  // phones: tag button with a pop-up list
  $('#categoryOptions').replaceChildren(...choices.map(([value, label]) => el('button', {
    class: 'theme-option', type: 'button', 'aria-pressed': String(state.category === value),
    onclick: () => { toggleCategoryPop(false); setCategory(value); },
  }, label)));
  $('#categoryDot').hidden = !state.category;
  $('#categoryBtn').classList.toggle('active', Boolean(state.category));
  $('#categoryBtn').title = state.category ? `Showing ${LABELS.category[state.category] || state.category}` : 'Filter by category';
}

function setCategory(value) {
  state.category = value;
  render();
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
  if (status === 'done') { openResolveDialog(task); return; }
  const changes = { status };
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

// Marking a task done always asks how it was resolved; "NA" is filled in for when there is nothing to say.
const resolveDialog = $('#resolveDialog');
const resolveForm = $('#resolveForm');
let resolvingId = null;
function openResolveDialog(task) {
  resolvingId = task.id;
  $('#resolveTaskTitle').textContent = task.title;
  const field = resolveForm.elements.resolution;
  field.value = task.resolution || 'NA';
  resolveDialog.showModal();
  field.focus();
  field.select(); // typing replaces the default
}
$('#resolveCancelBtn').addEventListener('click', () => resolveDialog.close());
resolveForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const resolution = resolveForm.elements.resolution.value.trim() || 'NA';
  try {
    await store.updateTask(resolvingId, { status: 'done', resolution }, state.me);
    resolveDialog.close();
    toast(`Moved to ${LABELS.status.done}`);
  } catch (err) { toast(`Error: ${err.message}`); }
});

const taskDialog = $('#taskDialog');
const taskForm = $('#taskForm');

function openTaskDialog(task, presetStatus) {
  taskForm.reset();
  $('#dialogTitle').textContent = task ? 'Edit task' : 'New task';
  $('#deleteBtn').hidden = !task;
  fillMemberSelect($('#assigneeSelect'), task ? task.assignee : state.me, 'Unassigned');
  taskForm.elements.id.value = task ? task.id : '';
  const catSelect = taskForm.elements.category;
  catSelect.querySelectorAll('option[data-legacy]').forEach((o) => o.remove());
  if (task) {
    // A task saved under a category that no longer exists keeps it in the dropdown until the user picks another.
    if (task.category && ![...catSelect.options].some((o) => o.value === task.category)) {
      catSelect.append(el('option', { value: task.category, 'data-legacy': '1' }, `${LABELS.category[task.category] || task.category} (old)`));
    }
    for (const k of ['title', 'details', 'status', 'priority', 'category', 'requester', 'dueDate', 'holdReason']) {
      taskForm.elements[k].value = task[k] || '';
    }
  } else {
    const preset = presetStatus || (state.view === 'board' ? 'current' : state.view);
    taskForm.elements.status.value = preset === 'done' ? 'current' : preset;
  }
  taskForm.elements.resolution.value = (task && task.resolution) || 'NA';
  syncStatusFields();
  taskDialog.showModal();
  taskForm.elements.title.focus();
}

// "Reason for pending" shows (and is required) only for Pending; "Resolve method" shows only for Done.
function syncStatusFields() {
  const onHold = taskForm.elements.status.value === 'upcoming';
  $('#holdReasonField').hidden = !onHold;
  taskForm.elements.holdReason.required = onHold;
  const isDone = taskForm.elements.status.value === 'done';
  $('#resolutionField').hidden = !isDone;
  taskForm.elements.resolution.disabled = !isDone; // disabled = not submitted
}
taskForm.elements.status.addEventListener('change', syncStatusFields);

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
$$('.add-row').forEach((b) => b.addEventListener('click', () => openTaskDialog(null, b.dataset.status)));

$('#categorySelect').addEventListener('change', (e) => setCategory(e.target.value));
const categoryPop = $('#categoryPop');
function toggleCategoryPop(open) {
  categoryPop.hidden = !open;
  $('#categoryBtn').setAttribute('aria-expanded', String(open));
}
$('#categoryBtn').addEventListener('click', () => toggleCategoryPop(categoryPop.hidden));
document.addEventListener('click', (e) => {
  if (!categoryPop.hidden && !e.target.closest('.category-filter')) toggleCategoryPop(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !categoryPop.hidden) toggleCategoryPop(false); });

const datePop = $('#datePop');
function toggleDatePop(open) {
  datePop.hidden = !open;
  $('#dateBtn').setAttribute('aria-expanded', String(open));
  if (open) {
    $('#dateFrom').value = state.dateFrom;
    $('#dateTo').value = state.dateTo;
    $('#dateFrom').focus();
  }
}
$('#dateBtn').addEventListener('click', () => toggleDatePop(datePop.hidden));
$('#dateApply').addEventListener('click', () => {
  let from = $('#dateFrom').value, to = $('#dateTo').value;
  if (from && to && from > to) [from, to] = [to, from];
  state.dateFrom = from; state.dateTo = to;
  toggleDatePop(false);
  render();
});
$('#dateClear').addEventListener('click', () => {
  state.dateFrom = ''; state.dateTo = '';
  $('#dateFrom').value = ''; $('#dateTo').value = '';
  toggleDatePop(false);
  render();
});
document.addEventListener('click', (e) => {
  if (!datePop.hidden && !e.target.closest('.date-filter')) toggleDatePop(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !datePop.hidden) toggleDatePop(false); });

// ---------- theme colour (saved per device) ----------
const THEME_COLORS = { teal: '#74CBCD', pink: '#F2BDD2', dark: '#0F4A78' };
const themePop = $('#themePop');
function applyTheme(name) {
  const theme = THEME_COLORS[name] ? name : 'teal';
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('theme', theme);
  $('meta[name="theme-color"]').content = THEME_COLORS[theme];
  $$('.theme-option').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === theme)));
}
function toggleThemePop(open) {
  themePop.hidden = !open;
  $('#themeBtn').setAttribute('aria-expanded', String(open));
}
$('#themeBtn').addEventListener('click', () => toggleThemePop(themePop.hidden));
$$('.theme-option').forEach((b) => b.addEventListener('click', () => { applyTheme(b.dataset.theme); toggleThemePop(false); }));
document.addEventListener('click', (e) => {
  if (!themePop.hidden && !e.target.closest('.theme-picker')) toggleThemePop(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !themePop.hidden) toggleThemePop(false); });
applyTheme(localStorage.getItem('theme') || 'teal');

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

$$('.nav-item').forEach((b) => b.addEventListener('click', () => {
  state.view = b.dataset.view;
  localStorage.setItem('view', state.view);
  render();
}));
window.matchMedia('(max-width: 899px)').addEventListener('change', () => render());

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
