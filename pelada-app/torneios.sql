-- Torneios (edições) e campeões da pelada, com vínculo à conta de cada jogador.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Pode rodar mais de uma vez: a lista de campeões é refeita a cada execução.

-- ---------- Tabelas ----------

create table if not exists public.torneios (
  id bigint primary key,
  nome text not null,                      -- ex.: '2023 - Semestre 2'
  ano int not null,
  semestre int check (semestre in (1, 2))  -- vazio nas edições anuais (2019 e 2020)
);

create table if not exists public.campeoes (
  torneio_id bigint not null references public.torneios (id) on delete cascade,
  nome_titulo text not null,               -- como aparece na lista de campeões
  nome_esperado text not null,             -- nome do cadastro no app (o mesmo para todos os títulos da pessoa)
  user_id uuid references public.perfis (id) on delete set null,
  reserva boolean not null default false,
  observacao text not null default '',
  primary key (torneio_id, nome_titulo)
);

alter table public.torneios enable row level security;
alter table public.campeoes enable row level security;
grant select on public.torneios, public.campeoes to authenticated;
drop policy if exists torneios_ver on public.torneios;
create policy torneios_ver on public.torneios for select to authenticated using (true);
drop policy if exists campeoes_ver on public.campeoes;
create policy campeoes_ver on public.campeoes for select to authenticated using (true);
-- Sem regra de escrita pelo app: os campeões são lançados pelo SQL Editor.

-- ---------- Vínculo automático quando alguém se cadastra com o nome esperado ----------

create or replace function public.vincular_campeoes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.campeoes
     set user_id = new.id
   where user_id is null and lower(nome_esperado) = lower(new.nome);
  return new;
end $$;

drop trigger if exists vincular_campeoes on public.perfis;
create trigger vincular_campeoes after insert on public.perfis
  for each row execute function public.vincular_campeoes();

-- ---------- Edições ----------

insert into public.torneios (id, nome, ano, semestre) values
  (1, '2019', 2019, null),
  (2, '2020', 2020, null),
  (3, '2021 - Semestre 1', 2021, 1),
  (4, '2021 - Semestre 2', 2021, 2),
  (5, '2022 - Semestre 1', 2022, 1),
  (6, '2022 - Semestre 2', 2022, 2),
  (7, '2023 - Semestre 1', 2023, 1),
  (8, '2023 - Semestre 2', 2023, 2),
  (9, '2024 - Semestre 1', 2024, 1),
  (10, '2024 - Semestre 2', 2024, 2),
  (11, '2025 - Semestre 1', 2025, 1),
  (12, '2025 - Semestre 2', 2025, 2),
  (13, '2026 - Semestre 1', 2026, 1),
  (14, '2026 - Semestre 2', 2026, 2)
on conflict (id) do update set nome = excluded.nome, ano = excluded.ano, semestre = excluded.semestre;

-- ---------- Campeões (refeitos a cada execução) ----------

delete from public.campeoes where torneio_id between 1 and 14;

insert into public.campeoes (torneio_id, nome_titulo, nome_esperado, user_id, reserva, observacao)
select v.t, v.titulo, v.esperado,
       (select p.id from public.perfis p where lower(p.nome) = lower(v.esperado) limit 1),
       v.reserva, v.obs
