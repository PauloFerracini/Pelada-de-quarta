-- Totais anuais de gols e assistências (importados de planilha) e vínculo com o cadastro.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Pode rodar mais de uma vez. Rode depois do supabase.sql e do financeiro-estatisticas.sql.

-- ---------- Tabela ----------

create table if not exists public.estatisticas_anuais (
  ano int not null check (ano between 2000 and 2100),
  nome_planilha text not null,                 -- como aparece na planilha
  nome_esperado text not null,                 -- nome do cadastro no app (usado para vincular)
  user_id uuid references public.perfis (id) on delete set null,  -- vazio enquanto não se cadastrou
  gols int not null default 0 check (gols >= 0),
  assistencias int not null default 0 check (assistencias >= 0),
  primary key (ano, nome_planilha)
);

alter table public.estatisticas_anuais enable row level security;
grant select on public.estatisticas_anuais to authenticated;
drop policy if exists estatisticas_anuais_ver on public.estatisticas_anuais;
create policy estatisticas_anuais_ver on public.estatisticas_anuais for select to authenticated using (true);
-- Sem regra de escrita pelo app: a importação e os vínculos são feitos pelo SQL Editor.

-- ---------- Vínculo automático quando alguém se cadastra com o nome esperado ----------

create or replace function public.vincular_anuais() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.estatisticas_anuais
     set user_id = new.id
   where user_id is null and lower(nome_esperado) = lower(new.nome);
  return new;
end $$;

drop trigger if exists vincular_anuais on public.perfis;
create trigger vincular_anuais after insert on public.perfis
  for each row execute function public.vincular_anuais();

