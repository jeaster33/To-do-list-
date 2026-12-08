/* IT Support To-Do – front-end logic (vanilla JS, no build step) */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const LABELS = {
    category: { hardware: 'Hardware', software: 'Software', network: 'Network', account: 'Account / access', email: 'Email', printer: 'Printer', erp: 'ERP', other: 'Other' },
    priority: { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' },
    status: { upcoming: 'Upcoming', current: 'Current', done: 'Done' },
  };
  const PRIORITY_RANK = { urgent: 0, high: 1, normal: 2, low: 3 };
  const POLL_MS = 5000;

  const state = {
    version: 0,
    members: [],
    tasks: [],
    tab: localStorage.getItem('tab') || 'current',
    assignee: localStorage.getItem('filterAssignee') || '',
    search: '',
    me: localStorage.getItem('me') || '',
    online: true,
  };

  // ---------- API ----------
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

  async function refresh(force = false) {
    try {
      const data = await api(`/api/state?v=${force ? 0 : state.version}`);
      setOnline(true);
      if (data) {
        state.version = data.version;
        state.members = data.members;
        state.tasks = data.tasks;
        render();
      }
    } catch (err) {
      setOnline(false);
    }
  }

  function setOnline(on) {
    if (state.online === on) return;
    state.online = on;
    const el = $('#syncState');
    el.textContent = on ? '● live' : '● offline';
    el.classList.toggle('offline', !on);
  }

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

  function visibleTasks() {
    const q = state.search.trim().toLowerCase();
    let list = state.tasks.filter((t) => t.status === state.tab);
    if (state.assignee) list = list.filter((t) => t.assignee === state.assignee);
    if (q) {
      list = list.filter((t) => [t.title, t.details, t.requester, t.assignee, LABELS.category[t.category]]
        .some((v) => (v || '').toLowerCase().includes(q)));
    }
    if (state.tab === 'done') {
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
        moveBtn('upcoming', '↺ Upcoming'),
        el('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => openTaskDialog(task) }, 'Edit'),
      ),
    );
  }

  function render() {
    // tab counts
    for (const s of Object.keys(LABELS.status)) {
      $(`#count-${s}`).textContent = state.tasks.filter((t) => t.status === s).length;
    }
    $$('.tab').forEach((b) => b.setAttribute('aria-selected', b.dataset.status === state.tab));

    // assignee chips
    const chips = $('#assigneeChips');
    chips.replaceChildren(
      el('button', { class: `chip ${state.assignee === '' ? 'active' : ''}`, type: 'button', onclick: () => setAssignee('') }, 'Everyone'),
      ...state.members.map((m) => el('button', { class: `chip ${state.assignee === m ? 'active' : ''}`, type: 'button', onclick: () => setAssignee(m) }, m)),
    );

    // "working as" select + assignee select
    fillMemberSelect($('#meSelect'), state.me, 'Choose…');
    fillMemberSelect($('#assigneeSelect'), $('#assigneeSelect').value, 'Unassigned');

    // list
    const list = visibleTasks();
    $('#list').replaceChildren(...list.map(renderCard));
    const empty = $('#empty');
    empty.hidden = list.length > 0;
    if (!list.length) {
      empty.textContent = state.tasks.length === 0
        ? (state.members.length === 0
          ? 'No tasks yet. Tap + to add the first one. Tip: use the Team button to add your names so tasks can be assigned.'
          : 'No tasks yet. Tap + to add the first one.')
        : `Nothing in “${LABELS.status[state.tab]}” for this filter.`;
    }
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
    try {
      await api(`/api/tasks/${task.id}`, { method: 'PUT', body: { ...task, status, by: state.me } });
      toast(`Moved to ${LABELS.status[status]}`);
      await refresh(true);
    } catch (err) { toast(`Error: ${err.message}`); }
  }

  const taskDialog = $('#taskDialog');
  const taskForm = $('#taskForm');

  function openTaskDialog(task) {
    taskForm.reset();
    $('#dialogTitle').textContent = task ? 'Edit task' : 'New task';
    $('#deleteBtn').hidden = !task;
    fillMemberSelect($('#assigneeSelect'), task ? task.assignee : state.me, 'Unassigned');
    taskForm.elements.id.value = task ? task.id : '';
    if (task) {
      for (const k of ['title', 'details', 'status', 'priority', 'category', 'requester', 'dueDate']) {
        taskForm.elements[k].value = task[k] || '';
      }
    } else {
      taskForm.elements.status.value = state.tab === 'done' ? 'upcoming' : state.tab;
    }
    taskDialog.showModal();
    taskForm.elements.title.focus();
  }

  taskForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(taskForm).entries());
    data.by = state.me;
    try {
      if (data.id) await api(`/api/tasks/${data.id}`, { method: 'PUT', body: data });
      else await api('/api/tasks', { method: 'POST', body: data });
      taskDialog.close();
      toast(data.id ? 'Task updated' : 'Task added');
      await refresh(true);
    } catch (err) { toast(`Error: ${err.message}`); }
  });

  $('#deleteBtn').addEventListener('click', async () => {
    const id = taskForm.elements.id.value;
    if (!id || !confirm('Delete this task permanently?')) return;
    try {
      await api(`/api/tasks/${id}`, { method: 'DELETE' });
      taskDialog.close();
      toast('Task deleted');
      await refresh(true);
    } catch (err) { toast(`Error: ${err.message}`); }
  });

  $('#cancelBtn').addEventListener('click', () => taskDialog.close());
  $('#addBtn').addEventListener('click', () => openTaskDialog(null));

  // team dialog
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
      await api('/api/members', { method: 'PUT', body: names });
      teamDialog.close();
      toast('Team saved');
      await refresh(true);
      if (!state.me && state.members.length) $('#meSelect').focus();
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
    await refresh(true);
    setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    window.addEventListener('online', () => refresh(true));
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  boot();
})();
