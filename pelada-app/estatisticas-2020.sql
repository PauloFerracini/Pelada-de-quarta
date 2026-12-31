-- Totais de gols e assistências de 2020 (prints do ranking do app antigo) para o ranking e o perfil.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Precisa do estatisticas-anuais.sql já rodado. Pode rodar de novo sem duplicar.
-- Ficam de fora os que tiveram 0 gol e 0 assistência (Henrique Verdan, Paulinho e Raul Gomes).

insert into public.estatisticas_anuais (ano, nome_planilha, nome_esperado, user_id, gols, assistencias)
select 2020, v.planilha, v.esperado,
       (select p.id from public.perfis p where lower(p.nome) = lower(v.esperado) limit 1),
       v.g, v.a
from (values
  ('Gilson Oliveira Da Silva Junior', 'Junior24', 89, 59),
  ('Marcelo Tinoco', 'Marcelocp2', 46, 31),
  ('Gabriel Mourão', 'Gabriel Mourão', 41, 23),
  ('Alexandre Pereira Schubert', 'XANDÃO', 36, 8),
  ('Gabriel Portugal', 'Portugal', 36, 17),
  ('Alex Duarte', 'Lukaku (Alex Duarte)', 34, 17),
  ('Gabriel André', 'Gabriel Andre', 34, 16),
  ('Flavio Fernandes', 'Flavio', 25, 11),
  ('Alex', 'S77', 24, 23),
  ('Lincoln Quintanilha', 'Lincoln Quintanilha', 17, 36),
  ('Ricardo Marcolino Ferreira', 'Ricardo Marcolino', 17, 13),
  ('Lucas Ribeiro', 'Lc Ribeiro', 16, 15),
  ('Jeff', 'Jeff10', 16, 7),
  ('Paulo Ferracini', 'Ferracini', 14, 7),
  ('Cadu Conde', 'Cadu', 13, 17),
  ('Lucas Honorato', 'Lucas Honorato', 12, 5),
  ('Andre Alves', 'Dedeco71', 6, 13),
  ('Luiz Felipe', 'Luiz Felipe', 0, 4)
) as v(planilha, esperado, g, a)
on conflict (ano, nome_planilha) do update set
  nome_esperado = excluded.nome_esperado,
  user_id = excluded.user_id,
  gols = excluded.gols,
  assistencias = excluded.assistencias;
