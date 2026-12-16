-- Fotos de perfil dos jogadores.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Pode rodar mais de uma vez.

-- Versão da foto: muda a cada troca, para o celular não mostrar a foto antiga guardada.
-- 0 = sem foto.
alter table public.perfis add column if not exists foto_versao bigint not null default 0;

-- Espaço das fotos: leitura pública, só JPG de até 200 KB (o app envia fotos de ~30 KB).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 204800, array['image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Cada jogador mexe só na própria foto (arquivo <id da conta>.jpg); o administrador, em qualquer uma.
drop policy if exists fotos_ler on storage.objects;
create policy fotos_ler on storage.objects for select to authenticated
  using (bucket_id = 'fotos');

drop policy if exists fotos_enviar on storage.objects;
create policy fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (name = auth.uid()::text || '.jpg' or public.is_admin()));

drop policy if exists fotos_atualizar on storage.objects;
create policy fotos_atualizar on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (name = auth.uid()::text || '.jpg' or public.is_admin()))
  with check (bucket_id = 'fotos' and (name = auth.uid()::text || '.jpg' or public.is_admin()));

drop policy if exists fotos_apagar on storage.objects;
create policy fotos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos' and (name = auth.uid()::text || '.jpg' or public.is_admin()));
