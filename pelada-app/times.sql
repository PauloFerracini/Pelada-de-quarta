-- Time do coração de cada jogador: pedido no cadastro e mostrado no perfil.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.
-- Pode rodar mais de uma vez: só preenche quem ainda está sem time.

alter table public.perfis add column if not exists time text
  check (time is null or length(trim(time)) between 1 and 40);

-- O cadastro passa a gravar o time informado na hora de criar a conta.
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfis (id, nome, admin, time)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''), split_part(new.email, '@', 1)),
    not exists (select 1 from perfis),
    nullif(trim(new.raw_user_meta_data ->> 'time'), '')
  );
  return new;
end $$;

-- Times da planilha de novembro/2026, para quem já tem conta (quem já escolheu o time não é alterado).
update public.perfis p
   set time = v.time
  from (values
    ('Herminio Junior Quick', 'Flamengo'),
    ('Flavio', 'Flamengo'),
    ('Marcelocp2', 'Flamengo'),
    ('Jeff10', 'Flamengo'),
    ('Portugal', 'Flamengo'),
    ('Lopes', 'Flamengo'),
    ('LEKINHO', 'Flamengo'),
    ('Jatinho', 'Flamengo'),
    ('CL', 'Flamengo'),
    ('Rodrigo Pet', 'Flamengo'),
    ('Wellington', 'Flamengo'),
    ('Hudson Coutinho', 'Flamengo'),
    ('Marinho', 'Flamengo'),
    ('Lc Ribeiro', 'Flamengo'),
    ('XANDÃO', 'Vasco'),
    ('Lukaku (Alex Duarte)', 'Vasco'),
    ('Ferracini', 'Vasco'),
    ('Junior24', 'Vasco'),
    ('Anderson', 'Vasco'),
    ('Yuri', 'Vasco'),
    ('Filezin', 'Vasco'),
    ('Endrick', 'Vasco'),
    ('S77', 'Vasco'),
    ('LC Oliveira', 'Fluminense'),
    ('Marcus', 'Fluminense'),
    ('Matheus Carvalho', 'Fluminense'),
    ('Enzo Viegas Poci', 'Fluminense'),
    ('Dedeco71', 'Botafogo'),
    ('Taciuno Taxi', 'Botafogo'),
    ('Julio', 'Botafogo'),
    ('Preto', 'Fortaleza'),
    ('Gabriel Andre', 'Flamengo')
  ) as v(nome, time)
 where lower(p.nome) = lower(v.nome) and p.time is null;
