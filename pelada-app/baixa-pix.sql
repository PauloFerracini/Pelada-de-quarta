-- Baixa automática dos Pix recebidos no PicPay (mensalidades, diárias e multas).
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Rode depois de: supabase.sql, historico.sql, whatsapp.sql, banco.sql, cobranca-multas.sql e
-- estatisticas-anuais.sql. Pode rodar mais de uma vez.
--
-- Quem lê o extrato é a tarefa agendada do Claude; quem associa o pagador ao jogador é o programa
-- whatsapp-bot/baixa-pix.mjs. O banco só aceita os pedidos que vêm com o segredo do config.json.

-- ---------- Tabelas (fora da API do site) ----------

-- Todo Pix recebido que já passou pela baixa automática, com o resultado.
create table if not exists privado.pix_recebidos (
  transacao text primary key,
  recebido_em timestamptz not null,
  pagador text not null,
  valor numeric(10, 2) not null,
  user_id uuid references public.perfis (id) on delete set null,
  resultado text not null check (resultado in ('baixado', 'sem_jogador', 'sem_correspondencia', 'ignorado')),
  detalhe text not null default '',
  atualizado_em timestamptz not null default now()
);
alter table privado.pix_recebidos enable row level security;

-- Pagadores já reconhecidos: o próximo Pix da mesma pessoa vai direto para o jogador certo.
create table if not exists privado.pix_pagadores (
  pagador_norm text primary key,               -- nome do pagador sem acentos, em minúsculas
  user_id uuid not null references public.perfis (id) on delete cascade,
  criado_em timestamptz not null default now()
);
alter table privado.pix_pagadores enable row level security;

-- ---------- Apoio ----------

create or replace function privado.checar_segredo(p_segredo text) returns void
language plpgsql stable as $$
begin
  if coalesce(p_segredo, '') = ''
     or p_segredo is distinct from (select segredo from privado.whatsapp_config where id = 1) then
    raise exception 'Acesso negado.';
  end if;
end $$;

-- Acréscimo da mensalidade de um mês se paga no dia informado (mesma regra de multa_mensalidade_hoje).
create or replace function privado.multa_mensal_em(p_mes text, p_dia date) returns numeric
language plpgsql stable set search_path = public as $$
declare
  mes_dia text := to_char(p_dia, 'YYYY-MM');
  c config;
begin
  select * into c from config where id = 1;
  if p_mes > mes_dia then return 0; end if;
  if p_mes < mes_dia or extract(day from p_dia) > 15 then return c.multa_mensal_apos_20; end if;
  if extract(day from p_dia) > 10 then return c.multa_mensal_apos_10; end if;
  return 0;
end $$;

-- O que o jogador tem em aberto, na ordem em que deve ser quitado (mais antigo primeiro).
-- Valores calculados para um pagamento feito no dia p_dia.
create or replace function privado.pix_itens(p_user uuid, p_dia date)
returns table (ordem date, tipo text, ref text, valor numeric, descricao text)
language sql stable set search_path = public, privado as $$
  with pe as (select * from perfis where id = p_user),
  c as (select * from config where id = 1),
  -- Mensalidades: mês atual, os dois anteriores (só os controlados pelo app) e o próximo a partir do dia 25.
  meses as (
    select to_char(m, 'YYYY-MM') as mes, m::date as inicio
    from generate_series(date_trunc('month', p_dia) - interval '2 months',
                         date_trunc('month', p_dia) + case when extract(day from p_dia) >= 25
                                                           then interval '1 month' else interval '0' end,
                         interval '1 month') m
  )
  select ms.inicio, 'mensal', ms.mes,
         c.valor_mensal + privado.multa_mensal_em(ms.mes, p_dia),
         'mensalidade de ' || ms.mes
           || case when privado.multa_mensal_em(ms.mes, p_dia) > 0
                   then ' com acréscimo de ' || fmt_valor(privado.multa_mensal_em(ms.mes, p_dia)) else '' end
  from pe, c, meses ms
  where pe.tipo = 'mensalista' and not pe.goleiro
    and ms.mes >= to_char(pe.criado_em at time zone 'America/Sao_Paulo', 'YYYY-MM')
    and (ms.mes >= to_char(p_dia, 'YYYY-MM') or mes_controlado(ms.mes))
    and not exists (select 1 from pagamentos pg where pg.user_id = p_user and pg.tipo = 'mensal' and pg.mes = ms.mes)
  union all
  -- Diárias: partidas dos últimos 60 dias (e a da semana) em que o diarista estava na lista.
  select pt.data, 'partida', pt.id::text, c.valor_diaria, 'diária de ' || to_char(pt.data, 'DD/MM')
  from pe, c, presencas pr join partidas pt on pt.id = pr.partida_id
  where pr.user_id = p_user and pe.tipo = 'diarista' and not pe.goleiro and c.valor_diaria > 0
    and pt.data between p_dia - 60 and p_dia + 7
    and not exists (select 1 from pagamentos pg where pg.user_id = p_user and pg.tipo = 'partida' and pg.partida_id = pt.id)
  union all
  -- Multas pendentes.
  select (m.criado_em at time zone 'America/Sao_Paulo')::date, 'multa', m.id::text, m.valor,
         'multa: ' || m.descricao
  from multas m
  where m.user_id = p_user and m.status = 'pendente' and m.valor > 0
  order by 1, 2
