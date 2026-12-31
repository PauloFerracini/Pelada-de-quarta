-- Lista de números cadastrados no app, para o programa de WhatsApp tirar de avisos quem já entrou.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Pode rodar mais de uma vez. Precisa do whatsapp.sql e do banco.sql já rodados (usa o segredo).

create or replace function public.cadastrados_whatsapp(p_segredo text)
returns text[]
language plpgsql security definer set search_path = public, privado, auth as $$
begin
  if coalesce(p_segredo, '') = ''
     or p_segredo is distinct from (select segredo from privado.whatsapp_config where id = 1) then
    raise exception 'Acesso negado.';
  end if;
  -- Quem entrou com número de WhatsApp tem o número como login (ex.: 5521999998888@...).
  return coalesce(
    (select array_agg(split_part(u.email, '@', 1))
       from auth.users u
      where u.email like '%@peladaquarta.netlify.app'),
    '{}');
end $$;
revoke execute on function public.cadastrados_whatsapp(text) from public;
grant execute on function public.cadastrados_whatsapp(text) to anon, authenticated;
