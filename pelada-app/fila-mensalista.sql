-- Fila de espera para virar mensalista. O diarista entra e sai da fila pelo app; a ordem é a de entrada.
-- O organizador pode acrescentar, tirar, mudar a ordem e promover (ao virar mensalista, a pessoa sai da fila).
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run. Pode rodar mais de uma vez.

create table if not exists public.fila_mensalista (
  user_id uuid primary key references public.perfis (id) on delete cascade,
  entrou_em timestamptz not null default now()
);

alter table public.fila_mensalista enable row level security;
grant select, insert, update, delete on public.fila_mensalista to authenticated;

drop policy if exists fila_ver on public.fila_mensalista;
create policy fila_ver on public.fila_mensalista for select to authenticated using (true);

-- O diarista entra sozinho (sempre no fim da fila); o organizador acrescenta qualquer diarista.
drop policy if exists fila_entrar on public.fila_mensalista;
create policy fila_entrar on public.fila_mensalista for insert to authenticated
  with check (
    exists (select 1 from public.perfis p where p.id = user_id and p.tipo = 'diarista')
    and (public.is_admin() or (user_id = auth.uid() and entrou_em >= now() - interval '1 minute'))
  );

-- Só o organizador muda a ordem.
drop policy if exists fila_ordem on public.fila_mensalista;
create policy fila_ordem on public.fila_mensalista for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists fila_sair on public.fila_mensalista;
create policy fila_sair on public.fila_mensalista for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Virou mensalista: sai da fila.
create or replace function public.fila_ao_virar_mensalista() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'mensalista' and old.tipo is distinct from 'mensalista' then
    delete from fila_mensalista where user_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists fila_ao_virar_mensalista on public.perfis;
create trigger fila_ao_virar_mensalista after update of tipo on public.perfis
  for each row execute function public.fila_ao_virar_mensalista();

-- Histórico (visto pelos administradores).
create or replace function public.hist_fila() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform registrar_historico('perfil', null, new.user_id, 'entrou na fila para mensalista');
  elsif exists (select 1 from perfis where id = old.user_id and tipo <> 'mensalista') then
    -- (quem virou mensalista já tem o registro "tipo: diarista → mensalista"; cadastro apagado não registra)
    perform registrar_historico('perfil', null, old.user_id, 'saiu da fila para mensalista');
  end if;
  return null;
end $$;
drop trigger if exists hist_fila on public.fila_mensalista;
create trigger hist_fila after insert or delete on public.fila_mensalista
  for each row execute function public.hist_fila();
