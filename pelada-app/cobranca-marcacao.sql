-- Cobrança da mensalidade: a lista de quem está em aberto passa a marcar cada um (@número do WhatsApp)
-- em vez de escrever o nome. Quem não entrou com o WhatsApp continua aparecendo pelo nome.
-- O bot (pelada-bot.mjs) transforma cada @número em menção no grupo.
-- Ajusta a função já instalada (sem reescrevê-la). Pode rodar mais de uma vez.
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run.

do $do$
declare
  def text;
  novo text;
begin
  def := pg_get_functiondef('privado.montar_mensagem(text)'::regprocedure);
  if position('left join auth.users u on u.id = m.id' in def) > 0 then return; end if;  -- já aplicado
  novo := regexp_replace(def,
    'select string_agg\(''• '' \|\| m\.nome, nl order by m\.nome\), count\(\*\)\s*into abertos, n_abertos\s*from public\.mensalistas_em_aberto\(to_char\(hoje, ''YYYY-MM''\)\) m;',
    $novo$-- Quem entrou com o WhatsApp vira marcação (@número); o bot transforma em menção no grupo.
    select string_agg('• ' || coalesce('@' || split_part(u.email, '@', 1), m.nome), nl order by m.nome), count(*)
      into abertos, n_abertos
    from public.mensalistas_em_aberto(to_char(hoje, 'YYYY-MM')) m
    left join auth.users u on u.id = m.id and u.email like '%@peladaquarta.netlify.app';$novo$);
  if novo = def then raise exception 'Trecho da cobrança não encontrado em privado.montar_mensagem.'; end if;
  execute novo;
end $do$;
