-- Meetings hub: every meeting (from Zoom or entered by hand) is stored in full,
-- then processed by AI into participants, action items and opportunities.
-- Additive only: no existing table or column is changed.

create table if not exists meetings (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'manual'
    check (source in ('zoom','manual','whatsapp','wechat','email','call','in_person','other')),
  external_id text,                                  -- e.g. Zoom meeting UUID; used to avoid duplicates
  title text,
  started_at timestamptz,
  ended_at timestamptz,
  host text,
  attendees jsonb not null default '[]'::jsonb,      -- [{name, email}]
  ai_summary text,                                   -- summary produced by the source (Zoom AI Companion)
  notes text,                                        -- "My notes" or notes typed by hand
  transcript jsonb,                                  -- [{start, end, speaker, text}]
  raw_text text,                                     -- pasted text (chats, notes, emails)
  links jsonb not null default '{}'::jsonb,          -- {meeting_url, summary_url, notes_url}
  language text,
  status text not null default 'pending'
    check (status in ('pending','processing','done','error','skipped')),
  error text,
  extraction jsonb,                                  -- full structured AI output, kept for re-use
  extraction_model text,
  extracted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists meetings_source_external_uniq
  on meetings (source, external_id) where external_id is not null;
create index if not exists meetings_started on meetings (started_at desc);
create index if not exists meetings_status on meetings (status);

create table if not exists meeting_participants (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references meetings(id) on delete cascade,
  contact_id text references contacts(id) on delete set null,
  name text not null,
  role text not null default 'external'
    check (role in ('host','teammate','external','mentioned')),
  is_new_contact boolean not null default false,
  learned jsonb not null default '{}'::jsonb,        -- what this meeting taught us about the person
  created_at timestamptz not null default now()
);
create index if not exists meeting_participants_meeting on meeting_participants (meeting_id);
create index if not exists meeting_participants_contact on meeting_participants (contact_id);

create table if not exists action_items (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid references meetings(id) on delete cascade,
  contact_id text references contacts(id) on delete set null,
  owner text not null default 'me' check (owner in ('me','them','team')),
  owner_name text,
  description text not null,
  due_date date,
  status text not null default 'open' check (status in ('open','done','dropped')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists action_items_meeting on action_items (meeting_id);
create index if not exists action_items_open on action_items (status, due_date);

create table if not exists opportunities (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid references meetings(id) on delete set null,
  contact_id text references contacts(id) on delete set null,
  kind text not null default 'other'
    check (kind in ('china_demand','provider_offer','sourcing','intro_request','partnership',
                    'sales_lead','investment','hiring','other')),
  title text not null,
  details text,
  category text,                                     -- service category, e.g. customs, tax, logistics
  location text,
  timeline text,
  value_note text,
  status text not null default 'new'
    check (status in ('new','qualified','in_progress','won','lost','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists opportunities_meeting on opportunities (meeting_id);
create index if not exists opportunities_contact on opportunities (contact_id);

drop trigger if exists meetings_updated_at on meetings;
create trigger meetings_updated_at before update on meetings
  for each row execute function update_updated_at();
drop trigger if exists action_items_updated_at on action_items;
create trigger action_items_updated_at before update on action_items
  for each row execute function update_updated_at();
drop trigger if exists opportunities_updated_at on opportunities;
create trigger opportunities_updated_at before update on opportunities
  for each row execute function update_updated_at();

-- Only the server (service key) may touch these tables: RLS on, no policies.
alter table meetings enable row level security;
alter table meeting_participants enable row level security;
alter table action_items enable row level security;
alter table opportunities enable row level security;

-- Close the anonymous-key hole on the original tables. The app only reaches
-- them through /api with the service key, which bypasses RLS, so removing
-- these "allow all" policies does not affect it.
drop policy if exists "allow all" on contacts;
drop policy if exists "allow all" on matches;
drop policy if exists "allow all" on projects;
