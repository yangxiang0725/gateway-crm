// Run: node --test test/
const test = require('node:test');
const assert = require('node:assert');
const { applyExtraction, findContact, mergeInto, meetingRecord, SCHEMA } = require('../api/_extract');
const { isTeam, isBot, normName } = require('../api/_team');

function fakeDB() {
  const calls = [];
  const builder = (table, op, payload) => {
    const b = { table, op, payload, filters: [] };
    b.eq = (k, v) => { b.filters.push([k, v]); return b; };
    b.then = (res) => res({ data: null, error: null });
    calls.push(b);
    return b;
  };
  return {
    calls,
    from: (t) => ({
      delete: () => builder(t, 'delete'),
      upsert: (p) => builder(t, 'upsert', p),
      insert: (p) => builder(t, 'insert', p),
    }),
  };
}

const contacts = () => [
  { id: 'c1', data: { id: 'c1', name: 'Ramón Eduardo Oropeza Frank', company: 'Oropeza SA', offers: ['Customs brokerage'], needs: [], lastContact: '2026-10-01', email: '' } },
  { id: 'c2', data: { id: 'c2', name: 'Josué Hernández', company: 'JH Logistics', offers: [], needs: ['Chinese clients'], description: 'Keep me' } },
];

const meeting = {
  id: 'm1', source: 'zoom', started_at: '2026-11-30T20:01:09Z', ended_at: '2026-11-30T20:25:07Z',
  host: 'Yang Xiang', attendees: [{ name: 'Yang Xiang' }, { name: 'Josue Hernandez' }, { name: 'Andrea Monroy' }, { name: 'read.ai meeting notes' }],
  transcript: [{ start: '00:00:05', speaker: null, text: 'hola' }],
};

const P = (o) => Object.assign({
  name: '', is_team_member: false, attended: true, existing_contact_id: '', title: '', company: '', company_type: '',
  region: '', city: '', email: '', phone: '', whatsapp: '', wechat: '', linkedin: '', website: '', sectors: [],
  market_interest: [], offers: [], needs: [], intent: '', relationship: '', language: '', budget: 'Unknown', scale: 'Unknown',
  description: '', new_facts: [], interest_level: 'unknown', next_action: '', follow_up_date: '', follow_up_note: '',
}, o);

test('team members and bots are recognised', () => {
  assert.ok(isTeam('yang xiang')); assert.ok(isTeam('Andrea Monroy')); assert.ok(isTeam('向阳'));
  assert.ok(!isTeam('Josue Hernandez'));
  assert.ok(isBot('read.ai meeting notes')); assert.ok(isBot("Mario's Assistant")); assert.ok(!isBot('Mario Murillo'));
  assert.strictEqual(normName('Josué  Hernández'), 'josue hernandez');
});

test('findContact matches by accent-insensitive name and by partial full name', () => {
  const cs = contacts(); const byId = Object.fromEntries(cs.map((c) => [c.id, c]));
  assert.strictEqual(findContact(P({ name: 'Josue Hernandez' }), cs, byId).id, 'c2');
  assert.strictEqual(findContact(P({ name: 'Ramón Oropeza' }), cs, byId).id, 'c1');
  assert.strictEqual(findContact(P({ name: 'Somebody New' }), cs, byId), null);
  assert.strictEqual(findContact(P({ name: 'X', existing_contact_id: 'c1' }), cs, byId).id, 'c1');
});

test('mergeInto fills blanks, unions lists and never overwrites existing text', () => {
  const { data, changed } = mergeInto(contacts()[1].data, P({ description: 'New text', email: 'j@x.mx', needs: ['chinese clients', 'Warehouse in Monterrey'], follow_up_date: '2026-12-05', next_action: 'Send proposal' }), '2026-11-30');
  assert.strictEqual(data.description, 'Keep me');
  assert.strictEqual(data.email, 'j@x.mx');
  assert.deepStrictEqual(data.needs, ['Chinese clients', 'Warehouse in Monterrey']);
  assert.strictEqual(data.lastContact, '2026-11-30');
  assert.strictEqual(data.followUpDate, '2026-12-05');
  assert.strictEqual(data.nextAction, 'Send proposal');
  assert.ok(changed.includes('email') && changed.includes('needs'));
});

