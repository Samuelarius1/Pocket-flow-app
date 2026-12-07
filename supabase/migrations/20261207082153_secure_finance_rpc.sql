begin;

alter function public.mutate_financial_record(text,text,text,jsonb,integer)
  rename to mutate_financial_record_internal;
revoke all on function public.mutate_financial_record_internal(text,text,text,jsonb,integer)
  from public, anon, authenticated;

create function public.mutate_financial_record(
  p_resource text,
  p_operation text,
  p_id text,
  p_data jsonb default null,
  p_version integer default 0
)
returns public.financial_records
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result public.financial_records%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sign in to save financial records' using errcode = '28000';
  end if;

  v_result := public.mutate_financial_record_internal(
    p_resource, p_operation, p_id, p_data, p_version
  );
  return v_result;
end;
$$;

revoke all on function public.mutate_financial_record(text,text,text,jsonb,integer)
  from public, anon;
grant execute on function public.mutate_financial_record(text,text,text,jsonb,integer)
  to authenticated;

commit;
