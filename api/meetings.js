// Meetings hub API.
//   GET  /api/meetings              → list (without transcripts)
//   GET  /api/meetings?id=<uuid>    → one meeting with transcript, extraction, participants,
//                                     action items and opportunities
//   GET  /api/meetings?view=actions → open action items across all meetings
//   POST {action:'ingest', meeting, process}   store a meeting (dedupes on source + external_id)
//   POST {action:'process', id}                run or re-run AI extraction
//   POST {action:'update', id, fields}         edit title / notes / date
//   POST {action:'delete', id}
//   POST {action:'action_status', action_id, status}
//   POST {action:'opportunity_status', opportunity_id, status}
const { getDB } = require('./_db');
const { guard } = require('./_auth');
const { processMeeting } = require('./_extract');

const SOURCES = ['zoom', 'manual', 'whatsapp', 'wechat', 'email', 'call', 'in_person', 'other'];
const LIST_COLUMNS = 'id, source, external_id, title, started_at, ended_at, host, attendees, status, error, '
  + 'extracted_at, created_at, summary_en:extraction->>summary_en, summary_zh:extraction->>summary_zh, '
  + 'meeting_participants(contact_id, name, role, is_new_contact), action_items(id, status, owner, due_date)';

function cleanAttendees(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((a) => (typeof a === 'string' ? { name: a } : { name: a && a.name, email: a && a.email }))
    .filter((a) => a.name && String(a.name).trim())
    .map((a) => (a.email ? { name: String(a.name).trim(), email: String(a.email).trim() } : { name: String(a.name).trim() }));
}

function cleanTranscript(list) {
  if (!Array.isArray(list)) return null;
  const items = list
    .filter((t) => t && t.text && String(t.text).trim())
    .map((t) => ({
      start: t.start || null,
      end: t.end || null,
      speaker: t.speaker || t.display_name || null,
      text: String(t.text),
    }));
  return items.length ? items : null;
}

function toRow(m) {
  const source = SOURCES.includes(m.source) ? m.source : 'manual';
  const row = {
    source,
    external_id: m.external_id ? String(m.external_id) : null,
    title: m.title || null,
    started_at: m.started_at || null,
    ended_at: m.ended_at || null,
    host: m.host || null,
    attendees: cleanAttendees(m.attendees),
    ai_summary: m.ai_summary || null,
    notes: m.notes || null,
    transcript: cleanTranscript(m.transcript),
    raw_text: m.raw_text || null,
    links: m.links && typeof m.links === 'object' ? m.links : {},
    language: m.language || null,
  };
  const hasContent = row.ai_summary || row.notes || row.transcript || row.raw_text;
  return { row, hasContent };
}

async function ingest(sb, body) {
  const { row, hasContent } = toRow(body.meeting || {});
  if (!hasContent) return { status: 400, json: { error: 'The meeting has no summary, notes, transcript or text' } };

  let existing = null;
  if (row.external_id) {
    const { data } = await sb.from('meetings').select('id, status')
      .eq('source', row.source).eq('external_id', row.external_id).maybeSingle();
    existing = data;
  }
  if (existing && existing.status === 'done' && !body.force) {
    return { status: 200, json: { success: true, id: existing.id, duplicate: true } };
  }

  let id;
  if (existing) {
    const { error } = await sb.from('meetings').update({ ...row, status: 'pending', error: null }).eq('id', existing.id);
    if (error) throw error;
    id = existing.id;
  } else {
    const { data, error } = await sb.from('meetings').insert({ ...row, status: 'pending' }).select('id').single();
    if (error) throw error;
    id = data.id;
  }

  if (body.process === false) return { status: 200, json: { success: true, id, processed: false } };
  try {
    const { result } = await processMeeting(sb, id);
    return { status: 200, json: { success: true, id, processed: true, result } };
  } catch (e) {
    return { status: 200, json: { success: true, id, processed: false, error: e.message } };
  }
}

module.exports = async function handler(req, res) {
  if (!guard(req, res)) return;
  const sb = getDB();

  try {
    if (req.method === 'GET') {
      const { id, view } = req.query || {};
      if (id) {
        const [m, p, a, o] = await Promise.all([
          sb.from('meetings').select('*').eq('id', id).maybeSingle(),
          sb.from('meeting_participants').select('*').eq('meeting_id', id).order('created_at'),
          sb.from('action_items').select('*').eq('meeting_id', id).order('created_at'),
          sb.from('opportunities').select('*').eq('meeting_id', id).order('created_at'),
        ]);
        if (m.error) throw m.error;
        if (!m.data) return res.status(404).json({ error: 'Not found' });
        return res.json({ ...m.data, participants: p.data || [], action_items: a.data || [], opportunities: o.data || [] });
      }
      if (view === 'actions') {
        const { data, error } = await sb.from('action_items')
          .select('*, meetings(id, title, started_at)').eq('status', 'open')
          .order('due_date', { ascending: true, nullsFirst: false });
        if (error) throw error;
        return res.json(data || []);
      }
      const { data, error } = await sb.from('meetings').select(LIST_COLUMNS)
        .order('started_at', { ascending: false, nullsFirst: false }).limit(500);
      if (error) throw error;
      return res.json(data || []);
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const { action } = body;

      if (action === 'ingest') {
        const out = await ingest(sb, body);
        return res.status(out.status).json(out.json);
      }

      if (action === 'process') {
        if (!body.id) return res.status(400).json({ error: 'id is required' });
        try {
          const { result } = await processMeeting(sb, body.id);
          return res.json({ success: true, result });
        } catch (e) {
          return res.status(500).json({ error: e.message });
        }
      }

      if (action === 'update') {
        const allowed = ['title', 'notes', 'started_at', 'ended_at', 'raw_text'];
        const fields = Object.fromEntries(Object.entries(body.fields || {}).filter(([k]) => allowed.includes(k)));
        const { error } = await sb.from('meetings').update(fields).eq('id', body.id);
        if (error) throw error;
        return res.json({ success: true });
      }

      if (action === 'delete') {
        const { error } = await sb.from('meetings').delete().eq('id', body.id);
        if (error) throw error;
        return res.json({ success: true });
      }

      if (action === 'action_status') {
        const status = ['open', 'done', 'dropped'].includes(body.status) ? body.status : 'open';
        const { error } = await sb.from('action_items').update({
          status, completed_at: status === 'done' ? new Date().toISOString() : null,
        }).eq('id', body.action_id);
        if (error) throw error;
        return res.json({ success: true });
      }

      if (action === 'opportunity_status') {
        const ok = ['new', 'qualified', 'in_progress', 'won', 'lost', 'archived'];
        if (!ok.includes(body.status)) return res.status(400).json({ error: 'Invalid status' });
        const { error } = await sb.from('opportunities').update({ status: body.status }).eq('id', body.opportunity_id);
        if (error) throw error;
        return res.json({ success: true });
      }
    }

    return res.status(400).json({ error: 'Invalid request' });
  } catch (e) {
    console.error('meetings error:', e);
    return res.status(500).json({ error: e.message });
  }
};
