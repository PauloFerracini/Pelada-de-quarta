// Envia os avisos da pelada no grupo de WhatsApp, usando o seu próprio WhatsApp
// (conectado como "aparelho conectado", igual ao WhatsApp Web).
//
// Comandos:
//   node pelada-bot.mjs conectar            mostra o QR code para ligar o WhatsApp (uma vez)
//   node pelada-bot.mjs grupos              lista os grupos do WhatsApp
//   node pelada-bot.mjs grupo "nome"        escolhe o grupo que recebe os avisos
//   node pelada-bot.mjs previa <tipo>       mostra a mensagem sem enviar
//   node pelada-bot.mjs teste               envia uma mensagem de teste no grupo
//   node pelada-bot.mjs enviar <tipo>       envia o aviso; <tipo> = lembrete | convocacao | cobranca | votacao
//                                           (lembrete e convocação só na quarta, no horário certo; --forcar ignora isso.
//                                           votacao: o banco só devolve texto com votação de craques aberta)

import makeWASocket, { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, proto } from 'baileys';
import QRCode from 'qrcode';
import pino from 'pino';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ARQ_CONFIG = path.join(DIR, 'config.json');
const DIR_SESSAO = path.join(DIR, 'sessao');
const ARQ_LOG = path.join(DIR, 'envios.log');
const ARQ_ENVIADAS = path.join(DIR, 'enviadas.json');
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ---------- Reenvio para quem fica com "Aguardando mensagem" ----------
// Quando um aparelho não consegue abrir a mensagem, ele pede para o remetente reenviar.
// Para atender, o bot guarda as últimas mensagens enviadas (também entre execuções) e as devolve ao Baileys.
const MAX_ENVIADAS = 50;

function lerEnviadas() {
  try { return JSON.parse(fs.readFileSync(ARQ_ENVIADAS, 'utf8')); } catch { return {}; }
}

function guardarEnviada(msg) {
  const id = msg?.key?.id;
  if (!id || !msg.message) return;
  const enviadas = lerEnviadas();
  enviadas[id] = proto.Message.toObject(proto.Message.fromObject(msg.message));
  const ids = Object.keys(enviadas);
  for (const antigo of ids.slice(0, Math.max(0, ids.length - MAX_ENVIADAS))) delete enviadas[antigo];
  try { fs.writeFileSync(ARQ_ENVIADAS, JSON.stringify(enviadas)); } catch { /* sem cópia em disco */ }
}

async function buscarEnviada(key) {
  const obj = lerEnviadas()[key?.id];
  return obj ? proto.Message.fromObject(obj) : undefined;
}

// Contador de pedidos de reenvio (interface de cache que o Baileys espera), compartilhado entre reconexões.
const contadorReenvio = (() => {
  const m = new Map();
  return {
    get: (k) => m.get(k),
    set: (k, v) => { m.set(k, v); },
    del: (k) => { m.delete(k); },
    flushAll: () => { m.clear(); },
  };
})();

function log(msg) {
  const linha = `[${new Date().toLocaleString('pt-BR')}] ${msg}`;
  console.log(linha);
  try { fs.appendFileSync(ARQ_LOG, linha + '\n'); } catch { /* sem log em arquivo */ }
}

function lerConfig() {
  return JSON.parse(fs.readFileSync(ARQ_CONFIG, 'utf8'));
}
function salvarConfig(cfg) {
  fs.writeFileSync(ARQ_CONFIG, JSON.stringify(cfg, null, 2) + '\n');
}

// Dia da semana e hora em Brasília, independentemente do fuso do computador.
export function agoraEmBrasilia(data = new Date()) {
  const sp = new Date(data.getTime() - 3 * 3600 * 1000);
  return { diaSemana: sp.getUTCDay(), hora: sp.getUTCHours() };
}

// Regra de horário: lembrete só na quarta antes das 17h; convocação só na quarta a partir das 17h.
// ---------- 5º dia útil (lembrete do Pix) ----------

const isoDia = (d) => d.toISOString().slice(0, 10);
const somaDias = (d, n) => new Date(d.getTime() + n * 86400000);

