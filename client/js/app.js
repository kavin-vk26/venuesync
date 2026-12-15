'use strict';
// API base URL - local development talks to the server started by `npm run dev`;
// any deployed origin uses the Render backend. Netlify and localhost both work from one checkout.
const API = (/^(localhost|127\.0\.0\.1)$/.test(location.hostname))
  ? 'http://localhost:5000/api'
  : 'https://venuesync-api.onrender.com/api';

// ── SVG icon library — no emoji, no font dependency ───────────────────────────
const ICON = {
  dashboard:   `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>`,
  events:      `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
  newEvent:    `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`,
  calendar:    `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
  spaces:      `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  resources:   `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14"/></svg>`,
  allocations: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
  users:       `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  public:      `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
  bell:        `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`,
  logout:      `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  venue:       `<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
};

// ── Token management ──────────────────────────────────────────────────────────
const Auth = {
  get token()        { return localStorage.getItem('accessToken'); },
  get refreshToken() { return localStorage.getItem('refreshToken'); },
  get user()         { try { return JSON.parse(localStorage.getItem('user')); } catch { return null; } },
  save(data) {
    localStorage.setItem('accessToken',  data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);
    if (data.user) localStorage.setItem('user', JSON.stringify(data.user));
  },
  clear() { ['accessToken','refreshToken','user'].forEach(k => localStorage.removeItem(k)); },
  isLoggedIn() { return !!this.token; },
  requireAuth() {
    if (!this.isLoggedIn()) { window.location.href = '/pages/login.html'; return false; }
    return true;
  },
  hasRole(...roles) { return roles.includes(this.user?.role); },
  redirectToDashboard() {
    const role = this.user?.role;
    if (role === 'admin' || role === 'operations_manager') window.location.href = '/pages/dashboard.html';
    else window.location.href = '/pages/organiser-dashboard.html';
  },
};

// ── API fetch wrapper ─────────────────────────────────────────────────────────
async function apiFetch(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (Auth.token) headers['Authorization'] = `Bearer ${Auth.token}`;
  let res = await fetch(`${API}${path}`, { ...options, headers });
  if (res.status === 401 && Auth.refreshToken) {
    const r = await fetch(`${API}/auth/refresh`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: Auth.refreshToken }),
    });
    if (r.ok) {
      const data = await r.json();
      Auth.save(data.data);
      headers['Authorization'] = `Bearer ${Auth.token}`;
      res = await fetch(`${API}${path}`, { ...options, headers });
    } else {
      Auth.clear();
      window.location.href = '/pages/login.html';
      return;
    }
  }
  const json = await res.json();
  if (!json.success) throw Object.assign(new Error(json.message || 'Request failed'), { status: res.status, details: json.details });
  return json.data;
}

