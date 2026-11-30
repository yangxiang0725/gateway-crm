'use strict';
// ── Meetings hub: list, detail, add, action items ──
// Loaded after app.js; uses its globals (S, api, h, hq, toast, showModal, closeModal, renderApp, renderContent).

S.meetings = [];
S.meetingsLoaded = false;
S.meetingQ = '';
S.meetingFilter = 'all';
S.openActions = [];
S.meetingDetail = null;
S.meetingBusy = {};

var MEETING_SOURCES = { zoom: 'Zoom', manual: 'Notes', in_person: 'In person', call: 'Call', whatsapp: 'WhatsApp', wechat: 'WeChat', email: 'Email', other: 'Other' };
var OPP_KIND_LABELS = { china_demand: 'China demand', provider_offer: 'Provider', sourcing: 'Sourcing', intro_request: 'Intro request', partnership: 'Partnership', sales_lead: 'Sales lead', investment: 'Investment', hiring: 'Hiring', other: 'Other' };
var OPP_STATUSES = ['new', 'qualified', 'in_progress', 'won', 'lost', 'archived'];

async function loadMeetings() {
  try {
    var res = await Promise.all([api('meetings'), api('meetings?view=actions')]);
    S.meetings = res[0] || [];
    S.openActions = res[1] || [];
    S.meetingsLoaded = true;
    if (S.tab === 'meetings' || S.tab === 'contacts') renderApp();
  } catch (e) {
    if (e.authRequired) return;
    S.meetingsLoaded = true;
    console.warn('Meetings not loaded:', e.message);
  }
}

function mDate(iso, withTime) {
  if (!iso) return '—';
  var d = new Date(iso);
  var opts = withTime ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' } : { year: 'numeric', month: 'short', day: 'numeric' };
  return d.toLocaleString(undefined, opts);
}
function mMinutes(m) {
  if (!m.started_at || !m.ended_at) return '';
  var n = Math.round((new Date(m.ended_at) - new Date(m.started_at)) / 60000);
  return n > 0 ? n + ' min' : '';
}
function mStatusBadge(m) {
  var map = { done: ['✓ Processed', 'm-st-done'], pending: ['Waiting', 'm-st-wait'], processing: ['Processing…', 'm-st-wait'], error: ['Error', 'm-st-err'], skipped: ['Skipped', 'm-st-wait'] };
  var x = map[m.status] || [m.status, ''];
  return '<span class="m-st ' + x[1] + '"' + (m.error ? ' title="' + hq(m.error) + '"' : '') + '>' + h(x[0]) + '</span>';
}
function mExternal(m) {
  return (m.meeting_participants || m.participants || []).filter(function (p) { return p.role === 'external'; });
}
function contactName(id) {
  var c = S.contacts.find(function (x) { return x.id === id; });
  return c ? c.name : '';
}

// ── Filters bar ──
function renderMeetingFilters(fb) {
  var chips = [['all', 'All'], ['done', 'Processed'], ['pending', 'Waiting'], ['error', 'Errors']].map(function (x) {
    return '<button class="chip ' + (S.meetingFilter === x[0] ? 'on' : '') + '" onclick="setMeetingFilter(\'' + x[0] + '\')">' + x[1] + '</button>';
  }).join('');
  fb.innerHTML = '<div class="srch"><svg class="srch-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="6.5" cy="6.5" r="4.5"/><path d="m10 10 3 3"/></svg>'
    + '<input type="text" placeholder="Search meetings, people, summaries..." value="' + hq(S.meetingQ) + '" oninput="S.meetingQ=this.value;renderContent()"/></div>'
    + '<div class="chips">' + chips + '</div>';
}
function setMeetingFilter(f) { S.meetingFilter = f; renderFilters(); renderContent(); }

function filteredMeetings() {
  var q = S.meetingQ.toLowerCase().trim();
  return S.meetings.filter(function (m) {
    if (S.meetingFilter === 'pending' && m.status !== 'pending' && m.status !== 'processing') return false;
    if (S.meetingFilter !== 'all' && S.meetingFilter !== 'pending' && m.status !== S.meetingFilter) return false;
    if (!q) return true;
    var names = (m.meeting_participants || []).map(function (p) { return p.name; }).join(' ');
    return [m.title, names, m.summary_en, m.summary_zh].join(' ').toLowerCase().indexOf(q) !== -1;
  });
}

