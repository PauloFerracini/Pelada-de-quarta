(function () {
  'use strict';

  const CFG = window.PELADA_CONFIG || {};
  const DEMO = !CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY;
  const TZ = 'America/Sao_Paulo';

  // Login por número do WhatsApp: por dentro, o número vira um "e-mail" fixo neste domínio.
  // Não mude este valor depois que houver contas criadas, ou os números deixam de entrar.
  const DOMINIO_TELEFONE = 'peladaquarta.netlify.app';

  // "(21) 99999-8888" -> "5521999998888". Devolve null se não parecer um celular/fixo com DDD.
  function normalizarTelefone(valor) {
    let d = String(valor || '').replace(/\D/g, '').replace(/^0+/, '');
    if (d.length === 10 || d.length === 11) d = '55' + d;
    return /^55\d{10,11}$/.test(d) ? d : null;
  }
  // Aceita e-mail (contas antigas) ou número do WhatsApp e devolve o login usado no banco.
  function loginParaEmail(valor) {
    const v = String(valor || '').trim().toLowerCase();
    if (v.includes('@')) return v;
    const tel = normalizarTelefone(v);
    if (!tel) throw new Error('Informe o número do WhatsApp com DDD, por exemplo (21) 99999-8888.');
    return `${tel}@${DOMINIO_TELEFONE}`;
  }
  function fmtLogin(login) {
    if (!login) return '';
    const m = login.match(new RegExp('^55(\\d{2})(\\d{4,5})(\\d{4})@' + DOMINIO_TELEFONE.replace(/\./g, '\\.') + '$'));
    return m ? `(${m[1]}) ${m[2]}-${m[3]}` : login;
  }
  const $app = document.getElementById('app');
  const $aviso = document.getElementById('aviso');

  // ---------- Utilidades ----------

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtData = (iso) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'long', day: '2-digit', month: 'long' }).format(new Date(iso));
  const fmtDiaMes = (iso) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, day: '2-digit', month: '2-digit' }).format(new Date(iso));
  const fmtHora = (iso) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(':00', 'h');
  const fmtMes = (mes) => {
    const [a, m] = mes.split('-');
    return new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(+a, +m - 1, 1)));
  };
  const fmtQuando = (iso) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
      .format(new Date(iso)).replace('.,', '').replace(',', '');
  // Data de hoje (ou de `d`) em Brasília, no formato AAAA-MM-DD.
  const hojeSP = (d = new Date()) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  // Idade completa em `hoje` ('AAAA-MM-DD') para quem nasceu em `nasc` ('AAAA-MM-DD').
  const idadeEm = (nasc, hoje) => Number(hoje.slice(0, 4)) - Number(nasc.slice(0, 4)) - (hoje.slice(5) < nasc.slice(5) ? 1 : 0);
  const fmtValor = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  let avisoTimer;
  function aviso(msg, erro) {
    $aviso.textContent = msg;
    $aviso.className = 'visivel' + (erro ? ' erro' : '');
    clearTimeout(avisoTimer);
    avisoTimer = setTimeout(() => ($aviso.className = ''), erro ? 6000 : 3500);
  }

  // ---------- Dados: modo demonstração (só neste aparelho) ----------

  function apiDemo() {
    const CHAVE = 'pelada-demo-v1';
    let mem = null;

    function semente() {
      const p = Logica.proximaQuarta(new Date());
      const usuarios = [], presencas = [];
      let n = 0;
      const add = (nome, tipo, goleiro, confirma) => {
        const id = 'demo' + ++n;
        usuarios.push({ id, nome, tipo, goleiro, admin: false, email: id + '@demo', senha: null });
        if (confirma)
          presencas.push({ partida_id: p.data, user_id: id, criado_em: new Date(Date.now() - (100 - n) * 600000).toISOString() });
      };
      ['Carlão', 'Dudu', 'Tico', 'Marcelo', 'Fabinho', 'Léo', 'Rafa', 'Juninho', 'Beto', 'Guga', 'Neto', 'Caio', 'Vitor',
        'Bruno', 'Diego', 'Thiago', 'Alex', 'Igor', 'Renan', 'Samuel'].forEach((nome, i) => add(nome, 'mensalista', false, i < 18));
      add('Paredão', 'mensalista', true, true);
      add('Muralha', 'mensalista', true, true);
      ['Zeca', 'Pingo', 'Mário', 'Tuca', 'Edu'].forEach((nome, i) => add(nome, 'diarista', false, i < 4));
      // Votos fictícios na "partida anterior", para a demonstração mostrar a votação de craques.
      const favoritos = [0, 1, 3, 5, 8, 10];
      const votos = usuarios.slice(2, 14).map((u, i) => {
        const fav = favoritos.map((k) => usuarios[k].id).filter((id) => id !== u.id);
        return { partida_id: 'anterior', eleitor: u.id, craque1: fav[i % 2], craque2: fav[2 + (i % 2)], craque3: fav[4],
          pereba: usuarios[20 + (i % 3)].id, votado_em: new Date().toISOString() };
      });
      return {
        usuarios, presencas, pagamentos: [], sessao: null, seq: 1, votos,
        config: {
          nome_grupo: 'Pelada de Quarta', vagas: 24, valor_mensal: 70, valor_diaria: 25, chave_pix: '',
          multa_mensal_apos_10: 5, multa_mensal_apos_20: 10, multa_falta: 10, multa_saida: 10, rebaixar_automatico: false,
        },
        multas: [],
        // Números fictícios da "partida anterior", só para o ranking da demonstração não nascer vazio.
        estatisticas: usuarios.slice(0, 24).map((u, i) => ({
          partida_id: 'anterior', user_id: u.id, gols: i < 12 ? (i * 7) % 4 : 0, assistencias: (i * 5) % 3,
        })),
        lancamentos: [],
      };
    }
    // A demonstração conhece duas partidas: a da vez e uma "anterior", sete dias antes.
    function partidasDemo() {
      const p = Logica.proximaQuarta(new Date());
      const menos7 = (iso) => new Date(new Date(iso).getTime() - 7 * 24 * 3600 * 1000).toISOString();
      return [
        { id: p.data, ...p },
        { id: 'anterior', data: menos7(p.inicio).slice(0, 10), inicio: menos7(p.inicio), fim: menos7(p.fim), prioridade_ate: menos7(p.prioridade_ate) },
      ];
    }
    function ler() {
      if (mem) return mem;
      try { mem = JSON.parse(localStorage.getItem(CHAVE)); } catch (e) { mem = null; }
      return (mem = mem || semente());
    }
    function gravar() {
      try { localStorage.setItem(CHAVE, JSON.stringify(mem)); } catch (e) { /* segue só em memória */ }
    }
    const exigirAdmin = (d) => {
      const eu = d.usuarios.find((u) => u.id === d.sessao);
      if (!eu || !eu.admin) throw new Error('Apenas o administrador pode fazer isso.');
    };
    // Mensalistas (sem contar goleiros fixos) que não pagaram a mensalidade do mês.
    const emAberto = (d, mes) => d.usuarios.filter((u) => u.tipo === 'mensalista' && !u.goleiro
      && !d.pagamentos.some((p) => p.user_id === u.id && p.tipo === 'mensal' && p.mes === mes));
    // Bloqueio e perda de vaga só valem em mês com ao menos uma mensalidade marcada no app.
    const mesControlado = (d, mes) => d.pagamentos.some((p) => p.tipo === 'mensal' && p.mes === mes);
    const devedores = (d, mes) => (mesControlado(d, mes) ? emAberto(d, mes) : []);
    // Mesmo registro que os gatilhos do banco fazem no app publicado.
    const registrar = (d, tipo, partida_id, user_id, detalhe, entrada_em) => {
      const nomeDe = (id) => (d.usuarios.find((u) => u.id === id) || {}).nome || '';
      d.historico = d.historico || [];
      d.historico.push({
        id: d.seq++, criado_em: new Date().toISOString(), tipo, partida_id, user_id, nome: nomeDe(user_id),
        autor_id: d.sessao, autor_nome: nomeDe(d.sessao),
        por_admin: ['perfil', 'pagamento', 'config'].includes(tipo) || d.sessao !== user_id,
        entrada_em: entrada_em || null, detalhe: detalhe || '',
      });
    };
    // Votação de craques, com as mesmas regras do app publicado. Fecha no dia seguinte ao jogo, às 23h59 de Brasília.
    const fechaVotacao = (fimIso) => {
      const [a, m, dia] = hojeSP(new Date(fimIso)).split('-').map(Number);
      return new Date(Date.UTC(a, m - 1, dia + 1, 26, 59, 59)).toISOString(); // 23h59 em Brasília = 02h59 UTC do dia seguinte
    };
    // Quem jogou: os da súmula. Sem súmula não houve pelada (ou ainda não foi lançada) e não há votação.
    const jogaramDemo = (d, partidaId) =>
      (d.estatisticas || []).filter((e) => e.partida_id === partidaId).map((e) => e.user_id);
    function resultadoDemo(d, partidaId) {
      const jog = new Set(jogaramDemo(d, partidaId));
      const t = new Map();
      const linha = (id) => {
        if (!t.has(id)) t.set(id, { user_id: id, pontos: 0, primeiros: 0, segundos: 0, terceiros: 0, votos_pereba: 0, craque: false, pereba: false });
        return t.get(id);
      };
      (d.votos || []).filter((v) => v.partida_id === partidaId && jog.has(v.eleitor)).forEach((v) => {
        [['craque1', 3, 'primeiros'], ['craque2', 2, 'segundos'], ['craque3', 1, 'terceiros']].forEach(([campo, pts, lugar]) => {
          if (!jog.has(v[campo])) return;
          const l = linha(v[campo]);
          l.pontos += pts; l[lugar]++;
        });
        if (v.pereba && jog.has(v.pereba)) linha(v.pereba).votos_pereba++;
      });
      const lista = [...t.values()].sort((a, b) => b.pontos - a.pontos || b.primeiros - a.primeiros || b.segundos - a.segundos);
      const topo = lista[0];
      const maxPereba = Math.max(0, ...lista.map((l) => l.votos_pereba));
      lista.forEach((l) => {
        l.craque = !!topo && topo.pontos > 0 && l.pontos === topo.pontos && l.primeiros === topo.primeiros && l.segundos === topo.segundos;
        l.pereba = maxPereba > 0 && l.votos_pereba === maxPereba;
      });
      return lista;
    }
    // Votação da última partida encerrada, no mesmo formato da função votacao_atual do banco.
    function votacaoDemo(d, uid) {
      const p = partidasDemo().filter((x) => new Date(x.fim).getTime() <= Date.now())
        .sort((a, b) => new Date(b.fim) - new Date(a.fim))[0];
      if (!p) return null;
      const fecha = fechaVotacao(p.fim);
      const aberta = Date.now() <= new Date(fecha).getTime();
      const jogadores = jogaramDemo(d, p.id);
      const votos = (d.votos || []).filter((v) => v.partida_id === p.id);
      const meu = votos.find((v) => v.eleitor === uid);
      return {
        partida_id: p.id, data: p.data, fim: p.fim, fecha, aberta, jogadores, posso_votar: jogadores.includes(uid),
        meu_voto: meu ? { craque1: meu.craque1, craque2: meu.craque2, craque3: meu.craque3, pereba: meu.pereba } : null,
        eleitores: votos.length, resultado: aberta ? null : resultadoDemo(d, p.id),
      };
    }

    return {
      aoRecuperarSenha() {},
      async sessao() { return ler().sessao; },
      async entrar(email, senha) {
        const d = ler();
        const u = d.usuarios.find((x) => x.email === email.toLowerCase() && x.senha !== null && x.senha === senha);
        if (!u) throw new Error('E-mail ou senha incorretos.');
        d.sessao = u.id; gravar();
      },
      // Na demonstração a data fica no próprio cadastro (no app publicado, numa tabela protegida).
      async idades() {
        return ler().usuarios.filter((u) => u.nascimento).map((u) => ({
          user_id: u.id, idade: idadeEm(u.nascimento, hojeSP()), aniversario_hoje: u.nascimento.slice(5) === hojeSP().slice(5),
        }));
      },
      async nascimento(id) { return (ler().usuarios.find((u) => u.id === id) || {}).nascimento || null; },
      async salvarNascimento(id, data) {
        const d = ler();
        if (id !== d.sessao) exigirAdmin(d);
        d.usuarios.find((u) => u.id === id).nascimento = data;
        gravar();
      },
      async salvarTime(id, time) {
        const d = ler();
        if (id !== d.sessao) exigirAdmin(d);
        d.usuarios.find((u) => u.id === id).time = time;
        gravar();
      },
      async cadastrar(nome, email, senha, time) {
        const d = ler();
        email = email.toLowerCase();
        if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
        if (d.usuarios.some((x) => x.email === email)) throw new Error('Já existe uma conta com esse número.');
        const id = 'u' + Math.random().toString(36).slice(2, 10);
        d.usuarios.push({ id, nome, email, senha, time: time || null, tipo: 'diarista', goleiro: false, admin: !d.usuarios.some((x) => x.admin) });
        d.sessao = id; gravar();
      },
      async sair() { ler().sessao = null; gravar(); },
      async recuperar() { throw new Error('A recuperação de senha por e-mail só funciona com o app publicado.'); },
      async novaSenha(senha) {
        const d = ler();
        if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
        const u = d.usuarios.find((x) => x.id === d.sessao);
        if (u) { u.senha = senha; gravar(); }
      },
      // Dois torneios fictícios, só para a demonstração mostrar a lista de campeões.
      async torneios() {
        const d = ler();
        const c = (torneio_id, nome, reserva = false) => {
          const u = d.usuarios.find((x) => x.nome === nome);
          return { torneio_id, nome_titulo: nome, nome_esperado: nome, user_id: u ? u.id : null, reserva, observacao: reserva ? 'reserva' : '' };
        };
        return {
          torneios: [{ id: 1, nome: '2025 - Semestre 2', ano: 2025, semestre: 2 }, { id: 2, nome: '2026 - Semestre 1', ano: 2026, semestre: 1 }],
          campeoes: [
            c(1, 'Dudu'), c(1, 'Léo'), c(1, 'Carlão'), c(1, 'Tico'), c(1, 'Paredão'), c(1, 'Fulano de Tal'),
            c(2, 'Dudu'), c(2, 'Léo'), c(2, 'Rafa'), c(2, 'Guga'), c(2, 'Muralha'), c(2, 'Zeca', true),
          ],
        };
      },
      async ranking(ano) {
        const d = ler();
        const datas = Object.fromEntries(partidasDemo().map((p) => [p.id, p.data]));
        const porJogador = new Map();
        (d.estatisticas || []).filter((e) => ano === 'todos' || (datas[e.partida_id] || '').startsWith(String(ano))).forEach((e) => {
          const r = porJogador.get(e.user_id) || { user_id: e.user_id, jogos: 0, gols: 0, assistencias: 0 };
          r.jogos++; r.gols += e.gols; r.assistencias += e.assistencias;
          porJogador.set(e.user_id, r);
        });
        return [...porJogador.values()];
      },
      async estatisticasPorAno(id) {
        const linhas = await this.perfilStats(id);
        const m = new Map();
        linhas.forEach((l) => {
          const a = Number(l.data.slice(0, 4));
          const r = m.get(a) || { ano: a, jogos: 0, gols: 0, assistencias: 0 };
          r.jogos++; r.gols += l.gols; r.assistencias += l.assistencias;
          m.set(a, r);
        });
        return [...m.values()];
      },
      async perfilStats(id) {
        const datas = Object.fromEntries(partidasDemo().map((p) => [p.id, p.data]));
        return (ler().estatisticas || []).filter((e) => e.user_id === id && datas[e.partida_id])
          .map((e) => ({ partida_id: e.partida_id, data: datas[e.partida_id], gols: e.gols, assistencias: e.assistencias }));
      },
      async sumula(partidaId) {
        const d = ler();
        const partidas = partidasDemo().filter((p) => new Date(p.inicio).getTime() <= Date.now());
        if (!partidas.length) return { partidas, partidaId: null, presencas: [], stats: [] };
        const id = partidas.some((p) => p.id === partidaId) ? partidaId : partidas[0].id;
        return {
          partidas, partidaId: id,
          presencas: d.presencas.filter((x) => x.partida_id === id),
          stats: (d.estatisticas || []).filter((e) => e.partida_id === id),
        };
      },
      async lerSumulaPdf() {
        throw new Error('A leitura do PDF da súmula só funciona no app publicado.');
      },
      async salvarSumula(partidaId, linhas) {
        const d = ler(); exigirAdmin(d);
        d.estatisticas = (d.estatisticas || []).filter((e) => e.partida_id !== partidaId)
          .concat(linhas.map((l) => ({ partida_id: partidaId, ...l })));
        registrar(d, 'estatistica', partidaId, null, `súmula salva: ${linhas.length} jogadores`);
        // Multa de falta: estava convocado no fim da lista e não entrou na súmula.
        const pt = partidasDemo().find((p) => p.id === partidaId);
        const valor = Number(d.config.multa_falta || 0);
        d.multas = (d.multas || []).filter((m) => !(m.partida_id === partidaId && m.motivo === 'falta' && m.status === 'pendente'
          && linhas.some((l) => l.user_id === m.user_id)));
        if (pt && valor > 0 && linhas.length) {
          const a = Logica.alocar({ presencas: d.presencas.filter((x) => x.partida_id === partidaId), perfis: d.usuarios, partida: pt, vagas: d.config.vagas, agora: new Date(pt.fim) });
          [...a.jogadores, ...a.goleiros].forEach((i) => {
            if (linhas.some((l) => l.user_id === i.user_id)) return;
            if (d.multas.some((m) => m.partida_id === partidaId && m.user_id === i.user_id && m.motivo === 'falta')) return;
            d.multas.push({ id: d.seq++, user_id: i.user_id, motivo: 'falta', descricao: `Falta sem aviso em ${pt.data.slice(8, 10)}/${pt.data.slice(5, 7)}`,
              partida_id: partidaId, mes: null, valor, status: 'pendente', justificativa: '', criado_em: new Date().toISOString(), resolvido_em: null });
          });
        }
        gravar();
      },
      async financeiro() {
        const d = ler(); exigirAdmin(d);
        const datas = Object.fromEntries(partidasDemo().map((p) => [p.id, p.data]));
        const somas = new Map();
        const somar = (mes, tipo, valor) => {
          const chave = mes + '|' + tipo;
          const s = somas.get(chave) || { mes, tipo, quantidade: 0, total: 0 };
          s.quantidade++; s.total += Number(valor || 0);
          somas.set(chave, s);
        };
        d.pagamentos.forEach((p) => somar(p.mes || (datas[p.partida_id] || '').slice(0, 7), p.tipo, p.valor));
        (d.multas || []).filter((m) => m.status === 'paga' && m.resolvido_em)
          .forEach((m) => somar(hojeSP(new Date(m.resolvido_em)).slice(0, 7), 'multa', m.valor));
        return { lancamentos: d.lancamentos || [], pagamentos: [...somas.values()] };
      },
      async marcarMensalidade(id, mes) {
        const d = ler(); exigirAdmin(d);
        d.pagamentos.push({ id: d.seq++, user_id: id, tipo: 'mensal', mes, valor: d.config.valor_mensal });
        registrar(d, 'pagamento', null, id, `mensalidade de ${mes} marcada como paga`);
        const extra = Logica.multaMensalidade({ mes, hoje: hojeSP(), config: d.config });
        if (extra > 0) {
          d.multas = d.multas || [];
          d.multas.push({ id: d.seq++, user_id: id, motivo: 'mensalidade', descricao: `Atraso da mensalidade de ${mes}`, partida_id: null, mes,
            valor: extra, status: 'paga', justificativa: '', criado_em: new Date().toISOString(), resolvido_em: new Date().toISOString() });
        }
        gravar();
      },
      async desmarcarMensalidade(id, mes) {
        const d = ler(); exigirAdmin(d);
        d.pagamentos = d.pagamentos.filter((p) => !(p.user_id === id && p.tipo === 'mensal' && p.mes === mes));
        d.multas = (d.multas || []).filter((m) => !(m.user_id === id && m.motivo === 'mensalidade' && m.mes === mes));
        registrar(d, 'pagamento', null, id, `mensalidade de ${mes} desmarcada`);
        gravar();
      },
      // Na demonstração a foto fica guardada no próprio aparelho, como texto (data URL).
      async enviarFoto(id, blob) {
        const d = ler();
        if (id !== d.sessao) exigirAdmin(d);
        const dataUrl = await new Promise((ok2, falha) => {
          const r = new FileReader();
          r.onload = () => ok2(r.result);
          r.onerror = () => falha(new Error('Não consegui ler a foto.'));
          r.readAsDataURL(blob);
        });
        d.usuarios.find((u) => u.id === id).foto = dataUrl;
        gravar();
      },
      async removerFoto(id) {
        const d = ler();
        if (id !== d.sessao) exigirAdmin(d);
        d.usuarios.find((u) => u.id === id).foto = null;
        gravar();
      },
      async multasAdmin() { const d = ler(); exigirAdmin(d); return [...(d.multas || [])].reverse(); },
      async salvarMulta(m) {
        const d = ler(); exigirAdmin(d);
        d.multas = d.multas || [];
        d.multas.push({ id: d.seq++, motivo: 'outro', partida_id: null, mes: null, status: 'pendente', justificativa: '',
          criado_em: new Date().toISOString(), resolvido_em: null, ...m });
        registrar(d, 'financeiro', null, m.user_id, `multa lançada: ${m.descricao}`);
        gravar();
      },
      async resolverMulta(id, status, justificativa) {
        const d = ler(); exigirAdmin(d);
        const m = (d.multas || []).find((x) => x.id === id);
        Object.assign(m, { status, justificativa: justificativa || '', resolvido_em: status === 'pendente' ? null : new Date().toISOString() });
        registrar(d, 'financeiro', null, m.user_id, `multa (${m.descricao}): ${status}${justificativa ? ' — ' + justificativa : ''}`);
        gravar();
      },
      async excluirMulta(id) {
        const d = ler(); exigirAdmin(d);
        d.multas = (d.multas || []).filter((x) => x.id !== id);
        gravar();
      },
      async inadimplentes(mes) {
        const d = ler(); exigirAdmin(d);
        return devedores(d, mes).map((u) => ({ id: u.id, nome: u.nome }));
      },
      async rebaixar(mes) {
        const d = ler(); exigirAdmin(d);
        const lista = devedores(d, mes);
        lista.forEach((u) => { u.tipo = 'diarista'; registrar(d, 'perfil', null, u.id, `virou diarista: mensalidade de ${mes} em aberto`); });
        gravar();
        return lista.length;
      },
      async partidasComSumula() {
        const com = new Set((ler().estatisticas || []).map((e) => e.partida_id));
        return partidasDemo().filter((p) => com.has(p.id)).map((p) => ({ partida_id: p.id, data: p.data }));
      },
      async salvarLancamento(l) {
        const d = ler(); exigirAdmin(d);
        d.lancamentos = d.lancamentos || [];
        d.lancamentos.push({ id: d.seq++, ...l });
        registrar(d, 'financeiro', null, null, `${l.tipo === 'credito' ? 'crédito' : 'despesa'} de ${l.mes}: ${l.descricao} lançado`);
        gravar();
      },
      async excluirLancamento(id) {
        const d = ler(); exigirAdmin(d);
        const l = (d.lancamentos || []).find((x) => x.id === id);
        d.lancamentos = (d.lancamentos || []).filter((x) => x.id !== id);
        if (l) registrar(d, 'financeiro', null, null, `${l.tipo === 'credito' ? 'crédito' : 'despesa'} de ${l.mes}: ${l.descricao} excluído`);
        gravar();
      },
      async carregar(uid) {
        const d = ler();
        const p = Logica.proximaQuarta(new Date());
        const partida = { id: p.data, ...p };
        const eu = d.usuarios.find((u) => u.id === uid);
        return {
          eu: uid, partida, config: { ...d.config },
          perfis: d.usuarios.map(({ senha, email, ...resto }) => resto).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
          presencas: d.presencas.filter((x) => x.partida_id === partida.id),
          pagamentos: d.pagamentos.filter((x) => (eu && eu.admin) || x.user_id === uid),
          movimentos: (d.historico || [])
            .filter((h) => h.partida_id === partida.id && (h.tipo === 'entrou' || h.tipo === 'saiu')).reverse(),
          acoesAdmin: eu && eu.admin ? (d.historico || []).filter((h) => h.por_admin).reverse().slice(0, 80) : [],
          logins: eu && eu.admin ? d.usuarios.map((u) => ({ id: u.id, login: u.email })) : [],
          bloqueados: Logica.ultimaPeladaDoMes(partida.data) ? devedores(d, partida.data.slice(0, 7)).map((u) => u.id) : [],
          multas: (d.multas || []).filter((m) => m.status === 'pendente' && ((eu && eu.admin) || m.user_id === uid)),
          ausencias: (d.ausencias || []).filter((x) => x.partida_id === partida.id),
          fila: [...(d.fila || [])].sort((a, b) => a.entrou_em.localeCompare(b.entrou_em)),
          votacao: votacaoDemo(d, uid),
        };
      },
      // Votação de craques da última partida: 3 craques em ordem e o pereba (opcional).
      async votar(partidaId, v) {
        const d = ler();
        const vt = votacaoDemo(d, d.sessao);
        if (!vt || vt.partida_id !== partidaId) throw new Error('Partida não encontrada.');
        if (!vt.aberta) throw new Error('A votação desta partida já fechou.');
        if (!vt.posso_votar) throw new Error('Só quem jogou a partida pode votar.');
        const { craque1, craque2, craque3 } = v;
        const pereba = v.pereba || null;
        if (!craque1 || !craque2 || !craque3) throw new Error('Escolha os 3 craques.');
        if (new Set([craque1, craque2, craque3]).size < 3) throw new Error('Escolha 3 craques diferentes.');
        if ([craque1, craque2, craque3, pereba].includes(d.sessao)) throw new Error('Não vale votar em você mesmo.');
        if (pereba && [craque1, craque2, craque3].includes(pereba)) throw new Error('O pereba não pode ser um dos seus craques.');
        if (![craque1, craque2, craque3, pereba].filter(Boolean).every((id) => vt.jogadores.includes(id)))
          throw new Error('Só dá para votar em quem jogou a partida.');
        d.votos = (d.votos || []).filter((x) => !(x.partida_id === partidaId && x.eleitor === d.sessao));
        d.votos.push({ partida_id: partidaId, eleitor: d.sessao, craque1, craque2, craque3, pereba, votado_em: new Date().toISOString() });
        gravar();
      },
      // Pontos de craque somados no ano, só de votações já encerradas.
      async votacaoAno(ano) {
        const d = ler();
        const m = new Map();
        partidasDemo().filter((p) => (ano === 'todos' || p.data.startsWith(String(ano))) && Date.now() > new Date(fechaVotacao(p.fim)).getTime())
          .forEach((p) => resultadoDemo(d, p.id).forEach((r) => {
            const t = m.get(r.user_id) || { user_id: r.user_id, pontos: 0, craques: 0, perebas: 0, votos_pereba: 0, partidas: 0 };
            t.pontos += r.pontos; t.craques += r.craque ? 1 : 0; t.perebas += r.pereba ? 1 : 0;
            t.votos_pereba += r.votos_pereba; t.partidas += r.pontos > 0 ? 1 : 0;
            m.set(r.user_id, t);
          }));
        return [...m.values()];
      },
      // Fila para virar mensalista.
      async entrarFila(user_id) {
        const d = ler();
        const u = d.usuarios.find((x) => x.id === user_id);
        if (!u || u.tipo !== 'diarista') throw new Error('Só diaristas entram na fila para mensalista.');
        if (user_id !== d.sessao) exigirAdmin(d);
        d.fila = (d.fila || []).filter((x) => x.user_id !== user_id);
        d.fila.push({ user_id, entrou_em: new Date().toISOString() });
        gravar();
      },
      async sairFila(user_id) {
        const d = ler();
        if (user_id !== d.sessao) exigirAdmin(d);
        d.fila = (d.fila || []).filter((x) => x.user_id !== user_id);
        gravar();
      },
      async trocarFila(a, b) {
        const d = ler(); exigirAdmin(d);
        const x = d.fila.find((f) => f.user_id === a), y = d.fila.find((f) => f.user_id === b);
        [x.entrou_em, y.entrou_em] = [y.entrou_em, x.entrou_em];
        gravar();
      },
      // "Estou fora": sai da lista (se estava nela) e entra na lista de quem não vai.
      async fora(partida_id, user_id) {
        await this.cancelar(partida_id, user_id);
        const d = ler();
        d.ausencias = (d.ausencias || []).filter((x) => !(x.partida_id === partida_id && x.user_id === user_id));
        d.ausencias.push({ partida_id, user_id, criado_em: new Date().toISOString() });
        gravar();
      },
      async redefinirSenha(id, senha) {
        const d = ler(); exigirAdmin(d);
        if (senha.length < 6) throw new Error('A senha precisa ter pelo menos 6 caracteres.');
        d.usuarios.find((u) => u.id === id).senha = senha;
        registrar(d, 'perfil', null, id, 'senha redefinida pelo administrador');
        gravar();
      },
      // A demonstração só guarda a partida atual; para ilustrar o relatório, repete a lista de hoje
      // como se fosse a partida da semana passada.
      async relatorio() {
        const d = ler();
        const semana = 7 * 24 * 3600 * 1000;
        const menos7 = (iso) => new Date(new Date(iso).getTime() - semana).toISOString();
        const p = Logica.proximaQuarta(new Date());
        const partida = { id: 'anterior', data: menos7(p.inicio).slice(0, 10), inicio: menos7(p.inicio), fim: menos7(p.fim), prioridade_ate: menos7(p.prioridade_ate) };
        return {
          partidas: [partida],
          presencas: d.presencas.filter((x) => x.partida_id === p.data)
            .map((x) => ({ ...x, partida_id: 'anterior', criado_em: menos7(x.criado_em) })),
          saidas: (d.historico || []).filter((h) => h.tipo === 'saiu' && h.partida_id === p.data)
            .map((h) => ({ partida_id: 'anterior', user_id: h.user_id, criado_em: menos7(h.criado_em) })),
        };
      },
      async confirmar(partida_id, user_id) {
        const d = ler();
        if (user_id !== d.sessao) exigirAdmin(d);
        d.ausencias = (d.ausencias || []).filter((x) => !(x.partida_id === partida_id && x.user_id === user_id));
        if (!d.presencas.some((x) => x.partida_id === partida_id && x.user_id === user_id)) {
          d.presencas.push({ partida_id, user_id, criado_em: new Date().toISOString() });
          registrar(d, 'entrou', partida_id, user_id);
        }
        gravar();
      },
      async cancelar(partida_id, user_id) {
        const d = ler();
        if (user_id !== d.sessao) exigirAdmin(d);
        const atual = d.presencas.find((x) => x.partida_id === partida_id && x.user_id === user_id);
        if (atual) {
          d.presencas = d.presencas.filter((x) => x !== atual);
          registrar(d, 'saiu', partida_id, user_id, '', atual.criado_em);
        }
        gravar();
      },
      async atualizarPerfil(id, campos) {
        const d = ler(); exigirAdmin(d);
        Object.assign(d.usuarios.find((u) => u.id === id), campos);
        if (campos.tipo === 'mensalista') d.fila = (d.fila || []).filter((x) => x.user_id !== id);
        const [campo, valor] = Object.entries(campos)[0];
        registrar(d, 'perfil', null, id,
          campo === 'tipo' ? `tipo alterado para ${valor}`
            : campo === 'goleiro' ? (valor ? 'virou goleiro fixo' : 'deixou de ser goleiro fixo')
            : (valor ? 'virou administrador' : 'deixou de ser administrador'));
        gravar();
      },
      async marcarPago(p) {
        const d = ler(); exigirAdmin(d);
        d.pagamentos.push({ id: d.seq++, ...p });
        registrar(d, 'pagamento', p.partida_id || null, p.user_id,
          `${p.tipo === 'mensal' ? 'mensalidade de ' + p.mes : 'diária'} marcada como paga`);
        gravar();
      },
      async desmarcarPago(id) {
        const d = ler(); exigirAdmin(d);
        const p = d.pagamentos.find((x) => x.id === id);
        d.pagamentos = d.pagamentos.filter((x) => x.id !== id);
        if (p) registrar(d, 'pagamento', p.partida_id || null, p.user_id,
          `${p.tipo === 'mensal' ? 'mensalidade de ' + p.mes : 'diária'} desmarcada`);
        gravar();
      },
      async salvarConfig(campos) {
        const d = ler(); exigirAdmin(d);
        Object.assign(d.config, campos);
        registrar(d, 'config', null, null, 'configurações alteradas');
        gravar();
      },
    };
  }

  // ---------- Dados: Supabase (app publicado) ----------

  async function apiSupabase() {
    await new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4';
      s.onload = ok;
      s.onerror = () => falha(new Error('Não foi possível conectar. Verifique sua internet e recarregue a página.'));
      document.head.appendChild(s);
    });
    const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);

    const traducoes = [
      ['Invalid login credentials', 'Número (ou e-mail) ou senha incorretos.'],
      ['User already registered', 'Já existe uma conta com esse número.'],
      ['Password should be at least', 'A senha precisa ter pelo menos 6 caracteres.'],
      ['Email not confirmed', 'Confirme seu e-mail antes de entrar (veja sua caixa de entrada).'],
      ['rate limit', 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'],
      ['row-level security', 'Você não tem permissão para fazer isso.'],
      ['Failed to fetch', 'Sem conexão. Verifique sua internet.'],
      ['Could not find the', 'Esta parte ainda não foi ativada no banco de dados (falta rodar o arquivo SQL mais recente).'],
      ['does not exist', 'Esta parte ainda não foi ativada no banco de dados (falta rodar o arquivo SQL mais recente).'],
      ['New password should be different', 'A nova senha precisa ser diferente da atual.'],
    ];
    const ok = ({ data, error }) => {
      if (error) {
        const t = traducoes.find(([trecho]) => error.message.includes(trecho));
        throw new Error(t ? t[1] : error.message);
      }
      return data;
    };

    return {
      aoRecuperarSenha(fn) {
        sb.auth.onAuthStateChange((evento) => { if (evento === 'PASSWORD_RECOVERY') fn(); });
      },
      async sessao() {
        const { session } = ok(await sb.auth.getSession());
        return session ? session.user.id : null;
      },
      async entrar(email, senha) { ok(await sb.auth.signInWithPassword({ email, password: senha })); },
      async salvarTime(id, time) { ok(await sb.from('perfis').update({ time }).eq('id', id)); },
      async idades() { return ok(await sb.rpc('idades')); },
      async nascimento(id) {
        const linha = ok(await sb.from('nascimentos').select('data').eq('user_id', id).maybeSingle());
        return linha ? linha.data : null;
      },
      async salvarNascimento(id, data) { ok(await sb.from('nascimentos').upsert({ user_id: id, data })); },
      async cadastrar(nome, email, senha, time) {
        const r = ok(await sb.auth.signUp({ email, password: senha, options: { data: { nome, time } } }));
        return r.session ? 'ok' : 'confirmar';
      },
      async sair() { ok(await sb.auth.signOut()); },
      async recuperar(email) {
        ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
      },
      async novaSenha(senha) { ok(await sb.auth.updateUser({ password: senha })); },
      async carregar(uid) {
        const partida = ok(await sb.rpc('garantir_partida'));
        const mes = partida.data.slice(0, 7);
        const [perfis, presencas, config, pagamentos] = (await Promise.all([
          sb.from('perfis').select('*').order('nome'),
          sb.from('presencas').select('*').eq('partida_id', partida.id),
          sb.from('config').select('*').eq('id', 1).single(),
          sb.from('pagamentos').select('*').or(`mes.eq.${mes},partida_id.eq.${partida.id}`),
        ])).map(ok);
        // O histórico é opcional: se o historico.sql ainda não foi rodado, o app segue sem ele.
        const [mov, adm] = await Promise.all([
          sb.from('historico').select('*').eq('partida_id', partida.id).in('tipo', ['entrou', 'saiu'])
            .order('criado_em', { ascending: false }).order('id', { ascending: false }).limit(300),
          sb.from('historico').select('*').eq('por_admin', true)
            .order('criado_em', { ascending: false }).order('id', { ascending: false }).limit(80),
        ]);
        // Logins (telefone ou e-mail) só para administradores; depende do telefone.sql.
        let logins = [];
        if ((perfis.find((p) => p.id === uid) || {}).admin) {
          const r = await sb.rpc('admin_logins');
          if (!r.error) logins = r.data;
        }
        // Bloqueio por mensalidade e multas pendentes; dependem do cobranca-multas.sql.
        const [bl, mu, au] = await Promise.all([
          sb.rpc('bloqueados_partida', { p_partida: partida.id }),
          sb.from('multas').select('*').eq('status', 'pendente').order('id', { ascending: false }),
          sb.from('ausencias').select('*').eq('partida_id', partida.id).order('criado_em'), // depende do ausencias.sql
        ]);
        const [fi, vo] = await Promise.all([
          sb.from('fila_mensalista').select('*').order('entrou_em'), // depende do fila-mensalista.sql
          sb.rpc('votacao_atual'), // depende do votacao-craques.sql
        ]);
        return {
          bloqueados: bl.error ? [] : bl.data,
          multas: mu.error ? [] : mu.data,
          ausencias: au.error ? [] : au.data,
          fila: fi.error ? [] : fi.data,
          votacao: vo.error ? null : vo.data,
          eu: uid, partida, perfis, presencas, config, pagamentos, logins,
          movimentos: mov.error ? null : mov.data,
          acoesAdmin: adm.error ? [] : adm.data,
        };
      },
      async redefinirSenha(id, senha) {
        ok(await sb.rpc('admin_redefinir_senha', { p_user: id, p_senha: senha }));
      },
      async relatorio() {
        const partidas = ok(await sb.from('partidas').select('*').lt('fim', new Date().toISOString())
          .order('data', { ascending: false }).limit(8));
        if (!partidas.length) return { partidas, presencas: [], saidas: [] };
        const ids = partidas.map((p) => p.id);
        const [presencas, saidas] = (await Promise.all([
          sb.from('presencas').select('*').in('partida_id', ids),
          sb.from('historico').select('partida_id,user_id,criado_em').eq('tipo', 'saiu').in('partida_id', ids),
        ])).map(ok);
        return { partidas, presencas, saidas };
      },
      async confirmar(partida_id, user_id) {
        // Quem confirma deixa de estar "fora" (sem erro se o ausencias.sql ainda não foi rodado).
        await sb.from('ausencias').delete().eq('partida_id', partida_id).eq('user_id', user_id);
        ok(await sb.from('presencas').insert({ partida_id, user_id }));
      },
      async fora(partida_id, user_id) {
        ok(await sb.from('presencas').delete().eq('partida_id', partida_id).eq('user_id', user_id));
        ok(await sb.from('ausencias').upsert({ partida_id, user_id, criado_em: new Date().toISOString() }));
      },
      async cancelar(partida_id, user_id) {
        ok(await sb.from('presencas').delete().eq('partida_id', partida_id).eq('user_id', user_id));
      },
      async atualizarPerfil(id, campos) { ok(await sb.from('perfis').update(campos).eq('id', id)); },
      async entrarFila(user_id) { ok(await sb.from('fila_mensalista').insert({ user_id })); },
      async sairFila(user_id) { ok(await sb.from('fila_mensalista').delete().eq('user_id', user_id)); },
      async trocarFila(a, b) {
        const linhas = ok(await sb.from('fila_mensalista').select('*').in('user_id', [a, b]));
        const x = linhas.find((l) => l.user_id === a), y = linhas.find((l) => l.user_id === b);
        ok(await sb.from('fila_mensalista').update({ entrou_em: y.entrou_em }).eq('user_id', a));
        ok(await sb.from('fila_mensalista').update({ entrou_em: x.entrou_em }).eq('user_id', b));
      },
      async votar(partidaId, v) {
        ok(await sb.rpc('votar_partida', {
          p_partida: partidaId, p_craque1: v.craque1, p_craque2: v.craque2, p_craque3: v.craque3, p_pereba: v.pereba || null,
        }));
      },
      async votacaoAno(ano) { return ok(await sb.rpc('votacao_ano', { p_ano: ano === 'todos' ? null : ano })); },
      async marcarPago(p) { ok(await sb.from('pagamentos').insert(p)); },
      async desmarcarPago(id) { ok(await sb.from('pagamentos').delete().eq('id', id)); },
      async salvarConfig(campos) { ok(await sb.from('config').update(campos).eq('id', 1)); },
      // ano = 'todos': soma de todas as temporadas (ranking de todos os tempos).
      async ranking(ano) { return ok(await (ano === 'todos' ? sb.rpc('ranking_todos') : sb.rpc('ranking_ano', { p_ano: ano }))); },
      async torneios() {
        const [torneios, campeoes] = (await Promise.all([
          sb.from('torneios').select('*').order('id'),
          sb.from('campeoes').select('*'),
        ])).map(ok);
        return { torneios, campeoes };
      },
      async estatisticasPorAno(id) {
        const r = await sb.rpc('estatisticas_por_ano', { p_user: id });
        return ok(r);
      },
      async perfilStats(id) {
        const linhas = ok(await sb.from('estatisticas').select('partida_id,gols,assistencias,partidas(data)').eq('user_id', id));
        return linhas.map((l) => ({ partida_id: l.partida_id, data: l.partidas.data, gols: l.gols, assistencias: l.assistencias }));
      },
      async sumula(partidaId) {
        const partidas = ok(await sb.from('partidas').select('*').lte('inicio', new Date().toISOString())
          .order('data', { ascending: false }).limit(8));
        if (!partidas.length) return { partidas, partidaId: null, presencas: [], stats: [] };
        const escolhida = partidas.find((p) => String(p.id) === String(partidaId)) || partidas[0];
        const [presencas, stats] = (await Promise.all([
          sb.from('presencas').select('*').eq('partida_id', escolhida.id),
          sb.from('estatisticas').select('*').eq('partida_id', escolhida.id),
        ])).map(ok);
        return { partidas, partidaId: escolhida.id, presencas, stats };
      },
      async salvarSumula(partidaId, linhas) { ok(await sb.rpc('salvar_sumula', { p_partida: partidaId, p_linhas: linhas })); },
      // Guarda o PDF da súmula escrita à mão e pede à função "ler-sumula" (Claude) os gols e assistências.
      async lerSumulaPdf(partidaId, arquivo) {
        ok(await sb.storage.from('sumulas').upload(`${partidaId}.pdf`, arquivo, { upsert: true, contentType: 'application/pdf' }));
        const { data, error } = await sb.functions.invoke('ler-sumula', { body: { partida_id: partidaId } });
        if (error) {
          let msg = 'Não consegui ler a súmula. Tente de novo.';
          try { const corpo = await error.context.json(); if (corpo && corpo.erro) msg = corpo.erro; } catch { /* sem corpo */ }
          throw new Error(msg);
        }
        return data;
      },
      // Mensalidade com acréscimo por atraso. Se o cobranca-multas.sql ainda não foi rodado, marca do jeito antigo.
      async marcarMensalidade(id, mes, valorBase) {
        const r = await sb.rpc('marcar_mensalidade', { p_user: id, p_mes: mes });
        if (r.error && r.error.message.includes('Could not find'))
          return ok(await sb.from('pagamentos').insert({ user_id: id, tipo: 'mensal', mes, valor: valorBase }));
        ok(r);
      },
      async desmarcarMensalidade(id, mes) {
        const r = await sb.rpc('desmarcar_mensalidade', { p_user: id, p_mes: mes });
        if (r.error && r.error.message.includes('Could not find'))
          return ok(await sb.from('pagamentos').delete().eq('user_id', id).eq('tipo', 'mensal').eq('mes', mes));
        ok(r);
      },
      async enviarFoto(id, blob) {
        ok(await sb.storage.from('fotos').upload(`${id}.jpg`, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' }));
        ok(await sb.from('perfis').update({ foto_versao: Date.now() }).eq('id', id));
      },
      async removerFoto(id) {
        ok(await sb.storage.from('fotos').remove([`${id}.jpg`]));
        ok(await sb.from('perfis').update({ foto_versao: 0 }).eq('id', id));
      },
      async multasAdmin() { return ok(await sb.from('multas').select('*').order('id', { ascending: false }).limit(200)); },
      async salvarMulta(m) { ok(await sb.from('multas').insert({ ...m, motivo: 'outro' })); },
      async resolverMulta(id, status, justificativa) {
        ok(await sb.from('multas').update({
          status, justificativa: justificativa || '', resolvido_em: status === 'pendente' ? null : new Date().toISOString(),
        }).eq('id', id));
      },
      async excluirMulta(id) { ok(await sb.from('multas').delete().eq('id', id)); },
      async inadimplentes(mes) { return ok(await sb.rpc('inadimplentes', { p_mes: mes })); },
      async rebaixar(mes) { return ok(await sb.rpc('rebaixar_inadimplentes', { p_mes: mes })); },
      async partidasComSumula() { return ok(await sb.rpc('partidas_com_sumula')); },
      async financeiro() {
        const [lancamentos, pagamentos] = (await Promise.all([
          sb.from('lancamentos').select('*').order('id'),
          sb.rpc('financeiro_pagamentos'),
        ])).map(ok);
        return { lancamentos, pagamentos };
      },
      async salvarLancamento(l) { ok(await sb.from('lancamentos').insert(l)); },
      async excluirLancamento(id) { ok(await sb.from('lancamentos').delete().eq('id', id)); },
    };
  }

  // ---------- Estado ----------

  let api = null;
  let dados = null;          // null = deslogado
  let aba = 'jogo';          // jogo | ranking | pagamento | perfil | admin
  let adminAba = 'pagamentos'; // pagamentos | jogadores | sumula | financeiro | historico | relatorios | config
  let relatorioDados = null; // carregado ao abrir Organizar > Relatórios

  // Dados carregados só quando a tela correspondente é aberta.
  const anoAtual = () => Number(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric' }).format(new Date()));
  const mesAtual = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
  let rankingAno = anoAtual();
  let rankingOrdem = 'gols';     // gols | assistencias | campeoes
  let torneiosDados = null;      // { torneios, campeoes }, carregado ao abrir Campeões ou um perfil
  const rankings = {};           // ano -> linhas do ranking
  let perfilId = null;           // jogador mostrado na aba Perfil (null = eu)
  let perfilLinhas = null;       // partidas do jogador mostrado
  let sumula = null;             // { partidas, partidaId, presencas, stats }
  let sumulaValores = {};        // user_id -> { gols, assistencias } enquanto o administrador digita
  let sumulaPdf = null;          // leitura do PDF: { lendo } ou { partidas, preenchidos, pendentes:[...], conferir:Set, observacoes }
  let votoRascunho = null;       // voto de craques sendo escolhido: { partida_id, craque1, craque2, craque3, pereba }
  let votacaoVerTudo = false;    // resultado da votação: mostrar todos os pontuados
  const votacaoAnos = {};        // ano -> pontos da votação de craques (ranking e perfil)
  let financeiro = null;         // { lancamentos, pagamentos }
  let financeiroMes = mesAtual();
  let perfilAnos = null;         // totais por ano do jogador mostrado (planilha + súmulas)
  let perfilIdade = null;        // { idade, aniversario_hoje } do jogador mostrado
  let perfilNascimento = null;   // data completa: só carregada para o próprio jogador ou administrador
  // Totais por ano a partir das súmulas, para quando o banco ainda não tem a função de totais.
  const anosDasSumulas = (linhas) => {
    const m = new Map();
    linhas.forEach((l) => {
      const a = Number(l.data.slice(0, 4));
      const r = m.get(a) || { ano: a, jogos: 0, gols: 0, assistencias: 0 };
      r.jogos++; r.gols += l.gols; r.assistencias += l.assistencias;
      m.set(a, r);
    });
    return [...m.values()];
  };
  let partidasSumula = [];       // partidas com súmula, para a assiduidade do perfil
  let multasAdmin = null;        // todas as multas, para Organizar > Multas
  let inadimplentesAnterior = []; // mensalistas que não pagaram o mês anterior
  const somaMes = (mes, n) => {
    const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1));
    return d.toISOString().slice(0, 7);
  };

  async function carregarTela(fn) {
    try { await fn(); } catch (e) { aviso(e.message, true); }
    render();
  }
  const carregarRanking = (ano) => carregarTela(async () => { rankings[ano] = await api.ranking(ano); });
  const carregarTorneios = () => carregarTela(async () => { torneiosDados = await api.torneios(); });
  const carregarVotacaoAno = (ano) => carregarTela(async () => { votacaoAnos[ano] = await api.votacaoAno(ano); });
  const carregarPerfil = () => carregarTela(async () => {
    perfilLinhas = null;
    const id = perfilId || dados.eu;
    const [linhas, rank, comSumula, anos, votos] = await Promise.all([
      api.perfilStats(id), api.ranking(anoAtual()),
      api.partidasComSumula().catch(() => []), // depende do cobranca-multas.sql
      api.estatisticasPorAno(id).catch(() => null), // depende do estatisticas-anuais.sql; sem ele, usa as súmulas
      api.votacaoAno(anoAtual()).catch(() => null), // depende do votacao-craques.sql
    ]);
    rankings[anoAtual()] = rank;
    if (votos) votacaoAnos[anoAtual()] = votos;
    partidasSumula = comSumula;
    perfilLinhas = linhas;
    perfilAnos = anos || anosDasSumulas(linhas);
    // Rankings dos anos anteriores em que o jogador tem números, para os títulos do perfil.
    const anosPassados = perfilAnos.map((a) => a.ano).filter((a) => a !== anoAtual() && !rankings[a]);
    const extras = await Promise.all(anosPassados.map((a) => api.ranking(a).catch(() => [])));
    anosPassados.forEach((a, i) => { rankings[a] = extras[i]; });
    if (!torneiosDados) torneiosDados = await api.torneios().catch(() => null); // depende do torneios.sql
    // Idade (todos veem) e data completa (só o próprio ou administrador); dependem do nascimento.sql.
    const idades = await api.idades().catch(() => []);
    perfilIdade = idades.find((x) => x.user_id === id) || null;
    perfilNascimento = id === dados.eu || eu().admin ? await api.nascimento(id).catch(() => null) : null;
  });
  const carregarMultas = () => carregarTela(async () => { multasAdmin = await api.multasAdmin(); });
  const mesAnterior = () => somaMes(mesAtual(), -1);
  const carregarInadimplentes = () => carregarTela(async () => {
    inadimplentesAnterior = await api.inadimplentes(mesAnterior()).catch(() => []);
  });
  const carregarSumula = (partidaId) => carregarTela(async () => {
    sumula = await api.sumula(partidaId);
    sumulaValores = {};
    sumulaPdf = null;
    sumula.stats.forEach((s) => { sumulaValores[s.user_id] = { gols: s.gols, assistencias: s.assistencias }; });
    if (sumula.partidaId !== null && !sumula.stats.length) {
      // Primeira vez nesta partida: começa com quem jogou, tudo zerado.
      const pt = sumula.partidas.find((p) => p.id === sumula.partidaId);
      const a = Logica.alocar({ presencas: sumula.presencas, perfis: dados.perfis, partida: pt, vagas: dados.config.vagas, agora: new Date(pt.fim) });
      [...a.jogadores, ...a.goleiros].forEach((i) => { sumulaValores[i.user_id] = { gols: 0, assistencias: 0 }; });
    }
  });
  const carregarFinanceiro = () => carregarTela(async () => { financeiro = await api.financeiro(); });
  let authModo = 'entrar';   // entrar | cadastrar | esqueci
  let recuperando = false;
  let ocupado = false;

  const perfilDe = (id) => dados.perfis.find((p) => p.id === id);
  const eu = () => perfilDe(dados.eu);
  const mesDaPartida = () => dados.partida.data.slice(0, 7);
  const pagoMensal = (id) => dados.pagamentos.find((p) => p.tipo === 'mensal' && p.user_id === id && p.mes === mesDaPartida());
  const pagoPartida = (id) => dados.pagamentos.find((p) => p.tipo === 'partida' && p.user_id === id && p.partida_id === dados.partida.id);
  const alocacao = () =>
    Logica.alocar({ presencas: dados.presencas, perfis: dados.perfis, partida: dados.partida, vagas: dados.config.vagas, agora: new Date(), bloqueados: dados.bloqueados });

  async function recarregar(silencioso) {
    try {
      const uid = await api.sessao();
      dados = uid ? await api.carregar(uid) : null;
      if (dados && !eu()) throw new Error('Seu cadastro não foi encontrado. Fale com o administrador.');
    } catch (e) {
      if (!silencioso) aviso(e.message, true);
      if (!dados) dados = null;
    }
    render();
  }

  async function executar(fn, mensagem) {
    if (ocupado) return;
    ocupado = true;
    try {
      await fn();
      if (mensagem) aviso(mensagem);
    } catch (e) {
      aviso(e.message, true);
    }
    ocupado = false;
    await recarregar(true);
  }

  // ---------- Telas ----------

  function telaAuth() {
    if (recuperando)
      return `<div class="entrada"><h1>Nova senha</h1><p class="nota">Escolha uma nova senha para sua conta.</p>
        <form class="cartao" data-form="auth">
          <label>Nova senha<input name="senha" type="password" minlength="6" required autocomplete="new-password"></label>
          <button class="primario largo">Salvar senha</button>
        </form></div>`;

    const titulos = { entrar: 'Entrar', cadastrar: 'Criar conta', esqueci: 'Recuperar senha' };
    return `<div class="entrada">
      <img class="logo-grande" src="logo.webp" alt="Escudo da Pelada Futebol Andaraí">
      <h1>Pelada Futebol Andaraí</h1>
      <p class="nota">Toda quarta, das 20h às 22h.</p>
      ${DEMO ? '<div class="faixa">Modo demonstração: as contas e os dados ficam só neste aparelho.</div>' : ''}
      <form class="cartao" data-form="auth">
        <h2>${titulos[authModo]}</h2>
        ${authModo === 'cadastrar' ? `<label>Nome ou apelido<input name="nome" required maxlength="40" autocomplete="nickname"></label>
          <label>Time do coração<input name="time" required maxlength="40" list="lista-times" placeholder="Ex.: Flamengo"></label>
          <datalist id="lista-times">${['Flamengo', 'Vasco', 'Fluminense', 'Botafogo', 'Fortaleza', 'Palmeiras', 'Corinthians', 'São Paulo', 'Santos', 'Grêmio', 'Internacional', 'Cruzeiro', 'Atlético-MG', 'Bahia', 'Sport'].map((t) => `<option value="${t}">`).join('')}</datalist>` : ''}
        ${authModo === 'cadastrar'
          ? '<label>WhatsApp (com DDD)<input name="email" type="tel" required autocomplete="tel" placeholder="(21) 99999-8888"></label>'
          : authModo === 'entrar'
          ? '<label>WhatsApp (com DDD) ou e-mail<input name="email" type="text" required autocomplete="username" placeholder="(21) 99999-8888"></label>'
          : `<p class="nota">Cadastrou com o número do WhatsApp? Peça ao organizador para redefinir sua senha.
             Se cadastrou com e-mail, informe-o abaixo para receber o link.</p>
             <label>E-mail<input name="email" type="email" required autocomplete="email"></label>`}
        ${authModo !== 'esqueci'
          ? `<label>Senha<input name="senha" type="password" minlength="6" required autocomplete="${authModo === 'cadastrar' ? 'new-password' : 'current-password'}"></label>`
          : ''}
        <button class="primario largo">${{ entrar: 'Entrar', cadastrar: 'Criar conta', esqueci: 'Enviar link' }[authModo]}</button>
      </form>
      ${authModo === 'entrar'
        ? `<button class="link" data-acao="auth-modo" data-v="cadastrar">Não tenho conta — criar agora</button><br>
           <button class="link" data-acao="auth-modo" data-v="esqueci">Esqueci minha senha</button>`
        : '<button class="link" data-acao="auth-modo" data-v="entrar">Já tenho conta — entrar</button>'}
    </div>`;
  }

  function itemLista(i, admin) {
    const p = i.perfil;
    return `<li class="${p.id === dados.eu ? 'eu' : ''}">
      ${avatar(p)}
      <span class="nome">${esc(p.nome)}${p.id === dados.eu ? ' (você)' : ''} ${emblemaTime(p.time)}<small class="quando">entrou ${esc(fmtQuando(i.criado_em))}</small></span>
      <span class="etiqueta ${p.tipo === 'diarista' ? 'cinza' : ''}">${p.tipo === 'mensalista' ? 'Mensalista' : 'Diarista'}</span>
      ${admin ? `<button class="pequeno" data-acao="remover" data-id="${esc(p.id)}" aria-label="Tirar ${esc(p.nome)} da lista">Tirar</button>` : ''}
    </li>`;
  }

  function secaoLista(titulo, contador, itens, vazio, admin) {
    return `<section class="cartao"><h2>${titulo}<span>${contador}</span></h2>
      ${itens.length ? `<ol class="lista">${itens.map((i) => itemLista(i, admin)).join('')}</ol>` : `<p class="vazio">${vazio}</p>`}
    </section>`;
  }

  // ---------- Votação de craques ----------
  // Depois de cada pelada, quem jogou escolhe 3 craques em ordem (3, 2 e 1 pontos) e o pereba (opcional).
  // O voto é secreto e o resultado só aparece quando a votação fecha (dia seguinte, 23h59).
  const medalha = (pos) => ['🥇', '🥈', '🥉'][pos - 1] || `${pos}º`;
  const nomeJogador = (id) => (perfilDe(id) || {}).nome || '—';

  function blocoVotacao() {
    const v = dados.votacao;
    if (!v || !v.jogadores || !v.jogadores.length) return '';
    const dia = fmtDataCurta(v.data).slice(0, 5);
    if (!v.aberta) return blocoResultadoVotacao(v, dia);
    const cabecalho = `<h2>🗳️ Votação da pelada de ${dia}<span>${v.eleitores} ${v.eleitores === 1 ? 'voto' : 'votos'}</span></h2>
      <p class="nota">Escolha 3 craques em ordem: o 1º ganha 3 pontos, o 2º ganha 2 e o 3º ganha 1. Depois, o pereba da partida.
        O voto é secreto e dá para mudar até ${esc(fmtQuando(v.fecha))}.</p>`;
    if (!v.posso_votar)
      return `<section class="cartao votacao">${cabecalho}<p class="vazio">Só quem jogou a partida vota. O resultado sai quando a votação fechar.</p></section>`;
    if (!votoRascunho || votoRascunho.partida_id !== v.partida_id) votoRascunho = { partida_id: v.partida_id, ...(v.meu_voto || {}) };
    const r = votoRascunho;
    const candidatos = v.jogadores.filter((id) => id !== dados.eu && perfilDe(id))
      .sort((a, b) => nomeJogador(a).localeCompare(nomeJogador(b), 'pt-BR'));
    const campos = [['craque1', '🥇 1º craque (3 pontos)'], ['craque2', '🥈 2º craque (2 pontos)'],
      ['craque3', '🥉 3º craque (1 ponto)'], ['pereba', '🐴 Pereba da partida (opcional)']];
    const escolha = ([campo, rotulo]) => {
      const usados = new Set(campos.map(([c]) => c).filter((c) => c !== campo).map((c) => r[c]).filter(Boolean));
      return `<label>${rotulo}<select data-mudar="voto" data-campo="${campo}">
        <option value="">${campo === 'pereba' ? 'Ninguém' : 'Escolha…'}</option>
        ${candidatos.map((id) => `<option value="${esc(id)}" ${r[campo] === id ? 'selected' : ''} ${usados.has(id) ? 'disabled' : ''}>${esc(nomeJogador(id))}</option>`).join('')}
      </select></label>`;
    };
    return `<section class="cartao votacao">${cabecalho}
      ${v.meu_voto ? '<p class="nota"><span class="etiqueta ok">Voto enviado</span> Você pode mudar até a votação fechar.</p>' : ''}
      <div class="campos-voto">${campos.map(escolha).join('')}</div>
      <button class="primario largo" data-acao="votar">${v.meu_voto ? 'Mudar meu voto' : 'Enviar voto'}</button>
    </section>`;
  }

  function blocoResultadoVotacao(v, dia) {
    const res = (v.resultado || []).filter((x) => perfilDe(x.user_id));
    if (!v.eleitores || !res.length)
      return `<section class="cartao votacao"><h2>🏅 Votação da pelada de ${dia}</h2><p class="vazio">Ninguém votou nesta partida.</p></section>`;
    const pontuados = res.filter((x) => x.pontos > 0)
      .sort((a, b) => b.pontos - a.pontos || b.primeiros - a.primeiros || b.segundos - a.segundos);
    // Mesma posição para quem empatou em tudo (pontos, votos de 1º e de 2º).
    pontuados.forEach((x, i) => {
      const ant = pontuados[i - 1];
      x.pos = ant && ant.pontos === x.pontos && ant.primeiros === x.primeiros && ant.segundos === x.segundos ? ant.pos : i + 1;
    });
    const craques = res.filter((x) => x.craque), perebas = res.filter((x) => x.pereba);
    const mostrar = votacaoVerTudo ? pontuados : pontuados.slice(0, 5);
    const linha = (x) => `<li class="${x.user_id === dados.eu ? 'eu' : ''}">
        ${avatar(perfilDe(x.user_id))}
        <span class="nome"><span class="medalha">${medalha(x.pos)}</span> <button class="link" data-acao="ver-perfil" data-id="${esc(x.user_id)}">${esc(nomeJogador(x.user_id))}</button>
          <small class="quando">${[[x.primeiros, '1º'], [x.segundos, '2º'], [x.terceiros, '3º']].filter(([n]) => n).map(([n, l]) => `${n}× ${l}`).join(' · ')}</small></span>
        <span class="etiqueta">${x.pontos} ${x.pontos === 1 ? 'ponto' : 'pontos'}</span>
      </li>`;
    return `<section class="cartao votacao"><h2>🏅 Craque da pelada de ${dia}<span>${v.eleitores} ${v.eleitores === 1 ? 'voto' : 'votos'}</span></h2>
      ${craques.length ? `<p class="craque-destaque">${craques.map((c) => `🏅 <strong>${esc(nomeJogador(c.user_id))}</strong> · ${c.pontos} pontos`).join('<br>')}</p>` : ''}
      ${pontuados.length ? `<ul class="lista">${mostrar.map(linha).join('')}</ul>` : ''}
      ${pontuados.length > 5 ? `<button class="link" data-acao="votacao-ver-tudo">${votacaoVerTudo ? 'Ver só os 5 primeiros' : `Ver todos os ${pontuados.length} pontuados`}</button>` : ''}
      ${perebas.length ? `<p class="pereba-destaque">🐴 Pereba: <strong>${perebas.map((p) => esc(nomeJogador(p.user_id))).join(' e ')}</strong>
        (${perebas[0].votos_pereba} ${perebas[0].votos_pereba === 1 ? 'voto' : 'votos'})</p>` : ''}
    </section>`;
  }

  // Pontos de craque do ano, com posição (empate em pontos e em vezes como craque divide a posição).
  function craquesOrdenados(ano) {
    const lista = (votacaoAnos[ano] || []).filter((l) => perfilDe(l.user_id))
      .map((l) => ({ ...l, nome: nomeJogador(l.user_id) }))
      .sort((a, b) => b.pontos - a.pontos || b.craques - a.craques || a.nome.localeCompare(b.nome, 'pt-BR'));
    lista.forEach((l, i) => {
      const ant = lista[i - 1];
      l.posicao = ant && ant.pontos === l.pontos && ant.craques === l.craques ? ant.posicao : i + 1;
    });
    return lista;
  }

  function telaCraques() {
    if (!votacaoAnos[rankingAno]) return carregandoCartao;
    const lista = craquesOrdenados(rankingAno).filter((l) => l.pontos > 0 || l.perebas > 0);
    const todos = rankingAno === 'todos';
    return `<section class="cartao"><h2>Craques ${todos ? 'de todos os tempos' : `de ${rankingAno}`}<span>${lista.length} ${lista.length === 1 ? 'jogador' : 'jogadores'}</span></h2>
      ${lista.length ? `<div class="rolagem"><table class="ranking">
        <thead><tr><th>#</th><th>Jogador</th><th>Pontos</th><th title="Vezes que foi o craque da partida">🏅</th><th title="Vezes que foi o pereba da partida">🐴</th></tr></thead>
        <tbody>${lista.map((l) => `<tr class="${l.user_id === dados.eu ? 'eu' : ''}">
          <td>${l.pontos > 0 ? `${l.posicao}º` : '–'}</td>
          <td><span class="jogador">${avatar(perfilDe(l.user_id))}<span><button class="link" data-acao="ver-perfil" data-id="${esc(l.user_id)}">${esc(l.nome)}</button> ${emblemaTime((perfilDe(l.user_id) || {}).time)}</span></span></td>
          <td>${l.pontos}</td><td>${l.craques || ''}</td><td>${l.perebas || ''}</td></tr>`).join('')}</tbody>
      </table></div>` : `<p class="vazio">Ainda não há votação de craques encerrada${todos ? '' : ' neste ano'}.</p>`}
      <p class="nota">Depois de cada pelada, quem jogou vota em 3 craques: o 1º ganha 3 pontos, o 2º ganha 2 e o 3º ganha 1.
        🏅 vezes que foi o craque da partida · 🐴 vezes que foi o pereba.</p>
    </section>`;
  }

  function telaJogo() {
    const { partida, config } = dados;
    const a = alocacao();
    const meu = eu();
    const minha = dados.presencas.some((p) => p.user_id === dados.eu);
    const pos = (lista) => lista.findIndex((i) => i.user_id === dados.eu) + 1;
    const corte = `${fmtHora(partida.prioridade_ate)} de quarta`;

    let status;
    const estouFora = (dados.ausencias || []).some((x) => x.user_id === dados.eu);
    if (!minha && estouFora) status = 'Você avisou que está fora desta partida.';
    else if (!minha) status = 'Você ainda não confirmou presença.';
    else if (pos(a.bloqueados)) status = 'Você está fora desta partida: sua mensalidade está em aberto.';
    else if (pos(a.goleiros)) status = 'Presença confirmada como goleiro.';
    else if (pos(a.jogadores)) status = `Você está dentro! Vaga ${pos(a.jogadores)} de ${config.vagas}.`;
    else if (!a.passouCorte && meu.tipo === 'diarista')
      status = `Você é o ${pos(a.espera)}º da lista de espera. A convocação sai às ${corte}.`;
    else status = `Lista de espera: você é o ${pos(a.espera)}º.`;

    const livres = Math.max(0, config.vagas - a.jogadores.length);
    const regra = a.passouCorte
      ? `Prioridade dos mensalistas encerrada. ${livres ? `Ainda ${livres === 1 ? 'há 1 vaga' : `há ${livres} vagas`}: quem confirmar agora entra direto.` : 'Jogo completo: novas confirmações vão para a lista de espera.'}`
      : `Mensalistas têm prioridade até as ${corte}. ${livres ? `Se a lista fechasse agora, ${livres === 1 ? 'entraria 1 diarista' : `entrariam ${livres} diaristas`} da espera.` : 'Com 24 mensalistas confirmados, não há convocação de diaristas.'}`;
    // Votação aberta vem primeiro (tem prazo); o resultado fica logo abaixo do aviso da lista.
    const votacao = blocoVotacao();
    const votacaoAberta = !!(dados.votacao && dados.votacao.aberta);

    return `
      ${votacaoAberta ? votacao : ''}
      <section class="cartao destaque">
        <p class="data">${esc(fmtData(partida.inicio))}</p>
        <p class="hora">${fmtHora(partida.inicio)} às ${fmtHora(partida.fim)}</p>
        <p class="status">${esc(status)}</p>
        <div class="botoes-destaque">
        ${minha
          ? '<button class="secundario largo" data-acao="cancelar">Estou fora</button>'
          : `<button class="primario largo" data-acao="confirmar">${estouFora ? 'Mudei de ideia: vou jogar' : meu.tipo === 'diarista' && !meu.goleiro && !a.passouCorte ? 'Entrar na lista de espera' : 'Confirmar presença'}</button>
             ${estouFora ? '' : '<button class="secundario largo" data-acao="fora">Estou fora</button>'}`}
        </div>
      </section>
      <p class="faixa">${regra}</p>
      ${!a.passouCorte && dados.bloqueados.includes(dados.eu)
        ? `<p class="faixa">Esta é a última pelada do mês e sua mensalidade está em aberto. Pague até as ${corte} para poder jogar.</p>` : ''}
      ${votacaoAberta ? '' : votacao}
      ${secaoLista(a.passouCorte ? 'Jogadores' : 'Mensalistas confirmados', `${a.jogadores.length}/${config.vagas}`, a.jogadores, 'Ninguém confirmou ainda.', meu.admin)}
      ${secaoLista('Goleiros', a.goleiros.length, a.goleiros, 'Nenhum goleiro confirmou ainda.', meu.admin)}
      ${secaoLista('Lista de espera', a.espera.length, a.espera, 'Ninguém na espera.', meu.admin)}
      ${a.bloqueados.length ? secaoLista('Fora por mensalidade em aberto', a.bloqueados.length, a.bloqueados, '', meu.admin) : ''}
      ${(() => {
        const foraLista = (dados.ausencias || []).map((x) => ({ ...x, perfil: perfilDe(x.user_id) })).filter((x) => x.perfil);
        return `<section class="cartao"><h2>Fora<span>${foraLista.length}</span></h2>
          ${foraLista.length ? `<ul class="lista sem-numero">${foraLista.map((x) => `<li class="${x.user_id === dados.eu ? 'eu' : ''}">
            ${avatar(x.perfil)}
            <span class="nome">${esc(x.perfil.nome)}${x.user_id === dados.eu ? ' (você)' : ''} ${emblemaTime(x.perfil.time)}<small class="quando">avisou ${esc(fmtQuando(x.criado_em))}</small></span>
            <span class="etiqueta cinza">Não vai</span>
          </li>`).join('')}</ul>` : '<p class="vazio">Ninguém avisou que está fora.</p>'}
        </section>`;
      })()}
      <button class="link" data-acao="atualizar">Atualizar lista</button>`;
  }

  function telaHistorico() {
    const meu = eu();
    const mov = dados.movimentos;
    const porQuem = (h) => (h.por_admin ? ` — por ${esc(h.autor_nome || 'sistema')}` : '');
    const linhaMov = (h) => `<li class="${h.user_id === dados.eu ? 'eu' : ''}">
      <span class="nome">${esc(h.nome)} ${h.tipo === 'entrou' ? 'entrou na lista' : 'saiu da lista'}${porQuem(h)}
        <small class="quando">${esc(fmtQuando(h.criado_em))}${h.tipo === 'saiu' && h.entrada_em ? ` · estava na lista desde ${esc(fmtQuando(h.entrada_em))}` : ''}</small></span>
      <span class="etiqueta ${h.tipo === 'entrou' ? 'ok' : 'pendente'}">${h.tipo === 'entrou' ? 'Entrada' : 'Saída'}</span>
    </li>`;
    const linhaAdm = (h) => {
      const oQue = h.tipo === 'entrou' ? `pôs ${esc(h.nome)} na lista`
        : h.tipo === 'saiu' ? `tirou ${esc(h.nome)} da lista`
        : h.tipo === 'config' || !h.nome ? esc(h.detalhe)
        : `${esc(h.nome)}: ${esc(h.detalhe)}`;
      return `<li><span class="nome">${esc(h.autor_nome || 'Sistema')} — ${oQue}
        <small class="quando">${esc(fmtQuando(h.criado_em))}</small></span></li>`;
    };
    return `
      <section class="cartao"><h2>Movimentações desta partida<span>${mov ? mov.length : 0}</span></h2>
        <p class="nota">Entradas e saídas da lista de ${esc(fmtDiaMes(dados.partida.inicio))}, da mais recente para a mais antiga.</p>
        ${mov === null ? '<p class="vazio">O histórico ainda não foi ativado no banco de dados.</p>'
          : mov.length ? `<ul class="lista sem-numero">${mov.map(linhaMov).join('')}</ul>`
          : '<p class="vazio">Nenhuma movimentação ainda.</p>'}
      </section>
      ${meu.admin ? `<section class="cartao"><h2>Alterações dos administradores<span>${dados.acoesAdmin.length}</span></h2>
        <p class="nota">Últimas ações feitas por administradores: lista, cadastro de jogadores, pagamentos e configurações.</p>
        ${dados.acoesAdmin.length ? `<ul class="lista sem-numero">${dados.acoesAdmin.map(linhaAdm).join('')}</ul>`
          : '<p class="vazio">Nenhuma alteração registrada.</p>'}
      </section>` : ''}`;
  }

  function telaRelatorios() {
    if (!relatorioDados) return '<section class="cartao"><p class="vazio">Carregando relatórios…</p></section>';
    if (!relatorioDados.partidas.length)
      return '<section class="cartao"><h2>Relatórios</h2><p class="vazio">Ainda não há partidas encerradas. Os relatórios aparecem depois do primeiro jogo.</p></section>';
    const r = Logica.relatorio({ ...relatorioDados, perfis: dados.perfis, vagas: dados.config.vagas });
    const n = r.porPartida.length;
    return `
      <section class="cartao"><h2>Frequência por jogador<span>${n === 1 ? 'última partida' : `últimas ${n} partidas`}</span></h2>
        <div class="rolagem"><table>
          <thead><tr><th>Jogador</th><th>Jogou</th><th>Ficou na espera</th><th>Saiu da lista</th><th>Saiu após 17h</th></tr></thead>
          <tbody>${r.jogadores.map((j) => `<tr><td>${esc(j.perfil.nome)}</td><td>${j.jogou}/${n}</td><td>${j.espera}</td><td>${j.saidas}</td><td>${j.saidasTarde}</td></tr>`).join('')}</tbody>
        </table></div>
      </section>
      <section class="cartao"><h2>Resumo por partida</h2>
        <div class="rolagem"><table>
          <thead><tr><th>Data</th><th>Jogadores</th><th>Goleiros</th><th>Espera</th><th>Saídas</th><th>Após 17h</th></tr></thead>
          <tbody>${r.porPartida.map((p) => `<tr><td>${esc(fmtDiaMes(p.partida.inicio))}</td><td>${p.jogadores}/${dados.config.vagas}</td><td>${p.goleiros}</td><td>${p.espera}</td><td>${p.saidas}</td><td>${p.saidasTarde}</td></tr>`).join('')}</tbody>
        </table></div>
        <p class="nota">Os relatórios usam o cadastro atual de cada jogador e contam as saídas registradas desde a ativação do histórico.</p>
      </section>`;
  }

  const fmtDataCurta = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const carregandoCartao = '<section class="cartao"><p class="vazio">Carregando…</p></section>';
  // Ranking de um ano com nome e posição; ignora quem não tem mais cadastro.
  function rankingOrdenado(ano, criterio) {
    const linhas = (rankings[ano] || []).map((l) => ({ ...l, nome: (perfilDe(l.user_id) || {}).nome }))
      .filter((l) => l.nome);
    return Logica.ordenarRanking(linhas, criterio);
  }

  function telaRanking() {
    // A pelada existe desde 2019: o seletor vai do ano atual até lá, mais "Todos" (soma de todas as temporadas).
    const anos = [];
    for (let a = anoAtual(); a >= 2019; a--) anos.push(a);
    const todos = rankingAno === 'todos';
    const ordem = (v, t) => `<button class="${rankingOrdem === v ? 'ativa' : ''}" data-acao="ranking-ordem" data-v="${v}">${t}</button>`;
    const filtros = `<div class="filtros">
      ${rankingOrdem === 'campeoes' ? '' : `<select data-mudar="ranking-ano" aria-label="Ano do ranking">
        <option value="todos" ${todos ? 'selected' : ''}>Todos</option>
        ${anos.map((a) => `<option value="${a}" ${a === rankingAno ? 'selected' : ''}>${a}</option>`).join('')}
      </select>`}
      <div class="subabas">${ordem('gols', 'Artilharia')}${ordem('assistencias', 'Assistências')}${ordem('craques', 'Craques')}${ordem('campeoes', 'Campeões')}</div>
    </div>`;
    if (rankingOrdem === 'campeoes') return filtros + telaCampeoes();
    if (rankingOrdem === 'craques') return filtros + telaCraques();
    if (!rankings[rankingAno]) return filtros + carregandoCartao;
    const linhas = rankingOrdenado(rankingAno, rankingOrdem);
    // Líderes do ano em cada lista, marcados com ⚽ (gols) e 👟 (assistências) em qualquer ordenação.
    const lideres = (crit) => new Set(rankingOrdenado(rankingAno, crit)
      .filter((l) => l.posicao === 1 && l[crit] > 0).map((l) => l.user_id));
    const lidG = lideres('gols'), lidA = lideres('assistencias');
    // Jogos só existem nas súmulas do app (a planilha não traz): sem nenhum jogo contado, e no "Todos", a coluna sai.
    const comJogos = !todos && linhas.some((l) => l.jogos > 0);
    const periodo = todos ? 'da história' : 'do ano';
    return `${filtros}
      <section class="cartao"><h2>${rankingOrdem === 'gols' ? 'Artilharia' : 'Assistências'} ${todos ? 'de todos os tempos' : `de ${rankingAno}`}<span>${linhas.length} ${linhas.length === 1 ? 'jogador' : 'jogadores'}</span></h2>
        ${linhas.length ? `<div class="rolagem"><table class="ranking">
          <thead><tr><th>#</th><th>Jogador</th>${comJogos ? '<th>Jogos</th>' : ''}<th>Gols</th><th>Assist.</th></tr></thead>
          <tbody>${linhas.map((l) => `<tr class="${l.user_id === dados.eu ? 'eu' : ''}">
            <td>${l.posicao}º</td>
            <td><span class="jogador">${avatar(perfilDe(l.user_id))}<span><button class="link" data-acao="ver-perfil" data-id="${esc(l.user_id)}">${esc(l.nome)}</button> ${emblemaTime((perfilDe(l.user_id) || {}).time)}${lidG.has(l.user_id) ? ` <span title="Artilheiro ${periodo}">⚽</span>` : ''}${lidA.has(l.user_id) ? ` <span title="Líder de assistências ${periodo}">👟</span>` : ''}</span></span></td>
            ${comJogos ? `<td>${l.jogos}</td>` : ''}<td>${l.gols}</td><td>${l.assistencias}</td></tr>`).join('')}</tbody>
        </table></div>
        <p class="nota">${todos ? `Soma de todas as temporadas, de 2019 a ${anoAtual()}. ` : ''}⚽ artilheiro ${periodo} · 👟 líder de assistências ${periodo}. Toque em um nome para ver o perfil do jogador.</p>`
        : `<p class="vazio">Ainda não há estatísticas lançadas${todos ? '' : ' neste ano'}.</p>`}
      </section>`;
  }

  // ---------- Emblemas dos times (desenho próprio nas cores do clube, não é o escudo oficial) ----------

  const ESCUDO = 'M2 1.5 H18 V11 C18 17 14.5 20.5 10 22.8 C5.5 20.5 2 17 2 11 Z';
  // Cores e direção das listras ('h' horizontais, 'v' verticais); 'faixa' = faixa diagonal.
  const CORES_TIMES = {
    flamengo: { cores: ['#c8102e', '#111111'], dir: 'h', n: 6 },
    vasco: { cores: ['#111111'], faixa: '#ffffff' },
    fluminense: { cores: ['#7a1e2c', '#ffffff', '#006b3f'], dir: 'v' },
    botafogo: { cores: ['#111111', '#ffffff'], dir: 'v', n: 6 },
    fortaleza: { cores: ['#c8102e', '#ffffff', '#1f3c88'], dir: 'h' },
    palmeiras: { cores: ['#006437', '#ffffff', '#006437'], dir: 'h' },
    corinthians: { cores: ['#ffffff', '#111111', '#ffffff'], dir: 'h' },
    saopaulo: { cores: ['#ffffff', '#c8102e', '#111111'], dir: 'h' },
    santos: { cores: ['#ffffff', '#111111'], dir: 'v', n: 4 },
    gremio: { cores: ['#0d80bf', '#111111', '#ffffff'], dir: 'v', n: 6 },
    internacional: { cores: ['#c8102e', '#ffffff', '#c8102e'], dir: 'h' },
    cruzeiro: { cores: ['#1d3e8c', '#ffffff', '#1d3e8c'], dir: 'h' },
    atleticomg: { cores: ['#111111', '#ffffff'], dir: 'v', n: 6 },
    bahia: { cores: ['#1f3c88', '#ffffff', '#c8102e'], dir: 'h' },
    sport: { cores: ['#c8102e', '#111111'], dir: 'h', n: 6 },
  };
  const chavesTimes = Object.keys(CORES_TIMES).sort((a, b) => b.length - a.length);
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // Escudos em imagem (pasta site/escudos). O nome do arquivo precisa ser exatamente este (maiúsculas contam no Netlify).
  const ARQUIVOS_ESCUDO = {
    flamengo: 'Flamengo.png', vasco: 'Vasco.png', fluminense: 'Fluminense.png',
    botafogo: 'Botafogo.png', fortaleza: 'Fortaleza.png',
  };
  let emblemaSeq = 0;
  // Mini escudo do time: a imagem da pasta escudos, se houver; senão o desenho nas cores do clube;
  // sem cores cadastradas, escudo cinza com as iniciais do time.
  function emblemaTime(time) {
    if (!time) return '';
    const k = semAcento(time).replace(/[^a-z]/g, '');
    const chave = chavesTimes.find((c) => k.startsWith(c));
    if (chave && ARQUIVOS_ESCUDO[chave])
      return `<img class="emblema emblema-img" src="escudos/${ARQUIVOS_ESCUDO[chave]}" alt="${esc(time)}" title="${esc(time)}">`;
    const t = CORES_TIMES[chave];
    const id = 'esc' + (++emblemaSeq);
    let fundo;
    if (!t) {
      fundo = `<rect width="20" height="24" fill="#7d8a80"/><text x="10" y="14.2" text-anchor="middle" font-size="7.5" font-weight="700" fill="#fff" font-family="system-ui,sans-serif">${esc(iniciais(time))}</text>`;
    } else if (t.faixa) {
      fundo = `<rect width="20" height="24" fill="${t.cores[0]}"/><path d="M-2 1 L22 17 L22 23 L-2 7 Z" fill="${t.faixa}"/>`;
    } else {
      const n = t.n || t.cores.length;
      fundo = Array.from({ length: n }, (_, i) => {
        const cor = t.cores[i % t.cores.length];
        return t.dir === 'v'
          ? `<rect x="${(i * 20) / n}" y="0" width="${20 / n + 0.2}" height="24" fill="${cor}"/>`
          : `<rect x="0" y="${(i * 24) / n}" width="20" height="${24 / n + 0.2}" fill="${cor}"/>`;
      }).join('');
    }
    return `<svg class="emblema" viewBox="0 0 20 24" role="img" aria-label="${esc(time)}"><title>${esc(time)}</title>`
      + `<defs><clipPath id="${id}"><path d="${ESCUDO}"/></clipPath></defs><g clip-path="url(#${id})">${fundo}</g>`
      + `<path d="${ESCUDO}" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="1"/></svg>`;
  }

  // ---------- Fotos de perfil ----------

  // Endereço da foto: na demonstração, a imagem guardada no aparelho; publicado, o arquivo no Supabase.
  function fotoUrl(p) {
    if (!p) return null;
    if (p.foto) return p.foto;
    if (p.foto_versao > 0 && CFG.SUPABASE_URL)
      return `${CFG.SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/public/fotos/${p.id}.jpg?v=${p.foto_versao}`;
    return null;
  }
  const iniciais = (nome) => String(nome || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0] || '').join('').toUpperCase();
  // Foto redonda; sem foto, as iniciais do nome. tamanho: '' (pequena) ou 'grande'.
  function avatar(p, tamanho = '') {
    const url = fotoUrl(p);
    if (url) return `<img class="avatar ${tamanho}" src="${esc(url)}" alt="" loading="lazy" decoding="async">`;
    return `<span class="avatar avatar-iniciais ${tamanho}" aria-hidden="true">${esc(iniciais(p ? p.nome : '?'))}</span>`;
  }

  function carregarImagem(arquivo) {
    return new Promise((ok, falha) => {
      const url = URL.createObjectURL(arquivo);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(url); falha(new Error('Não consegui abrir essa imagem. Tente uma foto em JPG ou PNG.')); };
      img.src = url;
    });
  }
  // Corta no centro em quadrado e reduz para 256×256 em JPG (~30 KB), antes de enviar.
  async function reduzirFoto(arquivo) {
    const img = await carregarImagem(arquivo);
    const lado = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    c.getContext('2d').drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 256, 256);
    return new Promise((ok, falha) =>
      c.toBlob((b) => (b ? ok(b) : falha(new Error('Não consegui preparar a foto.'))), 'image/jpeg', 0.82));
  }
  function trocarFoto(id, arquivo) {
    if (!arquivo) return;
    if (!arquivo.type.startsWith('image/')) return aviso('Escolha um arquivo de imagem.', true);
    executar(async () => { await api.enviarFoto(id, await reduzirFoto(arquivo)); }, 'Foto atualizada.');
  }

  // Títulos agrupados por pessoa: pela conta, quando existe, ou pelo nome do cadastro esperado.
  const chaveCampeao = (c) => c.user_id || 'n:' + String(c.nome_esperado).toLowerCase();
  const nomeCampeao = (c) => (c.user_id && (perfilDe(c.user_id) || {}).nome) || c.nome_esperado;
  const trofeus = (n) => '🏆'.repeat(n);

  function telaCampeoes() {
    if (!torneiosDados) return carregandoCartao;
    const { torneios, campeoes } = torneiosDados;
    if (!torneios.length)
      return '<section class="cartao"><h2>Campeões</h2><p class="vazio">Nenhum torneio cadastrado ainda.</p></section>';

    const galeria = new Map();
    campeoes.forEach((c) => {
      const k = chaveCampeao(c);
      const g = galeria.get(k) || { nome: nomeCampeao(c), user_id: c.user_id, titulos: 0 };
      g.titulos++;
      galeria.set(k, g);
    });
    const lista = [...galeria.values()].sort((a, b) => b.titulos - a.titulos || a.nome.localeCompare(b.nome, 'pt-BR'));
    const nomeHtml = (g) => (g.user_id
      ? `<button class="link" data-acao="ver-perfil" data-id="${esc(g.user_id)}">${esc(g.nome)}</button>`
      : esc(g.nome));
    const edicoes = [...torneios].sort((a, b) => b.id - a.id);

    return `
      <section class="cartao"><h2>Galeria de campeões<span>${torneios.length} ${torneios.length === 1 ? 'edição' : 'edições'}</span></h2>
        <ul class="lista sem-numero">${lista.map((g) => `<li class="${g.user_id && g.user_id === dados.eu ? 'eu' : ''}">
          ${avatar(g.user_id ? perfilDe(g.user_id) : { nome: g.nome })}
          <span class="nome">${nomeHtml(g)}<small class="quando">${g.titulos} ${g.titulos === 1 ? 'título' : 'títulos'}</small></span>
          <span class="trofeus" aria-label="${g.titulos} ${g.titulos === 1 ? 'título' : 'títulos'}">${trofeus(g.titulos)}</span>
        </li>`).join('')}</ul>
        <p class="nota">Cada 🏆 é um título. Reservas que jogaram pelo time campeão também contam.</p>
      </section>
      <section class="cartao"><h2>Edições</h2>
        ${edicoes.map((t) => {
          const time = campeoes.filter((c) => c.torneio_id === t.id)
            .sort((a, b) => Number(a.reserva) - Number(b.reserva) || nomeCampeao(a).localeCompare(nomeCampeao(b), 'pt-BR'));
          return `<h3 class="faixa-titulo">🏆 ${esc(t.nome)}</h3>
            <p class="time-campeao">${time.map((c) => esc(nomeCampeao(c)) + (c.reserva ? ` <small>(${esc(c.observacao || 'reserva')})</small>` : '')).join(' · ')}</p>`;
        }).join('')}
      </section>`;
  }

  function telaPerfil() {
    const id = perfilId || dados.eu;
    const p = perfilDe(id);
    const proprio = id === dados.eu;
    if (!p) return '<section class="cartao"><p class="vazio">Jogador não encontrado.</p></section>';
    const voltar = proprio ? '' : '<button class="link" data-acao="meu-perfil">← Voltar ao meu perfil</button>';
    const podeFoto = proprio || eu().admin;
    const temFoto = !!fotoUrl(p);
    const cabecalho = `<section class="cartao"><div class="perfil-topo">${avatar(p, 'grande')}<div class="perfil-id">
      <h2>${esc(p.nome)}${proprio ? ' (você)' : ''}<span>${p.tipo === 'mensalista' ? 'Mensalista' : 'Diarista'}${p.goleiro ? ' · Goleiro fixo' : ''}</span></h2>
      <p class="time-coracao">${p.time ? `${emblemaTime(p.time)} ${esc(p.time)}` : '<span class="nota">Time do coração não informado</span>'}
        ${podeFoto ? `<button class="link" data-acao="trocar-time" data-id="${esc(p.id)}">${p.time ? 'Trocar' : 'Informar'}</button>` : ''}</p>
      ${perfilIdade || podeFoto ? `<p class="time-coracao">${perfilIdade
          ? `🎂 ${perfilIdade.idade} anos${perfilIdade.aniversario_hoje ? ' · <strong>Aniversário hoje! 🎉</strong>' : ''}`
          : '<span class="nota">Data de nascimento não informada</span>'}
        ${podeFoto && perfilNascimento ? `<span class="nota">${esc(fmtDataCurta(perfilNascimento))}</span>` : ''}
        ${podeFoto ? `<button class="link" data-acao="trocar-nascimento" data-id="${esc(p.id)}">${perfilNascimento ? 'Trocar' : 'Informar'}</button>` : ''}</p>` : ''}
      ${podeFoto ? `<div class="botoes-foto">
        <label class="botao-arquivo">${temFoto ? 'Trocar foto' : 'Colocar foto'}<input type="file" accept="image/*" data-foto="${esc(p.id)}" hidden></label>
        ${temFoto ? `<button class="pequeno" data-acao="remover-foto" data-id="${esc(p.id)}">Remover</button>` : ''}
      </div>` : ''}
    </div></div>`;
    const conta = proprio ? `<section class="cartao"><h2>Minha conta</h2>
        <button class="link" data-acao="trocar-senha">Trocar minha senha</button><br>
        <button class="link" data-acao="sair">Sair da conta</button>
      </section>` : '';
    if (!perfilLinhas) return `${voltar}${cabecalho}<p class="vazio">Carregando…</p></section>${conta}`;

    const ano = anoAtual();
    const soma = (linhas) => ({
      jogos: linhas.length,
      gols: linhas.reduce((t, l) => t + l.gols, 0),
      assistencias: linhas.reduce((t, l) => t + l.assistencias, 0),
    });
    const doAno = (perfilAnos || []).find((a) => a.ano === ano) || { jogos: 0, gols: 0, assistencias: 0 };
    const temporada = { jogos: doAno.jogos, gols: doAno.gols, assistencias: doAno.assistencias };
    const carreira = (perfilAnos || []).reduce((t, a) => ({
      jogos: t.jogos + a.jogos, gols: t.gols + a.gols, assistencias: t.assistencias + a.assistencias,
    }), { jogos: 0, gols: 0, assistencias: 0 });
    const posicao = (criterio) => (rankingOrdenado(ano, criterio).find((l) => l.user_id === id) || {}).posicao;
    const as = Logica.assiduidade({ linhas: perfilLinhas, partidas: partidasSumula, ano });

    // Selos do perfil: conquistas da temporada, marcas da carreira e assiduidade.
    const selos = [];
    const meusTitulos = torneiosDados
      ? torneiosDados.campeoes.filter((c) => c.user_id === id)
        .map((c) => ({ ...c, torneio: torneiosDados.torneios.find((t) => t.id === c.torneio_id) }))
        .filter((c) => c.torneio).sort((a, b) => b.torneio_id - a.torneio_id)
      : [];
    if (meusTitulos.length)
      selos.push(['🏆', `${meusTitulos.length} ${meusTitulos.length === 1 ? 'título' : 'títulos'}`,
        'Campeão em: ' + meusTitulos.map((c) => c.torneio.nome).join(', ')]);
    const posG = temporada.gols > 0 ? posicao('gols') : null;
    const posA = temporada.assistencias > 0 ? posicao('assistencias') : null;
    if (posG === 1) selos.push(['⚽', `Artilheiro ${ano}`, `Maior goleador de ${ano}`]);
    else if (posG && posG <= 3) selos.push(['⚽', `${posG}º artilheiro`, `${posG}º em gols em ${ano}`]);
    if (posA === 1) selos.push(['👟', `Garçom ${ano}`, `Líder de assistências em ${ano}`]);
    else if (posA && posA <= 3) selos.push(['👟', `${posA}º em assistências`, `${posA}º em assistências em ${ano}`]);
    // Votação de craques da temporada: vezes eleito craque e pereba da partida.
    const vot = craquesOrdenados(ano).find((l) => l.user_id === id);
    if (vot && vot.craques) selos.push(['🏅', `${vot.craques}× craque da partida`, `Eleito o craque da partida ${vot.craques === 1 ? '1 vez' : `${vot.craques} vezes`} em ${ano}`]);
    if (vot && vot.perebas) selos.push(['🐴', `${vot.perebas}× pereba`, `Eleito o pereba da partida ${vot.perebas === 1 ? '1 vez' : `${vot.perebas} vezes`} em ${ano}`]);
    // Títulos de anos anteriores: só o 1º lugar, para não encher o perfil.
    (perfilAnos || []).filter((a) => a.ano < ano && rankings[a.ano]).sort((x, y) => y.ano - x.ano).forEach((a) => {
      const pg = (rankingOrdenado(a.ano, 'gols').find((l) => l.user_id === id) || {}).posicao;
      const pa = (rankingOrdenado(a.ano, 'assistencias').find((l) => l.user_id === id) || {}).posicao;
      if (pg === 1 && a.gols > 0) selos.push(['⚽', `Artilheiro ${a.ano}`, `Maior goleador de ${a.ano}`]);
      if (pa === 1 && a.assistencias > 0) selos.push(['👟', `Garçom ${a.ano}`, `Líder de assistências em ${a.ano}`]);
    });
    const marco = (n) => [500, 300, 200, 100, 50].find((m) => n >= m);
    const marcoG = marco(carreira.gols), marcoA = marco(carreira.assistencias);
    if (marcoG) selos.push(['🎯', `${marcoG}+ gols`, `Mais de ${marcoG} gols na carreira`]);
    if (marcoA) selos.push(['🤝', `${marcoA}+ assistências`, `Mais de ${marcoA} assistências na carreira`]);
    if (as.sequenciaAtual >= 3) selos.push(['🔥', `${as.sequenciaAtual} jogos seguidos`, 'Sequência atual de presença']);
    if (as.partidas >= 4 && as.percentual >= 90) selos.push(['📅', 'Presença garantida', `${as.percentual}% de presença em ${ano}`]);
    if (p.goleiro) selos.push(['🧤', 'Goleiro fixo', 'Goleiro fixo da pelada']);
    const blocoSelos = selos.length
      ? `<div class="selos">${selos.map(([icone, texto, dica]) =>
          `<span class="selo" title="${esc(dica)}"><span aria-hidden="true">${icone}</span> ${esc(texto)}</span>`).join('')}</div>`
      : '';
    const numeros = (n) => `<div class="numeros">
      <div><strong>${n.jogos}</strong><span>Jogos</span></div>
      <div><strong>${n.gols}</strong><span>Gols</span></div>
      <div><strong>${n.assistencias}</strong><span>Assistências</span></div></div>`;
    const ultimas = [...perfilLinhas].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 10);
    return `${voltar}
      ${cabecalho}
        ${blocoSelos}
        <p class="nota">Temporada ${ano}</p>
        ${numeros(temporada)}
        ${temporada.jogos ? `<p class="nota">No ranking de ${ano}: ${posicao('gols')}º em gols e ${posicao('assistencias')}º em assistências.</p>` : ''}
        ${vot && vot.pontos ? `<p class="nota">Votação de craques de ${ano}: ${vot.pontos} ${vot.pontos === 1 ? 'ponto' : 'pontos'} (${vot.posicao}º lugar).</p>` : ''}
      </section>
      ${meusTitulos.length ? `<section class="cartao"><h2>Títulos<span>${trofeus(meusTitulos.length)}</span></h2>
        <ul class="lista sem-numero">${meusTitulos.map((c) => `<li><span class="nome">🏆 ${esc(c.torneio.nome)}${c.reserva ? ` <small class="quando">${esc(c.observacao || 'reserva')}</small>` : ''}</span></li>`).join('')}</ul>
      </section>` : ''}
      ${(() => {
        if (!as.partidas) return '';
        return `<section class="cartao"><h2>Assiduidade<span>${ano}</span></h2>
          <div class="numeros">
            <div><strong>${as.percentual}%</strong><span>Presença</span></div>
            <div><strong>${as.sequenciaAtual}</strong><span>Jogos seguidos</span></div>
            <div><strong>${as.maiorSequencia}</strong><span>Maior sequência</span></div>
          </div>
          <p class="nota">Jogou ${as.jogos} de ${as.partidas} ${as.partidas === 1 ? 'partida' : 'partidas'} com súmula lançada no ano.</p>
        </section>`;
      })()}
      <section class="cartao"><h2>Carreira<span>desde o início do app</span></h2>${numeros(carreira)}</section>
      <section class="cartao"><h2>Últimas partidas</h2>
        ${ultimas.length ? `<div class="rolagem"><table>
          <thead><tr><th>Data</th><th>Gols</th><th>Assistências</th></tr></thead>
          <tbody>${ultimas.map((l) => `<tr><td>${esc(fmtDataCurta(l.data))}</td><td>${l.gols}</td><td>${l.assistencias}</td></tr>`).join('')}</tbody>
        </table></div>` : '<p class="vazio">Nenhuma partida com estatísticas lançadas.</p>'}
      </section>
      ${conta}`;
  }

  // Importar o PDF da súmula escrita à mão: a IA lê e preenche os campos; nada é salvo sem o organizador.
  function blocoSumulaPdf() {
    const botao = `<label class="botao-arquivo">📄 Importar PDF da súmula<input type="file" accept="application/pdf" data-sumula-pdf hidden></label>`;
    if (!sumulaPdf) return `<div class="sumula-pdf">${botao}<p class="nota">A IA lê a súmula escrita à mão e preenche gols e assistências. Você confere e salva.</p></div>`;
    if (sumulaPdf.lendo) return '<div class="sumula-pdf"><p class="nota">⏳ Lendo a súmula com IA… pode levar até 2 minutos. Não feche esta tela.</p></div>';
    const r = sumulaPdf;
    const opcoes = dados.perfis.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      .map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('');
    const pendentes = r.pendentes.map((j, i) => `<label>“${esc(j.nome_no_papel)}” — ${j.gols} gol(s), ${j.assistencias} assist.
        <select data-mudar="sumula-pdf-ligar" data-i="${i}"><option value="">Quem é?</option>${opcoes}</select></label>`).join('');
    return `<div class="sumula-pdf">
      <p><span class="etiqueta ok">PDF lido</span> ${r.partidas} partida(s), ${r.preenchidos} jogador(es) preenchido(s). Confira antes de salvar.</p>
      ${r.pendentes.length ? `<p class="nota"><strong>Nomes não reconhecidos:</strong> escolha o jogador para lançar os números.</p>${pendentes}` : ''}
      ${r.observacoes ? `<p class="nota">📝 ${esc(r.observacoes)}</p>` : ''}
      ${botao}
    </div>`;
  }

  async function lerSumulaPdf(arquivo) {
    if (!arquivo || !sumula || sumula.partidaId === null) return;
    if (arquivo.type && arquivo.type !== 'application/pdf') return aviso('Escolha um arquivo PDF.', true);
    if (arquivo.size > 20 * 1024 * 1024) return aviso('O PDF passa de 20 MB. Escaneie com qualidade menor.', true);
    const partidaId = sumula.partidaId;
    sumulaPdf = { lendo: true };
    render();
    try {
      const lido = await api.lerSumulaPdf(partidaId, arquivo);
      if (!sumula || sumula.partidaId !== partidaId) return; // trocou de partida no meio
      // O PDF manda: quem já estava na súmula e não aparece com gol/assistência fica com zero.
      Object.values(sumulaValores).forEach((v) => { v.gols = 0; v.assistencias = 0; });
      const conferir = new Set();
      const pendentes = [];
      let preenchidos = 0;
      for (const j of lido.jogadores || []) {
        if (j.user_id && perfilDe(j.user_id)) {
          const v = sumulaValores[j.user_id] || (sumulaValores[j.user_id] = { gols: 0, assistencias: 0 });
          v.gols = Math.min(99, v.gols + (j.gols || 0));
          v.assistencias = Math.min(99, v.assistencias + (j.assistencias || 0));
          if (j.confianca !== 'alta') conferir.add(j.user_id);
          preenchidos++;
        } else pendentes.push(j);
      }
      sumulaPdf = { partidas: lido.partidas_lidas || 0, preenchidos, pendentes, conferir, observacoes: lido.observacoes || '' };
    } catch (e) {
      sumulaPdf = null;
      aviso(e.message, true);
    }
    render();
  }

  function telaSumula() {
    if (!sumula) return carregandoCartao;
    if (sumula.partidaId === null)
      return '<section class="cartao"><h2>Súmula</h2><p class="vazio">Ainda não há partida iniciada. A súmula é liberada quando o jogo começa.</p></section>';
    const jogadores = Object.keys(sumulaValores).map(perfilDe).filter(Boolean)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const fora = dados.perfis.filter((p) => !sumulaValores[p.id]);
    // Campo com botões − e + sempre visíveis (no celular as setinhas do campo numérico não aparecem).
    const campo = (id, nome, rotulo) => {
      const botao = (d, sinal, txt) => `<button type="button" class="passo-btn" data-acao="sumula-passo" data-id="${esc(id)}" data-campo="${nome}" data-d="${d}" aria-label="${txt} ${rotulo.toLowerCase()}">${sinal}</button>`;
      return `<div class="passo"><span>${rotulo}</span><div class="passo-controle">
        ${botao(-1, '−', 'Diminuir')}
        <input type="number" inputmode="numeric" min="0" max="99" data-sumula="${esc(id)}" data-campo="${nome}" value="${sumulaValores[id][nome]}" aria-label="${rotulo}">
        ${botao(1, '+', 'Aumentar')}
      </div></div>`;
    };
    return `
      <section class="cartao"><h2>Súmula<span>gols e assistências</span></h2>
        <label>Partida
          <select data-mudar="sumula-partida">${sumula.partidas.map((pt) =>
            `<option value="${esc(pt.id)}" ${pt.id === sumula.partidaId ? 'selected' : ''}>${esc(fmtDataCurta(pt.data))}</option>`).join('')}</select>
        </label>
        <p class="nota">${sumula.stats.length ? 'Esta partida já tem súmula salva; alterar e salvar substitui os números.' : 'Lista inicial: quem estava convocado. Tire quem faltou e acrescente quem jogou.'}</p>
        ${blocoSumulaPdf()}
        ${jogadores.length ? jogadores.map((p) => `<div class="linha-sumula">
          <div class="linha-sumula-topo"><span class="nome">${esc(p.nome)}${sumulaPdf && sumulaPdf.conferir && sumulaPdf.conferir.has(p.id) ? ' <span class="etiqueta pendente">conferir</span>' : ''}</span>
          <button class="pequeno" data-acao="sumula-tirar" data-id="${esc(p.id)}" aria-label="Tirar ${esc(p.nome)} da súmula">Tirar</button></div>
          <div class="linha-sumula-campos">${campo(p.id, 'gols', 'Gols')}${campo(p.id, 'assistencias', 'Assist.')}</div>
        </div>`).join('') : '<p class="vazio">Nenhum jogador na súmula.</p>'}
        ${fora.length ? `<label>Acrescentar jogador
          <select data-mudar="sumula-add"><option value="">Escolha…</option>${fora.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select>
        </label>` : ''}
        <button class="primario largo" data-acao="salvar-sumula">Salvar súmula</button>
      </section>`;
  }

  function telaMultas() {
    if (!multasAdmin) return carregandoCartao;
    const nome = (id) => (perfilDe(id) || {}).nome || 'Jogador removido';
    const pendentes = multasAdmin.filter((m) => m.status === 'pendente');
    const resolvidas = multasAdmin.filter((m) => m.status !== 'pendente').slice(0, 30);
    const linha = (m) => `<div class="linha-admin">
      <strong>${esc(nome(m.user_id))}<small class="quando">${esc(m.descricao)} · ${fmtValor(m.valor)}${m.status === 'abonada' && m.justificativa ? ` · abonada: ${esc(m.justificativa)}` : ''}</small></strong>
      <span class="etiqueta ${m.status === 'paga' ? 'ok' : m.status === 'abonada' ? 'cinza' : 'pendente'}">${{ pendente: 'Pendente', paga: 'Paga', abonada: 'Abonada' }[m.status]}</span>
      <div class="opcoes">
        ${m.status === 'pendente'
          ? `<button class="pequeno" data-acao="multa-pagar" data-id="${esc(m.id)}">Marcar paga</button>
             <button class="pequeno" data-acao="multa-abonar" data-id="${esc(m.id)}">Abonar</button>
             <button class="pequeno" data-acao="multa-excluir" data-id="${esc(m.id)}">Excluir</button>`
          : m.motivo === 'mensalidade' ? ''
          : `<button class="pequeno" data-acao="multa-reabrir" data-id="${esc(m.id)}">Voltar a pendente</button>`}
      </div>
    </div>`;
    return `
      <section class="cartao"><h2>Multas pendentes<span>${pendentes.length}</span></h2>
        <p class="nota">Falta justificada? Use "Abonar" e escreva o motivo: a multa deixa de ser cobrada e o motivo fica registrado.</p>
        ${pendentes.length ? pendentes.map(linha).join('') : '<p class="vazio">Nenhuma multa pendente.</p>'}
      </section>
      <form class="cartao" data-form="multa"><h2>Nova multa</h2>
        <label>Jogador
          <select name="user_id" required><option value="">Escolha…</option>${dados.perfis.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select>
        </label>
        <label>Motivo<input name="descricao" required maxlength="80" placeholder="Ex.: falta sem aviso em 11/11"></label>
        <label>Valor (R$)<input name="valor" type="number" min="0" step="0.01" required inputmode="decimal"></label>
        <button class="primario largo">Lançar multa</button>
      </form>
      <section class="cartao"><h2>Multas resolvidas<span>${resolvidas.length}</span></h2>
        ${resolvidas.length ? resolvidas.map(linha).join('') : '<p class="vazio">Nenhuma multa paga ou abonada ainda.</p>'}
      </section>`;
  }

  // Prestação de contas do mês aberto no Financeiro, em texto para o WhatsApp.
  const textoDasContas = () => Logica.textoPrestacao({
    c: Logica.caixa({ ...financeiro, mes: financeiroMes }),
    titulo: `${dados.config.nome_grupo} — contas de ${fmtMes(financeiroMes)}`,
    fmt: fmtValor,
  });

  function telaFinanceiro() {
    if (!financeiro) return carregandoCartao;
    const c = Logica.caixa({ ...financeiro, mes: financeiroMes });
    const linha = (l) => `<li><span class="nome">${esc(l.descricao)}${l.auto ? '<small class="quando">automático: pagamentos marcados no app</small>' : ''}</span>
      <span class="valor">${fmtValor(l.valor)}</span>
      ${l.auto ? '' : `<button class="pequeno" data-acao="fin-excluir" data-id="${esc(l.id)}" aria-label="Excluir ${esc(l.descricao)}">Excluir</button>`}</li>`;
    const bloco = (titulo, itens, total, vazio) => `
      <h3 class="faixa-titulo">${titulo}</h3>
      ${itens.length ? `<ul class="lista sem-numero">${itens.map(linha).join('')}</ul>` : `<p class="vazio">${vazio}</p>`}
      <p class="total-linha"><span>Total</span><strong>${fmtValor(total)}</strong></p>`;
    return `
      <section class="cartao">
        <div class="mes-nav">
          <button class="pequeno" data-acao="fin-mes" data-v="-1" aria-label="Mês anterior">◀</button>
          <h2>Contas de ${esc(fmtMes(financeiroMes))}</h2>
          <button class="pequeno" data-acao="fin-mes" data-v="1" aria-label="Próximo mês">▶</button>
        </div>
        ${bloco('Créditos', c.creditos, c.totalCreditos, 'Nenhum crédito neste mês.')}
        ${bloco('Despesas', c.despesas, c.totalDespesas, 'Nenhuma despesa neste mês.')}
        <p class="total-linha"><span>Saldo do mês</span><strong>${fmtValor(c.saldoMes)}</strong></p>
        <p class="total-linha"><span>Saldo anterior</span><strong>${fmtValor(c.saldoAnterior)}</strong></p>
        <p class="caixa-final"><span>Caixa da pelada</span><strong>${fmtValor(c.caixa)}</strong></p>
        <div class="botoes">
          <button class="primario" data-acao="fin-whatsapp">Enviar no WhatsApp</button>
          <button data-acao="fin-copiar">Copiar texto</button>
        </div>
        <p class="nota">"Enviar no WhatsApp" abre o WhatsApp com a prestação de contas pronta; você escolhe o grupo e envia.</p>
      </section>
      <form class="cartao" data-form="lancamento"><h2>Novo lançamento<span>${esc(fmtMes(financeiroMes))}</span></h2>
        <label>Tipo
          <select name="tipo"><option value="despesa">Despesa</option><option value="credito">Crédito</option></select>
        </label>
        <label>Descrição<input name="descricao" required maxlength="80" placeholder="Ex.: aluguel do campo"></label>
        <label>Valor (R$)<input name="valor" type="number" min="0" step="0.01" required inputmode="decimal"></label>
        <button class="primario largo">Lançar</button>
        <p class="nota">Mensalidades e diárias marcadas como pagas entram sozinhas nos créditos. Para começar com o caixa que a pelada já tem, lance um crédito "saldo inicial" no mês anterior.</p>
      </form>`;
  }

  function telaPagamento() {
    const { config, partida } = dados;
    const meu = eu();
    const a = alocacao();
    let situacao;
    if (meu.goleiro) {
      situacao = `<p><span class="etiqueta ok">Isento</span></p>
        <p class="nota">Goleiro fixo não paga mensalidade nem diária.</p>`;
    } else if (meu.tipo === 'mensalista') {
      const pago = pagoMensal(meu.id);
      const extra = pago ? 0 : Logica.multaMensalidade({ mes: mesDaPartida(), hoje: hojeSP(), config });
      situacao = `<p>Mensalidade de ${esc(fmtMes(mesDaPartida()))}: <strong>${fmtValor(Number(config.valor_mensal) + extra)}</strong></p>
        <p><span class="etiqueta ${pago ? 'ok' : 'pendente'}">${pago ? 'Paga' : extra ? 'Em atraso' : 'Pendente'}</span></p>
        ${pago ? '' : extra
          ? `<p class="nota">${fmtValor(config.valor_mensal)} da mensalidade mais ${fmtValor(extra)} de multa por atraso.</p>`
          : '<p class="nota">Vence no dia 10. Depois disso há multa por atraso.</p>'}`;
    } else {
      const joga = a.passouCorte && [...a.jogadores, ...a.goleiros].some((i) => i.user_id === meu.id);
      situacao = `<p>Diária por partida: <strong>${fmtValor(config.valor_diaria)}</strong></p>
        ${pagoPartida(meu.id) ? `<p><span class="etiqueta ok">Diária de ${fmtDiaMes(partida.inicio)} paga</span></p>`
          : joga ? `<p><span class="etiqueta pendente">Diária de ${fmtDiaMes(partida.inicio)} pendente</span></p>`
          : '<p class="nota">Você só paga quando for convocado para jogar.</p>'}`;
    }
    return `
      <section class="cartao"><h2>Minha situação<span>${meu.goleiro ? 'Goleiro fixo' : meu.tipo === 'mensalista' ? 'Mensalista' : 'Diarista'}</span></h2>${situacao}</section>
      ${(() => {
        const minhas = dados.multas.filter((m) => m.user_id === meu.id);
        if (!minhas.length) return '';
        return `<section class="cartao"><h2>Minhas multas pendentes<span>${fmtValor(minhas.reduce((t, m) => t + Number(m.valor), 0))}</span></h2>
          <ul class="lista sem-numero">${minhas.map((m) => `<li><span class="nome">${esc(m.descricao)}</span><span class="valor">${fmtValor(m.valor)}</span></li>`).join('')}</ul>
          <p class="nota">Teve um motivo para a falta? Fale com o organizador: multas justificadas podem ser abonadas.</p>
        </section>`;
      })()}
      <section class="cartao"><h2>Como pagar</h2>
        ${config.chave_pix
          ? `<p class="nota">Faça um Pix para a chave abaixo. O organizador marca o pagamento aqui depois de conferir.</p>
             <div class="pix"><code>${esc(config.chave_pix)}</code><button class="pequeno" data-acao="copiar-pix">Copiar</button></div>`
          : '<p class="vazio">O organizador ainda não cadastrou a chave Pix.</p>'}
      </section>`;
  }

  function telaAdmin() {
    const { config, partida, perfis } = dados;
    const a = alocacao();
    const sub = (v, t) => `<button class="${adminAba === v ? 'ativa' : ''}" data-acao="admin-aba" data-v="${v}">${t}</button>`;
    let corpo;

    if (adminAba === 'pagamentos') {
      // Goleiro fixo é isento: continua na lista, mas com a etiqueta "Isento" e sem botão de pagamento.
      const linha = (p, pago, acao) => p.goleiro
        ? `<li><span class="nome">${esc(p.nome)}</span><span class="etiqueta cinza">Isento</span></li>`
        : `<li><span class="nome">${esc(p.nome)}</span>
        <span class="etiqueta ${pago ? 'ok' : 'pendente'}">${pago ? 'Pago' : 'Pendente'}</span>
        <button class="pequeno" data-acao="${acao}" data-id="${esc(p.id)}">${pago ? 'Desfazer' : 'Marcar pago'}</button></li>`;
      const mensalistas = perfis.filter((p) => p.tipo === 'mensalista');
      const diaristas = (a.passouCorte ? [...a.jogadores, ...a.goleiros] : []).map((i) => i.perfil).filter((p) => p.tipo === 'diarista');
      const cobrados = mensalistas.filter((p) => !p.goleiro);
      const isentos = mensalistas.length - cobrados.length;
      const pagos = cobrados.filter((p) => pagoMensal(p.id)).length;
      const extraHoje = Logica.multaMensalidade({ mes: mesDaPartida(), hoje: hojeSP(), config });
      corpo = `
        ${inadimplentesAnterior.length ? `<section class="cartao"><h2>Mensalidade de ${esc(fmtMes(mesAnterior()))} em aberto<span>${inadimplentesAnterior.length}</span></h2>
          <p class="nota">${inadimplentesAnterior.map((p) => esc(p.nome)).join(', ')}.</p>
          <p class="nota">Pela regra da pelada, quem vira o mês sem pagar perde a vaga fixa.</p>
          <button class="largo" data-acao="rebaixar">Transformar em diaristas</button>
        </section>` : ''}
        ${extraHoje ? `<p class="faixa">Mensalidade em atraso: quem for marcado como pago hoje paga ${fmtValor(Number(config.valor_mensal) + extraHoje)} (${fmtValor(extraHoje)} de multa, lançada automaticamente).</p>` : ''}
        <section class="cartao"><h2>Mensalidades de ${esc(fmtMes(mesDaPartida()))}<span>${pagos}/${cobrados.length} pagas${isentos ? ` · ${isentos} ${isentos === 1 ? 'isento' : 'isentos'}` : ''}</span></h2>
          ${mensalistas.length ? `<ol class="lista">${mensalistas.map((p) => linha(p, pagoMensal(p.id), 'pago-mensal')).join('')}</ol>` : '<p class="vazio">Nenhum mensalista cadastrado.</p>'}
        </section>
        <section class="cartao"><h2>Diárias de ${fmtDiaMes(partida.inicio)}<span>${diaristas.length}</span></h2>
          ${diaristas.length ? `<ol class="lista">${diaristas.map((p) => linha(p, pagoPartida(p.id), 'pago-partida')).join('')}</ol>`
            : `<p class="vazio">${a.passouCorte ? 'Nenhum diarista convocado nesta partida.' : `Os diaristas convocados aparecem aqui depois das ${fmtHora(partida.prioridade_ate)} de quarta.`}</p>`}
        </section>`;
    } else if (adminAba === 'jogadores') {
      corpo = `<section class="cartao"><h2>Jogadores<span>${perfis.length}</span></h2>
        <p class="nota">Quem cria conta entra como diarista. Mude aqui para mensalista ou goleiro fixo.</p>
        ${perfis.map((p) => {
          const naLista = dados.presencas.some((x) => x.user_id === p.id);
          return `<div class="linha-admin">
            <strong>${esc(p.nome)}${p.id === dados.eu ? ' (você)' : ''}<small class="quando">${esc(fmtLogin((dados.logins.find((l) => l.id === p.id) || {}).login))}</small></strong>
            <button class="pequeno" data-acao="${naLista ? 'remover' : 'incluir'}" data-id="${esc(p.id)}">${naLista ? 'Tirar da lista' : 'Pôr na lista'}</button>
            <div class="opcoes">
              <select data-perfil="${esc(p.id)}" data-campo="tipo" aria-label="Tipo de ${esc(p.nome)}">
                <option value="mensalista" ${p.tipo === 'mensalista' ? 'selected' : ''}>Mensalista</option>
                <option value="diarista" ${p.tipo === 'diarista' ? 'selected' : ''}>Diarista</option>
              </select>
              <label class="marca"><input type="checkbox" data-perfil="${esc(p.id)}" data-campo="goleiro" ${p.goleiro ? 'checked' : ''}>Goleiro fixo</label>
              <label class="marca"><input type="checkbox" data-perfil="${esc(p.id)}" data-campo="admin" ${p.admin ? 'checked' : ''} ${p.id === dados.eu ? 'disabled' : ''}>Administrador</label>
              ${p.id === dados.eu ? '' : `<button class="pequeno" data-acao="redefinir-senha" data-id="${esc(p.id)}">Redefinir senha</button>`}
            </div>
          </div>`;
        }).join('')}
      </section>`;
    } else if (adminAba === 'relatorios') {
      corpo = telaRelatorios();
    } else if (adminAba === 'multas') {
      corpo = telaMultas();
    } else if (adminAba === 'sumula') {
      corpo = telaSumula();
    } else if (adminAba === 'financeiro') {
      corpo = telaFinanceiro();
    } else if (adminAba === 'historico') {
      corpo = telaHistorico();
    } else {
      corpo = `<form class="cartao" data-form="config"><h2>Configurações</h2>
        <label>Nome do grupo<input name="nome_grupo" required maxlength="40" value="${esc(config.nome_grupo)}"></label>
        <label>Vagas de linha (sem contar goleiros)<input name="vagas" type="number" min="1" max="99" required value="${esc(config.vagas)}"></label>
        <label>Valor da mensalidade (R$)<input name="valor_mensal" type="number" min="0" step="0.01" required value="${esc(config.valor_mensal)}"></label>
        <label>Valor da diária (R$)<input name="valor_diaria" type="number" min="0" step="0.01" required value="${esc(config.valor_diaria)}"></label>
        <label>Chave Pix<input name="chave_pix" maxlength="120" value="${esc(config.chave_pix)}"></label>
        ${config.multa_mensal_apos_10 === undefined ? '' : `
        <h3 class="faixa-titulo">Mensalidade em atraso (vence dia 10)</h3>
        <label>Multa do dia 11 ao dia 15 (R$)<input name="multa_mensal_apos_10" type="number" min="0" step="0.01" required value="${esc(config.multa_mensal_apos_10)}"></label>
        <label>Multa a partir do dia 16 (R$)<input name="multa_mensal_apos_20" type="number" min="0" step="0.01" required value="${esc(config.multa_mensal_apos_20)}"></label>
        <label class="marca"><input type="checkbox" name="rebaixar_automatico" ${config.rebaixar_automatico ? 'checked' : ''}>Na virada do mês, transformar automaticamente em diarista quem não pagou</label>
        <h3 class="faixa-titulo">Multas de presença (0 = desligada)</h3>
        <label>Falta sem tirar o nome da lista (R$)<input name="multa_falta" type="number" min="0" step="0.01" required value="${esc(config.multa_falta)}"></label>
        <label>Saída da lista depois das 17h (R$)<input name="multa_saida" type="number" min="0" step="0.01" required value="${esc(config.multa_saida)}"></label>`}
        <button class="primario largo">Salvar</button>
      </form>`;
    }
    return `<div class="subabas quebra">${sub('pagamentos', 'Pagamentos')}${sub('multas', 'Multas')}${sub('jogadores', 'Jogadores')}${sub('sumula', 'Súmula')}${sub('financeiro', 'Financeiro')}${sub('historico', 'Histórico')}${sub('relatorios', 'Relatórios')}${sub('config', 'Ajustes')}</div>${corpo}`;
  }

  // ---------- Manual da pelada (texto fixo da Organização) ----------
  // Cada seção: [título, itens]. Item que começa com '## ' vira subtítulo; o resto vira tópico da lista.
  const MANUAL = [
    ['👥 Participantes', ['Vagas de mensalista são limitadas.', 'Novas vagas seguem a ordem da fila de espera.',
      'Diaristas participam mediante autorização da Organização.', 'Diária: R$ 20,00.']],
    ['💰 Mensalidade', ['R$ 70,00 por mês.', 'Vencimento: dia 10.',
      '## Multas', 'Dias 11 a 15: R$ 5,00.', 'Dias 16 a 20: R$ 10,00.',
      '## Após dia 20', 'Não joga.', '## Após dia 30', 'Perde a vaga de mensalista.']],
    ['✅ Presença', ['Confirmar presença até 17h.',
      'Até 17h o jogador pode confirmar, cancelar ou alterar sua situação livremente.',
      'Após 17h, as vagas disponíveis poderão ser ocupadas por diaristas autorizados.',
      'Confirmou e faltou: multa de R$ 5,00, salvo se avisar a ausência antes dos jogos.',
      'Cancelou após 17h: multa de R$ 5,00.',
      'Compareceu sem confirmar: multa de R$ 5,00 e joga apenas se houver vaga.',
      'Quem confirmar presença após 17h jogará somente se ainda houver vaga disponível.',
      'O jogador atrasado entra após quem estiver aguardando para jogar.']],
    ['📅 Afastamento', ['Deve ser comunicado previamente à Organização.', 'Até 2 meses sem cobrança de mensalidade.',
      'Quem não comunicar continuará responsável pelo pagamento.']],
    ['⚽ Partidas', ['Duração: 10 minutos.', 'Com 4 times, quem sofrer 2 gols de diferença deixa o campo.',
      'Quem disputar 3 partidas consecutivas deverá sair para garantir o rodízio.']],
    ['🎽 Equipamentos', ['Colete oficial obrigatório.', 'Esqueceu o colete: R$ 5,00.', 'Proibido jogar descalço.',
      'Proibido jogar em visível estado de embriaguez.',
      'Proibido jogar com aliança, cordão, relógio, brincos ou qualquer objeto que ofereça risco aos participantes.']],
    ['🥅 Goleiros', ['Proibido usar as mãos em recuo voluntário com os pés realizado por companheiro de equipe.']],
    ['🚫 Carrinho', ['Carrinho é falta.', 'Carrinho na área é pênalti.']],
    ['✋ Mão na bola', ['Toda mão é falta, salvo braço colado ao corpo ou desvio prévio no próprio jogador.',
      'Dentro da área: pênalti.',
      'Mão ocorrida no campo de defesa do time que sofreu a infração: cobrança do local da infração.',
      'Mão ocorrida no campo de ataque do time que sofreu a infração: cobrança na linha do meio-campo, na mesma direção lateral em que ocorreu a infração.',
      'O goleiro permanece na linha do gol.', 'Os demais jogadores ficam atrás da linha da bola.',
      'O cobrador pode chutar direto para o gol ou tocar para companheiro posicionado atrás da bola.']],
    ['🥅 Cobranças', ['Faltas em dois toques.', 'Laterais com as mãos.', 'Escanteios com os pés.']],
    ['🤝 Convivência', ['Respeito, espírito esportivo e bom senso são obrigatórios.',
      'Panelinhas podem ser desfeitas pela Organização.']],
    ['⚠️ Penalidades', ['Advertência.', 'Suspensão.', 'Exclusão.']],
  ];

  // Fila de espera para virar mensalista: a ordem de entrada define quem pega a próxima vaga fixa.
  function telaFila() {
    const meu = eu();
    const fila = (dados.fila || []).map((f) => ({ ...f, perfil: perfilDe(f.user_id) })).filter((f) => f.perfil);
    const minhaPos = fila.findIndex((f) => f.user_id === meu.id) + 1;
    const mensalistas = dados.perfis.filter((p) => p.tipo === 'mensalista');
    let minha = '';
    if (meu.tipo === 'mensalista') minha = '<p class="nota">Você já é mensalista.</p>';
    else if (minhaPos) minha = `<p><strong>Você é o ${minhaPos}º da fila.</strong></p>
      <button data-acao="fila-sair" data-id="${esc(meu.id)}">Sair da fila</button>`;
    else minha = `<button class="primario largo" data-acao="fila-entrar" data-id="${esc(meu.id)}">Quero ser mensalista: entrar na fila</button>`;
    const linha = (f, i) => `<li>
        <span class="nome">${i + 1}º · ${esc(f.perfil.nome)}${f.user_id === meu.id ? ' <span class="etiqueta ok">você</span>' : ''}</span>
        <small>desde ${esc(fmtDataCurta(f.entrou_em.slice(0, 10)))}</small>
        ${meu.admin ? `<span class="fila-acoes">
          ${i > 0 ? `<button class="pequeno" data-acao="fila-trocar" data-a="${esc(f.user_id)}" data-b="${esc(fila[i - 1].user_id)}" aria-label="Subir ${esc(f.perfil.nome)}">↑</button>` : ''}
          ${i < fila.length - 1 ? `<button class="pequeno" data-acao="fila-trocar" data-a="${esc(f.user_id)}" data-b="${esc(fila[i + 1].user_id)}" aria-label="Descer ${esc(f.perfil.nome)}">↓</button>` : ''}
          <button class="pequeno" data-acao="fila-promover" data-id="${esc(f.user_id)}">Virar mensalista</button>
          <button class="pequeno" data-acao="fila-sair" data-id="${esc(f.user_id)}">Tirar</button>
        </span>` : ''}
      </li>`;
    const fora = dados.perfis.filter((p) => p.tipo === 'diarista' && !fila.some((f) => f.user_id === p.id));
    return `<section class="cartao">
        <h2>Fila para mensalista<span>${fila.length}</span></h2>
        <p class="nota">As vagas de mensalista são limitadas. Quando abrir uma vaga, ela vai para o 1º da fila. Hoje são ${mensalistas.length} mensalistas.</p>
        ${minha}
      </section>
      <section class="cartao">
        <h2>Ordem da fila</h2>
        ${fila.length ? `<ol class="fila">${fila.map(linha).join('')}</ol>` : '<p class="nota">Ninguém na fila ainda.</p>'}
        ${meu.admin && fora.length ? `<label>Colocar diarista na fila
          <select data-mudar="fila-add"><option value="">Escolha…</option>${fora.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label>` : ''}
      </section>`;
  }

  function telaManual() {
    const secao = ([titulo, itens]) => {
      let html = `<section class="cartao manual"><h2>${esc(titulo)}</h2>`;
      let lista = [];
      const fechar = () => { if (lista.length) html += `<ul>${lista.join('')}</ul>`; lista = []; };
      for (const it of itens) {
        if (it.startsWith('## ')) { fechar(); html += `<h3>${esc(it.slice(3))}</h3>`; }
        else lista.push(`<li>${esc(it)}</li>`);
      }
      fechar();
      return html + '</section>';
    };
    return `
      <section class="cartao manual manual-capa"><h2>⚽ Manual da Pelada de Quarta</h2><p>🍻 Futebol, resenha e amizade</p></section>
      ${MANUAL.map(secao).join('')}
      <section class="cartao manual"><h2>🏆 Regra de ouro</h2><p>Não complique a vida da Organização nem a diversão dos demais.</p></section>
      <section class="cartao manual"><h2>📌 Casos omissos</h2><p>Serão resolvidos pela Organização da Pelada.</p></section>
      <p class="manual-fim">⚽ Faça chuva ou faça sol! 🍻</p>`;
  }

  function render() {
    if (!dados || recuperando) {
      $app.innerHTML = telaAuth();
      return;
    }
    const meu = eu();
    if (aba === 'admin' && !meu.admin) aba = 'jogo';
    document.title = dados.config.nome_grupo;
    const botaoAba = (v, t) => `<button class="${aba === v ? 'ativa' : ''}" data-acao="aba" data-v="${v}">${t}</button>`;
    $app.innerHTML = `
      <header class="topo"><img class="logo" src="logo.webp" alt=""><div><h1>${esc(dados.config.nome_grupo)}</h1><small>Olá, ${esc(meu.nome)}</small></div><div class="botoes-topo"><button class="botao-manual ${aba === 'fila' ? 'ativa' : ''}" data-acao="aba" data-v="fila">📋 Fila</button><button class="botao-manual ${aba === 'manual' ? 'ativa' : ''}" data-acao="aba" data-v="manual">📖 Manual</button></div></header>
      ${DEMO ? '<div class="faixa">Modo demonstração: os dados ficam só neste aparelho. <button class="link" data-acao="reiniciar-demo">Recomeçar do zero</button></div>' : ''}
      ${aba === 'manual' ? telaManual() : aba === 'fila' ? telaFila() : aba === 'jogo' ? telaJogo() : aba === 'ranking' ? telaRanking() : aba === 'pagamento' ? telaPagamento() : aba === 'perfil' ? telaPerfil() : telaAdmin()}
      <nav class="abas">${botaoAba('jogo', 'Jogo')}${botaoAba('ranking', 'Ranking')}${botaoAba('pagamento', 'Pagamento')}${botaoAba('perfil', 'Perfil')}${meu.admin ? botaoAba('admin', 'Organizar') : ''}</nav>`;
  }

  // ---------- Ações ----------

  const acoes = {
    'aba': (b) => {
      aba = b.dataset.v;
      if (aba === 'perfil') perfilId = null;
      render();
      window.scrollTo(0, 0);
      if (aba === 'ranking') carregarRanking(rankingAno);
      if (aba === 'ranking' && rankingOrdem === 'craques') carregarVotacaoAno(rankingAno);
      if (aba === 'perfil') carregarPerfil();
      if (aba === 'admin') abrirAdminAba();
    },
    'fila-entrar': (b) => executar(() => api.entrarFila(b.dataset.id), 'Você entrou na fila para mensalista.'),
    'fila-sair': (b) => {
      const p = perfilDe(b.dataset.id);
      const proprio = b.dataset.id === dados.eu;
      if (!confirm(proprio ? 'Sair da fila? Se voltar depois, entra no fim.' : `Tirar ${p ? p.nome : 'este jogador'} da fila?`)) return;
      executar(() => api.sairFila(b.dataset.id), proprio ? 'Você saiu da fila.' : 'Jogador tirado da fila.');
    },
    'fila-trocar': (b) => executar(() => api.trocarFila(b.dataset.a, b.dataset.b)),
    'fila-promover': (b) => {
      const p = perfilDe(b.dataset.id);
      if (!confirm(`${p ? p.nome : 'Este jogador'} vira mensalista e sai da fila. Confirmar?`)) return;
      executar(() => api.atualizarPerfil(b.dataset.id, { tipo: 'mensalista' }), `${p ? p.nome : 'Jogador'} agora é mensalista.`);
    },
    'admin-aba': (b) => { adminAba = b.dataset.v; render(); abrirAdminAba(); },
    'ranking-ordem': (b) => {
      rankingOrdem = b.dataset.v;
      render();
      if (rankingOrdem === 'campeoes' && !torneiosDados) carregarTorneios();
      if (rankingOrdem === 'craques' && !votacaoAnos[rankingAno]) carregarVotacaoAno(rankingAno);
      // Vindo de Craques com outro ano (ou "Todos") escolhido, o ranking desse período ainda não foi carregado.
      if ((rankingOrdem === 'gols' || rankingOrdem === 'assistencias') && !rankings[rankingAno]) carregarRanking(rankingAno);
    },
    'votar': () => {
      const v = dados.votacao, r = votoRascunho;
      if (!v || !r || r.partida_id !== v.partida_id) return;
      if (!r.craque1 || !r.craque2 || !r.craque3) return aviso('Escolha os 3 craques antes de enviar.', true);
      const jaVotou = !!v.meu_voto;
      executar(() => api.votar(v.partida_id, r), jaVotou ? 'Voto alterado.' : 'Voto enviado! O resultado sai quando a votação fechar.');
    },
    'votacao-ver-tudo': () => { votacaoVerTudo = !votacaoVerTudo; render(); },
    'ver-perfil': (b) => { perfilId = b.dataset.id; aba = 'perfil'; render(); window.scrollTo(0, 0); carregarPerfil(); },
    'meu-perfil': () => { perfilId = null; render(); carregarPerfil(); },
    'trocar-nascimento': (b) => {
      const atual = perfilNascimento ? fmtDataCurta(perfilNascimento) : '';
      const txt = prompt('Data de nascimento (DD/MM/AAAA):', atual);
      if (txt === null) return;
      const m = txt.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      const iso = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
      const dt = new Date(iso + 'T12:00:00Z');
      const valida = m && !isNaN(dt) && dt.toISOString().slice(0, 10) === iso;
      if (!valida) return aviso('Data inválida. Use o formato DD/MM/AAAA, por exemplo 15/03/1990.', true);
      if (iso < '1930-01-01' || iso > hojeSP()) return aviso('Confira o ano da data de nascimento.', true);
      executar(() => api.salvarNascimento(b.dataset.id, iso), 'Data de nascimento salva.').then(carregarPerfil);
    },
    'trocar-time': (b) => {
      const p = perfilDe(b.dataset.id);
      const time = prompt('Qual é o time do coração? (ex.: Flamengo, Vasco, Fluminense, Botafogo)', p.time || '');
      if (time === null) return;
      const limpo = time.trim().slice(0, 40);
      if (!limpo) return aviso('Escreva o nome do time.', true);
      executar(() => api.salvarTime(p.id, limpo), 'Time atualizado.');
    },
    'trocar-senha': () => {
      const senha = prompt('Digite a nova senha (mínimo de 6 caracteres):');
      if (senha === null) return;
      if (senha.length < 6) return aviso('A senha precisa ter pelo menos 6 caracteres.', true);
      executar(() => api.novaSenha(senha), 'Senha alterada.');
    },
    'sumula-tirar': (b) => { delete sumulaValores[b.dataset.id]; render(); },
    'sumula-passo': (b) => {
      const v = sumulaValores[b.dataset.id];
      if (!v) return;
      v[b.dataset.campo] = Math.min(99, Math.max(0, (v[b.dataset.campo] || 0) + Number(b.dataset.d)));
      // Atualiza só o campo, sem redesenhar a tela (a rolagem não pula).
      const input = b.parentElement.querySelector('input');
      if (input) input.value = v[b.dataset.campo];
    },
    'salvar-sumula': () => {
      const linhas = Object.entries(sumulaValores).map(([user_id, v]) => ({ user_id, gols: v.gols, assistencias: v.assistencias }));
      const partidaId = sumula.partidaId;
      executar(async () => {
        await api.salvarSumula(partidaId, linhas);
        Object.keys(rankings).forEach((ano) => delete rankings[ano]); // os rankings mudaram
        await carregarSumula(partidaId);
      }, 'Súmula salva.');
    },
    'fin-mes': (b) => { financeiroMes = somaMes(financeiroMes, Number(b.dataset.v)); render(); },
    'fin-excluir': (b) => {
      if (!confirm('Excluir este lançamento?')) return;
      executar(async () => { await api.excluirLancamento(Number(b.dataset.id)); financeiro = await api.financeiro(); });
    },
    'auth-modo': (b) => { authModo = b.dataset.v; render(); },
    'atualizar': () => executar(async () => {}, 'Lista atualizada.'),
    'confirmar': () => executar(() => api.confirmar(dados.partida.id, dados.eu)),
    'cancelar': () => {
      const a = alocacao();
      const convocado = [...a.jogadores, ...a.goleiros].some((i) => i.user_id === dados.eu);
      const multa = a.passouCorte && convocado ? Number(dados.config.multa_saida || 0) : 0;
      if (confirm('Avisar que você está fora? Você sai da lista; se confirmar de novo depois, volta para o fim da fila.'
        + (multa ? `\n\nAtenção: sair da lista depois das 17h gera multa de ${fmtValor(multa)}.` : '')))
        executar(() => api.fora(dados.partida.id, dados.eu), 'Pronto: você está na lista de quem não vai.');
    },
    'fora': () => executar(() => api.fora(dados.partida.id, dados.eu), 'Pronto: você está na lista de quem não vai.'),
    'remover': (b) => {
      const p = perfilDe(b.dataset.id);
      if (confirm(`Tirar ${p.nome} da lista desta partida?`)) executar(() => api.cancelar(dados.partida.id, p.id));
    },
    'incluir': (b) => executar(() => api.confirmar(dados.partida.id, b.dataset.id)),
    'remover-foto': (b) => {
      if (!confirm('Remover a foto deste perfil?')) return;
      executar(() => api.removerFoto(b.dataset.id), 'Foto removida.');
    },
    'redefinir-senha': (b) => {
      const p = perfilDe(b.dataset.id);
      const senha = prompt(`Nova senha para ${p.nome} (mínimo de 6 caracteres). Depois, avise a pessoa.`);
      if (senha === null) return;
      if (senha.length < 6) return aviso('A senha precisa ter pelo menos 6 caracteres.', true);
      executar(() => api.redefinirSenha(p.id, senha), `Senha de ${p.nome} redefinida.`);
    },
    'pago-mensal': (b) => {
      const id = b.dataset.id, pg = pagoMensal(id);
      executar(() => pg ? api.desmarcarMensalidade(id, mesDaPartida())
        : api.marcarMensalidade(id, mesDaPartida(), dados.config.valor_mensal));
    },
    'rebaixar': () => {
      const nomes = inadimplentesAnterior.map((p) => p.nome).join(', ');
      if (!confirm(`Transformar em diaristas: ${nomes}?\n\nEles perdem a vaga fixa. Você pode voltar cada um para mensalista em Jogadores.`)) return;
      executar(async () => {
        const n = await api.rebaixar(mesAnterior());
        inadimplentesAnterior = [];
        aviso(`${n} ${n === 1 ? 'jogador virou diarista' : 'jogadores viraram diaristas'}.`);
      });
    },
    'multa-pagar': (b) => executar(async () => { await api.resolverMulta(Number(b.dataset.id), 'paga'); multasAdmin = await api.multasAdmin(); }, 'Multa marcada como paga.'),
    'multa-abonar': (b) => {
      const motivo = prompt('Motivo do abono (fica registrado no histórico):');
      if (motivo === null) return;
      if (!motivo.trim()) return aviso('Escreva o motivo do abono.', true);
      executar(async () => { await api.resolverMulta(Number(b.dataset.id), 'abonada', motivo.trim()); multasAdmin = await api.multasAdmin(); }, 'Multa abonada.');
    },
    'multa-reabrir': (b) => executar(async () => { await api.resolverMulta(Number(b.dataset.id), 'pendente'); multasAdmin = await api.multasAdmin(); }),
    'multa-excluir': (b) => {
      if (!confirm('Excluir esta multa? Use "Abonar" se quiser manter o registro com a justificativa.')) return;
      executar(async () => { await api.excluirMulta(Number(b.dataset.id)); multasAdmin = await api.multasAdmin(); });
    },
    'fin-whatsapp': () => { window.open('https://wa.me/?text=' + encodeURIComponent(textoDasContas()), '_blank', 'noopener'); },
    'fin-copiar': async () => {
      try { await navigator.clipboard.writeText(textoDasContas()); aviso('Prestação de contas copiada.'); }
      catch (e) { aviso('Não foi possível copiar.', true); }
    },
    'pago-partida': (b) => {
      const id = b.dataset.id, pg = pagoPartida(id);
      executar(() => pg ? api.desmarcarPago(pg.id)
        : api.marcarPago({ user_id: id, tipo: 'partida', partida_id: dados.partida.id, valor: dados.config.valor_diaria }));
    },
    'copiar-pix': async () => {
      try { await navigator.clipboard.writeText(dados.config.chave_pix); aviso('Chave Pix copiada.'); }
      catch (e) { aviso('Não foi possível copiar. Selecione a chave e copie manualmente.', true); }
    },
    'sair': () => { authModo = 'entrar'; aba = 'jogo'; perfilId = null; votoRascunho = null; executar(() => api.sair()); },
    'reiniciar-demo': () => {
      if (!confirm('Apagar as contas e os dados da demonstração neste aparelho?')) return;
      try { localStorage.removeItem('pelada-demo-v1'); } catch (e) { /* nada a apagar */ }
      location.reload();
    },
  };

  $app.addEventListener('click', (e) => {
    const b = e.target.closest('[data-acao]');
    if (b && acoes[b.dataset.acao]) acoes[b.dataset.acao](b);
  });

  // Carrega o que a sub-aba aberta em Organizar precisa.
  function abrirAdminAba() {
    if (adminAba === 'relatorios') carregarTela(async () => { relatorioDados = await api.relatorio(); });
    if (adminAba === 'sumula') carregarSumula(sumula ? sumula.partidaId : null);
    if (adminAba === 'financeiro') carregarFinanceiro();
    if (adminAba === 'multas') carregarMultas();
    if (adminAba === 'pagamentos') carregarInadimplentes();
  }

  // Guarda o que o administrador digita na súmula, para não perder ao redesenhar a tela.
  $app.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.dataset.sumula || !sumulaValores[el.dataset.sumula]) return;
    sumulaValores[el.dataset.sumula][el.dataset.campo] = Math.min(99, Math.max(0, parseInt(el.value, 10) || 0));
  });

  $app.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.foto) { trocarFoto(el.dataset.foto, el.files && el.files[0]); el.value = ''; return; }
    if (el.dataset.mudar === 'ranking-ano') {
      rankingAno = el.value === 'todos' ? 'todos' : Number(el.value);
      render();
      if (rankingOrdem === 'craques') { if (!votacaoAnos[rankingAno]) carregarVotacaoAno(rankingAno); }
      else if (!rankings[rankingAno]) carregarRanking(rankingAno);
      return;
    }
    if (el.dataset.mudar === 'voto') { if (votoRascunho) { votoRascunho[el.dataset.campo] = el.value || null; render(); } return; }
    if (el.dataset.mudar === 'sumula-partida') { carregarSumula(sumula.partidas.find((p) => String(p.id) === el.value).id); return; }
    if (el.dataset.sumulaPdf !== undefined) { lerSumulaPdf(el.files && el.files[0]); el.value = ''; return; }
    if (el.dataset.mudar === 'sumula-pdf-ligar') {
      const j = sumulaPdf && sumulaPdf.pendentes[Number(el.dataset.i)];
      if (!j || !el.value) return;
      const v = sumulaValores[el.value] || (sumulaValores[el.value] = { gols: 0, assistencias: 0 });
      v.gols = Math.min(99, v.gols + j.gols);
      v.assistencias = Math.min(99, v.assistencias + j.assistencias);
      sumulaPdf.pendentes.splice(Number(el.dataset.i), 1);
      sumulaPdf.preenchidos++;
      render();
      return;
    }
    if (el.dataset.mudar === 'fila-add') { if (el.value) executar(() => api.entrarFila(el.value), 'Jogador colocado na fila.'); return; }
    if (el.dataset.mudar === 'sumula-add') { if (el.value) { sumulaValores[el.value] = { gols: 0, assistencias: 0 }; render(); } return; }
    if (!el.dataset.perfil) return;
    const valor = el.type === 'checkbox' ? el.checked : el.value;
    executar(() => api.atualizarPerfil(el.dataset.perfil, { [el.dataset.campo]: valor }), 'Jogador atualizado.');
  });

  $app.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const f = Object.fromEntries(new FormData(form));
    if (form.dataset.form === 'config') {
      const campos = {
        nome_grupo: f.nome_grupo.trim(), vagas: Number(f.vagas), valor_mensal: Number(f.valor_mensal),
        valor_diaria: Number(f.valor_diaria), chave_pix: f.chave_pix.trim(),
      };
      if (f.multa_falta !== undefined) Object.assign(campos, {
        multa_mensal_apos_10: Number(f.multa_mensal_apos_10), multa_mensal_apos_20: Number(f.multa_mensal_apos_20),
        multa_falta: Number(f.multa_falta), multa_saida: Number(f.multa_saida),
        rebaixar_automatico: f.rebaixar_automatico === 'on',
      });
      executar(() => api.salvarConfig(campos), 'Configurações salvas.');
      return;
    }
    if (form.dataset.form === 'multa') {
      executar(async () => {
        await api.salvarMulta({ user_id: f.user_id, descricao: f.descricao.trim(), valor: Number(f.valor) });
        multasAdmin = await api.multasAdmin();
      }, 'Multa lançada.');
      return;
    }
    if (form.dataset.form === 'lancamento') {
      executar(async () => {
        await api.salvarLancamento({ mes: financeiroMes, tipo: f.tipo, descricao: f.descricao.trim(), valor: Number(f.valor) });
        financeiro = await api.financeiro();
      }, 'Lançamento salvo.');
      return;
    }
    executar(async () => {
      if (recuperando) {
        await api.novaSenha(f.senha);
        recuperando = false;
        aviso('Senha alterada.');
      } else if (authModo === 'entrar') {
        await api.entrar(loginParaEmail(f.email), f.senha);
      } else if (authModo === 'cadastrar') {
        if (f.email.includes('@')) throw new Error('Informe o número do WhatsApp com DDD, por exemplo (21) 99999-8888.');
        const r = await api.cadastrar(f.nome.trim(), loginParaEmail(f.email), f.senha, (f.time || '').trim().slice(0, 40));
        if (r === 'confirmar') {
          authModo = 'entrar';
          aviso('Conta criada. Confirme pelo link que enviamos ao seu e-mail e depois entre.');
        }
      } else {
        await api.recuperar(f.email.trim());
        authModo = 'entrar';
        aviso('Se esse e-mail tiver conta, enviamos um link para criar uma nova senha.');
      }
    });
  });

  // ---------- Início ----------

  (async function iniciar() {
    try {
      api = DEMO ? apiDemo() : await apiSupabase();
    } catch (e) {
      $app.innerHTML = `<p class="carregando">${esc(e.message)}</p>`;
      return;
    }
    api.aoRecuperarSenha(() => { recuperando = true; render(); });
    await recarregar();
    // Mantém a lista em dia (e vira a regra das 17h) sem atrapalhar quem está digitando.
    // Não recarrega com uma escolha da votação aberta (no celular, a lista de nomes fecharia sozinha).
    const emDia = () => {
      const votando = document.activeElement && document.activeElement.closest && document.activeElement.closest('.votacao');
      if (!document.hidden && dados && !ocupado && aba !== 'admin' && !votando) recarregar(true);
    };
    setInterval(emDia, 30000);
    document.addEventListener('visibilitychange', emDia);
  })();
})();
