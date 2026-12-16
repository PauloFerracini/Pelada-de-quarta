-- Regra da mensalidade do Manual: vence dia 10; dias 11 a 15, multa de R$ 5,00 (multa_mensal_apos_10);
-- a partir do dia 16, multa de R$ 10,00 (multa_mensal_apos_20 — o nome da coluna ficou o antigo).
-- Antes o segundo acréscimo só valia depois do dia 20.
-- Ajusta as funções já instaladas (sem reescrevê-las). Pode rodar mais de uma vez.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.

do $$
declare
  f record;
  def text;
  novo text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('public', 'multa_mensalidade_hoje'), ('privado', 'multa_mensal_em'), ('privado', 'montar_mensagem'))
  loop
    def := pg_get_functiondef(f.oid);
    novo := def;
    novo := replace(novo, 'extract(day from hoje) > 20 then return c.multa_mensal_apos_20', 'extract(day from hoje) > 15 then return c.multa_mensal_apos_20');
    novo := replace(novo, 'extract(day from p_dia) > 20 then return c.multa_mensal_apos_20', 'extract(day from p_dia) > 15 then return c.multa_mensal_apos_20');
    novo := replace(novo, ''' (do dia 11 ao 20)''', ''' (do dia 11 ao 15)''');
    novo := replace(novo, ''' (depois do dia 20).''', ''' (a partir do dia 16).''');
    novo := replace(novo, 'elsif extract(day from hoje) = 20 then', 'elsif extract(day from hoje) = 15 then');
    if novo <> def then execute novo; end if;
  end loop;
end $$;

comment on column public.config.multa_mensal_apos_10 is 'Acréscimo da mensalidade do dia 11 ao 15';
comment on column public.config.multa_mensal_apos_20 is 'Acréscimo da mensalidade a partir do dia 16';
