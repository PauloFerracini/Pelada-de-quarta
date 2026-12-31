// Lê a súmula escrita à mão (PDF escaneado) de uma partida com Claude e devolve gols e assistências
// por jogador, já ligados aos cadastros do app. Não grava nada: o organizador confere e salva no app.
//
// Chamada pelo app (admin logado): POST { partida_id }  — o PDF já deve estar em sumulas/<partida_id>.pdf.
// Precisa do segredo ANTHROPIC_API_KEY nas Edge Functions do Supabase.

import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const ESQUEMA = {
  type: "object",
  additionalProperties: false,
  required: ["partidas_lidas", "jogadores", "observacoes"],
  properties: {
    partidas_lidas: { type: "integer", description: "Quantas súmulas de partida (blocos 'Súmula da partida N') foram lidas." },
    jogadores: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["nome_no_papel", "user_id", "gols", "assistencias", "confianca"],
        properties: {
          nome_no_papel: { type: "string", description: "Como o nome está escrito na súmula." },
          user_id: { type: "string", description: "id do cadastro correspondente, ou \"\" se não tiver certeza." },
          gols: { type: "integer", description: "Total de gols somando todas as partidas do dia." },
          assistencias: { type: "integer", description: "Total de assistências somando todas as partidas do dia." },
          confianca: { type: "string", enum: ["alta", "media", "baixa"] },
        },
      },
    },
    observacoes: { type: "string", description: "Dúvidas de leitura que o organizador deve conferir (curto, em português)." },
  },
} as const;

const INSTRUCOES = `Você lê a súmula escrita à mão da "Pelada de Quarta", um futebol semanal entre amigos.

O PDF tem uma "Lista de Chegada" (ordem de chegada e times; sem gols) e páginas "Ata do Dia" com vários blocos "Súmula da partida N". Cada bloco tem dois times; cada time tem "Goleiro", jogadores numerados 1 a 6 (às vezes reservas "R") e as colunas "Gols" e "Assist". À direita ficam "DE FORA" (times esperando) e números de dado (D6, D12): ignore tudo isso, não são gols.

Como os gols e assistências são marcados:
- Um tracinho "|" ou um "1" (às vezes circulado) na coluna Gols ou Assist vale 1. "||" ou "2" vale 2.
- Uma linha ligando uma marca na coluna Gols de um jogador a uma marca na coluna Assist de outro é um gol com assistência: conte 1 gol para um e 1 assistência para o outro (não conte duas vezes).
- Só conte marcas dentro das colunas Gols e Assist. Placar do jogo (ex.: "1 x 0") não é gol de ninguém.

Some tudo de todas as partidas do dia por jogador. Liste apenas quem tem pelo menos 1 gol ou 1 assistência.

Ligue cada nome escrito a um cadastro da lista abaixo. Os nomes no papel costumam ser apelidos ou abreviações (ex.: "Jato" pode ser "Jatinho", "Pet" pode ser "Rodrigo Pet", "W"/"Well" pode ser "Wellington"). Use também a lista de apelidos conhecidos. Se não tiver segurança, deixe user_id vazio e confianca "baixa". Prefira quem confirmou presença na partida.

Responda só com o JSON pedido.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Use POST." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const servico = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // Só administrador logado.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: quem } = await servico.auth.getUser(token);
  if (!quem?.user) return resposta({ erro: "Entre no app de novo." }, 401);
  const { data: eu } = await servico.from("perfis").select("admin").eq("id", quem.user.id).single();
  if (!eu?.admin) return resposta({ erro: "Só administradores podem ler a súmula." }, 403);

  const { partida_id } = await req.json().catch(() => ({}));
  if (!partida_id) return resposta({ erro: "Falta a partida." }, 400);

  const { data: arquivo, error: erroArq } = await servico.storage.from("sumulas").download(`${partida_id}.pdf`);
  if (erroArq || !arquivo) return resposta({ erro: "PDF da súmula não encontrado. Envie o arquivo de novo." }, 404);
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  let binario = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const pdf = btoa(binario);

  const [{ data: perfis }, { data: presencas }, { data: apelidos }, { data: partida }] = await Promise.all([
    servico.from("perfis").select("id, nome, goleiro"),
    servico.from("presencas").select("user_id").eq("partida_id", partida_id),
    servico.from("estatisticas_anuais").select("nome_planilha, user_id").not("user_id", "is", null),
    servico.from("partidas").select("data").eq("id", partida_id).single(),
  ]);
  const confirmados = new Set((presencas ?? []).map((p) => p.user_id));
  const cadastros = (perfis ?? []).map((p) =>
    `${p.id} | ${p.nome}${p.goleiro ? " (goleiro)" : ""}${confirmados.has(p.id) ? " | confirmou presença" : ""}`).join("\n");
  const vistos = new Set<string>();
  const listaApelidos = (apelidos ?? [])
    .filter((a) => a.nome_planilha && !vistos.has(a.nome_planilha + a.user_id) && vistos.add(a.nome_planilha + a.user_id))
    .map((a) => `${a.nome_planilha} -> ${a.user_id}`).join("\n");

  const client = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });
  let msg;
  try {
    const stream = client.beta.messages.stream({
      model: "claude-opus-5-6",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: { type: "json_schema", schema: ESQUEMA } },
      system: INSTRUCOES,
      messages: [{
        role: "user",
        content: [
          { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf } },
          {
            type: "text",
            text: `Partida de ${partida?.data ?? "?"}.\n\nCadastros (id | nome):\n${cadastros}\n\nApelidos conhecidos (nome na planilha -> id):\n${listaApelidos || "(nenhum)"}`,
          },
        ],
      }],
    });
    msg = await stream.finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return resposta({ erro: "Chave da API da Anthropic inválida no Supabase." }, 500);
    if (e instanceof Anthropic.RateLimitError) return resposta({ erro: "Muitos pedidos agora. Tente de novo em 1 minuto." }, 503);
    if (e instanceof Anthropic.APIError) return resposta({ erro: `Falha na leitura (${e.status}). Tente de novo.` }, 502);
    throw e;
  }

  if (msg.stop_reason === "refusal") return resposta({ erro: "A IA não conseguiu ler este arquivo." }, 422);
  if (msg.stop_reason !== "end_turn") return resposta({ erro: "Leitura incompleta. Tente de novo." }, 502);
  const texto = msg.content.find((b) => b.type === "text");
  let lido;
  try { lido = JSON.parse(texto && "text" in texto ? texto.text : ""); } catch { return resposta({ erro: "Leitura inválida. Tente de novo." }, 502); }

  // Descarta ids que não existem.
  const ids = new Set((perfis ?? []).map((p) => p.id));
  for (const j of lido.jogadores) if (!ids.has(j.user_id)) j.user_id = "";
  return resposta(lido);
});