from (values
  -- 2019
  (1, 'André Alves', 'Dedeco71', false, ''),
  (1, 'Bruno', 'Bruno', false, ''),
  (1, 'Flavio', 'Flavio', false, ''),
  (1, 'João', 'João', false, ''),
  (1, 'Lucas', 'Lucas', false, ''),
  (1, 'Pedrinho', 'Pedrinho', false, ''),
  -- 2020
  (2, 'André Alves', 'Dedeco71', false, ''),
  (2, 'Cadu', 'Cadu', false, ''),
  (2, 'Cléo', 'Cléo', false, ''),
  (2, 'Gustavo Conde', 'Gustavo Conde', false, ''),
  (2, 'Ricardo', 'Ricardo Marcolino', false, ''),
  (2, 'Toninho', 'Toninho', false, ''),
  -- 2021 - Semestre 1
  (3, 'Alexandre', 'XANDÃO', false, ''),
  (3, 'Cléo', 'Cléo', false, ''),
  (3, 'Jeff', 'Jeff10', false, ''),
  (3, 'Roberto', 'Roberto', false, ''),
  (3, 'Rodrigo Santucci', 'Rodrigo Santucci', false, ''),
  (3, 'Yuri', 'Yuri', false, ''),
  -- 2021 - Semestre 2
  (4, 'André Alves', 'Dedeco71', false, ''),
  (4, 'Brauner', 'Brauner', false, ''),
  (4, 'Igor', 'Igor Moreira', false, ''),
  (4, 'Portugal', 'Portugal', false, ''),
  (4, 'Ricardo', 'Ricardo Marcolino', false, ''),
  (4, 'Taborda', 'Taborda', false, ''),
  -- 2022 - Semestre 1
  (5, 'Beto', 'Beto', false, ''),
  (5, 'Ferracini', 'Ferracini', false, ''),
  (5, 'Hilário', 'Hilário', false, ''),
  (5, 'Jeff', 'Jeff10', false, ''),
  (5, 'Luiz', 'Luiz', false, ''),
  (5, 'Preto', 'Preto', false, ''),
  -- 2022 - Semestre 2
  (6, 'Alex Duarte', 'Lukaku (Alex Duarte)', false, ''),
  (6, 'André Alves', 'Dedeco71', false, ''),
  (6, 'Enzo', 'Enzo Viegas Poci', false, ''),
  (6, 'Ferracini', 'Ferracini', false, ''),
  (6, 'Igor Moreira', 'Igor Moreira', false, ''),
  (6, 'Ricardo', 'Ricardo Marcolino', false, ''),
  (6, 'Bochecha', 'Bochecha', true, 'reserva'),
  -- 2023 - Semestre 1
  (7, 'Alex Duarte', 'Lukaku (Alex Duarte)', false, ''),
  (7, 'André Alves', 'Dedeco71', false, ''),
  (7, 'Bruno Burn', 'Bruno Burn', false, ''),
  (7, 'Enzo', 'Enzo Viegas Poci', false, ''),
  (7, 'Ferracini', 'Ferracini', false, ''),
  (7, 'Wellington', 'Wellington', false, ''),
  -- 2023 - Semestre 2
  (8, 'Allan', 'Alan', false, ''),
  (8, 'Cléo', 'Cléo', false, ''),
  (8, 'Ferracini', 'Ferracini', false, ''),
  (8, 'Santiago', 'Santiago Velez', false, ''),
  (8, 'Wellington', 'Wellington', false, ''),
  (8, 'Will', 'Will', false, ''),
  -- 2024 - Semestre 1
  (9, 'Hudson', 'Hudson Coutinho', false, ''),
  (9, 'Igor Moreira', 'Igor Moreira', false, ''),
  (9, 'Junior', 'Junior24', false, ''),
  (9, 'Neto', 'Neto Salsa', false, ''),
  (9, 'Preto', 'Preto', false, ''),
  (9, 'Alexandre', 'XANDÃO', false, ''),
  (9, 'LC Ribeiro', 'Lc Ribeiro', true, 'reserva - 1 jogo'),
  -- 2024 - Semestre 2
  (10, 'Erick', 'Erick Barbosa', false, ''),
  (10, 'Julio', 'Julio', false, ''),
  (10, 'Marcelo', 'Marcelocp2', false, ''),
  (10, 'Neto', 'Neto Salsa', false, ''),
  (10, 'Pet', 'Rodrigo Pet', false, ''),
  (10, 'Hudson', 'Hudson Coutinho', true, 'reserva - 2 jogos'),
  (10, 'Duda', 'Duda', true, 'reserva - 1 jogo'),
  (10, 'Lopes', 'Lopes', true, 'reserva - 1 jogo'),
  -- 2025 - Semestre 1
  (11, 'Flavio', 'Flavio', false, ''),
  (11, 'Junior', 'Junior24', false, ''),
  (11, 'Alex Duarte', 'Lukaku (Alex Duarte)', false, ''),
  (11, 'Alessandro', 'Alessandro Jorge', false, ''),
  (11, 'Anderson', 'Anderson', false, ''),
  (11, 'Lucas LC95', 'LC Oliveira', false, ''),
  -- 2025 - Semestre 2
  (12, 'André Alves', 'Dedeco71', false, ''),
  (12, 'Claudinho', 'CL', false, ''),
  (12, 'Ferracini', 'Ferracini', false, ''),
  (12, 'Igor Moreira', 'Igor Moreira', false, ''),
  (12, 'LC Ribeiro', 'Lc Ribeiro', true, 'reserva - 1 jogo'),
  (12, 'Matheus', 'Matheus Carvalho', false, ''),
  -- 2026 - Semestre 1
  (13, 'Alex Duarte', 'Lukaku (Alex Duarte)', false, ''),
  (13, 'Allan', 'Alan', false, ''),
  (13, 'Lucas LC95', 'LC Oliveira', false, ''),
  (13, 'Marcelo', 'Marcelocp2', false, ''),
  (13, 'Marinho', 'Marinho', false, ''),
  (13, 'Mourão', 'Mourão', false, ''),
  -- 2026 - Semestre 2
  (14, 'CL', 'CL', false, ''),
  (14, 'Lopes', 'Lopes', false, ''),
  (14, 'Alexandre', 'XANDÃO', false, ''),
  (14, 'Jatinho', 'Jatinho', false, ''),
  (14, 'Gabriel Gonçalves', 'Gabriel Gonçalves', false, ''),
  (14, 'Preto', 'Preto', false, '')
) as v(t, titulo, esperado, reserva, obs);
