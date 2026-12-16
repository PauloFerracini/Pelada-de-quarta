-- Data de nascimento e idade dos jogadores.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Pode rodar mais de uma vez.
--
-- Privacidade: a data completa só é lida pelo próprio jogador e pelos administradores.
-- Para os demais, o app mostra só a idade (e o aviso de aniversário no dia).

create table if not exists public.nascimentos (
  user_id uuid primary key references public.perfis (id) on delete cascade,
  data date not null check (data >= date '1930-01-01' and data <= current_date)
);

alter table public.nascimentos enable row level security;
grant select, insert, update, delete on public.nascimentos to authenticated;
drop policy if exists nascimentos_dono on public.nascimentos;
create policy nascimentos_dono on public.nascimentos for all to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- Idade de todos (sem a data) e se hoje é aniversário, no horário de Brasília.
create or replace function public.idades()
returns table (user_id uuid, idade int, aniversario_hoje boolean)
language sql stable security definer set search_path = public as $$
  select n.user_id,
         extract(year from age((now() at time zone 'America/Sao_Paulo')::date, n.data))::int,
         to_char(n.data, 'MM-DD') = to_char((now() at time zone 'America/Sao_Paulo')::date, 'MM-DD')
  from public.nascimentos n
$$;
revoke execute on function public.idades() from public, anon;
grant execute on function public.idades() to authenticated;
