-- Goleiro fixo é isento: não paga mensalidade nem diária (regra nova, a partir de dezembro/2026).
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Rode depois do cobranca-multas.sql. Pode rodar mais de uma vez.

-- Qualquer pagamento marcado para goleiro fixo entra com valor zero (não soma no financeiro).
create or replace function public.goleiro_isento() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from perfis where id = new.user_id and goleiro) then
    new.valor := 0;
  end if;
  return new;
end $$;
drop trigger if exists goleiro_isento on public.pagamentos;
create trigger goleiro_isento before insert on public.pagamentos
  for each row execute function public.goleiro_isento();

-- Mensalidade marcada pelo app: goleiro fixo não leva acréscimo por atraso.
create or replace function public.marcar_mensalidade(p_user uuid, p_mes text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_extra numeric := multa_mensalidade_hoje(p_mes);
begin
  if not is_admin() then
    raise exception 'Apenas o administrador pode marcar pagamentos.';
  end if;
  insert into pagamentos (user_id, tipo, mes, valor)
  values (p_user, 'mensal', p_mes, (select valor_mensal from config where id = 1));
  if v_extra > 0 and not (select goleiro from perfis where id = p_user) then
    insert into multas (user_id, motivo, descricao, mes, valor, status, resolvido_em)
    values (p_user, 'mensalidade', 'Atraso da mensalidade de ' || p_mes, p_mes, v_extra, 'paga', now());
  end if;
end $$;
revoke execute on function public.marcar_mensalidade(uuid, text) from public, anon;
grant execute on function public.marcar_mensalidade(uuid, text) to authenticated;

-- Correção do que já foi marcado para goleiros desde que a regra passou a valer (01/12/2026):
-- os pagamentos ficam com valor zero e os acréscimos por atraso lançados junto são apagados.
update public.pagamentos pg set valor = 0
  from public.perfis pe
 where pe.id = pg.user_id and pe.goleiro and pg.valor <> 0
   and pg.criado_em >= timestamptz '2026-12-01 00:00 America/Sao_Paulo';
delete from public.multas m
 using public.perfis pe
 where pe.id = m.user_id and pe.goleiro and m.motivo = 'mensalidade'
   and m.criado_em >= timestamptz '2026-12-01 00:00 America/Sao_Paulo';

-- Conferência: pagamentos de goleiros marcados a partir de dezembro (todos devem estar com valor zero).
select pe.nome, pg.tipo, coalesce(pg.mes, pt.data::text) as referencia, pg.valor, pg.criado_em
  from public.pagamentos pg
  join public.perfis pe on pe.id = pg.user_id
  left join public.partidas pt on pt.id = pg.partida_id
 where pe.goleiro and pg.criado_em >= timestamptz '2026-12-01 00:00 America/Sao_Paulo'
 order by pg.criado_em;