// Domingo de Páscoa (algoritmo gregoriano), base dos feriados móveis.
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

// Feriados nacionais (e Carnaval e Corpus Christi, em que bancos não abrem), no formato AAAA-MM-DD.
export function feriados(ano) {
  const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'].map((d) => `${ano}-${d}`);
  const p = pascoa(ano);
  const moveis = [-48, -47, -2, 60].map((n) => isoDia(somaDias(p, n))); // Carnaval (seg e ter), Sexta Santa, Corpus Christi
  return new Set([...fixos, ...moveis]);
}

// 5º dia útil do mês (mes de 1 a 12), no formato AAAA-MM-DD.
export function quintoDiaUtil(ano, mes) {
  const fer = feriados(ano);
  let d = new Date(Date.UTC(ano, mes - 1, 1)), conta = 0;
  for (;;) {
    const dia = d.getUTCDay();
    if (dia !== 0 && dia !== 6 && !fer.has(isoDia(d)) && ++conta === 5) return isoDia(d);
    d = somaDias(d, 1);
  }
}

// Data de hoje em Brasília (AAAA-MM-DD).
const hojeBrasilia = (data = new Date()) => isoDia(new Date(data.getTime() - 3 * 3600 * 1000));

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

// Mensagens bem-humoradas do Pix; uma por mês, em rodízio.
const MENSAGENS_PIX = [
  '⚽💸 *Atenção, craques!* Hoje é o 5º dia útil: o salário caiu e a desculpa também. Faça o Pix da pelada de {mes} antes que o dinheiro dê um drible da vaca em você.',
  '🚨 *VAR do Pix acionado!* Após revisão, o árbitro confirmou: o salário entrou. Não tem impedimento para pagar a pelada de {mes}.',
  '🧤 *Defesa do mês:* nenhum goleiro segura o Pix de quem paga em dia. Seja o craque do financeiro e mande a mensalidade de {mes}.',
  '📢 *Recado do tesoureiro:* o campo não se aluga com abraço nem com "semana que vem eu te passo". Pix da pelada de {mes}, por favor! 😂',
  '🏃‍♂️ *Contra-ataque relâmpago:* salário na conta → Pix da pelada → paz no grupo. Simples assim. Mensalidade de {mes}.',
  '😎 *Quem paga em dia joga mais bonito.* Comprovado pela ciência da pelada. Bora acertar a mensalidade de {mes}!',
];

export function mensagemPix(chave, data = new Date()) {
  const hoje = hojeBrasilia(data);
  const mes = Number(hoje.slice(5, 7));
  const base = MENSAGENS_PIX[(Number(hoje.slice(0, 4)) * 12 + mes) % MENSAGENS_PIX.length].replace('{mes}', MESES[mes - 1]);
  return `${base}\n\n💰 Chave Pix: ${chave}\n📅 Vence dia 10. Depois tem multa (e zoeira no grupo).`;
}

// Lembretes diários do Pix do dia 1 ao 8 (no 5º dia útil vale a mensagem acima). Uma por dia do mês.
const MENSAGENS_PIX_DIARIAS = {
  1: '🗓️ *Virou o mês, virou a página!* {Mes} começou e a mensalidade da pelada também. Quem paga logo entra em campo com a cabeça leve.',
  2: '⚽ *Aquecimento do Pix:* alonga o dedo, abre o app do banco e manda a mensalidade de {mes}. Lesão por esquecimento não tem departamento médico que resolva.',
  3: '📋 *Escalação do financeiro:* a lista de quem já pagou {mes} está esperando o seu nome. Não fica no banco de reservas!',
  4: '🤔 *Pergunta do dia:* o que todo craque faz antes do dia 10? Resposta: o Pix da pelada de {mes}. (Tem gente errando essa há anos.)',
  5: '🎙️ *Narração ao vivo:* ...pega o celular, passa pelo app do banco, dribla a preguiça e... É PIX! É PIX DA MENSALIDADE DE {MES}! 🗣️',
  6: '🧾 *Boletim médico:* o tesoureiro passa bem, mas está com crise de abstinência de Pix. Remédio: mensalidade de {mes}, dose única.',
  7: '⏳ *Acréscimos!* O juiz já olhou o relógio. Ainda dá para pagar {mes} sem multa, mas o apito está chegando.',
  8: '🟨 *Cartão amarelo preventivo!* Depois de amanhã é dia 10. Quem não pagar {mes} até lá leva o vermelho da multa. Evite a expulsão: Pix agora!',
};