// ── Sidebar ───────────────────────────────────────────────────────────────────
function renderSidebar() {
  const user = Auth.user;
  if (!user) return;

  const allLinks = [
    { section: 'Overview' },
    { href: '/pages/dashboard.html',           icon: 'dashboard',   label: 'Dashboard',       roles: ['admin','operations_manager'] },
    { href: '/pages/organiser-dashboard.html', icon: 'dashboard',   label: 'My Dashboard',    roles: ['organiser'] },
    { section: 'Events' },
    { href: '/pages/events.html',              icon: 'events',      label: 'All Events',      roles: ['admin','operations_manager'] },
    { href: '/pages/events.html',              icon: 'events',      label: 'My Events',       roles: ['organiser'] },
    { href: '/pages/new-event.html',           icon: 'newEvent',    label: 'New Request',     roles: ['organiser'] },
    { href: '/pages/calendar.html',            icon: 'calendar',    label: 'Calendar',        roles: ['admin','operations_manager','organiser'] },
    { section: 'Venue' },
    { href: '/pages/spaces.html',              icon: 'spaces',      label: 'Spaces',          roles: ['admin','operations_manager'] },
    { href: '/pages/resources.html',           icon: 'resources',   label: 'Resources',       roles: ['admin','operations_manager'] },
    { section: 'Admin' },
    { href: '/pages/allocations.html',         icon: 'allocations', label: 'Area Allocations',roles: ['admin'] },
    { href: '/pages/users.html',               icon: 'users',       label: 'Users',           roles: ['admin'] },
    { section: 'Public' },
    { href: '/pages/public.html',              icon: 'public',      label: 'Public Page',     roles: ['admin','operations_manager','organiser'] },
  ];

  const roleLabel = { admin: 'Admin', operations_manager: 'Ops Manager', organiser: 'Organiser' };
  const initials  = (user.name || 'U').split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase();
  const curPage   = window.location.pathname.split('/').pop();

  let navHtml = '';
  let lastSection = null;
  for (const link of allLinks) {
    if (link.section !== undefined) { lastSection = link.section; continue; }
    if (!link.roles.includes(user.role)) continue;
    if (lastSection) {
      navHtml += `<div class="sidebar-section-label">${lastSection}</div>`;
      lastSection = null;
    }
    const active = curPage === link.href.split('/').pop() ? 'active' : '';
    navHtml += `<a href="${link.href}" class="${active}">
      <span class="nav-icon">${ICON[link.icon] || ''}</span>${escHtml(link.label)}</a>`;
  }

  document.getElementById('sidebar').innerHTML = `
    <div class="sidebar-logo">
      <div class="logo-icon">${ICON.venue}</div>
      <div class="logo-text">Venue<span>Sync</span></div>
    </div>
    <nav>${navHtml}</nav>
    <div class="sidebar-bottom">
      <div class="sidebar-user-card">
        <div class="sidebar-avatar">${escHtml(initials)}</div>
        <div class="sidebar-user-info">
          <div class="sidebar-user-name">${escHtml(user.name)}</div>
          <div class="sidebar-user-role"><span class="role-pill ${user.role}">${roleLabel[user.role] || user.role}</span></div>
        </div>
      </div>
      <button class="btn btn-ghost btn-sm" data-action="logout" style="width:100%;justify-content:center;gap:6px">
        ${ICON.logout} Sign out
      </button>
    </div>`;

  document.getElementById('sidebar').addEventListener('click', e => {
    if (e.target.closest('[data-action="logout"]')) logout();
  });
}

// ── Topbar ────────────────────────────────────────────────────────────────────
function renderTopbar(title, subtitle, actionsHtml = '') {
  const el = document.getElementById('topbar');
  if (!el) return;
  el.innerHTML = `
    <div class="topbar-left">
      <div>
        <div class="topbar-title">${escHtml(title)}</div>
        ${subtitle ? `<div class="topbar-sub">${escHtml(subtitle)}</div>` : ''}
      </div>
    </div>
    <div class="topbar-right">
      ${actionsHtml}
      <button class="notif-bell" id="notifBell" title="Notifications" type="button">
        ${ICON.bell}<span class="notif-badge" id="notifCount" style="display:none">0</span>
      </button>
    </div>`;
  loadNotifCount();
}

// Single global listener — set once, never stacked
document.addEventListener('click', function(e) {
  const bell = e.target.closest('#notifBell');
  if (bell) { e.stopPropagation(); toggleNotifPanel(); }
});

async function loadNotifCount() {
  if (!Auth.isLoggedIn()) return;
  try {
    const d = await apiFetch('/notifications');
    const badge = document.getElementById('notifCount');
    if (badge && d.unread_count > 0) {
      badge.textContent = d.unread_count > 9 ? '9+' : d.unread_count;
      badge.style.display = 'inline-flex';
    }
  } catch {}
}

