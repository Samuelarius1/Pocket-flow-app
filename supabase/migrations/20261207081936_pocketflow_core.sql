begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.financial_categories (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind text not null check (kind in ('income', 'expense', 'transfer')),
  color text not null default '#0C8B5B' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now()
);
create unique index financial_categories_user_name_kind_idx
  on public.financial_categories(user_id, lower(name), kind) where user_id is not null;
create index financial_categories_user_kind_idx
  on public.financial_categories(user_id, kind, name);

insert into public.financial_categories(id, name, kind, color) values
  ('system-food', 'Food & drink', 'expense', '#2F9B6B'),
  ('system-groceries', 'Groceries', 'expense', '#78A96B'),
  ('system-housing', 'Housing', 'expense', '#D99B49'),
  ('system-transport', 'Transport', 'expense', '#5489A8'),
  ('system-health', 'Health', 'expense', '#BE7772'),
  ('system-utilities', 'Utilities', 'expense', '#8D7CAB'),
  ('system-shopping', 'Shopping', 'expense', '#C47D9B'),
  ('system-other-expense', 'Other', 'expense', '#839088'),
  ('system-salary', 'Salary', 'income', '#2F9B6B'),
  ('system-freelance', 'Freelance', 'income', '#5489A8'),
  ('system-other-income', 'Other income', 'income', '#839088'),
  ('system-transfer', 'Transfer', 'transfer', '#8D7CAB');

create table public.financial_records (
  id text not null check (char_length(id) between 1 and 100),
  user_id uuid not null references auth.users(id) on delete cascade,
  resource text not null check (resource in ('accounts', 'transactions', 'budgets', 'goals')),
  payload jsonb not null,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, resource, id)
);
create index financial_records_user_resource_updated_idx
  on public.financial_records(user_id, resource, updated_at desc);

create table public.shopping_items (
  id text not null check (char_length(id) between 1 and 100),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  quantity integer not null check (quantity between 1 and 999),
  purchased boolean not null default false,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index shopping_items_user_status_updated_idx
  on public.shopping_items(user_id, purchased, updated_at desc);

create table public.releases (
  version text primary key check (char_length(version) between 1 and 80),
  notes text not null default '' check (char_length(notes) <= 5000),
  minimum_version text not null default '',
  mandatory boolean not null default false,
  published_at timestamptz not null default now()
);
create table public.release_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.release_audit (
  id bigint generated always as identity primary key,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  version text not null references public.releases(version) on delete restrict,
  action text not null check (action = 'published'),
  created_at timestamptz not null default now()
);
create index release_audit_version_created_idx on public.release_audit(version, created_at desc);

alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.financial_categories enable row level security;
alter table public.financial_records enable row level security;
alter table public.shopping_items enable row level security;
alter table public.releases enable row level security;
alter table public.release_admins enable row level security;
alter table public.release_audit enable row level security;

revoke all on public.profiles, public.user_preferences, public.financial_categories,
  public.financial_records, public.shopping_items, public.releases,
  public.release_admins, public.release_audit from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.user_preferences to authenticated;
grant select, insert, update, delete on public.financial_categories to authenticated;
grant select on public.financial_records to authenticated;
grant select, insert, update, delete on public.shopping_items to authenticated;
grant select on public.releases to anon, authenticated;

create policy profiles_owner_select on public.profiles for select to authenticated using (auth.uid() = id);
create policy profiles_owner_insert on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy profiles_owner_update on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy preferences_owner_all on public.user_preferences for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy categories_read on public.financial_categories for select to authenticated using (user_id is null or user_id = auth.uid());
create policy categories_insert_own on public.financial_categories for insert to authenticated with check (user_id = auth.uid());
create policy categories_update_own on public.financial_categories for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy categories_delete_own on public.financial_categories for delete to authenticated using (user_id = auth.uid());
create policy financial_records_owner_select on public.financial_records for select to authenticated using (user_id = auth.uid());
create policy shopping_owner_all on public.shopping_items for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy releases_public_read on public.releases for select to anon, authenticated using (true);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 100))
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.mutate_financial_record(
  p_resource text, p_operation text, p_id text, p_data jsonb default null, p_version integer default 0
)
returns public.financial_records
language plpgsql security invoker set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_old public.financial_records%rowtype;
  v_new public.financial_records%rowtype;
  v_delta bigint := 0;
  v_old_delta bigint := 0;
  v_account_id text;
  v_currency text;
  v_balance bigint;
  v_amount bigint;
  v_kind text;