// ── Main list ──
function renderMeetings(ct) {
  if (!S.meetingsLoaded) { ct.innerHTML = '<div class="tw"><div class="empty"><span class="spin spin-d"></span><p>Loading meetings…</p></div></div>'; return; }
  var now = new Date(); var month = now.toISOString().slice(0, 7);
  var thisMonth = S.meetings.filter(function (m) { return (m.started_at || '').slice(0, 7) === month; }).length;
  var mine = S.openActions.filter(function (a) { return a.owner !== 'them'; });
  var overdue = mine.filter(function (a) { return a.due_date && a.due_date < now.toISOString().slice(0, 10); }).length;
  var errors = S.meetings.filter(function (m) { return m.status === 'error'; }).length;
  var stats = '<div class="stats">'
    + '<div class="stat"><span class="sn">' + S.meetings.length + '</span><span class="sl">Meetings</span></div>'
    + '<div class="stat"><span class="sn">' + thisMonth + '</span><span class="sl">This month</span></div>'
    + '<div class="stat"><span class="sn" style="color:#1d4ed8">' + mine.length + '</span><span class="sl">My open to-dos</span></div>'
    + '<div class="stat"><span class="sn" style="color:#dc2626">' + overdue + '</span><span class="sl">Overdue</span></div>'
    + (errors ? '<div class="stat"><span class="sn" style="color:#b45309">' + errors + '</span><span class="sl">Need retry</span></div>' : '')
    + '</div>';
  var actions = renderActionPanel(mine);
  var ms = filteredMeetings();
  if (!S.meetings.length) {
    ct.innerHTML = stats + '<div class="tw"><div class="empty"><h3>No meetings yet</h3><p>Add notes from a meeting, a WhatsApp chat or a call with “+ Add Meeting”. Zoom meetings arrive automatically once the nightly import is switched on.</p></div></div>';
    return;
  }
  var rows = ms.map(function (m) {
    var ext = mExternal(m);
    var people = ext.map(function (p) {
      return '<span class="m-person">' + h(p.name) + (p.is_new_contact ? ' <span class="m-new">new</span>' : '') + '</span>';
    }).join('');
    var open = (m.action_items || []).filter(function (a) { return a.status === 'open'; }).length;
    var summary = m.summary_zh || m.summary_en || (m.status === 'error' ? m.error : '');
    var busy = S.meetingBusy[m.id];
    return '<tr onclick="openMeeting(\'' + hq(m.id) + '\')">'
      + '<td style="white-space:nowrap"><strong>' + h(mDate(m.started_at)) + '</strong><div class="role">' + h(mMinutes(m)) + '</div></td>'
      + '<td><div class="m-title">' + h(m.title || '(untitled)') + '</div><span class="m-src m-src-' + h(m.source) + '">' + h(MEETING_SOURCES[m.source] || m.source) + '</span></td>'
      + '<td><div class="m-people">' + (people || '<span style="color:var(--text3);font-size:11px">—</span>') + '</div></td>'
      + '<td><div class="desc-cell">' + h(summary || '') + '</div></td>'
      + '<td style="white-space:nowrap">' + (open ? '<span class="m-todo">' + open + ' to-do</span>' : '') + '</td>'
      + '<td style="white-space:nowrap">' + (busy ? '<span class="spin spin-d"></span>' : mStatusBadge(m))
      + (m.status !== 'done' && !busy ? ' <button class="btn btn-sm" onclick="event.stopPropagation();reprocessMeeting(\'' + hq(m.id) + '\')">Process</button>' : '')
      + '</td></tr>';
  }).join('');
  ct.innerHTML = stats + actions + '<div class="tw"><table><thead><tr>'
    + '<th style="width:11%">Date</th><th style="width:20%">Meeting</th><th style="width:20%">People</th>'
    + '<th style="width:33%">Summary</th><th style="width:6%"></th><th style="width:10%">Status</th>'
    + '</tr></thead><tbody>' + (rows || '<tr><td colspan="6"><div class="empty"><h3>No meetings match.</h3></div></td></tr>') + '</tbody></table></div>';
}

