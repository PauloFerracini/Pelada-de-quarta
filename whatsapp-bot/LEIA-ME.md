# Avisos da pelada no WhatsApp

Programa pequeno que roda neste computador e envia os avisos no grupo usando o seu WhatsApp
(conectado como "aparelho conectado", igual ao WhatsApp Web).

## O que vai para o grupo

### Automático (Agendador de Tarefas do Windows)

| Aviso | Quando | Tarefa | Conteúdo |
|---|---|---|---|
| Inscritos | Seg e ter, 12h e 18h; qua, 16h30 | Pelada - Inscritos | Mensalistas confirmados, goleiros e espera. Na quarta, "última chamada": a prioridade acaba às 17h |
| Lembrete | Qua, 10h | Pelada - Lembrete | Confirmados, goleiros, espera, regra da prioridade até as 17h e top 3 da artilharia. Na última pelada do mês, lista quem está com a mensalidade em aberto |
| Convocação | Qua, 17h | Pelada - Convocacao | Convocados, goleiros, espera, quem está fora por mensalidade e vagas que sobram (ou "lista fechada") |
| Cobrança da mensalidade | Todo dia, 9h | Pelada - Cobranca | Veja abaixo |
| Lembrete do Pix | Todo dia, 9h30 (só envia do dia 1 ao 8) | Pelada - Pix 5o dia util | Mensagem bem-humorada do dia, com a chave Pix. No 5º dia útil, a do "salário caiu" |
| Votação de craques | Qui, 12h e 18h | Pelada - Votacao | Lembra quem jogou de votar nos 3 craques e no pereba, com quantos já votaram. Às 18h, "últimas horas". Só sai se a pelada de quarta tiver súmula salva e ainda faltar alguém votar |

**Cobrança da mensalidade** — só sai se houver mensalidade do mês em aberto, sempre com a lista de
quem não pagou e a chave Pix. Na lista, cada um é **marcado** (@), e recebe a notificação; quem não
entrou no app com o número do WhatsApp aparece só pelo nome.

- **Dia 9**: vence amanhã.
- **Dia 10**: último dia sem multa.
- **Todo dia, do dia 11 ao fim do mês**: em atraso, com o valor do dia (mensalidade + R$ 5,00 do
  dia 11 ao 15; + R$ 10,00 a partir do dia 16).
  - No **dia 15** avisa que o valor sobe no dia seguinte.
  - No **último dia do mês** avisa que quem não pagar perde a vaga fixa e vira diarista.

Os textos de inscritos, lembrete, convocação e cobrança são montados no banco (função
`privado.montar_mensagem`); o link do app (`linkApp`) vai no fim. O texto do Pix fica neste programa.

### Sob demanda (na mão)

| Comando | O que envia |
|---|---|
| `node pelada-bot.mjs faltam [previa]` | Chamada geral: marca com @ quem está no grupo e não confirmou presença na próxima quarta |
| `node pelada-bot.mjs cadastro [previa]` | Marca com @ quem ainda não se cadastrou no app (lista em `cadastro.json`; quem já se cadastrou sai sozinho) |
| `node pelada-bot.mjs enviar presenca_assist` | Lista de presença com top 3 de artilharia e de assistências do ano |
| `node pelada-bot.mjs enviar <tipo> --forcar` | Qualquer aviso automático fora do horário (`inscritos`, `lembrete`, `convocacao`, `cobranca`) |
| `node pelada-bot.mjs mensagem avisos\arquivo.txt [previa]` | Texto livre de um arquivo; cada `@5521...` vira marcação |
| `node pelada-bot.mjs pix previa [--dia N]` | Mostra (sem enviar) o lembrete do Pix de hoje ou do dia N |
| `node pelada-bot.mjs teste` | "Teste do app da pelada ✅" |

O computador precisa estar ligado nesses horários. Se estiver desligado às 17h, a convocação sai
assim que ele for ligado, desde que ainda seja quarta e antes das 22h.

Aviso: é automação não oficial do WhatsApp. O risco de bloqueio do número é baixo, mas existe.

## Preparação (uma vez)

1. **Banco**: no Supabase, abra **SQL Editor**, cole o conteúdo de `banco.sql` e clique em **Run**.
   O resultado mostra uma linha com o **segredo**.
2. **Segredo**: abra `config.json` e cole o segredo entre as aspas de `"segredo"`.
   Em `"linkApp"`, coloque o endereço do site da pelada (opcional; vai no fim de cada aviso).
3. **Conectar o WhatsApp**: `node pelada-bot.mjs conectar` e leia o QR code com o celular
   (WhatsApp > Aparelhos conectados > Conectar um aparelho).
4. **Escolher o grupo**: `node pelada-bot.mjs grupo "parte do nome do grupo"`.
5. **Conferir a mensagem sem enviar**: `node pelada-bot.mjs previa convocacao`.
6. **Teste de envio** (manda uma mensagem de verdade no grupo): `node pelada-bot.mjs teste`.

## Dia a dia

- O Agendador de Tarefas do Windows dispara os envios sozinho (tarefas "Pelada - ...", na tabela acima).
- O arquivo `envios.log` registra o que foi enviado e os erros.
- Enviar na mão, fora do horário: `node pelada-bot.mjs enviar convocacao --forcar`.

## Se parar de enviar

Veja a última linha do `envios.log`. O mais comum é o WhatsApp ter desconectado o aparelho
(acontece se o celular ficar muitos dias sem internet). Rode `node pelada-bot.mjs conectar` de novo.

## Cuidados

- A pasta `sessao` dá acesso ao seu WhatsApp e o `config.json` guarda o segredo do banco.
  Não envie nenhum dos dois para ninguém.