$$;

-- Escolhe o que o valor pago quita: primeiro um item com o valor exato (o mais antigo),
-- depois a soma dos itens em ordem cronológica. Sem combinação exata, não quita nada.
create or replace function privado.pix_alocar(p_user uuid, p_valor numeric, p_dia date)
returns jsonb language plpgsql stable set search_path = public, privado as $$
declare
  it record;
  soma numeric := 0;
  escolhidos jsonb := '[]';
begin
  select to_jsonb(i) into escolhidos
  from privado.pix_itens(p_user, p_dia) i where i.valor = p_valor order by i.ordem limit 1;
  if escolhidos is not null then return jsonb_build_array(escolhidos); end if;

  escolhidos := '[]';
  for it in select * from privado.pix_itens(p_user, p_dia) loop
    soma := soma + it.valor;
    escolhidos := escolhidos || to_jsonb(it);
    if soma = p_valor then return escolhidos; end if;
    if soma > p_valor then exit; end if;
  end loop;
  return null;
end $$;

-- ---------- Portas de entrada do programa (exigem o segredo) ----------

-- Jogadores, apelidos conhecidos, pendências e Pix já resolvidos.
create or replace function public.pix_dados(p_segredo text)
returns jsonb language plpgsql security definer set search_path = public, privado as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform privado.checar_segredo(p_segredo);
  return jsonb_build_object(
    'jogadores', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pe.id, 'nome', pe.nome, 'tipo', pe.tipo, 'goleiro', pe.goleiro,
        'apelidos', coalesce((select jsonb_agg(distinct ea.nome_planilha)
                                from estatisticas_anuais ea where ea.user_id = pe.id), '[]'),
        'itens', coalesce((select jsonb_agg(to_jsonb(i)) from privado.pix_itens(pe.id, hoje) i), '[]')
      ) order by pe.nome) from perfis pe), '[]'),
    'pagadores', coalesce((select jsonb_object_agg(pagador_norm, user_id) from privado.pix_pagadores), '{}'),
    'resolvidos', coalesce((select jsonb_agg(transacao) from privado.pix_recebidos
                              where resultado in ('baixado', 'ignorado')), '[]'),
    'ultimo', (select max(recebido_em) from privado.pix_recebidos)
  );
end $$;
revoke execute on function public.pix_dados(text) from public;
grant execute on function public.pix_dados(text) to anon, authenticated;

-- Dá baixa de um Pix. Sem jogador (p_user nulo) ou sem valor que bata, só registra para conferência.
create or replace function public.pix_baixar(
  p_segredo text, p_transacao text, p_recebido_em timestamptz, p_pagador text, p_valor numeric,
  p_user uuid, p_pagador_norm text)
returns jsonb language plpgsql security definer set search_path = public, privado as $$
declare
  dia date := (p_recebido_em at time zone 'America/Sao_Paulo')::date;
  atual privado.pix_recebidos;
  itens jsonb;
  it jsonb;
  extra numeric;
  txt text := '';
  res text;
