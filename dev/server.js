// Local UI preview with mock API data (no database, no AI calls).
// Run: node dev/server.js   →  http://localhost:5173
// Optional: DEV_CONTACTS_FILE=/path/to/contacts.json to preview with a contacts export.
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 5173);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

const contacts = process.env.DEV_CONTACTS_FILE
  ? JSON.parse(fs.readFileSync(process.env.DEV_CONTACTS_FILE, 'utf8'))
  : [
    { id: 'demo1', name: 'Lucía Pérez', title: 'Director', company: 'Parque Norte', region: 'mexico', stage: 'active', priority: 'high', offers: ['Industrial land'], needs: ['Chinese tenants'], sector: ['Industrial Park'], dateAdded: '2026-11-01' },
    { id: 'demo2', name: 'Wang Lei', title: 'GM', company: 'Shenzhen Demo Co', region: 'china', stage: 'exploring', priority: 'medium', offers: ['LED panels'], needs: ['Distributor in Mexico'], sector: ['Electronics'], dateAdded: '2026-11-10' },
  ];
const firstId = contacts[0] && contacts[0].id;

const meeting = {
  id: 'mt-demo-1', source: 'zoom', external_id: 'DEMO', title: 'Demo<>Yang Xiang', host: 'Yang Xiang',
  started_at: '2026-11-30T20:01:09Z', ended_at: '2026-11-30T20:25:07Z', status: 'done', error: null,
  attendees: [{ name: 'Yang Xiang' }, { name: 'Demo Person' }],
  links: { meeting_url: 'https://zoom.us/' },
  ai_summary: 'Demo AI summary from the meeting tool.', notes: 'Demo notes.', raw_text: null,
  transcript: [{ start: '00:00:05', speaker: 'Yang Xiang', text: 'Hola, gracias por tu tiempo.' }, { start: '00:00:12', speaker: null, text: 'Con gusto.' }],
  extraction: {
    summary_zh: '演示会议：讨论了在蒙特雷寻找中国租户的合作方式，约定下周发送资料。',
    summary_en: 'Demo meeting about finding Chinese tenants for an industrial park in Monterrey; deck to follow next week.',
    key_points: ['Park has 40 ha available', 'Prefers EV supply-chain tenants'], decisions: ['Yang sends the platform deck'],
  },
  participants: [
    { id: 'p1', contact_id: firstId, name: contacts[0] ? contacts[0].name : 'Demo Person', role: 'external', is_new_contact: false, learned: { title: 'Director', company: 'Parque Norte', description: 'Runs leasing for an industrial park.', new_facts: ['40 ha available', 'Target: EV suppliers'], needs: ['Chinese tenants'], offers: ['Industrial land'], follow_up_date: '2026-12-05', follow_up_note: 'Send deck' } },
    { id: 'p2', contact_id: null, name: 'Chen Hua', role: 'mentioned', is_new_contact: false, learned: { company: 'EV battery maker', description: 'Possible tenant mentioned in the call.' } },
    { id: 'p3', contact_id: null, name: 'Yang Xiang', role: 'host', is_new_contact: false, learned: {} },
  ],
  action_items: [
    { id: 'a1', owner: 'me', owner_name: 'Yang', description: 'Send the platform deck', due_date: '2026-12-02', status: 'open', contact_id: firstId },
    { id: 'a2', owner: 'them', owner_name: 'Lucía', description: 'Share the park brochure', due_date: null, status: 'open', contact_id: firstId },
  ],
  opportunities: [{ id: 'o1', kind: 'provider_offer', title: 'Industrial park wants Chinese tenants', details: 'Monterrey, 40 ha', category: 'Industrial park', location: 'Monterrey', timeline: 'Q1 2026', value_note: '', status: 'new', contact_id: firstId }],
};
const listItem = {
  id: meeting.id, source: meeting.source, title: meeting.title, started_at: meeting.started_at, ended_at: meeting.ended_at,
  status: 'done', attendees: meeting.attendees, summary_zh: meeting.extraction.summary_zh, summary_en: meeting.extraction.summary_en,
  meeting_participants: meeting.participants.map(({ contact_id, name, role, is_new_contact }) => ({ contact_id, name, role, is_new_contact })),
  action_items: meeting.action_items.map(({ id, status, owner, due_date }) => ({ id, status, owner, due_date })),
};
const second = { ...listItem, id: 'mt-demo-2', title: 'WhatsApp chat with a supplier', source: 'whatsapp', started_at: '2026-11-28T17:00:00Z', ended_at: null, status: 'error', error: 'Demo error', summary_zh: null, summary_en: null, meeting_participants: [], action_items: [] };

function mockApi(name, query, body) {
  if (name === 'auth') return { success: true, token: 'open' };
  if (name === 'contacts') return body ? { success: true } : contacts;
  if (name === 'matches' || name === 'projects') return body ? { success: true } : [];
  if (name === 'meetings') {
    if (body) return { success: true, id: 'mt-new', processed: true, result: { created: [{ id: 'x', name: 'New Person' }], updated: [], action_items: 2, opportunities: 1 } };
    if (query.get('id')) return query.get('id') === meeting.id ? meeting : { ...meeting, ...second, participants: [], action_items: [], opportunities: [], extraction: null };
    if (query.get('view') === 'actions') return meeting.action_items.map((a) => ({ ...a, meetings: { id: meeting.id, title: meeting.title, started_at: meeting.started_at } }));
    return [listItem, second];
  }
  return { error: 'mock: unknown endpoint' };
}

http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname.startsWith('/api/')) {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const out = mockApi(url.pathname.slice(5), url.searchParams, raw ? JSON.parse(raw) : null);
      setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out)); }, 150);
    });
    return;
  }
  const file = path.join(ROOT, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('Not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Mock preview on http://localhost:${PORT}`));
