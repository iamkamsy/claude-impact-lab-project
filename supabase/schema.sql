-- The app's Supabase schema. Already applied to the project; run it in the SQL editor to set up a new one.

-- Scanned checks: one row per saved scan, same columns as p4b_check_scans.csv.
create table public.scans (
  n bigint generated always as identity primary key,
  scan_id text generated always as ('SCAN-' || case when n < 10000 then lpad(n::text, 4, '0') else n::text end) stored unique,
  deposit_batch text not null,
  deposit_date text not null,
  check_number text not null default '',
  check_date text not null default '',
  amount_numeric text not null default '',
  amount_written text not null default '',
  payer_name_printed text not null default '',
  payer_zip text not null default '',
  memo_line text not null default '',
  reply_slip_present text not null default 'no',
  reply_slip_appeal_code text not null default '',
  reply_slip_id_printed text not null default '',
  reply_slip_barcode text not null default '',
  reply_slip_handwritten text not null default '',
  created_at timestamptz not null default now()
);

-- The donor file the matcher reads (the columns it uses from the Raiser's Edge export).
-- Fill it with: python tools/load_donors.py <folder with p2_*.csv>
create table public.donors (
  constituent_id text primary key,
  display_name text not null,
  constituent_type text not null default '',
  zip text not null default '',
  do_not_solicit text not null default ''
);
create table public.gifts (
  gift_id text primary key,
  constituent_id text not null,
  amount numeric,
  appeal_code text not null default ''
);
create index gifts_constituent_id on public.gifts (constituent_id);
create table public.appeals (
  appeal_code text primary key,
  appeal_name text not null
);

-- Server-only: RLS on with no policies, so only the secret key (the API functions) can read or write.
alter table public.scans enable row level security;
alter table public.donors enable row level security;
alter table public.gifts enable row level security;
alter table public.appeals enable row level security;

-- Check photos: private bucket, JPEG only, served through the API after the staff passcode.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('check-images', 'check-images', false, 5242880, array['image/jpeg']);
