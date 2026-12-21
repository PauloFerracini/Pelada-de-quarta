-- Convocação das 17h: avisa "Lista fechada" quando as vagas estão completas.
-- Lista de inscritos da quarta (16h30): acrescenta a última chamada antes das 17h.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run. Pode rodar mais de uma vez.

create or replace function privado.montar_mensagem(p_tipo text)
returns text language plpgsql as $$
declare
  pt public.partidas;
  c public.config;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  meses text[] := array['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto',
                        'setembro', 'outubro', 'novembro', 'dezembro'];
  v_dia text;
  n_jog int; n_gol int; n_esp int; n_bloq int;
  apos boolean := (p_tipo = 'convocacao');
  nl text := chr(10);
  txt text;
  abertos text;
  n_abertos int;
  artilharia text;
  ultimo_dia boolean;
  mes_txt text;
begin
  select * into c from public.config where id = 1;

  -- 'cobranca_teste' ignora o dia e serve só para conferir o texto antes de uma cobrança real.
  if p_tipo in ('cobranca', 'cobranca_teste') then
    -- Quem entrou com o WhatsApp vira marcação (@número); o bot transforma em menção no grupo.
    select string_agg('• ' || coalesce('@' || split_part(u.email, '@', 1), m.nome), nl order by m.nome), count(*)
      into abertos, n_abertos
    from public.mensalistas_em_aberto(to_char(hoje, 'YYYY-MM')) m
    left join auth.users u on u.id = m.id and u.email like '%@peladaquarta.netlify.app';
    if coalesce(n_abertos, 0) = 0 then return null; end if;
    mes_txt := meses[extract(month from hoje)::int];
    ultimo_dia := extract(month from hoje + 1) <> extract(month from hoje);
    if p_tipo = 'cobranca_teste' then
      txt := '[TESTE] 💰 *Mensalidade de ' || mes_txt || ' em atraso*' || nl
          || 'Valor: ' || public.fmt_valor(c.valor_mensal)
          || ' + multa de ' || public.fmt_valor(c.multa_mensal_apos_10) || ' (do dia 11 ao 15)'
          || ' ou ' || public.fmt_valor(c.multa_mensal_apos_20) || ' (a partir do dia 16).';
    elsif extract(day from hoje) = 9 then
      txt := '💰 *Mensalidade de ' || mes_txt || '*' || nl
          || 'Vence amanhã, dia 10: ' || public.fmt_valor(c.valor_mensal) || '.';
    elsif extract(day from hoje) = 10 then
      txt := '💰 *Mensalidade de ' || mes_txt || '*' || nl
          || 'Hoje é o último dia para pagar sem multa: ' || public.fmt_valor(c.valor_mensal) || '.';
    elsif extract(day from hoje) >= 11 then
      -- Do dia 11 ao fim do mês a cobrança sai todo dia, com o valor do dia (multa do Manual).
      txt := '💰 *Mensalidade de ' || mes_txt || ' em atraso*' || nl
          || 'Hoje o valor é '
          || public.fmt_valor(c.valor_mensal + case when extract(day from hoje) > 15
                                                   then c.multa_mensal_apos_20 else c.multa_mensal_apos_10 end)
          || ' (' || public.fmt_valor(c.valor_mensal) || ' + '
          || public.fmt_valor(case when extract(day from hoje) > 15
                                   then c.multa_mensal_apos_20 else c.multa_mensal_apos_10 end)
          || ' de multa).';
      if extract(day from hoje) = 15 then
        txt := txt || nl || 'A partir de amanhã o valor passa para '
            || public.fmt_valor(c.valor_mensal + c.multa_mensal_apos_20) || '.';
      end if;
      if ultimo_dia then
        txt := txt || nl || 'Hoje é o último dia do mês: quem não pagar perde a vaga fixa e vira diarista.';
      end if;
    else
      return null;
    end if;
    txt := txt || nl || nl || '*Em aberto (' || n_abertos || ')*' || nl || abertos;
    if c.chave_pix <> '' then
      txt := txt || nl || nl || 'Chave Pix: ' || c.chave_pix;
    end if;
    return txt;
  end if;

  select * into pt from public.garantir_partida();
  v_dia := to_char(pt.inicio at time zone 'America/Sao_Paulo', 'DD/MM');

  select count(*) filter (where grupo = 'jogador'),
         count(*) filter (where grupo = 'goleiro'),
         count(*) filter (where grupo = 'espera'),
         count(*) filter (where grupo = 'bloqueado')
    into n_jog, n_gol, n_esp, n_bloq
  from privado.lista_partida(pt.id, apos);

  if p_tipo = 'convocacao' then
    txt := '⚽ *' || c.nome_grupo || '* — quarta ' || v_dia || ', 20h às 22h' || nl || nl
        || '*Convocados (' || n_jog || '/' || c.vagas || ')*' || nl
        || privado.bloco(pt.id, true, 'jogador') || nl || nl
        || '*Goleiros*' || nl || privado.bloco(pt.id, true, 'goleiro');
    if n_esp > 0 then
      txt := txt || nl || nl || '*Lista de espera*' || nl || privado.bloco(pt.id, true, 'espera');
    end if;
    if n_bloq > 0 then
      txt := txt || nl || nl || '*Fora por mensalidade em aberto*' || nl || privado.bloco(pt.id, true, 'bloqueado');
    end if;
    if n_jog < c.vagas then
      txt := txt || nl || nl || 'Ainda há ' || (c.vagas - n_jog) || ' vaga(s): quem confirmar agora entra direto.';
    else
      txt := txt || nl || nl || '🔒 *Lista fechada!* ' || c.vagas || '/' || c.vagas
          || ' confirmados. Quem confirmar agora entra na lista de espera.';
    end if;
    txt := txt || nl || nl || 'Não vai poder ir? Cancele no app para liberar a vaga.';
  elsif p_tipo = 'lembrete' then
    txt := '⚽ *' || c.nome_grupo || '* — quarta ' || v_dia || ', 20h às 22h' || nl || nl
        || '*Mensalistas confirmados (' || n_jog || '/' || c.vagas || ')*' || nl
        || privado.bloco(pt.id, false, 'jogador') || nl || nl
        || '*Goleiros (' || n_gol || ')*' || nl
        || privado.bloco(pt.id, false, 'goleiro');
    if n_esp > 0 then
      txt := txt || nl || nl || '*Lista de espera (' || n_esp || ')*' || nl
          || privado.bloco(pt.id, false, 'espera');
    end if;
    txt := txt || nl || nl
        || 'Mensalistas têm prioridade até as 17h de hoje. Depois disso, as vagas que sobrarem vão para a lista de espera.';

    -- Última pelada do mês: quem está com a mensalidade em aberto não joga.
    if public.ultima_pelada_do_mes(pt.data) then
      select string_agg('• ' || m.nome, nl order by m.nome), count(*)
        into abertos, n_abertos
      from public.mensalistas_em_aberto(to_char(pt.data, 'YYYY-MM')) m;
      if coalesce(n_abertos, 0) > 0 then
        txt := txt || nl || nl || '⚠️ *Última pelada do mês*: quem não pagar a mensalidade até as 17h não joga hoje.'
            || nl || abertos;
      end if;
    end if;

    -- Artilharia do ano (três primeiros), com o mesmo ranking do app (planilha importada + súmulas).
    select string_agg(pos || '. ' || nome || ' (' || gols || ')', nl order by pos)
      into artilharia
    from (
      select row_number() over (order by r.gols desc, pe.nome) as pos, pe.nome, r.gols
      from public.ranking_ano(extract(year from pt.data)::int) r
      join public.perfis pe on pe.id = r.user_id
      where r.gols > 0
      order by r.gols desc, pe.nome
      limit 3
    ) t;
    if artilharia is not null then
      txt := txt || nl || nl || '*Artilharia de ' || extract(year from pt.data)::int || '*' || nl || artilharia;
    end if;
  elsif p_tipo = 'presenca_assist' then
    -- Lista de presença no formato do lembrete, com os 3 primeiros em artilharia e em assistências do ano.
    txt := '📋 *' || c.nome_grupo || '* — presença quarta ' || v_dia || ', 20h às 22h' || nl || nl
        || '*Mensalistas confirmados (' || n_jog || '/' || c.vagas || ')*' || nl
        || privado.bloco(pt.id, false, 'jogador') || nl || nl
        || '*Goleiros (' || n_gol || ')*' || nl
        || privado.bloco(pt.id, false, 'goleiro');
    if n_esp > 0 then
      txt := txt || nl || nl || '*Lista de espera (' || n_esp || ')*' || nl
          || privado.bloco(pt.id, false, 'espera');
    end if;
    txt := txt || nl || nl || '*Artilharia de ' || extract(year from pt.data)::int || '*' || nl
        || coalesce((
             select string_agg(x.pos || '. ' || x.nome || ' (' || x.gols || ')', nl order by x.pos)
             from (
               select row_number() over (order by r.gols desc, pe.nome) as pos, pe.nome, r.gols
               from public.ranking_ano(extract(year from pt.data)::int) r
               join public.perfis pe on pe.id = r.user_id
               where r.gols > 0
             ) x
             where x.pos <= 3
           ), '—');
    txt := txt || nl || nl || '*Assistências de ' || extract(year from pt.data)::int || '*' || nl
        || coalesce((
             select string_agg(x.pos || '. ' || x.nome || ' (' || x.assistencias || ')', nl order by x.pos)
             from (
               select row_number() over (order by r.assistencias desc, pe.nome) as pos, pe.nome, r.assistencias
               from public.ranking_ano(extract(year from pt.data)::int) r
               join public.perfis pe on pe.id = r.user_id
               where r.assistencias > 0
             ) x
             where x.pos <= 3
           ), '—');
  elsif p_tipo = 'inscritos' then
    -- Lista de inscritos para divulgação (segunda, terça e quarta 16h30): a mesma lista da quarta.
    txt := '📋 *' || c.nome_grupo || '* — inscritos para quarta ' || v_dia || ', 20h às 22h' || nl || nl
        || '*Mensalistas confirmados (' || n_jog || '/' || c.vagas || ')*' || nl
        || privado.bloco(pt.id, false, 'jogador') || nl || nl
        || '*Goleiros (' || n_gol || ')*' || nl
        || privado.bloco(pt.id, false, 'goleiro');
    if n_esp > 0 then
      txt := txt || nl || nl || '*Lista de espera (' || n_esp || ')*' || nl
          || privado.bloco(pt.id, false, 'espera');
    end if;
    -- No próprio dia (envio das 16h30): última chamada antes do fim da prioridade.
    if hoje = pt.data then
      txt := txt || nl || nl || '⏰ *Última chamada:* a prioridade dos mensalistas acaba às 17h. '
          || 'Depois disso, as vagas que sobrarem vão para a lista de espera.';
    end if;
  else
    raise exception 'Tipo de notificação desconhecido: %', p_tipo;
  end if;
  return txt;
end $$;
