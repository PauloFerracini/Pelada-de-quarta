-- Cobrança da mensalidade no grupo: além dos dias 9 e 10, passa a sair TODO DIA do dia 11 ao fim do mês
-- (enquanto houver mensalidade em aberto), com o valor do dia: multa de R$ 5,00 do dia 11 ao 15 e de
-- R$ 10,00 a partir do dia 16. No dia 15 avisa que o valor sobe; no último dia, que vira diarista.
-- Ajusta a função já instalada (sem reescrevê-la). Pode rodar mais de uma vez.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.

do $do$
declare
  def text;
  novo text;
begin
  def := pg_get_functiondef('privado.montar_mensagem(text)'::regprocedure);
  if position('>= 11 then' in def) > 0 then return; end if;  -- já aplicado
  novo := regexp_replace(def,
    'elsif extract\(day from hoje\) = 15 then.*?return null;\s*end if;',
    $novo$elsif extract(day from hoje) >= 11 then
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
    end if;$novo$);
  if novo = def then raise exception 'Trecho da cobrança não encontrado em privado.montar_mensagem.'; end if;
  execute novo;
end $do$;
