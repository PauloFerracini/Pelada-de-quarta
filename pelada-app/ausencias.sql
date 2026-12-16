-- Opção "Estou fora": quem não vai à partida avisa, e o nome aparece na lista "Fora".
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Pode rodar mais de uma vez.

create table if not exists public.ausencias (
  partida_id bigint not null references public.partidas (id) on delete cascade,
  user_id uuid not null references public.perfis (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (partida_id, user_id)
);

alter table public.ausencias enable row level security;
grant select, insert, update, delete on public.ausencias to authenticated;

drop policy if exists ausencias_ver on public.ausencias;
create policy ausencias_ver on public.ausencias for select to authenticated using (true);

-- Cada um marca e desmarca o próprio "fora" (o administrador, de qualquer um) até o fim da partida.
drop policy if exists ausencias_marcar on public.ausencias;
create policy ausencias_marcar on public.ausencias for insert to authenticated
  with check (
    (user_id = auth.uid() or public.is_admin())
    and exists (select 1 from public.partidas p where p.id = partida_id and now() < p.fim)
  );

drop policy if exists ausencias_atualizar on public.ausencias;
create policy ausencias_atualizar on public.ausencias for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists ausencias_desmarcar on public.ausencias;
create policy ausencias_desmarcar on public.ausencias for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());