// Texto do lembrete diário (dias 1 a 8), ou null fora desses dias.
export function mensagemPixDiaria(chave, data = new Date()) {
  const hoje = hojeBrasilia(data);
  const dia = Number(hoje.slice(8, 10));
  const modelo = MENSAGENS_PIX_DIARIAS[dia];
  if (!modelo) return null;
  const mes = MESES[Number(hoje.slice(5, 7)) - 1];
  const base = modelo.replace('{mes}', mes).replace('{Mes}', mes[0].toUpperCase() + mes.slice(1)).replace('{MES}', mes.toUpperCase());
  const faltam = 10 - dia;
  return `${base}\n\n💰 Chave Pix: ${chave}\n📅 Vence dia 10 (faltam ${faltam} dias).`;
}

export function podeEnviar(tipo, data = new Date()) {
  const { diaSemana, hora } = agoraEmBrasilia(data);
  // A cobrança da mensalidade roda todo dia: é o banco que decide se hoje há aviso (dias 9, 10 e todo dia do 11 ao fim do mês).
  // O aviso da votação também: o banco só devolve texto se a pelada aconteceu (tem súmula) e a votação está aberta.
  if (['cobranca', 'cobranca_teste', 'inscritos', 'presenca_assist', 'votacao'].includes(tipo)) return null;
  if (diaSemana !== 3) return 'hoje não é quarta-feira';
  if (tipo === 'lembrete' && hora >= 17) return 'já passou das 17h (o lembrete perdeu o sentido)';
  if (tipo === 'convocacao' && hora < 17) return 'ainda não são 17h';
  if (tipo === 'convocacao' && hora >= 22) return 'o jogo já acabou';
  return null;
}

// Números (só dígitos) de quem já se cadastrou no app. Se o banco não responder, o envio é cancelado.
async function buscarCadastrados(cfg) {
  if (!cfg.segredo) throw new Error('Falta preencher "segredo" no config.json.');
  const r = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/cadastrados_whatsapp`, {
    method: 'POST',
    headers: { apikey: cfg.chavePublica, Authorization: `Bearer ${cfg.chavePublica}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_segredo: cfg.segredo }),
  });
  const corpo = await r.text();
  if (!r.ok) throw new Error(`Não consegui consultar os cadastros no banco (${r.status}): ${corpo}`);
  return JSON.parse(corpo);
}

// Tira o 9 extra de celulares com 13 dígitos (55 + DDD + 9 + 8 dígitos): 5585988130867 -> 558588130867.
// O WhatsApp e o app às vezes guardam o mesmo número com e sem esse 9.
function semNonoDigito(numero) {
  return String(numero).replace(/^(55\d{2})9(\d{8})$/, '$1$2');
}

// Primeiro procura o número exato; se não achar, compara sem o 9 extra dos dois lados.
function jaCadastrado(numero, cadastrados) {
  if (cadastrados.exatos.has(numero)) return true;
  return cadastrados.semNove.has(semNonoDigito(numero));
}

// Números (só dígitos, com DDI) escritos como @numero no texto: cada um vira marcação no grupo.
export function numerosMarcados(texto) {
  return [...new Set([...String(texto).matchAll(/@(\d{12,13})\b/g)].map((m) => m[1]))];
}

async function buscarMensagem(cfg, tipo) {
  if (!cfg.segredo) throw new Error('Falta preencher "segredo" no config.json (veja o LEIA-ME).');
  const r = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/mensagem_whatsapp`, {
    method: 'POST',
    headers: { apikey: cfg.chavePublica, Authorization: `Bearer ${cfg.chavePublica}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_tipo: tipo, p_segredo: cfg.segredo }),
  });
  const corpo = await r.text();
  if (!r.ok) throw new Error(`O banco recusou o pedido (${r.status}): ${corpo}`);
  let texto = JSON.parse(corpo);
  if (texto && cfg.linkApp) texto += '\n' + cfg.linkApp;
  return texto;
}

