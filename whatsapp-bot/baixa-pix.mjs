// Baixa automática dos Pix recebidos no PicPay.
//
// Quem lê o extrato é a tarefa agendada do Claude (conector do PicPay). Ela salva o que leu num
// arquivo JSON e chama este programa, que descobre quem pagou e dá baixa no app.
//
// Comandos:
//   node baixa-pix.mjs desde                         data (AAAA-MM-DD) a partir da qual ler o extrato
//   node baixa-pix.mjs processar <extrato.json>      dá baixa dos Pix do arquivo e mostra o resumo
//   node baixa-pix.mjs processar <extrato.json> --simular   só mostra o que faria
//   node baixa-pix.mjs pendentes                     Pix que ainda precisam de conferência (numerados)
//   node baixa-pix.mjs associar <nº> "<jogador>"     diz de quem é o Pix pendente nº e tenta a baixa de novo
//   node baixa-pix.mjs ignorar <nº>                  o Pix pendente nº não é da pelada
//
// Precisa do pelada-app/baixa-pix.sql rodado no Supabase e do "segredo" no config.json.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ARQ_LOG = path.join(DIR, 'baixa-pix.log');

function log(msg) {
  const linha = `[${new Date().toLocaleString('pt-BR')}] ${msg}`;
  console.log(linha);
  try { fs.appendFileSync(ARQ_LOG, linha + '\n'); } catch { /* sem log em arquivo */ }
}

async function rpc(cfg, nome, corpo) {
  if (!cfg.segredo) throw new Error('Falta preencher "segredo" no config.json.');
  const r = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${nome}`, {
    method: 'POST',
    headers: { apikey: cfg.chavePublica, Authorization: `Bearer ${cfg.chavePublica}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_segredo: cfg.segredo, ...corpo }),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`O banco recusou ${nome} (${r.status}): ${texto}`);
  return texto ? JSON.parse(texto) : null;
}

// ---------- Leitura do extrato ----------

const MESES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };

// "01 Dez 2026 as 12:06" (horário de Brasília) -> ISO com fuso.
export function lerDataHora(txt) {
  const m = String(txt).match(/(\d{1,2})\s+(\w{3})\w*\s+(\d{4})\D+(\d{1,2}):(\d{2})/);
  if (!m) throw new Error(`Data do extrato em formato desconhecido: ${txt}`);
  const mes = MESES[semAcento(m[2]).toLowerCase()];
  if (!mes) throw new Error(`Mês desconhecido no extrato: ${txt}`);
  const p = (n) => String(n).padStart(2, '0');
  return `${m[3]}-${p(mes)}-${p(m[1])}T${p(m[4])}:${m[5]}:00-03:00`;
}

