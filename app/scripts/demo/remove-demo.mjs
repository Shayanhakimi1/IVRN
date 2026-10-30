/**
 * Prints the SQL that deletes the test data created by seed-demo.mjs: every row of the test
 * centers (any table with an organization column), the referrals between them, and the test
 * accounts with their sessions, notifications and audit rows.
 *
 *   node scripts/demo/remove-demo.mjs <state-file> | psql -U postgres -d <db> -v ON_ERROR_STOP=1
 *
 * Runs as a superuser in one transaction with triggers off (clinical records are append-only
 * on purpose; test data is the one exception). Before committing it checks every foreign key for
 * orphans and rolls everything back if one is found.
 */
import { readFileSync } from "node:fs";

const [stateFile] = process.argv.slice(2);
if (!stateFile) throw new Error("usage: remove-demo.mjs <state-file>");
const state = JSON.parse(readFileSync(stateFile, "utf8"));
const uuid = /^[0-9a-f-]{36}$/;
const user = /^test\.[a-z0-9]+\.[0-9a-f]{4}$/;
const orgs = state.organizations.map((o) => o.id).filter((id) => uuid.test(id));
const users = state.usernames.filter((u) => user.test(u));
if (orgs.length === 0 && users.length === 0) throw new Error("nothing to remove");
const list = (xs) => (xs.length ? xs.map((x) => `'${x}'`).join(", ") : "null");

process.stdout.write(`
begin;
set local session_replication_role = replica;
create temp table demo_orgs on commit drop as select id from organizations where id in (${list(orgs)});
create temp table demo_users on commit drop as select id from users where username in (${list(users)});

do $$
declare r record; n bigint; total bigint := 0;
begin
  for r in
    select c.table_name, c.column_name from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name like '%organization_id' and c.table_name <> 'organizations'
  loop
    execute format('delete from %I where %I in (select id from demo_orgs)', r.table_name, r.column_name);
    get diagnostics n = row_count; total := total + n;
  end loop;
  for r in
    select c.table_name, c.column_name from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name in ('user_id', 'actor_user_id', 'owner_user_id', 'recipient_user_id')
  loop
    execute format('delete from %I where %I in (select id from demo_users)', r.table_name, r.column_name);
    get diagnostics n = row_count; total := total + n;
  end loop;
  delete from users where id in (select id from demo_users);
  get diagnostics n = row_count; total := total + n;
  delete from organizations where id in (select id from demo_orgs);
  get diagnostics n = row_count; total := total + n;
  raise notice 'deleted % rows', total;
end $$;

-- Every foreign key must still hold; otherwise nothing is deleted.
do $$
declare r record; orphans bigint;
begin
  for r in
    select con.conname, src.relname as child, dst.relname as parent,
      (select string_agg(format('c.%I', a.attname), ', ' order by k.ord) from unnest(con.conkey) with ordinality k(att, ord) join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.att) as child_cols,
      (select string_agg(format('p.%I', a.attname), ', ' order by k.ord) from unnest(con.confkey) with ordinality k(att, ord) join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.att) as parent_cols,
      (select string_agg(format('c.%I is not null', a.attname), ' and ') from unnest(con.conkey) k(att) join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.att) as not_null
    from pg_constraint con
    join pg_class src on src.oid = con.conrelid
    join pg_class dst on dst.oid = con.confrelid
    join pg_namespace ns on ns.oid = src.relnamespace and ns.nspname = 'public'
    where con.contype = 'f'
  loop
    execute format('select count(*) from %I c where %s and not exists (select 1 from %I p where (%s) = (%s))', r.child, r.not_null, r.parent, r.parent_cols, r.child_cols) into orphans;
    if orphans > 0 then
      raise exception 'foreign key % would leave % orphan rows in %', r.conname, orphans, r.child;
    end if;
  end loop;
end $$;
commit;
`);