function renderActionPanel(mine) {
  if (!mine.length) return '';
  var today = new Date().toISOString().slice(0, 10);
  var items = mine.slice(0, 8).map(function (a) {
    var late = a.due_date && a.due_date < today;
    var who = a.contact_id ? contactName(a.contact_id) : '';
    return '<div class="m-act">'
      + '<input type="checkbox" onclick="event.stopPropagation();setActionStatus(\'' + hq(a.id) + '\',this.checked?\'done\':\'open\')"/>'
      + '<span class="m-act-desc">' + h(a.description) + (who ? ' <span class="m-act-who">· ' + h(who) + '</span>' : '') + '</span>'
      + (a.due_date ? '<span class="m-act-due' + (late ? ' late' : '') + '">' + h(a.due_date) + '</span>' : '')
      + (a.meetings ? '<a class="m-act-src" onclick="openMeeting(\'' + hq(a.meetings.id) + '\')">' + h((a.meetings.title || '').slice(0, 28)) + '</a>' : '')
      + '</div>';
  }).join('');
  return '<div class="m-panel"><div class="exp-col-title">My open to-dos from meetings' + (mine.length > 8 ? ' (8 of ' + mine.length + ')' : '') + '</div>' + items + '</div>';
}

async function setActionStatus(id, status) {
  try {
    await api('meetings', 'POST', { action: 'action_status', action_id: id, status: status });
    S.openActions = S.openActions.filter(function (a) { return status === 'open' || a.id !== id; });
    if (S.meetingDetail) {
      (S.meetingDetail.action_items || []).forEach(function (a) { if (a.id === id) a.status = status; });
    }
    showSaved();
    loadMeetings();
  } catch (e) { toast('Error: ' + e.message); }
}

async function setOpportunityStatus(id, status) {
  try {
    await api('meetings', 'POST', { action: 'opportunity_status', opportunity_id: id, status: status });
    showSaved();
  } catch (e) { toast('Error: ' + e.message); }
}

// ── Detail ──
async function openMeeting(id) {
  showModal('<div class="modal m-modal" onclick="event.stopPropagation()"><div class="mbody" style="text-align:center;padding:40px"><span class="spin spin-d"></span></div></div>');
  try {
    S.meetingDetail = await api('meetings?id=' + encodeURIComponent(id));
    showModal(meetingDetailHtml(S.meetingDetail));
  } catch (e) { closeModal(); toast('Error: ' + e.message); }
}

function list(items, cls) {
  items = (items || []).filter(Boolean);
  if (!items.length) return '';
  return '<ul class="' + (cls || 'm-ul') + '">' + items.map(function (x) { return '<li>' + h(x) + '</li>'; }).join('') + '</ul>';
}