// Abre a conexão com o WhatsApp. Com permitirQr = false, falha se a sessão não estiver ligada.
function conectar({ permitirQr }) {
  return new Promise((resolver, rejeitar) => {
    let pronto = false;
    let tentativas = 0;
    const limite = setTimeout(
      () => falhar(new Error(permitirQr ? 'O QR code não foi lido a tempo. Rode o comando de novo.' : 'Não consegui conectar ao WhatsApp (sem internet?).')),
      permitirQr ? 180000 : 420000 // sem QR: até 7 minutos insistindo, para uma queda passageira não perder o aviso
    );
    let sockAtual = null;
    function falhar(erro) {
      if (pronto) return;
      pronto = true;
      clearTimeout(limite);
      try { sockAtual?.end(undefined); } catch { /* já fechado */ }
      rejeitar(erro);
    }

    async function abrir() {
      const { state, saveCreds } = await useMultiFileAuthState(DIR_SESSAO);
      const opcoes = {
        auth: state,
        logger: pino({ level: 'silent' }),
        browser: Browsers.windows('Desktop'),
        markOnlineOnConnect: false,
        syncFullHistory: false,
        getMessage: buscarEnviada,
        msgRetryCounterCache: contadorReenvio,
      };
      try { opcoes.version = (await fetchLatestBaileysVersion()).version; } catch { /* usa a versão padrão */ }

      const sock = makeWASocket(opcoes);
      sockAtual = sock;
      sock.ev.on('creds.update', saveCreds);
      sock.ev.on('connection.update', async (u) => {
        if (pronto) return;
        if (u.qr) {
          if (!permitirQr) return falhar(new Error('O WhatsApp está desconectado. Rode: node pelada-bot.mjs conectar'));
          console.log(await QRCode.toString(u.qr, { type: 'terminal', small: true }));
          console.log('No celular: WhatsApp > Aparelhos conectados > Conectar um aparelho, e aponte para o QR code acima.\n');
        }
        if (u.connection === 'open') {
          pronto = true;
          clearTimeout(limite);
          resolver(sock);
        }
        if (u.connection === 'close') {
          const codigo = u.lastDisconnect?.error?.output?.statusCode;
          if (codigo === DisconnectReason.loggedOut) {
            fs.rmSync(DIR_SESSAO, { recursive: true, force: true });
            if (!permitirQr) return falhar(new Error('O WhatsApp foi desconectado pelo celular. Rode: node pelada-bot.mjs conectar'));
          }
          // Logo depois de ler o QR code o WhatsApp pede para reconectar (código 515): é normal.
          // Quedas passageiras (ex.: código 405, WhatsApp recusando por instantes): espera cada vez mais antes de tentar de novo.
          const esperas = [2, 5, 10, 20, 30, 45, 60, 60, 60, 60];
          if (tentativas >= esperas.length) return falhar(new Error(`A conexão caiu repetidas vezes (código ${codigo}).`));
          const espera = esperas[tentativas++];
          if (tentativas > 2) log(`Conexão caiu (código ${codigo}); nova tentativa em ${espera}s.`);
          setTimeout(() => abrir().catch(falhar), espera * 1000);
        }
      });
    }
    abrir().catch(falhar);
  });
}

async function fechar(sock, espera = 4000) {
  await pausa(espera); // dá tempo de a mensagem sair (e, depois de um envio, de atender os pedidos de reenvio)
  try { sock.end(undefined); } catch { /* já fechado */ }
}

