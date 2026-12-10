import { neon } from "@neondatabase/serverless";

export interface Db {
  query(sql: string, params?: unknown[]): Promise<any[]>;
}

export function neonDb(url: string): Db {
  const sql = neon(url);
  return { query: (t, p = []) => sql.query(t, p) as Promise<any[]> };
}

const SCHEMA = [
  `create table if not exists users (
    id text primary key,
    email text unique not null,
    name text not null,
    pw_hash text not null
  )`,
  `create table if not exists changes (
    seq serial primary key,
    id text unique not null,
    note_id text not null,
    owner_id text not null,
    kind text not null,
    payload text not null,
    device_id text not null,
    hlc text collate "C" not null,
    flag text,
    val boolean,
    created_at timestamptz not null default now()
  )`,
  `create index if not exists changes_note on changes(note_id)`,
  `create index if not exists changes_owner_seq on changes(owner_id, seq)`,
  `create table if not exists blobs (
    hash text primary key,
    type text not null,
    data text not null,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists login_failures (
    email text not null,
    at timestamptz not null
  )`,
  `create index if not exists login_failures_email_at on login_failures(email, at)`,
  `alter table users add column if not exists token_version int not null default 0`,
  `alter table users add column if not exists tz text`,
  `create table if not exists push_subscriptions (
    endpoint text primary key,
    user_id text not null,
    p256dh text not null,
    auth text not null,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists reminders (
    note_id text not null,
    owner_id text not null,
    due_at timestamptz not null,
    title text not null,
    body text not null,
    tag text not null,
    sent_at timestamptz
  )`,
];

export async function migrate(db: Db) {
  for (const s of SCHEMA) await db.query(s);
}