function meetingDetailHtml(m) {
  var x = m.extraction || {};
  var link = m.links && (m.links.meeting_url || m.links.summary_url);
  var parts = (m.participants || []).filter(function (p) { return p.role === 'external' || p.role === 'mentioned'; });
  var team = (m.participants || []).filter(function (p) { return p.role === 'host' || p.role === 'teammate'; }).map(function (p) { return p.name; });
  var peopleHtml = parts.map(function (p) {
    var L = p.learned || {};
    var head = '<div class="m-p-head"><strong>' + h(p.name) + '</strong>'
      + (L.title || L.company ? ' <span class="role">' + h([L.title, L.company].filter(Boolean).join(' · ')) + '</span>' : '')
      + (p.role === 'mentioned' ? ' <span class="m-tag-soft">mentioned</span>' : '')
      + (p.is_new_contact ? ' <span class="m-new">new contact</span>' : '')
      + (p.contact_id ? ' <a class="m-link" onclick="goToContact(\'' + hq(p.contact_id) + '\')">open contact →</a>' : '')
      + '</div>';
    var facts = list(L.new_facts);
    var needs = (L.needs || []).map(function (n) { return '<span class="need-tag">' + h(n) + '</span>'; }).join('');
    var offers = (L.offers || []).map(function (o) { return '<span class="offer-tag">' + h(o) + '</span>'; }).join('');
    var follow = L.follow_up_date ? '<div class="m-follow">Follow up ' + h(L.follow_up_date) + (L.follow_up_note ? ' — ' + h(L.follow_up_note) : '') + '</div>' : '';
    return '<div class="m-p">' + head + (L.description ? '<div class="m-p-desc">' + h(L.description) + '</div>' : '') + facts
      + (offers || needs ? '<div style="margin-top:4px">' + offers + needs + '</div>' : '') + follow + '</div>';
  }).join('');
  var actsHtml = (m.action_items || []).map(function (a) {
    return '<div class="m-act"><input type="checkbox" ' + (a.status === 'done' ? 'checked' : '') + ' onclick="setActionStatus(\'' + hq(a.id) + '\',this.checked?\'done\':\'open\')"/>'
      + '<span class="m-owner m-owner-' + h(a.owner) + '">' + h(a.owner === 'me' ? 'Me' : a.owner === 'them' ? (a.owner_name || 'Them') : 'Both') + '</span>'
      + '<span class="m-act-desc' + (a.status === 'done' ? ' done' : '') + '">' + h(a.description) + '</span>'
      + (a.due_date ? '<span class="m-act-due">' + h(a.due_date) + '</span>' : '') + '</div>';
  }).join('');
  var oppsHtml = (m.opportunities || []).map(function (o) {
    var opts = OPP_STATUSES.map(function (s) { return '<option value="' + s + '"' + (o.status === s ? ' selected' : '') + '>' + s.replace('_', ' ') + '</option>'; }).join('');
    var meta = [o.category, o.location, o.timeline, o.value_note].filter(Boolean).join(' · ');
    return '<div class="m-opp"><span class="m-kind m-kind-' + h(o.kind) + '">' + h(OPP_KIND_LABELS[o.kind] || o.kind) + '</span>'
      + '<div class="m-opp-body"><strong>' + h(o.title) + '</strong>' + (o.contact_id ? ' <span class="role">· ' + h(contactName(o.contact_id)) + '</span>' : '')
      + (o.details ? '<div class="m-p-desc">' + h(o.details) + '</div>' : '') + (meta ? '<div class="role">' + h(meta) + '</div>' : '') + '</div>'
      + '<select class="fs m-opp-st" onchange="setOpportunityStatus(\'' + hq(o.id) + '\',this.value)">' + opts + '</select></div>';
  }).join('');
  var transcript = (m.transcript || []).map(function (t) {
    return '<div class="m-tr"><span class="m-tr-t">' + h(String(t.start || '').slice(0, 8)) + '</span>' + (t.speaker ? '<b>' + h(t.speaker) + ':</b> ' : '') + h(t.text) + '</div>';
  }).join('');
  var section = function (title, body) { return body ? '<div class="m-sec"><div class="exp-col-title">' + title + '</div>' + body + '</div>' : ''; };
  var raw = '';
  if (m.ai_summary) raw += '<details class="m-raw"><summary>Zoom AI summary</summary><pre>' + h(m.ai_summary) + '</pre></details>';
  if (m.notes) raw += '<details class="m-raw"><summary>Notes</summary><pre>' + h(m.notes) + '</pre></details>';
  if (m.raw_text) raw += '<details class="m-raw"><summary>Pasted text</summary><pre>' + h(m.raw_text) + '</pre></details>';
  if (transcript) raw += '<details class="m-raw"><summary>Transcript (' + m.transcript.length + ' lines)</summary><div class="m-tr-box">' + transcript + '</div></details>';
  return '<div class="modal m-modal" onclick="event.stopPropagation()">'
    + '<div class="mhd"><h2>' + h(m.title || '(untitled)') + '</h2>'
    + '<div class="sub">' + h(mDate(m.started_at, true)) + (mMinutes(m) ? ' · ' + h(mMinutes(m)) : '') + ' · ' + h(MEETING_SOURCES[m.source] || m.source)
    + (team.length ? ' · with ' + h(team.join(', ')) : '') + (link ? ' · <a href="' + hq(link) + '" target="_blank" rel="noopener">open in Zoom</a>' : '') + ' · ' + mStatusBadge(m) + '</div>'
    + '<button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    + '<div class="mbody">'
    + (m.status === 'error' ? '<div class="m-err">Extraction failed: ' + h(m.error || '') + '</div>' : '')
    + (m.status !== 'done' && m.status !== 'error' ? '<div class="m-err" style="background:var(--bg3);color:var(--text2)">Not processed yet.</div>' : '')
    + section('Summary', (x.summary_zh ? '<p class="m-sum">' + h(x.summary_zh) + '</p>' : '') + (x.summary_en ? '<p class="m-sum m-sum-en">' + h(x.summary_en) + '</p>' : ''))
    + section('Key points', list(x.key_points))
    + section('Decisions', list(x.decisions))
    + section('Action items', actsHtml)
    + section('Opportunities', oppsHtml)
    + section('People', peopleHtml)
    + section('Source material', raw)
    + '</div><div class="mfoot">'
    + '<button class="btn btn-danger" onclick="deleteMeeting(\'' + hq(m.id) + '\')">Delete meeting</button>'
    + '<span style="flex:1"></span>'
    + '<button class="btn" id="m-reproc" onclick="reprocessMeeting(\'' + hq(m.id) + '\',true)">Re-run AI extraction</button>'
    + '<button class="btn btn-primary" onclick="closeModal()">Close</button>'
    + '</div></div>';
}

