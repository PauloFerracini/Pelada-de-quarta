-- Totais de gols e assistências de 2022 (importados de outra base) para o ranking e o perfil.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Precisa do estatisticas-anuais.sql já rodado. Pode rodar de novo sem duplicar.
-- Fica de fora quem teve 0 gol e 0 assistência (Herminio).

insert into public.estatisticas_anuais (ano, nome_planilha, nome_esperado, user_id, gols, assistencias)
select 2022, v.planilha, v.esperado,
       (select p.id from public.perfis p where lower(p.nome) = lower(v.esperado) limit 1),
       v.g, v.a
from (values
  ('Matheus Freitas De Carvalho', 'Lekinho', 69, 58),
  ('Lucas Ribeiro', 'Lc Ribeiro', 69, 31),
  ('Yuri Viegas', 'Yuri', 52, 32),
  ('Gilson Oliveira Da Silva Junior', 'Junior24', 40, 21),
  ('Flavio Fernandes', 'Flavio', 39, 32),
  ('Rodrigo Santucci', 'Rodrigo Santucci', 36, 33),
  ('Polola', 'Polola', 36, 29),
  ('Alexandre Pereira Schubert', 'XANDÃO', 35, 13),
  ('Gabriel Mourão', 'Gabriel Mourão', 26, 30),
  ('Enzo Viegas Poci', 'Enzo Viegas Poci', 25, 14),
  ('Marcelo Tinoco', 'Marcelocp2', 24, 31),
  ('Alex Duarte', 'Lukaku (Alex Duarte)', 24, 12),
  ('Lincoln Quintanilha', 'Lincoln Quintanilha', 22, 21),
  ('Paulo Ferracini', 'Ferracini', 21, 13),
  ('Andre Alves', 'Dedeco71', 18, 35),
  ('Alex', 'S77', 18, 23),
  ('Wellington Barros Vieira', 'Wellington', 17, 25),
  ('Sampaio', 'Sampaio', 14, 12),
  ('Preto', 'Preto', 9, 26),
  ('Cadu Conde', 'Cadu', 9, 17),
  ('Gabriel André', 'Gabriel Andre', 8, 18),
  ('Brauner Cruz', 'Brauner', 5, 5),
  ('Allan Duarte De Sá', 'Alan', 5, 3),
  ('Gabriel Portugal', 'Portugal', 3, 9),
  ('Ricardo Marcolino Ferreira', 'Ricardo Marcolino', 3, 3),
  ('Alexandre Lattanzi', 'Alexandre Lattanzi', 2, 1),
  ('Igor Moreira', 'Igor Moreira', 1, 4),
  ('Lucas Honorato', 'Lucas Honorato', 1, 1),
  ('Luiz Felipe', 'Luiz Felipe', 0, 2),
  ('Salomão Tavares', 'Salomão Tavares', 0, 3),
  ('Cleo Alves', 'Cléo', 0, 1)
) as v(planilha, esperado, g, a)
on conflict (ano, nome_planilha) do update set
  nome_esperado = excluded.nome_esperado,
  user_id = excluded.user_id,
  gols = excluded.gols,
  assistencias = excluded.assistencias;
