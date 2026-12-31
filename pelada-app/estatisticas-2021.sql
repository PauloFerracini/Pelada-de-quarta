-- Totais de gols e assistências de 2021 (prints do ranking do app antigo) para o ranking e o perfil.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Precisa do estatisticas-anuais.sql já rodado. Pode rodar de novo sem duplicar.
-- Ficam de fora os que tiveram 0 gol e 0 assistência (Henrique Verdan, Paulinho, Raul Gomes e Hugo Mafra).

insert into public.estatisticas_anuais (ano, nome_planilha, nome_esperado, user_id, gols, assistencias)
select 2021, v.planilha, v.esperado,
       (select p.id from public.perfis p where lower(p.nome) = lower(v.esperado) limit 1),
       v.g, v.a
from (values
  ('Lincoln Quintanilha', 'Lincoln Quintanilha', 65, 65),
  ('Alexandre Pereira Schubert', 'XANDÃO', 51, 20),
  ('Yuri Viegas', 'Yuri', 47, 21),
  ('Alex Duarte', 'Lukaku (Alex Duarte)', 45, 38),
  ('Gabriel Mourão', 'Gabriel Mourão', 42, 24),
  ('Alessandro Eronides De Lima Silva', 'Sandro Monster', 42, 26),
  ('Paulo Ferracini', 'Ferracini', 40, 32),
  ('Marcelo Tinoco', 'Marcelocp2', 38, 34),
  ('Rodrigo Santucci', 'Rodrigo Santucci', 33, 33),
  ('Flavio Fernandes', 'Flavio', 33, 42),
  ('Jeff', 'Jeff10', 33, 25),
  ('Ricardo Marcolino Ferreira', 'Ricardo Marcolino', 30, 14),
  ('Gilson Oliveira Da Silva Junior', 'Junior24', 27, 15),
  ('Andre Alves', 'Dedeco71', 24, 20),
  ('Gabriel Portugal', 'Portugal', 19, 29),
  ('Polola', 'Polola', 17, 9),
  ('Wellington Barros Vieira', 'Wellington', 15, 13),
  ('Cadu Conde', 'Cadu', 15, 9),
  ('Matheus Freitas De Carvalho', 'Lekinho', 13, 13),
  ('Lucas Ribeiro', 'Lc Ribeiro', 11, 2),
  ('Enzo Viegas Poci', 'Enzo Viegas Poci', 9, 13),
  ('Alex', 'S77', 7, 19),
  ('Allan Duarte De Sá', 'Alan', 4, 2),
  ('Cleo Alves', 'Cléo', 3, 6),
  ('Igor Moreira', 'Igor Moreira', 3, 4),
  ('Luiz Felipe', 'Luiz Felipe', 0, 8),
  ('Brauner Cruz', 'Brauner', 0, 2),
  ('Alexandre Lattanzi', 'Alexandre Lattanzi', 0, 1)
) as v(planilha, esperado, g, a)
on conflict (ano, nome_planilha) do update set
  nome_esperado = excluded.nome_esperado,
  user_id = excluded.user_id,
  gols = excluded.gols,
  assistencias = excluded.assistencias;
