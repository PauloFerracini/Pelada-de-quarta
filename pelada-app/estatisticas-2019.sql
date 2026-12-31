-- Totais de gols e assistências de 2019 (prints do ranking do app antigo) para o ranking e o perfil.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Precisa do estatisticas-anuais.sql já rodado. Pode rodar de novo sem duplicar.
-- Ficam de fora os que tiveram 0 gol e 0 assistência (Andre Alves e os seguintes do ranking).

insert into public.estatisticas_anuais (ano, nome_planilha, nome_esperado, user_id, gols, assistencias)
select 2019, v.planilha, v.esperado,
       (select p.id from public.perfis p where lower(p.nome) = lower(v.esperado) limit 1),
       v.g, v.a
from (values
  ('Alex Duarte', 'Lukaku (Alex Duarte)', 18, 12),
  ('Marcelo Tinoco', 'Marcelocp2', 14, 10),
  ('Flavio Fernandes', 'Flavio', 10, 1),
  ('Gabriel Mourão', 'Gabriel Mourão', 10, 11),
  ('Gabriel André', 'Gabriel Andre', 8, 3),
  ('Cadu Conde', 'Cadu', 6, 4),
  ('Alex', 'S77', 3, 0),
  ('Lucas Honorato', 'Lucas Honorato', 3, 11),
  ('Gabriel Portugal', 'Portugal', 2, 2),
  ('Alexandre Pereira Schubert', 'XANDÃO', 1, 0),
  ('Gilson Oliveira Da Silva Junior', 'Junior24', 0, 1)
) as v(planilha, esperado, g, a)
on conflict (ano, nome_planilha) do update set
  nome_esperado = excluded.nome_esperado,
  user_id = excluded.user_id,
  gols = excluded.gols,
  assistencias = excluded.assistencias;
