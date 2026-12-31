-- PDFs da súmula escrita à mão (um por partida: <id da partida>.pdf). Só administradores enviam e leem.
-- A função "ler-sumula" (supabase/functions/ler-sumula) lê o PDF com Claude e devolve gols e assistências.
-- (Aplicado no banco em 28/12/2026.)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sumulas', 'sumulas', false, 20971520, array['application/pdf'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists sumulas_ler on storage.objects;
create policy sumulas_ler on storage.objects for select to authenticated
  using (bucket_id = 'sumulas' and public.is_admin());

drop policy if exists sumulas_enviar on storage.objects;
create policy sumulas_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'sumulas' and public.is_admin());

drop policy if exists sumulas_atualizar on storage.objects;
create policy sumulas_atualizar on storage.objects for update to authenticated
  using (bucket_id = 'sumulas' and public.is_admin())
  with check (bucket_id = 'sumulas' and public.is_admin());

drop policy if exists sumulas_apagar on storage.objects;
create policy sumulas_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'sumulas' and public.is_admin());
