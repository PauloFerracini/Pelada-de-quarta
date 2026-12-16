-- Usado pelo comando "node pelada-bot.mjs faltam": quem do WhatsApp já confirmou na próxima partida.
-- (Já aplicado no banco em 15/12/2026.)
create or replace function public.presenca_whatsapp(p_segredo text)
returns json language plpgsql security definer
set search_path to 'public','privado','auth' as $$
declare v_partida record;
begin
  if coalesce(p_segredo,'') = '' or p_segredo is distinct from (select segredo from privado.whatsapp_config where id = 1) then
    raise exception 'Acesso negado.';
  end if;
  -- Próxima partida (de hoje em diante, horário de Brasília).
  select * into v_partida from partidas
   where data >= (now() at time zone 'America/Sao_Paulo')::date order by data limit 1;
  if v_partida.id is null then raise exception 'Nenhuma partida futura.'; end if;
  return json_build_object(
    'data', v_partida.data,
    'jogadores', coalesce((
      select json_agg(json_build_object(
        'numero', split_part(u.email,'@',1),
        'nome', pf.nome,
        'confirmado', exists(select 1 from presencas p where p.partida_id = v_partida.id and p.user_id = u.id)))
      from auth.users u join perfis pf on pf.id = u.id
      where u.email like '%@peladaquarta.netlify.app'), '[]'::json));
end $$;
revoke all on function public.presenca_whatsapp(text) from public;
grant execute on function public.presenca_whatsapp(text) to anon, authenticated;
