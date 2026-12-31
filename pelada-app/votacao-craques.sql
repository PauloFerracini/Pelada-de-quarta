-- Votação depois da partida: quem jogou escolhe 3 craques em ordem e 1 pereba.
-- O 1º craque de cada voto ganha 3 pontos, o 2º ganha 2 e o 3º ganha 1. Craque da partida = mais pontos;
-- pereba da partida = mais votos de pereba. Pereba é opcional.
-- Só vota quem está na súmula: a votação abre quando a partida termina e a súmula é salva, e fecha no dia
-- seguinte às 23h59 (horário de Brasília). Sem súmula não houve pelada, então não há votação nem aviso no grupo.
-- O voto é secreto: cada um só enxerga o próprio voto (nem o administrador vê o dos outros pelo app),
-- e o resultado só aparece depois que a votação fecha.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run. Pode rodar de novo.

create table if not exists public.votos_partida (
  partida_id bigint not null references public.partidas(id) on delete cascade,
  eleitor uuid not null references public.perfis(id) on delete cascade,
  craque1 uuid not null references public.perfis(id) on delete cascade,
  craque2 uuid not null references public.perfis(id) on delete cascade,
  craque3 uuid not null references public.perfis(id) on delete cascade,
  pereba uuid references public.perfis(id) on delete set null,
  votado_em timestamptz not null default now(),
  primary key (partida_id, eleitor),
  constraint votos_craques_diferentes check (craque1 <> craque2 and craque1 <> craque3 and craque2 <> craque3),
  constraint votos_sem_voto_em_si check (eleitor not in (craque1, craque2, craque3) and pereba is distinct from eleitor),
  constraint votos_pereba_nao_craque check (pereba is null or pereba not in (craque1, craque2, craque3))
);

alter table public.votos_partida enable row level security;
revoke all on public.votos_partida from anon, authenticated;
grant select on public.votos_partida to authenticated; -- votar é só pela função votar_partida
drop policy if exists votos_ver_o_meu on public.votos_partida;
create policy votos_ver_o_meu on public.votos_partida for select to authenticated using (eleitor = auth.uid());

-- Quando a votação fecha: no dia seguinte ao fim da partida, às 23h59 de Brasília.
create or replace function public.votacao_fecha(p_fim timestamptz)
returns timestamptz language sql stable set search_path = public as $$
  select ((((p_fim at time zone 'America/Sao_Paulo')::date + 1) + time '23:59:59') at time zone 'America/Sao_Paulo')
$$;

-- Quem jogou a partida: quem está na súmula. Confirmar presença não basta (a pelada pode não ter acontecido).
create or replace function public.jogou_partida(p_partida bigint, p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.estatisticas e where e.partida_id = p_partida and e.user_id = p_user)
$$;