function goToContact(id) {
  closeModal();
  S.tab = 'contacts';
  S.filters.q = '';
  S.expanded = {}; S.expanded[id] = true;
  renderApp();
  setTimeout(function () { var r = document.getElementById('exp-' + id); if (r) r.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 60);
}

async function reprocessMeeting(id, fromDetail) {
  S.meetingBusy[id] = true;
  var btn = document.getElementById('m-reproc');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin spin-d"></span> Extracting… (up to 2 min)'; }
  if (!fromDetail && S.tab === 'meetings') renderContent();
  try {
    var r = await api('meetings', 'POST', { action: 'process', id: id });
    toast(resultSummary(r.result), 5000);
    await refreshAfterProcessing();
    if (fromDetail) await openMeeting(id);
  } catch (e) {
    toast('Extraction failed: ' + e.message, 6000);
    if (btn) { btn.disabled = false; btn.textContent = 'Re-run AI extraction'; }
  }
  delete S.meetingBusy[id];
  if (S.tab === 'meetings') renderContent();
}

function resultSummary(r) {
  if (!r) return 'Processed.';
  var bits = [];
  if (r.created && r.created.length) bits.push(r.created.length + ' new contact' + (r.created.length > 1 ? 's' : ''));
  if (r.updated && r.updated.length) bits.push(r.updated.length + ' updated');
  if (r.action_items) bits.push(r.action_items + ' to-do' + (r.action_items > 1 ? 's' : ''));
  if (r.opportunities) bits.push(r.opportunities + ' opportunit' + (r.opportunities > 1 ? 'ies' : 'y'));
  return 'Processed: ' + (bits.join(', ') || 'nothing new');
}

async function refreshAfterProcessing() {
  try { S.contacts = (await api('contacts')) || S.contacts; } catch (e) { }
  await loadMeetings();
}

async function deleteMeeting(id) {
  if (!confirm('Delete this meeting and its to-dos? Contacts created or updated from it stay as they are.')) return;
  try {
    await api('meetings', 'POST', { action: 'delete', id: id });
    closeModal();
    S.meetings = S.meetings.filter(function (m) { return m.id !== id; });
    toast('Meeting deleted.');
    loadMeetings();
  } catch (e) { toast('Error: ' + e.message); }
}

// ── Add meeting ──
function localInputValue(d) {
  var pad = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function openAddMeeting() {
  var srcOpts = ['manual', 'in_person', 'call', 'whatsapp', 'wechat', 'email', 'zoom', 'other'].map(function (s) {
    return '<option value="' + s + '">' + h(MEETING_SOURCES[s]) + '</option>';
  }).join('');
  showModal('<div class="modal" onclick="event.stopPropagation()">'
    + '<div class="mhd"><h2>Add Meeting</h2><div class="sub">Paste notes, a chat, an email thread or a transcript. AI saves the people, to-dos and opportunities.</div>'
    + '<button class="ibt" onclick="closeModal()" style="font-size:18px">&#215;</button></div>'
    + '<div class="mbody">'
    + '<div class="frow"><div class="fg"><label class="fl">Title</label><input class="fi" id="am-title" placeholder="e.g. Lunch with Carlos (Monterrey park)"/></div>'
    + '<div class="fg"><label class="fl">When</label><input class="fi" id="am-when" type="datetime-local" value="' + localInputValue(new Date()) + '"/></div></div>'
    + '<div class="frow"><div class="fg"><label class="fl">Type</label><select class="fs" id="am-source">' + srcOpts + '</select></div>'
    + '<div class="fg"><label class="fl">Duration (min)</label><input class="fi" id="am-dur" type="number" min="0" placeholder="optional"/></div></div>'
    + '<div class="fg"><label class="fl">Who was there (comma-separated, optional)</label><input class="fi" id="am-people" placeholder="Carlos Rangel, Ana López"/></div>'
    + '<div class="fg"><label class="fl">Notes / pasted text *</label><textarea class="fta" id="am-text" style="min-height:220px" placeholder="Anything from the meeting: your notes, a WhatsApp or WeChat chat, an email thread, a transcript…"></textarea></div>'
    + '<label style="display:flex;gap:6px;align-items:center;font-size:12px;color:var(--text2)"><input type="checkbox" id="am-process" checked/> Extract people, to-dos and opportunities with AI now</label>'
    + '</div><div class="mfoot"><button class="btn" onclick="closeModal()">Cancel</button>'
    + '<button class="btn btn-primary" id="am-save" onclick="saveNewMeeting()">Save meeting</button></div></div>');
  setTimeout(function () { var e = document.getElementById('am-title'); if (e) e.focus(); }, 80);
}

async function saveNewMeeting() {
  var v = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
  var text = v('am-text');
  if (!text) { toast('Paste the meeting notes or text first.'); return; }
  var when = v('am-when') ? new Date(v('am-when')) : new Date();
  var dur = parseInt(v('am-dur'), 10);
  var people = v('am-people').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  var process = document.getElementById('am-process').checked;
  var meeting = {
    source: v('am-source') || 'manual',
    title: v('am-title') || null,
    started_at: when.toISOString(),
    ended_at: dur > 0 ? new Date(when.getTime() + dur * 60000).toISOString() : null,
    attendees: people.map(function (n) { return { name: n }; }),
    raw_text: text,
  };
  var btn = document.getElementById('am-save');
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span> ' + (process ? 'Saving and extracting… (up to 2 min)' : 'Saving…'); }
  try {
    var r = await api('meetings', 'POST', { action: 'ingest', meeting: meeting, process: process });
    closeModal();
    if (r.error) toast('Saved, but extraction failed: ' + r.error + ' — use “Process” to retry.', 7000);
    else toast(process ? resultSummary(r.result) : 'Meeting saved.', 5000);
    S.tab = 'meetings';
    await refreshAfterProcessing();
    renderApp();
  } catch (e) {
    toast('Error: ' + e.message, 6000);
    if (btn) { btn.disabled = false; btn.textContent = 'Save meeting'; }
  }
}

// ── Contact panel: meetings with this person ──
function contactMeetingsHtml(c) {
  var ms = S.meetings.filter(function (m) {
    return (m.meeting_participants || []).some(function (p) { return p.contact_id === c.id; });
  });
  if (!ms.length) return '';
  var rows = ms.slice(0, 6).map(function (m) {
    return '<div class="m-cm" onclick="openMeeting(\'' + hq(m.id) + '\')"><span class="m-cm-d">' + h(mDate(m.started_at)) + '</span>'
      + '<span class="m-cm-t">' + h(m.title || '(untitled)') + '</span>'
      + '<span class="m-cm-s">' + h((m.summary_zh || m.summary_en || '').slice(0, 120)) + '</span></div>';
  }).join('');
  return '<div style="margin-bottom:10px"><div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text3);margin-bottom:4px">Meetings (' + ms.length + ')</div>' + rows + '</div>';
}