-- Vínculo manual de um nome da planilha com uma conta (para casos que não batem pelo nome).
create or replace function public.vincular_estatistica_anual(p_ano int, p_nome_planilha text, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'Apenas o administrador pode vincular estatísticas.';
  end if;
  update public.estatisticas_anuais set user_id = p_user
   where ano = p_ano and nome_planilha = p_nome_planilha;
end $$;
revoke execute on function public.vincular_estatistica_anual(int, text, uuid) from public, anon;
grant execute on function public.vincular_estatistica_anual(int, text, uuid) to authenticated;

-- ---------- Corte da planilha: súmulas depois dessa data somam por cima do total importado ----------

alter table public.config add column if not exists anual_ate date;
-- Última pelada que a planilha de 2026 já inclui. As súmulas lançadas depois dela entram no ranking.
-- A planilha termina em 18/11; a súmula de 25/11 conta por cima.
update public.config set anual_ate = '2026-11-18' where id = 1 and anual_ate is null;

-- ---------- Ranking: total da planilha + súmulas lançadas depois do corte ----------

create or replace function public.ranking_ano(p_ano int)
returns table (user_id uuid, jogos int, gols int, assistencias int)
language sql stable set search_path = public as $$
  select t.user_id, sum(t.jogos)::int, sum(t.gols)::int, sum(t.assistencias)::int
  from (
    -- Total importado da planilha (jogos não vêm na planilha, então ficam em 0).
    select a.user_id, 0 as jogos, a.gols, a.assistencias
    from public.estatisticas_anuais a
    where a.ano = p_ano and a.user_id is not null
    union all
    -- Súmulas do app: sem importação no ano, conta tudo; com importação, conta só o que é depois do corte.
    select e.user_id, count(*)::int, coalesce(sum(e.gols), 0)::int, coalesce(sum(e.assistencias), 0)::int
    from public.estatisticas e
    join public.partidas p on p.id = e.partida_id
    where extract(year from p.data) = p_ano
      and (not exists (select 1 from public.estatisticas_anuais a where a.ano = p_ano)
           or p.data > (select coalesce(c.anual_ate, date '9999-12-31') from public.config c where c.id = 1))
    group by e.user_id
  ) t
  group by t.user_id
$$;

-- ---------- Ranking de todos os tempos (opção "Todos"): soma o ranking de cada ano com dados ----------

create or replace function public.ranking_todos()
returns table (user_id uuid, jogos int, gols int, assistencias int)
language sql stable set search_path = public as $$
  select r.user_id, sum(r.jogos)::int, sum(r.gols)::int, sum(r.assistencias)::int
  from (
    select a.ano from public.estatisticas_anuais a
    union
    select extract(year from p.data)::int from public.partidas p
    where exists (select 1 from public.estatisticas e where e.partida_id = p.id)
  ) anos
  cross join lateral public.ranking_ano(anos.ano) r
  group by r.user_id
$$;
revoke execute on function public.ranking_todos() from public, anon;
grant execute on function public.ranking_todos() to authenticated;

-- ---------- Importação: 2026 (planilha enviada) ----------

insert into public.estatisticas_anuais (ano, nome_planilha, nome_esperado, user_id, gols, assistencias)
select 2026, v.planilha, v.esperado,
       (select p.id from public.perfis p where lower(p.nome) = lower(v.esperado) limit 1),
       v.g, v.a
from (values
  ('Lekinho', 'Lekinho', 73, 73),
  ('Jatinho', 'Jatinho', 76, 64),
  ('LC Ribeiro', 'Lc Ribeiro', 63, 40),
  ('Lucas Oliveira', 'LC Oliveira', 53, 43),
  ('Taciano', 'Taciuno Taxi', 50, 44),
  ('Hudson', 'Hudson Coutinho', 49, 44),
  ('Wellington', 'Wellington', 44, 42),
  ('Lopes', 'Lopes', 48, 36),
  ('Jeff', 'Jeff10', 40, 25),
  ('Pet', 'Pet', 36, 17),
  ('Preto', 'Preto', 19, 31),
  ('Matheus', 'Matheus Carvalho', 25, 24),
  ('Flávio', 'Flavio', 22, 27),
  ('Lukaku', 'Lukaku (Alex Duarte)', 23, 23),
  ('Júlio', 'Julio', 31, 13),
  ('Ferracini', 'Ferracini', 26, 16),
  ('Xandão', 'XANDÃO', 31, 10),
  ('Filezinho', 'Filezin', 31, 10),
  ('Yuri', 'Yuri', 30, 11),
  ('Marinho', 'Marinho', 23, 13),
  ('Júnior', 'Junior24', 23, 12),
  ('Dedeco', 'Dedeco71', 26, 1),
  ('Marcus', 'Marcus', 11, 12),
  ('Anderson', 'Anderson', 12, 10),
  ('Alan', 'Alan', 6, 14),
  ('Hermínio', 'Herminio Junior Quick', 9, 11),
  ('Enzo', 'Enzo Viegas Poci', 9, 11),
  ('Alex', 'Alex', 7, 12),
  ('Gabriel André', 'Gabriel Andre', 7, 12),
  ('Marcelo', 'Marcelocp2', 9, 7),
  ('Mourão', 'Mourão', 10, 4),
  ('Portugal', 'Portugal', 10, 0),
  ('Claudinho', 'CL', 6, 2),
  ('Alessandro Jorge', 'Alessandro Jorge', 2, 4),
  ('Lennon', 'Lennon', 6, 0),
  ('Renan', 'Renan', 0, 5),
  ('Pedro Barcelos', 'Pedro Barcelos', 4, 0),
  ('Peruano', 'Peruano', 1, 1),
  ('Daniel Pimenta', 'Daniel Pimenta', 2, 0)
) as v(planilha, esperado, g, a)
on conflict (ano, nome_planilha) do update set
  nome_esperado = excluded.nome_esperado,
  user_id = excluded.user_id,
  gols = excluded.gols,
  assistencias = excluded.assistencias;

-- ---------- Perfil: totais por ano (planilha + súmulas depois do corte) ----------

create or replace function public.estatisticas_por_ano(p_user uuid)
returns table (ano int, jogos int, gols int, assistencias int)
language sql stable set search_path = public as $$
  select t.ano, sum(t.jogos)::int, sum(t.gols)::int, sum(t.assistencias)::int
  from (
    select a.ano, 0 as jogos, a.gols, a.assistencias
    from public.estatisticas_anuais a
    where a.user_id = p_user
    union all
    select extract(year from p.data)::int, 1, e.gols, e.assistencias
    from public.estatisticas e
    join public.partidas p on p.id = e.partida_id
    where e.user_id = p_user
      and (not exists (select 1 from public.estatisticas_anuais x where x.ano = extract(year from p.data)::int)
           or p.data > (select coalesce(c.anual_ate, date '9999-12-31') from public.config c where c.id = 1))
  ) t
  group by t.ano
  order by t.ano
$$;
grant execute on function public.estatisticas_por_ano(uuid) to authenticated;