begin
  perform privado.checar_segredo(p_segredo);
  select * into atual from privado.pix_recebidos where transacao = p_transacao;
  if atual.resultado in ('baixado', 'ignorado') then
    return jsonb_build_object('resultado', atual.resultado, 'detalhe', atual.detalhe, 'repetido', true);
  end if;

  if p_user is null then
    res := 'sem_jogador';
    txt := 'pagador não associado a nenhum jogador';
  else
    itens := privado.pix_alocar(p_user, p_valor, dia);
    if itens is null then
      res := 'sem_correspondencia';
      txt := 'o valor não bate com o que ' || (select nome from perfis where id = p_user) || ' tem em aberto';
    else
      res := 'baixado';
      for it in select * from jsonb_array_elements(itens) loop
        if it ->> 'tipo' = 'mensal' then
          insert into pagamentos (user_id, tipo, mes, valor)
          values (p_user, 'mensal', it ->> 'ref', (select valor_mensal from config where id = 1));
          extra := privado.multa_mensal_em(it ->> 'ref', dia);
          if extra > 0 then
            insert into multas (user_id, motivo, descricao, mes, valor, status, resolvido_em)
            values (p_user, 'mensalidade', 'Atraso da mensalidade de ' || (it ->> 'ref'), it ->> 'ref',
                    extra, 'paga', p_recebido_em);
          end if;
        elsif it ->> 'tipo' = 'partida' then
          insert into pagamentos (user_id, tipo, partida_id, valor)
          values (p_user, 'partida', (it ->> 'ref')::bigint, (it ->> 'valor')::numeric);
        else
          update multas set status = 'paga', resolvido_em = p_recebido_em
           where id = (it ->> 'ref')::bigint and status = 'pendente';
        end if;
        txt := txt || case when txt = '' then '' else '; ' end || (it ->> 'descricao');
      end loop;
      -- Lembra o pagador para os próximos Pix.
      if coalesce(p_pagador_norm, '') <> '' then
        insert into privado.pix_pagadores (pagador_norm, user_id) values (p_pagador_norm, p_user)
        on conflict (pagador_norm) do nothing;
      end if;
    end if;
  end if;

  insert into privado.pix_recebidos (transacao, recebido_em, pagador, valor, user_id, resultado, detalhe, atualizado_em)
  values (p_transacao, p_recebido_em, p_pagador, p_valor, p_user, res, txt, now())
  on conflict (transacao) do update
    set user_id = excluded.user_id, resultado = excluded.resultado,
        detalhe = excluded.detalhe, atualizado_em = now();
  return jsonb_build_object('resultado', res, 'detalhe', txt, 'repetido', false);
end $$;
revoke execute on function public.pix_baixar(text, text, timestamptz, text, numeric, uuid, text) from public;
grant execute on function public.pix_baixar(text, text, timestamptz, text, numeric, uuid, text) to anon, authenticated;

-- Pix que ainda precisam de conferência (sem jogador ou sem valor que bata).
create or replace function public.pix_pendentes(p_segredo text)
returns table (transacao text, recebido_em timestamptz, pagador text, valor numeric, jogador text, resultado text, detalhe text)
language plpgsql security definer set search_path = public, privado as $$
begin
  perform privado.checar_segredo(p_segredo);
  return query
    select r.transacao, r.recebido_em, r.pagador, r.valor, pe.nome, r.resultado, r.detalhe
    from privado.pix_recebidos r left join perfis pe on pe.id = r.user_id
    where r.resultado in ('sem_jogador', 'sem_correspondencia')
    order by r.recebido_em;
end $$;
revoke execute on function public.pix_pendentes(text) from public;
grant execute on function public.pix_pendentes(text) to anon, authenticated;

-- Ensina quem é o pagador (vale para os Pix pendentes e os próximos).
create or replace function public.pix_associar(p_segredo text, p_pagador_norm text, p_user uuid)
returns void language plpgsql security definer set search_path = public, privado as $$
begin
  perform privado.checar_segredo(p_segredo);
  insert into privado.pix_pagadores (pagador_norm, user_id) values (p_pagador_norm, p_user)
  on conflict (pagador_norm) do update set user_id = excluded.user_id;
end $$;
revoke execute on function public.pix_associar(text, text, uuid) from public;
grant execute on function public.pix_associar(text, text, uuid) to anon, authenticated;

-- Marca um Pix como "não é da pelada", para não aparecer mais nos avisos.
create or replace function public.pix_ignorar(p_segredo text, p_transacao text)
returns void language plpgsql security definer set search_path = public, privado as $$
begin
  perform privado.checar_segredo(p_segredo);
  update privado.pix_recebidos set resultado = 'ignorado', detalhe = 'não é da pelada', atualizado_em = now()
   where transacao = p_transacao and resultado <> 'baixado';
end $$;
revoke execute on function public.pix_ignorar(text, text) from public;
grant execute on function public.pix_ignorar(text, text) to anon, authenticated;