test('applyExtraction creates, updates, skips team/bots and records everything', async () => {
  const sb = fakeDB(); const cs = contacts();
  const x = {
    participants: [
      P({ name: 'Yang Xiang', is_team_member: true }),
      P({ name: 'Josue Hernandez', existing_contact_id: 'c2', needs: ['Warehouse in Monterrey'], new_facts: ['Ships 40 containers a month'] }),
      P({ name: 'Lucía Pérez', company: 'Nuevo SA', region: 'mexico', interest_level: 'high', offers: ['Payroll'] }),
      P({ name: 'Wang Lei', attended: false, company: 'Shenzhen Co' }),
      P({ name: 'read.ai meeting notes' }),
    ],
    action_items: [{ owner: 'me', owner_name: 'Yang', description: 'Send deck', due_date: '2026-12-02', related_person: 'Josue Hernandez' }],
    opportunities: [{ kind: 'sourcing', title: 'Source LED panels', details: '', category: '', location: '', timeline: '', value_note: '', related_person: 'Lucía Pérez' }, { kind: 'weird', title: 'X', details: '', category: '', location: '', timeline: '', value_note: '', related_person: '' }],
  };
  const out = await applyExtraction(sb, meeting, x, cs);
  assert.deepStrictEqual(out.updated.map((u) => u.id), ['c2']);
  assert.strictEqual(out.created.length, 1); assert.strictEqual(out.created[0].name, 'Lucía Pérez');
  assert.deepStrictEqual(out.mentioned, ['Wang Lei']);
  assert.ok(out.skipped.includes('Yang Xiang') && out.skipped.includes('read.ai meeting notes'));
  const ins = (t) => sb.calls.filter((c) => c.table === t && c.op === 'insert').flatMap((c) => c.payload);
  const parts = ins('meeting_participants');
  assert.deepStrictEqual(parts.map((p) => [p.name, p.role]).sort(), [['Andrea Monroy', 'teammate'], ['Josue Hernandez', 'external'], ['Lucía Pérez', 'external'], ['Wang Lei', 'mentioned'], ['Yang Xiang', 'host']].sort());
  const newContact = sb.calls.find((c) => c.table === 'contacts' && c.op === 'upsert').payload.find((r) => r.data.name === 'Lucía Pérez');
  assert.strictEqual(newContact.data.priority, 'high'); assert.strictEqual(newContact.data.dateAdded, '2026-11-30'); assert.strictEqual(newContact.data.source, 'Zoom meeting');
  const acts = ins('action_items'); assert.strictEqual(acts[0].contact_id, 'c2'); assert.strictEqual(acts[0].due_date, '2026-12-02');
  const opps = ins('opportunities'); assert.strictEqual(opps[0].contact_id, newContact.id); assert.strictEqual(opps[1].kind, 'other');
  const deletes = sb.calls.filter((c) => c.op === 'delete').map((c) => c.table).sort();
  assert.deepStrictEqual(deletes, ['action_items', 'meeting_participants', 'opportunities']);
});

test('meetingRecord shows local time and all sources', () => {
  const r = meetingRecord({ ...meeting, title: 'T', ai_summary: 'S', notes: 'N', raw_text: 'R' });
  assert.match(r, /2026-11-30 14:01/); assert.match(r, /Duration: 24 minutes/);
  for (const s of ['AI SUMMARY', 'MY NOTES', 'TRANSCRIPT', 'PASTED TEXT']) assert.match(r, new RegExp(s));
});

test('schema is strict: every object lists all properties as required', () => {
  const walk = (s) => { if (s.type === 'object') { assert.strictEqual(s.additionalProperties, false); assert.deepStrictEqual(Object.keys(s.properties).sort(), s.required.slice().sort()); Object.values(s.properties).forEach(walk); } if (s.type === 'array') walk(s.items); };
  walk(SCHEMA);
});

test('a person listed twice gives one contact write and one participant row', async () => {
  const sb = fakeDB(); const cs = contacts();
  const x = {
    participants: [
      P({ name: 'Josue Hernandez', existing_contact_id: 'c2', needs: ['A'], new_facts: ['fact 1'] }),
      P({ name: 'Josué Hernández', existing_contact_id: 'c2', needs: ['B'], new_facts: ['fact 2'], email: 'j@x.mx' }),
      P({ name: 'Manuel Escobar', company: 'ME SA', offers: ['Payroll'] }),
      P({ name: 'Manuel Escobar', company: 'ME SA', offers: ['HR'], title: 'CEO' }),
    ],
    action_items: [], opportunities: [],
  };
  const out = await applyExtraction(sb, meeting, x, cs);
  const upserts = sb.calls.filter((c) => c.table === 'contacts' && c.op === 'upsert').flatMap((c) => c.payload);
  const ids = upserts.map((u) => u.id);
  assert.strictEqual(new Set(ids).size, ids.length, 'contact ids in one upsert must be unique');
  assert.strictEqual(upserts.length, 2);
  const manuel = upserts.find((u) => u.data.name === 'Manuel Escobar').data;
  assert.deepStrictEqual(manuel.offers, ['Payroll', 'HR']);
  assert.strictEqual(manuel.title, 'CEO');
  assert.strictEqual(out.created.length, 1);
  assert.strictEqual(out.updated.length, 1);
  const parts = sb.calls.filter((c) => c.table === 'meeting_participants' && c.op === 'insert').flatMap((c) => c.payload);
  const ext = parts.filter((p) => p.role === 'external');
  assert.strictEqual(ext.length, 2);
  const j = ext.find((p) => p.contact_id === 'c2');
  assert.deepStrictEqual(j.learned.new_facts, ['fact 1', 'fact 2']);
  assert.strictEqual(parts.filter((p) => p.name === 'Yang Xiang').length, 1);
});