begin
  if v_user_id is null then raise exception 'Sign in to save financial records' using errcode = '28000'; end if;
  if p_resource not in ('accounts', 'transactions', 'budgets', 'goals') or p_operation not in ('create', 'update', 'delete') or p_id is null or char_length(p_id) not between 1 and 100 then
    raise exception 'Invalid financial record operation' using errcode = '22023';
  end if;
  if p_operation = 'create' then
    if p_data is null then raise exception 'Record data is required' using errcode = '22023'; end if;
    if p_resource = 'accounts' and (coalesce(p_data->>'name','') = '' or char_length(p_data->>'name') > 120 or coalesce(p_data->>'currency','') !~ '^[A-Z]{3}$' or coalesce((p_data->>'balanceMinor')::bigint, 0) not between -9000000000000000 and 9000000000000000) then raise exception 'Invalid account data' using errcode = '22023'; end if;
    if p_resource = 'transactions' then
      v_account_id := p_data->>'accountId'; v_currency := p_data->>'currency'; v_amount := (p_data->>'amountMinor')::bigint; v_kind := p_data->>'kind';
      if v_amount <= 0 or v_amount > 9000000000000000 or v_kind not in ('income','expense','transfer') or not exists (select 1 from public.financial_records a where a.user_id=v_user_id and a.resource='accounts' and a.id=v_account_id and a.payload->>'currency'=v_currency) then raise exception 'Invalid transaction or account' using errcode = '22023'; end if;
      v_delta := case when v_kind='income' then v_amount else -v_amount end;
    end if;
    insert into public.financial_records(user_id,resource,id,payload) values (v_user_id,p_resource,p_id,p_data) returning * into v_new;
    if p_resource = 'transactions' then
      update public.financial_records set payload=jsonb_set(payload,'{balanceMinor}',to_jsonb(((payload->>'balanceMinor')::bigint)+v_delta)),version=version+1,updated_at=now()
        where user_id=v_user_id and resource='accounts' and id=v_account_id and payload->>'currency'=v_currency;
      if not found then raise exception 'Account unavailable' using errcode = '22023'; end if;
    end if;
    return v_new;
  elsif p_operation = 'update' then
    if p_data is null or p_version < 1 then raise exception 'Record data and version are required' using errcode = '22023'; end if;
    select * into v_old from public.financial_records where user_id=v_user_id and resource=p_resource and id=p_id for update;
    if not found then raise exception 'Record not found' using errcode = 'P0002'; end if;
    if v_old.version <> p_version then raise exception 'Record version conflict' using errcode = '40001'; end if;
    if p_resource='accounts' and exists (select 1 from public.financial_records t where t.user_id=v_user_id and t.resource='transactions' and t.payload->>'accountId'=p_id) then
      if p_data->>'currency' is distinct from v_old.payload->>'currency' or p_data->>'balanceMinor' is distinct from v_old.payload->>'balanceMinor' then raise exception 'Account balance and currency are ledger-managed after transactions exist' using errcode = '22023'; end if;
    end if;
    if p_resource='transactions' then
      v_account_id := p_data->>'accountId'; v_currency := p_data->>'currency'; v_amount := (p_data->>'amountMinor')::bigint; v_kind := p_data->>'kind';
      if v_amount <= 0 or v_amount > 9000000000000000 or v_kind not in ('income','expense','transfer') or not exists (select 1 from public.financial_records a where a.user_id=v_user_id and a.resource='accounts' and a.id=v_account_id and a.payload->>'currency'=v_currency) then raise exception 'Invalid transaction or account' using errcode = '22023'; end if;
      v_old_delta := case when v_old.payload->>'kind'='income' then (v_old.payload->>'amountMinor')::bigint else -((v_old.payload->>'amountMinor')::bigint) end;
      v_delta := case when v_kind='income' then v_amount else -v_amount end;
    end if;
    update public.financial_records set payload=p_data,version=version+1,updated_at=now() where user_id=v_user_id and resource=p_resource and id=p_id returning * into v_new;
    if p_resource='transactions' then
      if v_old.payload->>'accountId'=v_account_id then
        update public.financial_records set payload=jsonb_set(payload,'{balanceMinor}',to_jsonb(((payload->>'balanceMinor')::bigint)+v_delta-v_old_delta)),version=version+1,updated_at=now()
          where user_id=v_user_id and resource='accounts' and id=v_account_id and payload->>'currency'=v_currency;
      else
        v_account_id := v_old.payload->>'accountId'; v_currency := v_old.payload->>'currency';
        update public.financial_records set payload=jsonb_set(payload,'{balanceMinor}',to_jsonb(((payload->>'balanceMinor')::bigint)-v_old_delta)),version=version+1,updated_at=now()
          where user_id=v_user_id and resource='accounts' and id=v_account_id and payload->>'currency'=v_currency;
        v_account_id := p_data->>'accountId'; v_currency := p_data->>'currency';
        update public.financial_records set payload=jsonb_set(payload,'{balanceMinor}',to_jsonb(((payload->>'balanceMinor')::bigint)+v_delta)),version=version+1,updated_at=now()
          where user_id=v_user_id and resource='accounts' and id=v_account_id and payload->>'currency'=v_currency;
      end if;
    end if;
    return v_new;
  else
    select * into v_old from public.financial_records where user_id=v_user_id and resource=p_resource and id=p_id for update;
    if not found then raise exception 'Record not found' using errcode = 'P0002'; end if;
    if p_resource='transactions' then
      v_account_id := v_old.payload->>'accountId'; v_currency := v_old.payload->>'currency';
      v_old_delta := case when v_old.payload->>'kind'='income' then (v_old.payload->>'amountMinor')::bigint else -((v_old.payload->>'amountMinor')::bigint) end;
      update public.financial_records set payload=jsonb_set(payload,'{balanceMinor}',to_jsonb(((payload->>'balanceMinor')::bigint)-v_old_delta)),version=version+1,updated_at=now()
        where user_id=v_user_id and resource='accounts' and id=v_account_id and payload->>'currency'=v_currency;
    elsif p_resource='accounts' and exists (select 1 from public.financial_records t where t.user_id=v_user_id and t.resource='transactions' and t.payload->>'accountId'=p_id) then
      raise exception 'Account has transactions and cannot be deleted' using errcode = '23503';
    end if;
    delete from public.financial_records where user_id=v_user_id and resource=p_resource and id=p_id returning * into v_old;
    return v_old;
  end if;
end;
$$;
revoke all on function public.mutate_financial_record(text,text,text,jsonb,integer) from public, anon;
grant execute on function public.mutate_financial_record(text,text,text,jsonb,integer) to authenticated;

commit;
