-- Remove os cadastros "Ferracini2" e "Jogador Demo".
-- Rode em duas etapas no Supabase > SQL Editor.

-- ETAPA 1 — CONFERIR (não apaga nada). Selecione só este bloco e clique em Run.
-- Mostra quem será removido e quanta coisa está ligada a cada um.
select pe.nome, u.created_at as criado_em,
  (select count(*) from public.presencas x where x.user_id = pe.id) as presencas,
  (select count(*) from public.pagamentos x where x.user_id = pe.id) as pagamentos,
  (select count(*) from public.estatisticas x where x.user_id = pe.id) as sumulas
from public.perfis pe
join auth.users u on u.id = pe.id
where lower(pe.nome) in ('ferracini2', 'jogador demo');

-- ETAPA 2 — APAGAR (não tem volta). Selecione só este bloco e clique em Run.
-- Apaga a conta de login; o perfil, presenças, pagamentos e números de súmula dela saem junto.
delete from auth.users
where id in (select id from public.perfis where lower(nome) in ('ferracini2', 'jogador demo'))
returning id;
