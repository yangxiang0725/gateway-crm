// People who are never saved as contacts: the CRM owner, teammates, and
// meeting bots. Override with TEAM_NAMES (comma-separated) in the environment.
const DEFAULT_TEAM = ['Yang Xiang', '向阳', 'Andrea Monroy'];

const BOT_PATTERNS = [
  /read\.?ai/i, /notetaker/i, /note taker/i, /otter\.?ai/i, /fireflies/i, /fathom/i,
  /tl;?dv/i, /meeting notes/i, /'s assistant$/i, /^assistant$/i, /recorder/i,
];

function normName(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}

function teamNames() {
  const env = process.env.TEAM_NAMES;
  return (env ? env.split(',') : DEFAULT_TEAM).map((s) => s.trim()).filter(Boolean);
}

function isTeam(name) {
  const n = normName(name);
  if (!n) return false;
  return teamNames().some((t) => normName(t) === n);
}

function isBot(name) {
  return BOT_PATTERNS.some((re) => re.test(String(name || '').trim()));
}

module.exports = { normName, teamNames, isTeam, isBot };
