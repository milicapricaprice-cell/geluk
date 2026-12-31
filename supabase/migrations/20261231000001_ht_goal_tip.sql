-- GELUK: probni tip "Gol u prvom poluvremenu" (1H 0,5+) u daily_offers
-- i podrÅ¡ka u RPC funkciji save_daily_offer.

alter table public.daily_offers
  add column if not exists ht_goal_tip jsonb;

drop function if exists public.save_daily_offer(date, jsonb, jsonb, jsonb);

create or replace function public.save_daily_offer(
  p_offer_date date,
  p_single jsonb,
  p_ticket jsonb,
  p_ludi jsonb,
  p_ht_goal jsonb default null
)
returns setof daily_offers
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  insert into public.daily_offers (offer_date, single_tip, standard_ticket, ludi_ticket, ht_goal_tip)
  values (p_offer_date, p_single, p_ticket, p_ludi, p_ht_goal)
  on conflict (offer_date) do nothing;
  return query select * from public.daily_offers where offer_date = p_offer_date;
end;
$function$;