async function listarGrupos(sock) {
  const grupos = Object.values(await sock.groupFetchAllParticipating());
  return grupos.map((g) => ({ id: g.id, nome: g.subject })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

async function enviarTexto(cfg, texto, numeros = []) {
  if (!cfg.grupoId) throw new Error('Nenhum grupo escolhido. Rode: node pelada-bot.mjs grupo "nome do grupo"');
  const sock = await conectar({ permitirQr: false });
  try {
    // Com numeros, cada @numero no texto vira marcação de quem recebe a notificação.
    const conteudo = numeros.length
      ? { text: texto, mentions: numeros.map((n) => `${n}@s.whatsapp.net`) }
      : { text: texto };
    const enviada = await sock.sendMessage(cfg.grupoId, conteudo);
    guardarEnviada(enviada);
  } finally {
    // Fica conectado 45s: é quando chegam os pedidos de reenvio de quem viu "Aguardando mensagem".
    await fechar(sock, 45000);
  }
}

async function principal() {
  const [comando, ...resto] = process.argv.slice(2);
  const forcar = resto.includes('--forcar');
  const arg = resto.find((a) => !a.startsWith('--'));
  const cfg = lerConfig();

  if (comando === 'conectar') {
    const sock = await conectar({ permitirQr: true });
    log(`WhatsApp conectado (${sock.user?.name || sock.user?.id || 'conta'}).`);
    await fechar(sock);
  } else if (comando === 'grupos' || comando === 'grupo') {
    const sock = await conectar({ permitirQr: false });
    let grupos;
    try { grupos = await listarGrupos(sock); } finally { await fechar(sock); }
    if (comando === 'grupos') {
      grupos.forEach((g) => console.log(`${g.nome}${g.id === cfg.grupoId ? '   <-- grupo dos avisos' : ''}`));
      console.log(`\n${grupos.length} grupos. Para escolher: node pelada-bot.mjs grupo "parte do nome"`);
    } else {
      if (!arg) throw new Error('Informe parte do nome do grupo, entre aspas.');
      const exatos = grupos.filter((g) => g.nome.toLowerCase() === arg.toLowerCase());
      const achados = exatos.length ? exatos : grupos.filter((g) => g.nome.toLowerCase().includes(arg.toLowerCase()));
      if (achados.length !== 1)
        throw new Error(achados.length
          ? `Mais de um grupo combina com "${arg}": ${achados.map((g) => g.nome).join(' | ')}. Use um trecho mais específico.`
          : `Nenhum grupo combina com "${arg}".`);
      salvarConfig({ ...cfg, grupoId: achados[0].id, grupoNome: achados[0].nome });
      log(`Grupo dos avisos definido: ${achados[0].nome}`);
    }
  } else if (comando === 'previa') {
    console.log(await buscarMensagem(cfg, arg || 'convocacao'));
  } else if (comando === 'cadastro') {
    // Lembrete de cadastro no app. Antes de enviar, consulta o banco e tira da lista quem já se cadastrou.
    const arq = path.join(DIR, 'cadastro.json');
    const todos = JSON.parse(fs.readFileSync(arq, 'utf8')).pessoas;
    const lista = await buscarCadastrados(cfg);
    const cadastrados = { exatos: new Set(lista), semNove: new Set(lista.map(semNonoDigito)) };
    const pessoas = todos.filter((p) => !jaCadastrado(p.numero, cadastrados));
    const sairam = todos.filter((p) => jaCadastrado(p.numero, cadastrados));
    if (sairam.length) {
      fs.writeFileSync(arq, JSON.stringify({ pessoas }, null, 2) + '\n');
      log(`Saíram da lista de cadastro (já se cadastraram): ${sairam.map((p) => p.nome).join(', ')}.`);
    }
    if (!pessoas.length) return log('Lembrete de cadastro não enviado: todos já se cadastraram.');
    const linhas = pessoas.map((p) => `• @${p.numero}`).join('\n');
    const texto = '⚽ *Pelada de Quarta* — cadastro no app\n\nAinda faltam se cadastrar no app da pelada:\n'
      + linhas
      + '\n\nCadastro rápido com seu WhatsApp e uma senha: https://peladaquarta.netlify.app'
      + '\nSem cadastro não dá para confirmar presença nem acompanhar mensalidade e estatísticas.';
    if (arg === 'previa') {
      console.log(texto.replace(/@(\d+)/g, (_, n) => `@${pessoas.find((p) => p.numero === n)?.nome ?? n}`));
    } else {
      await enviarTexto(cfg, texto, pessoas.map((p) => p.numero));
      log(`Lembrete de cadastro enviado para "${cfg.grupoNome}" (${pessoas.length} marcados).`);
    }
  } else if (comando === 'mensagem') {
    // Envia no grupo o texto de um arquivo (avisos avulsos). Uso: mensagem <arquivo.txt> [previa]
    if (!arg) throw new Error('Use: node pelada-bot.mjs mensagem <arquivo.txt> [previa]');
    const texto = fs.readFileSync(path.resolve(DIR, arg), 'utf8').trim();
    if (!texto) throw new Error(`O arquivo ${arg} está vazio.`);
    if (resto.includes('previa')) return console.log(texto);
    await enviarTexto(cfg, texto, numerosMarcados(texto));
    log(`Mensagem avulsa (${path.basename(arg)}) enviada para "${cfg.grupoNome}".`);
  } else if (comando === 'faltam') {
    // Marca todo mundo do grupo que ainda não confirmou presença na próxima partida.
    const r = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/presenca_whatsapp`, {
      method: 'POST',
      headers: { apikey: cfg.chavePublica, Authorization: `Bearer ${cfg.chavePublica}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_segredo: cfg.segredo }),
    });
    const corpo = await r.text();
    if (!r.ok) throw new Error(`Não consegui consultar as presenças no banco (${r.status}): ${corpo}`);
    const { data, jogadores } = JSON.parse(corpo);
    const porNumero = new Map();
    for (const j of jogadores) { porNumero.set(j.numero, j); porNumero.set(semNonoDigito(j.numero), j); }
    const achar = (n) => porNumero.get(n) ?? porNumero.get(semNonoDigito(n));

    const sock = await conectar({ permitirQr: false });
    try {
      const meta = await sock.groupMetadata(cfg.grupoId);
      const eu = String(sock.user?.id ?? '').split(/[:@]/)[0];
      const marcar = [];
      for (const p of meta.participants) {
        const pn = p.id.endsWith('@s.whatsapp.net') ? p.id : (p.phoneNumber ?? p.pn ?? '');
        const numero = String(pn).split('@')[0];
        if (numero && semNonoDigito(numero) === semNonoDigito(eu)) continue; // não marca a si mesmo
        const j = numero ? achar(numero) : undefined;
        if (j?.confirmado) continue;
        marcar.push({ jid: p.id, token: p.id.split('@')[0], nome: j?.nome ?? null });
      }
      const dia = data.split('-').reverse().slice(0, 2).join('/');
      const texto = `⚽ *Pelada de Quarta* — ${dia}\n\n📢 Chamada geral! Quem ainda não confirmou presença pra quarta ${dia}, bora confirmar no app:\n\n`
        + marcar.map((m) => `@${m.token}`).join(' ')
        + '\n\n✅ Confirme em https://peladaquarta.netlify.app'
        + '\nQuem não vai, pode ignorar. 😉';
      if (arg === 'previa') {
        const comNome = marcar.filter((m) => m.nome).map((m) => m.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'));
        console.log(texto.replace(/(@\S+ ?)+/, `[${marcar.length} marcados]`));
        console.log(`\nMarcados com cadastro (${comNome.length}): ${comNome.join(', ')}`);
        console.log(`Marcados sem cadastro no app: ${marcar.length - comNome.length}`);
        console.log(`Já confirmados no app: ${jogadores.filter((j) => j.confirmado).length}`);
        await fechar(sock, 1000);
      } else {
        const enviada = await sock.sendMessage(cfg.grupoId, { text: texto, mentions: marcar.map((m) => m.jid) });
        guardarEnviada(enviada);
        log(`Chamada de presença (${dia}) enviada para "${cfg.grupoNome}" (${marcar.length} marcados).`);
        await fechar(sock, 45000);
      }
    } catch (e) { await fechar(sock, 0); throw e; }
  } else if (comando === 'pix') {
    // Lembrete bem-humorado do Pix: no 5º dia útil a mensagem do salário; nos outros dias de 1 a 8, a do dia.
    // "pix previa" só mostra (aceita "--dia N" para ver outro dia); "pix enviar" envia se hoje tiver mensagem.
    if (!cfg.pixChave) throw new Error('Falta preencher "pixChave" no config.json.');
    const iDia = process.argv.indexOf('--dia');
    const hojeReal = hojeBrasilia();
    const hoje = iDia > 0 ? `${hojeReal.slice(0, 8)}${String(process.argv[iDia + 1]).padStart(2, '0')}` : hojeReal;
    const dataRef = new Date(`${hoje}T12:00:00-03:00`);
    const alvo = quintoDiaUtil(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)));
    let texto = hoje === alvo ? mensagemPix(cfg.pixChave, dataRef) : mensagemPixDiaria(cfg.pixChave, dataRef);
    if (texto && cfg.linkApp) texto += '\n' + cfg.linkApp;
    const qual = hoje === alvo ? '5º dia útil' : 'lembrete diário';
    if (arg === 'previa') {
      console.log(`5º dia útil deste mês: ${alvo.split('-').reverse().join('/')}`);
      console.log(`Dia ${hoje.split('-').reverse().join('/')}: ${texto ? qual + '\n\n' + texto : 'sem lembrete do Pix'}`);
    } else if (arg === 'enviar') {
      if (iDia > 0) throw new Error('"--dia" serve só para a prévia.');
      if (!texto && forcar) texto = mensagemPix(cfg.pixChave) + (cfg.linkApp ? '\n' + cfg.linkApp : '');
      if (!texto) return log(`Lembrete do Pix não enviado: só sai do dia 1 ao 8 (o 5º dia útil é ${alvo.split('-').reverse().join('/')}).`);
      await enviarTexto(cfg, texto);
      log(`Lembrete do Pix (${qual}) enviado para "${cfg.grupoNome}".`);
    } else {
      throw new Error('Use: pix previa  ou  pix enviar');
    }
  } else if (comando === 'avulso') {
    // Envia ao grupo o texto de um arquivo (mensagem avulsa já aprovada, ex.: súmula).
    if (!arg) throw new Error('Informe o arquivo com o texto: node pelada-bot.mjs avulso caminho\\do\\texto.txt');
    const texto = fs.readFileSync(path.resolve(arg), 'utf8').trim();
    if (!texto) throw new Error('O arquivo está vazio.');
    await enviarTexto(cfg, texto);
    log(`Mensagem avulsa enviada para "${cfg.grupoNome}".`);
  } else if (comando === 'teste') {
    await enviarTexto(cfg, 'Teste do app da pelada ✅');
    log(`Mensagem de teste enviada para "${cfg.grupoNome}".`);
  } else if (comando === 'enviar') {
    if (!['lembrete', 'convocacao', 'cobranca', 'cobranca_teste', 'inscritos', 'presenca_assist', 'votacao'].includes(arg)) throw new Error('Use: enviar lembrete, enviar convocacao, enviar cobranca, enviar cobranca_teste, enviar inscritos, enviar presenca_assist ou enviar votacao');
    const motivo = forcar ? null : podeEnviar(arg);
    if (motivo) return log(`Aviso "${arg}" não enviado: ${motivo}.`);
    const texto = await buscarMensagem(cfg, arg);
    if (!texto) return log(`Aviso "${arg}" não enviado: o banco não devolveu mensagem.`);
    // Cada @numero que o banco põe no texto (ex.: lista da cobrança) vira marcação de quem recebe a notificação.
    await enviarTexto(cfg, texto, numerosMarcados(texto));
    log(`Aviso "${arg}" enviado para "${cfg.grupoNome}".`);
  } else {
    console.log('Comandos: conectar | grupos | grupo "nome" | previa <tipo> | teste | enviar <lembrete|convocacao> [--forcar]');
  }
}

// Só executa quando chamado direto (os testes importam as funções sem disparar nada).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().then(() => process.exit(0)).catch((e) => { log('ERRO: ' + e.message); process.exit(1); });
}