async function toggleNotifPanel() {
  let panel = document.getElementById('notifPanel');
  if (panel) { panel.remove(); return; }

  panel = document.createElement('div');
  panel.id = 'notifPanel';
  panel.className = 'notif-panel';
  panel.innerHTML =
    '<div style="padding:12px 16px;font-weight:600;font-size:13px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">' +
      'Notifications' +
      '<button id="markAllReadBtn" style="background:none;border:none;color:var(--accent);cursor:pointer;font-size:11px;font-family:inherit">Mark all read</button>' +
    '</div>' +
    '<div id="notifList"><div class="loading" style="margin:16px"></div></div>';

  document.body.appendChild(panel);

  panel.querySelector('#markAllReadBtn').addEventListener('click', markAllRead);

  try {
    const d = await apiFetch('/notifications');
    const listEl = panel.querySelector('#notifList');
    if (!listEl) return;
    if (!d.notifications.length) {
      listEl.innerHTML = '<div style="padding:24px;text-align:center;color:var(--muted);font-size:12px">No notifications</div>';
    } else {
      listEl.innerHTML = d.notifications.map(function(n) {
        return '<div class="notif-item ' + (n.is_read ? '' : 'unread') + '" data-notif="' + n.id + '" data-event="' + (n.event_id || '') + '">' +
          '<div style="font-weight:' + (n.is_read ? '400' : '600') + ';font-size:12px">' + escHtml(n.title) + '</div>' +
          '<div style="font-size:11px;color:var(--muted);margin-top:2px">' + escHtml(n.message) + '</div>' +
          '<div style="font-size:10px;color:var(--muted);margin-top:4px">' + fmtDate(n.created_at) + '</div>' +
        '</div>';
      }).join('');
      listEl.addEventListener('click', function(e) {
        const item = e.target.closest('[data-notif]');
        if (item) readNotif(item.dataset.notif, item.dataset.event);
      });
    }
  } catch (e) {
    const listEl = panel.querySelector('#notifList');
    if (listEl) listEl.innerHTML = '<div style="padding:16px;color:var(--danger);font-size:12px">Could not load notifications</div>';
  }

  // Close on outside click
  setTimeout(function() {
    document.addEventListener('click', function handler(e) {
      if (!panel.contains(e.target) && !e.target.closest('#notifBell')) {
        panel.remove();
        document.removeEventListener('click', handler);
      }
    });
  }, 100);
}

async function readNotif(id, eventId) {
  try { await apiFetch('/notifications/' + id + '/read', { method: 'PATCH', body: '{}' }); } catch {}
  document.getElementById('notifPanel')?.remove();
  if (eventId) window.location.href = '/pages/event-detail.html?id=' + eventId;
}

async function markAllRead() {
  try { await apiFetch('/notifications/read-all', { method: 'PATCH', body: JSON.stringify({ all: true }) }); } catch {}
  document.getElementById('notifPanel')?.remove();
  const badge = document.getElementById('notifCount');
  if (badge) badge.style.display = 'none';
}

async function logout() {
  try { await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken: Auth.refreshToken }) }); } catch {}
  Auth.clear();
  window.location.href = '/pages/login.html';
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function escHtml(str) {
  return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function badgeHtml(status) {
  return `<span class="badge badge-${status}">${escHtml(status.replace(/_/g,' '))}</span>`;
}
function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
}
function fmtDateOnly(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' });
}
function fmtTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' });
}
function showAlert(id, msg, type = 'error') {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = `alert alert-${type} show`;
  el.textContent = msg;
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function hideAlert(id) {
  const el = document.getElementById(id);
  if (el) el.className = 'alert';
}
function setLoading(btnId, loading) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = loading;
  btn.dataset.orig = btn.dataset.orig || btn.textContent;
  btn.textContent = loading ? 'Loading…' : btn.dataset.orig;
}
function emptyState(icon, msg, sub = '') {
  const svgMap = {
    calendar: ICON.calendar, events: ICON.events, users: ICON.users,
    spaces: ICON.spaces, resources: ICON.resources,
  };
  const iconHtml = svgMap[icon] || `<span style="font-size:28px;opacity:.4">${icon}</span>`;
  return `<div class="empty-state"><div class="empty-icon">${iconHtml}</div>
    <p>${escHtml(msg)}</p>${sub ? `<p class="empty-sub">${escHtml(sub)}</p>` : ''}</div>`;
}