-- Registra (ou troca) o voto de quem está logado.
create or replace function public.votar_partida(p_partida bigint, p_craque1 uuid, p_craque2 uuid, p_craque3 uuid, p_pereba uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_eu uuid := auth.uid();
  v_fim timestamptz;
begin
  if v_eu is null then raise exception 'Entre na sua conta para votar.'; end if;
  select fim into v_fim from public.partidas where id = p_partida;
  if v_fim is null then raise exception 'Partida não encontrada.'; end if;
  if now() < v_fim then raise exception 'A votação abre quando a partida terminar.'; end if;
  if now() > public.votacao_fecha(v_fim) then raise exception 'A votação desta partida já fechou.'; end if;
  if not exists (select 1 from public.estatisticas e where e.partida_id = p_partida) then
    raise exception 'A votação abre quando a súmula da partida for salva.';
  end if;
  if not public.jogou_partida(p_partida, v_eu) then raise exception 'Só quem jogou a partida pode votar.'; end if;
  if p_craque1 is null or p_craque2 is null or p_craque3 is null then raise exception 'Escolha os 3 craques.'; end if;
  if p_craque1 = p_craque2 or p_craque1 = p_craque3 or p_craque2 = p_craque3 then raise exception 'Escolha 3 craques diferentes.'; end if;
  if v_eu in (p_craque1, p_craque2, p_craque3) or p_pereba = v_eu then raise exception 'Não vale votar em você mesmo.'; end if;
  if p_pereba in (p_craque1, p_craque2, p_craque3) then raise exception 'O pereba não pode ser um dos seus craques.'; end if;
  if not (public.jogou_partida(p_partida, p_craque1) and public.jogou_partida(p_partida, p_craque2)
          and public.jogou_partida(p_partida, p_craque3) and (p_pereba is null or public.jogou_partida(p_partida, p_pereba))) then
    raise exception 'Só dá para votar em quem jogou a partida.';
  end if;
  insert into public.votos_partida (partida_id, eleitor, craque1, craque2, craque3, pereba, votado_em)
  values (p_partida, v_eu, p_craque1, p_craque2, p_craque3, p_pereba, now())
  on conflict (partida_id, eleitor) do update
    set craque1 = excluded.craque1, craque2 = excluded.craque2, craque3 = excluded.craque3,
        pereba = excluded.pereba, votado_em = now();
end $$;

-- Resultado de uma partida, só depois que a votação fecha. Conta só votos de quem jogou, para quem jogou.
-- Desempate do craque: mais votos de 1º lugar, depois mais votos de 2º. Empate total: os dois são craques.
create or replace function public.resultado_votacao(p_partida bigint)
returns table (user_id uuid, pontos int, primeiros int, segundos int, terceiros int, votos_pereba int, craque boolean, pereba boolean)
language sql stable security definer set search_path = public as $$
  with partida as (
    select p.id from public.partidas p where p.id = p_partida and now() > public.votacao_fecha(p.fim)
  ), v as (
    select vp.* from public.votos_partida vp join partida on partida.id = vp.partida_id
    where public.jogou_partida(vp.partida_id, vp.eleitor)
  ), escolhas as (
    select craque1 as uid, 3 as pts, 1 as lugar from v
    union all select craque2, 2, 2 from v
    union all select craque3, 1, 3 from v
  ), c as (
    select uid, sum(pts)::int as pontos,
      count(*) filter (where lugar = 1)::int as primeiros,
      count(*) filter (where lugar = 2)::int as segundos,
      count(*) filter (where lugar = 3)::int as terceiros
    from escolhas where public.jogou_partida(p_partida, uid) group by uid
  ), pe as (
    select v.pereba as uid, count(*)::int as votos from v
    where v.pereba is not null and public.jogou_partida(p_partida, v.pereba) group by v.pereba
  ), t as (
    select coalesce(c.uid, pe.uid) as uid, coalesce(c.pontos, 0) as pontos, coalesce(c.primeiros, 0) as primeiros,
      coalesce(c.segundos, 0) as segundos, coalesce(c.terceiros, 0) as terceiros, coalesce(pe.votos, 0) as votos_pereba
    from c full join pe on pe.uid = c.uid
  )
  select t.uid, t.pontos, t.primeiros, t.segundos, t.terceiros, t.votos_pereba,
    t.pontos > 0 and rank() over (order by t.pontos desc, t.primeiros desc, t.segundos desc) = 1,
    t.votos_pereba > 0 and t.votos_pereba = max(t.votos_pereba) over ()
  from t
$$;

-- Votação da última partida encerrada, para a aba Jogo: quem pode votar, o meu voto e,
-- depois que fecha, o resultado. Sem súmula, "jogadores" vem vazio e o app não mostra a votação.
create or replace function public.votacao_atual()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_eu uuid := auth.uid();
  p record;
  v_jog uuid[];
  v_meu jsonb;
  v_eleitores int;
  v_res jsonb;
begin
  select * into p from public.partidas where fim <= now() order by fim desc limit 1;
  if not found then return null; end if;
  select coalesce(array_agg(e.user_id), '{}') into v_jog from public.estatisticas e where e.partida_id = p.id;
  select jsonb_build_object('craque1', vp.craque1, 'craque2', vp.craque2, 'craque3', vp.craque3, 'pereba', vp.pereba)
    into v_meu from public.votos_partida vp where vp.partida_id = p.id and vp.eleitor = v_eu;
  select count(*) into v_eleitores from public.votos_partida vp where vp.partida_id = p.id and vp.eleitor = any(v_jog);
  if now() > public.votacao_fecha(p.fim) then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.pontos desc, r.primeiros desc, r.segundos desc), '[]'::jsonb)
      into v_res from public.resultado_votacao(p.id) r;
  end if;
  return jsonb_build_object(
    'partida_id', p.id, 'data', p.data, 'fim', p.fim, 'fecha', public.votacao_fecha(p.fim),
    'aberta', now() <= public.votacao_fecha(p.fim), 'jogadores', to_jsonb(v_jog),
    'posso_votar', coalesce(v_eu = any(v_jog), false), 'meu_voto', v_meu,
    'eleitores', v_eleitores, 'resultado', v_res);
end $$;

-- Pontos de craque somados no ano (ranking e perfil), só de votações já encerradas.
-- Com p_ano nulo, soma todos os anos (opção "Todos" do ranking).
create or replace function public.votacao_ano(p_ano int)
returns table (user_id uuid, pontos int, craques int, perebas int, votos_pereba int, partidas int)
language sql stable security definer set search_path = public as $$
  select r.user_id, sum(r.pontos)::int, (count(*) filter (where r.craque))::int,
    (count(*) filter (where r.pereba))::int, sum(r.votos_pereba)::int, (count(*) filter (where r.pontos > 0))::int
  from public.partidas p
  cross join lateral public.resultado_votacao(p.id) r
  where p_ano is null or extract(year from p.data) = p_ano
  group by r.user_id
$$;