// "R$ 1.234,56" -> 1234.56
export function lerValor(txt) {
  if (typeof txt === 'number') return txt;
  return Number(String(txt).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
}

// Aceita a resposta do conector (ou uma lista delas) e devolve só os Pix recebidos.
// O identificador que o PicPay devolve muda a cada consulta, então a chave de cada Pix é
// data/hora + pagador + valor (com um contador para dois Pix iguais no mesmo minuto).
export function pixRecebidos(conteudo) {
  const respostas = Array.isArray(conteudo) ? conteudo : [conteudo];
  const porConsulta = respostas.map((resp) => {
    const contagem = new Map();
    const lista = [];
    for (const dia of resp?.dias || []) {
      for (const mv of dia.movimentacoes || []) {
        if (mv.fluxo !== 'INFLOW' || mv.tipo !== 'PIX') continue;
        const recebidoEm = lerDataHora(mv.data_hora);
        const pagador = String(mv.contraparte || '').trim();
        const valor = lerValor(mv.total_amount);
        const base = `pix|${recebidoEm}|${normalizar(pagador)}|${valor.toFixed(2)}`;
        const n = (contagem.get(base) || 0) + 1;
        contagem.set(base, n);
        lista.push({ transacao: `${base}|${n}`, recebidoEm, pagador, valor });
      }
    }
    return lista;
  });
  // Consultas que se sobrepõem trazem o mesmo Pix: fica uma vez só.
  const vistos = new Map();
  for (const lista of porConsulta) for (const p of lista) vistos.set(p.transacao, p);
  return [...vistos.values()].sort((a, b) => a.recebidoEm.localeCompare(b.recebidoEm));
}

// ---------- Quem pagou ----------

export function semAcento(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
}
// Palavras que não ajudam a identificar ninguém.
const VAZIAS = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'jr', 'junior', 'filho', 'neto', 'sobrinho']);
export function normalizar(s) {
  return semAcento(s).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
function palavras(s) {
  return normalizar(s).split(' ').filter((p) => p.length >= 2 && !VAZIAS.has(p) && !/\d/.test(p));
}

// Distância de edição pequena (Taciano x Taciuno) conta como a mesma palavra, em nomes de 5+ letras.
function distancia(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function mesmaPalavra(a, b) {
  if (a === b) return true;
  return a.length >= 5 && b.length >= 5 && distancia(a, b) <= 1;
}

// Pontua um nome do jogador (cadastro ou apelido da planilha) contra o nome do pagador.
// Todas as palavras do nome precisam aparecer no pagador. Nome de uma palavra só vale
// se for o primeiro nome do pagador.
function pontuar(nome, pagador) {
  const n = palavras(nome);
  if (!n.length || !n.every((p) => pagador.some((q) => mesmaPalavra(p, q)))) return 0;
  if (n.length === 1 && !mesmaPalavra(n[0], pagador[0])) return 0;
  return n.length;
}

// Devolve { jogador, motivo } ou { jogador: null, motivo, candidatos }.
export function identificar(pagador, valor, dados) {
  const norm = normalizar(pagador);
  const porId = new Map(dados.jogadores.map((j) => [j.id, j]));
  const conhecido = dados.pagadores?.[norm];
  if (conhecido && porId.has(conhecido)) return { jogador: porId.get(conhecido), motivo: 'pagador já conhecido' };

  const p = palavras(pagador);
  if (!p.length) return { jogador: null, motivo: 'pagador sem nome no extrato', candidatos: [] };
  const notas = dados.jogadores
    .map((j) => ({ j, nota: Math.max(...[j.nome, ...(j.apelidos || [])].map((n) => pontuar(n, p))) }))
    .filter((x) => x.nota > 0)
    .sort((a, b) => b.nota - a.nota);
  if (!notas.length) return { jogador: null, motivo: 'nenhum jogador com nome parecido', candidatos: [] };

  let melhores = notas.filter((x) => x.nota === notas[0].nota).map((x) => x.j);
  const soPrimeiroNome = notas[0].nota === 1;
  if (melhores.length > 1 && !soPrimeiroNome) {
    // Empate entre nomes completos: desempata pelo valor, se só um deles tem algo em aberto com esse valor.
    const batem = melhores.filter((j) => (j.itens || []).some((i) => Number(i.valor) === valor));
    if (batem.length === 1) melhores = batem;
  }
  if (melhores.length === 1) {
    return { jogador: melhores[0], motivo: soPrimeiroNome ? 'associado só pelo primeiro nome (confira)' : 'associado pelo nome' };
  }
  return { jogador: null, motivo: 'mais de um jogador com nome parecido', candidatos: melhores.map((j) => j.nome) };
}

// ---------- Comandos ----------

const fmt = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',');
const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

async function desde(cfg) {
  const dados = await rpc(cfg, 'pix_dados', {});
  // Volta 2 dias a partir do último Pix visto (o extrato é por dia); sem histórico, 7 dias.
  const base = dados.ultimo ? new Date(new Date(dados.ultimo).getTime() - 2 * 86400000) : new Date(Date.now() - 7 * 86400000);
  console.log(new Date(base.getTime() - 3 * 3600000).toISOString().slice(0, 10));
}

async function processar(cfg, arquivo, simular) {
  const lista = pixRecebidos(JSON.parse(fs.readFileSync(arquivo, 'utf8')));
  const dados = await rpc(cfg, 'pix_dados', {});
  const resolvidos = new Set(dados.resolvidos || []);
  const novos = lista.filter((x) => !resolvidos.has(x.transacao));
  const baixados = [], conferir = [];

  for (const pix of novos) {
    const id = identificar(pix.pagador, pix.valor, dados);
    const linha = `${quando(pix.recebidoEm)} · ${pix.pagador} · ${fmt(pix.valor)}`;
    if (simular) {
      console.log(`${linha} -> ${id.jogador ? id.jogador.nome : 'NÃO ENCONTRADO'} (${id.motivo}${id.candidatos?.length ? ': ' + id.candidatos.join(', ') : ''})`);
      continue;
    }
    const r = await rpc(cfg, 'pix_baixar', {
      p_transacao: pix.transacao, p_recebido_em: pix.recebidoEm, p_pagador: pix.pagador,
      p_valor: pix.valor, p_user: id.jogador?.id ?? null, p_pagador_norm: normalizar(pix.pagador),
    });
    if (r.resultado === 'baixado') {
      const aviso = id.motivo.includes('confira') ? ' ⚠️ associado só pelo primeiro nome, confira' : '';
      baixados.push(`${linha} -> ${id.jogador.nome}: ${r.detalhe}${aviso}`);
    } else {
      const extra = id.candidatos?.length ? ` (possíveis: ${id.candidatos.join(', ')})` : '';
      conferir.push(`${linha} -> ${id.jogador ? id.jogador.nome + ': ' : ''}${id.jogador ? r.detalhe : id.motivo + extra}`);
    }
  }
  if (simular) return;

  const pend = await rpc(cfg, 'pix_pendentes', {});
  log(`Baixa de Pix: ${lista.length} Pix no extrato, ${novos.length} novos, ${baixados.length} baixados, ${conferir.length} para conferir.`);
  console.log('\nRESUMO');
  console.log(baixados.length ? `Baixados:\n- ${baixados.join('\n- ')}` : 'Nenhuma baixa nova.');
  if (conferir.length) console.log(`\nPRECISA DE CONFERÊNCIA:\n- ${conferir.join('\n- ')}`);
  if (pend.length) console.log(`\nPix pendentes no total: ${pend.length} (veja com: node baixa-pix.mjs pendentes)`);
  for (const b of baixados) log(`  baixado: ${b}`);
  for (const c of conferir) log(`  conferir: ${c}`);
}

async function pendentes(cfg) {
  const pend = await rpc(cfg, 'pix_pendentes', {});
  if (!pend.length) return console.log('Nenhum Pix pendente.');
  pend.forEach((p, i) => console.log(`${i + 1}. ${quando(p.recebido_em)} · ${p.pagador} · ${fmt(p.valor)} -> ${p.jogador ? p.jogador + ': ' : ''}${p.detalhe}`));
  return pend;
}

async function escolherPendente(cfg, n) {
  const pend = await rpc(cfg, 'pix_pendentes', {});
  const p = pend[Number(n) - 1];
  if (!p) throw new Error(`Não existe o Pix pendente nº ${n}. Veja a lista com: node baixa-pix.mjs pendentes`);
  return p;
}

async function associar(cfg, n, nomeJogador) {
  const p = await escolherPendente(cfg, n);
  const dados = await rpc(cfg, 'pix_dados', {});
  const alvo = normalizar(nomeJogador);
  const achados = dados.jogadores.filter((j) => normalizar(j.nome) === alvo);
  const lista = achados.length ? achados : dados.jogadores.filter((j) => normalizar(j.nome).includes(alvo));
  if (lista.length !== 1) {
    throw new Error(lista.length ? `Mais de um jogador com "${nomeJogador}": ${lista.map((j) => j.nome).join(', ')}` : `Nenhum jogador com "${nomeJogador}".`);
  }
  const j = lista[0];
  await rpc(cfg, 'pix_associar', { p_pagador_norm: normalizar(p.pagador), p_user: j.id });
  const r = await rpc(cfg, 'pix_baixar', {
    p_transacao: p.transacao, p_recebido_em: p.recebido_em, p_pagador: p.pagador,
    p_valor: Number(p.valor), p_user: j.id, p_pagador_norm: normalizar(p.pagador),
  });
  log(`Pix de ${p.pagador} (${fmt(p.valor)}) associado a ${j.nome}: ${r.resultado === 'baixado' ? 'baixado — ' : 'ainda pendente — '}${r.detalhe}`);
}

async function ignorar(cfg, n) {
  const p = await escolherPendente(cfg, n);
  await rpc(cfg, 'pix_ignorar', { p_transacao: p.transacao });
  log(`Pix de ${p.pagador} (${fmt(p.valor)}) marcado como "não é da pelada".`);
}

async function principal() {
  const [cmd, a1, a2] = process.argv.slice(2);
  const cfg = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
  if (cmd === 'desde') return desde(cfg);
  if (cmd === 'processar' && a1) return processar(cfg, a1, process.argv.includes('--simular'));
  if (cmd === 'pendentes') return pendentes(cfg);
  if (cmd === 'associar' && a1 && a2) return associar(cfg, a1, a2);
  if (cmd === 'ignorar' && a1) return ignorar(cfg, a1);
  console.log('Uso: node baixa-pix.mjs desde | processar <extrato.json> [--simular] | pendentes | associar <nº> "<jogador>" | ignorar <nº>');
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch((e) => { log(`ERRO na baixa de Pix: ${e.message}`); process.exitCode = 1; });
}
