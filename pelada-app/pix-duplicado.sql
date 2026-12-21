-- Evita que a baixa automática do Pix conte de novo um pagamento que o organizador já lançou à mão.
-- (Aplicado no banco em 17/12/2026.)
--
-- Cada pagamento lançado pela baixa automática guarda a transação do Pix (pagamentos.pix_transacao).
-- Lançamento à mão fica com pix_transacao vazio. Quando chega um Pix, antes de procurar o que está
-- em aberto, a baixa procura um lançamento à mão do mesmo jogador, feito até 3 dias antes ou depois
-- do Pix, com o mesmo valor e ainda não ligado a outro Pix. Se achar, só liga o Pix a ele.

alter table public.pagamentos add column if not exists pix_transacao text;

-- Pagamentos que a baixa automática já fez: ligados ao Pix pelo horário (gravados na mesma transação).
update public.pagamentos pg set pix_transacao = r.transacao
from privado.pix_recebidos r
where r.resultado = 'baixado' and pg.user_id = r.user_id and pg.criado_em = r.atualizado_em
  and pg.pix_transacao is null;

-- Pix de 16/12 do Igor: corrigido à mão em 17/12, fica ligado à diária de 16/12.
update public.pagamentos pg set pix_transacao = 'pix|2026-12-16T20:03:00-03:00|igor moreira dos santos|20.00|1'
from public.partidas pt
where pt.id = pg.partida_id and pt.data = '2026-12-16' and pg.tipo = 'partida'
  and pg.user_id = '48792226-0e79-4e50-a526-13f9f96c6b95' and pg.pix_transacao is null;

-- Lançamento à mão que corresponde a este Pix (ou null).
create or replace function privado.pix_lancado_a_mao(p_user uuid, p_valor numeric, p_recebido_em timestamptz)
returns table (id bigint, descricao text)
language sql stable set search_path to 'public', 'privado' as $$
  select pg.id,
         case when pg.tipo = 'mensal' then 'mensalidade de ' || pg.mes
              else 'diária de ' || to_char(pt.data, 'DD/MM') end
  from pagamentos pg left join partidas pt on pt.id = pg.partida_id
  where pg.user_id = p_user and pg.pix_transacao is null
    and pg.criado_em between p_recebido_em - interval '3 days' and p_recebido_em + interval '3 days'
    and (pg.valor = p_valor
         or (pg.tipo = 'mensal' and pg.valor + coalesce((
               select sum(m.valor) from multas m
                where m.user_id = p_user and m.motivo = 'mensalidade' and m.mes = pg.mes), 0) = p_valor))
  order by abs(extract(epoch from pg.criado_em - p_recebido_em))
  limit 1
$$;

create or replace function public.pix_baixar(p_segredo text, p_transacao text, p_recebido_em timestamp with time zone, p_pagador text, p_valor numeric, p_user uuid, p_pagador_norm text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'privado'
as $function$
declare
  dia date := (p_recebido_em at time zone 'America/Sao_Paulo')::date;
  atual privado.pix_recebidos;
  itens jsonb;
  it jsonb;
  extra numeric;
  txt text := '';
  res text;
  mao record;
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
    -- Já lançado à mão pelo organizador? Então só liga o Pix ao lançamento, sem lançar de novo.
    select * into mao from privado.pix_lancado_a_mao(p_user, p_valor, p_recebido_em);
    if mao.id is not null then
      update pagamentos set pix_transacao = p_transacao where id = mao.id;
      res := 'baixado';
      txt := mao.descricao || ' (já lançada à mão)';
    else
      itens := privado.pix_alocar(p_user, p_valor, dia);
      if itens is null then
        res := 'sem_correspondencia';
        txt := 'o valor não bate com o que ' || (select nome from perfis where id = p_user) || ' tem em aberto';
      else
        res := 'baixado';
        for it in select * from jsonb_array_elements(itens) loop
          if it ->> 'tipo' = 'mensal' then
            insert into pagamentos (user_id, tipo, mes, valor, pix_transacao)
            values (p_user, 'mensal', it ->> 'ref', (select valor_mensal from config where id = 1), p_transacao);
            extra := privado.multa_mensal_em(it ->> 'ref', dia);
            if extra > 0 then
              insert into multas (user_id, motivo, descricao, mes, valor, status, resolvido_em)
              values (p_user, 'mensalidade', 'Atraso da mensalidade de ' || (it ->> 'ref'), it ->> 'ref',
                      extra, 'paga', p_recebido_em);
            end if;
          elsif it ->> 'tipo' = 'partida' then
            insert into pagamentos (user_id, tipo, partida_id, valor, pix_transacao)
            values (p_user, 'partida', (it ->> 'ref')::bigint, (it ->> 'valor')::numeric, p_transacao);
          else
            update multas set status = 'paga', resolvido_em = p_recebido_em
             where id = (it ->> 'ref')::bigint and status = 'pendente';
          end if;
          txt := txt || case when txt = '' then '' else '; ' end || (it ->> 'descricao');
        end loop;
      end if;
    end if;
    -- Lembra o pagador para os próximos Pix.
    if res = 'baixado' and coalesce(p_pagador_norm, '') <> '' then
      insert into privado.pix_pagadores (pagador_norm, user_id) values (p_pagador_norm, p_user)
      on conflict (pagador_norm) do nothing;
    end if;
  end if;

  insert into privado.pix_recebidos (transacao, recebido_em, pagador, valor, user_id, resultado, detalhe, atualizado_em)
  values (p_transacao, p_recebido_em, p_pagador, p_valor, p_user, res, txt, now())
  on conflict (transacao) do update
    set user_id = excluded.user_id, resultado = excluded.resultado,
        detalhe = excluded.detalhe, atualizado_em = now();
  return jsonb_build_object('resultado', res, 'detalhe', txt, 'repetido', false);
end $function$;