-- Aviso da votação no grupo do WhatsApp (o bot envia na quinta às 12h e às 18h: "enviar votacao").
-- Só há texto com votação aberta de uma pelada que aconteceu (com súmula) e enquanto falta alguém votar;
-- senão devolve null e o bot não envia. A partir das 17h vira o aviso de "últimas horas".
create or replace function privado.mensagem_votacao(p_agora timestamptz default now())
returns text language plpgsql stable set search_path = public, privado as $$
declare
  p public.partidas;
  v_jog int;
  v_votos int;
  v_falta int;
  v_hoje date := (p_agora at time zone 'America/Sao_Paulo')::date;
  v_tarde boolean := extract(hour from (p_agora at time zone 'America/Sao_Paulo')) >= 17;
  v_dia text;
  v_quando text;
  v_fecha date;
  v_fecha_txt text;
  nl text := chr(10);
  txt text;
begin
  select * into p from public.partidas where fim <= p_agora order by fim desc limit 1;
  if not found or p_agora > public.votacao_fecha(p.fim) then return null; end if;
  select count(*) into v_jog from public.estatisticas e where e.partida_id = p.id;
  if v_jog = 0 then return null; end if; -- sem súmula: não teve pelada (ou ainda não foi lançada)
  select count(*) into v_votos from public.votos_partida vp
  where vp.partida_id = p.id
    and exists (select 1 from public.estatisticas e where e.partida_id = p.id and e.user_id = vp.eleitor);
  v_falta := v_jog - v_votos;
  if v_falta <= 0 then return null; end if; -- todo mundo já votou

  v_dia := to_char(p.data, 'DD/MM');
  v_quando := case when v_hoje = p.data + 1 then 'de ontem' when v_hoje = p.data then 'de hoje' else 'de ' || v_dia end;
  v_fecha := (public.votacao_fecha(p.fim) at time zone 'America/Sao_Paulo')::date;
  v_fecha_txt := case when v_fecha = v_hoje then 'hoje' when v_fecha = v_hoje + 1 then 'amanhã'
                      else 'dia ' || to_char(v_fecha, 'DD/MM') end || ' às 23h59';

  if v_tarde then
    txt := '⏰ *Últimas horas da votação da pelada de ' || v_dia || '!*' || nl || nl
        || 'A urna fecha ' || v_fecha_txt || '. Quem jogou ainda pode escolher os 3 craques (3, 2 e 1 ponto) e, se quiser, o pereba. 🐴'
        || nl || nl
        || case when v_votos = 0 then '🗳️ Ninguém votou ainda!'
                else '✅ ' || v_votos || ' de ' || v_jog || case when v_votos = 1 then ' já votou. ' else ' já votaram. ' end
                     || case when v_falta = 1 then 'Falta 1.' else 'Faltam ' || v_falta || '.' end end;
  else
    txt := '🗳️ *Votação da pelada de ' || v_dia || '*' || nl || nl
        || 'Quem foi o craque da pelada ' || v_quando || '? E o pereba? 🐴' || nl
        || 'A urna está aberta no app para quem jogou: escolha 3 craques em ordem (3, 2 e 1 ponto) e, se quiser, o pereba da partida.'
        || nl || nl
        || case when v_votos = 0 then '🗳️ Ninguém votou ainda: seja o primeiro!'
                else '✅ ' || v_votos || ' de ' || v_jog || case when v_votos = 1 then ' já votou.' else ' já votaram.' end end
        || nl || '⏰ Fecha ' || v_fecha_txt || '. Voto secreto: o resultado só sai depois que fechar.';
  end if;
  return txt;
end $$;

-- Porta de entrada do bot (a mesma do whatsapp-bot/banco.sql), agora também com o aviso da votação.
create or replace function public.mensagem_whatsapp(p_tipo text, p_segredo text)
returns text language plpgsql security definer set search_path = public, privado as $$
begin
  if coalesce(p_segredo, '') = ''
     or p_segredo is distinct from (select segredo from privado.whatsapp_config where id = 1) then
    raise exception 'Acesso negado.';
  end if;
  if p_tipo = 'votacao' then return privado.mensagem_votacao(); end if;
  return privado.montar_mensagem(p_tipo);
end $$;
revoke execute on function public.mensagem_whatsapp(text, text) from public;
grant execute on function public.mensagem_whatsapp(text, text) to anon, authenticated;
revoke all on function privado.mensagem_votacao(timestamptz) from public, anon, authenticated;

revoke all on function public.votacao_fecha(timestamptz) from public, anon;
revoke all on function public.jogou_partida(bigint, uuid) from public, anon;
revoke all on function public.votar_partida(bigint, uuid, uuid, uuid, uuid) from public, anon;
revoke all on function public.resultado_votacao(bigint) from public, anon;
revoke all on function public.votacao_atual() from public, anon;
revoke all on function public.votacao_ano(int) from public, anon;
grant execute on function public.votacao_fecha(timestamptz) to authenticated;
grant execute on function public.jogou_partida(bigint, uuid) to authenticated;
grant execute on function public.votar_partida(bigint, uuid, uuid, uuid, uuid) to authenticated;
grant execute on function public.resultado_votacao(bigint) to authenticated;
grant execute on function public.votacao_atual() to authenticated;
grant execute on function public.votacao_ano(int) to authenticated;
