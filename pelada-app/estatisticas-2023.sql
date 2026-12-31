-- Totais de gols e assistências de 2023 (importados de outra base) para o ranking e o perfil.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Precisa do estatisticas-anuais.sql já rodado. Pode rodar de novo sem duplicar.
-- Ficam de fora os que tiveram 0 gol e 0 assistência (Anderson, Henrique Verdan, Hugo Mafra, Cadu Conde e Taciano).

insert into public.estatisticas_anuais (ano, nome_planilha, nome_esperado, user_id, gols, assistencias)
select 2023, v.planilha, v.esperado,
       (select p.id from public.perfis p where lower(p.nome) = lower(v.esperado) limit 1),
       v.g, v.a
from (values
  ('Paulo Ferracini', 'Ferracini', 81, 38),
  ('Lucas Ribeiro', 'Lc Ribeiro', 69, 44),
  ('Gilson Oliveira Da Silva Junior', 'Junior24', 65, 54),
  ('Alexandre Pereira Schubert', 'XANDÃO', 62, 10),
  ('Enzo Viegas Poci', 'Enzo Viegas Poci', 57, 38),
  ('Yuri Viegas', 'Yuri', 52, 20),
  ('Flavio Fernandes', 'Flavio', 41, 56),
  ('Wellington Barros Vieira', 'Wellington', 37, 38),
  ('Alex Duarte', 'Lukaku (Alex Duarte)', 37, 30),
  ('Andre Alves', 'Dedeco71', 31, 32),
  ('Preto', 'Preto', 31, 34),
  ('Ewerton Lopes', 'Lopes', 29, 20),
  ('Igor Moreira', 'Igor Moreira', 27, 27),
  ('Gabriel Mourão', 'Gabriel Mourão', 26, 32),
  ('Marcelo Tinoco', 'Marcelocp2', 25, 31),
  ('Rodrigo Santucci', 'Rodrigo Santucci', 14, 13),
  ('Luiz Paulo', 'Luiz Paulo', 12, 9),
  ('Alex', 'S77', 11, 10),
  ('Gabriel André', 'Gabriel Andre', 11, 19),
  ('Allan Duarte De Sá', 'Alan', 11, 3),
  ('Polola', 'Polola', 10, 10),
  ('Santiago Velez', 'Santiago Velez', 8, 15),
  ('Gabriel Portugal', 'Portugal', 7, 5),
  ('Ricardo Marcolino Ferreira', 'Ricardo Marcolino', 6, 5),
  ('Jeff', 'Jeff10', 6, 5),
  ('Lincoln Quintanilha', 'Lincoln Quintanilha', 5, 15),
  ('José Junior', 'José Junior', 5, 6),
  ('José Victor FONSECA', 'José Victor Fonseca', 4, 9),
  ('Salomão Tavares', 'Salomão Tavares', 4, 4),
  ('Matheus Carvalho', 'Matheus Carvalho', 4, 2),
  ('Neto Salsa', 'Neto Salsa', 3, 1),
  ('Cleo Alves', 'Cléo', 2, 3),
  ('Brauner Cruz', 'Brauner', 1, 2),
  ('Lucas Honorato', 'Lucas Honorato', 1, 2),
  ('Paulinho', 'Paulinho', 1, 0),
  ('Alexandre Lattanzi', 'Alexandre Lattanzi', 1, 1),
  ('Luiz Felipe', 'Luiz Felipe', 0, 14),
  ('Alessandro Eronides De Lima Silva', 'Sandro Monster', 0, 2),
  ('Raul Gomes', 'Raul Gomes', 0, 1)
) as v(planilha, esperado, g, a)
on conflict (ano, nome_planilha) do update set
  nome_esperado = excluded.nome_esperado,
  user_id = excluded.user_id,
  gols = excluded.gols,
  assistencias = excluded.assistencias;
