-- GELUK: dva dnevna tipa po danu — jedan za utakmice pre 15:00 (morning_tip)
-- i jedan za utakmice u 15:00 ili posle 15:00 (afternoon_tip).
-- Stare redove (single_tip) ne diramo; oni se i dalje prikazuju i broje.

alter table public.daily_offers
  add column if not exists morning_tip jsonb,
  add column if not exists afternoon_tip jsonb;

drop function if exists public.save_daily_offer(date, jsonb, jsonb, jsonb, jsonb);

create or replace function public.save_daily_offer(
  p_offer_date date,
  p_single jsonb,
  p_ticket jsonb,
  p_ludi jsonb,
  p_ht_goal jsonb default null,
  p_morning jsonb default null,
  p_afternoon jsonb default null
)
returns setof daily_offers
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  insert into public.daily_offers (offer_date, single_tip, standard_ticket, ludi_ticket, ht_goal_tip, morning_tip, afternoon_tip)
  values (p_offer_date, p_single, p_ticket, p_ludi, p_ht_goal, p_morning, p_afternoon)
  on conflict (offer_date) do nothing;
  return query select * from public.daily_offers where offer_date = p_offer_date;
end;
$function$;

-- Upis jednog termina (do 15:00 / posle 15:00) u postojeći red za dan.
create or replace function public.set_daily_offer_slot(
  p_offer_date date,
  p_slot text,
  p_tip jsonb
)
returns setof daily_offers
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if p_slot = 'morning' then
    update public.daily_offers
    set morning_tip = p_tip, updated_at = now()
    where offer_date = p_offer_date;
  elsif p_slot = 'afternoon' then
    update public.daily_offers
    set afternoon_tip = p_tip, updated_at = now()
    where offer_date = p_offer_date;
  end if;
  return query select * from public.daily_offers where offer_date = p_offer_date;
end;
$function$;

grant execute on function public.save_daily_offer(date, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) to anon, authenticated;
grant execute on function public.set_daily_offer_slot(date, text, jsonb) to anon, authenticated;
