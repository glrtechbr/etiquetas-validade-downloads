// Calculadora de economia (calculadora.html): a tela. As contas, a mensagem do
// WhatsApp, a lista e o CSV ficam em calculadora-logica.js (conferidos em
// tests/calculadora.test.js).
//
// Página pública do site: abre em qualquer navegador, sem login e sem nuvem.
// O rascunho do formulário e a lista de interessados ficam no localStorage deste
// navegador. Toda leitura e escrita passa por try/catch: numa aba anônima ou com
// o armazenamento bloqueado o simples acesso lança erro, e a calculadora tem de
// funcionar mesmo assim (aí a lista vale só enquanto a página estiver aberta).
import {
  calcular, cent, CHAVE_LISTA, csvInteressados, fmtInt, gravarInteressados, LIMITE_LISTA, lerInteressados, lerNumero, mensalidadeDe,
  montarMensagem, nomeArquivoCsv, novoId, numero, numeroWhats, ordenarInteressados, plural, prazo, real, realEtq,
  STATUS, statusDe, tempoEtiquetas,
} from './calculadora-logica.js';

const $ = (id) => document.getElementById(id);

/** O localStorage deste navegador, ou null quando ele não deixa usar (o acesso pode lançar erro). */
function armazenamento() {
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}
const guarda = armazenamento();

// ---------- Formulário ----------
const TEXTOS = ['nome', 'contato', 'indicador', 'whats', 'vendedor', 'obs'];
const NUMEROS = ['lojas', 'etq', 'custoHoje', 'sistemaHoje', 'tabela', 'condicao', 'custoPrazzo', 'invest', 'meta'];
const CAMPOS = TEXTOS.concat(NUMEROS);
const ROTULOS = {
  lojas: 'Número de lojas', etq: 'Etiquetas por mês', custoHoje: 'Quanto ele paga por etiqueta', sistemaHoje: 'Sistema de hoje',
  tabela: 'Mensalidade', condicao: 'Valor por ser indicação', custoPrazzo: 'Etiqueta térmica', invest: 'Impressoras', meta: 'Meta',
};
const PADRAO = {
  nome: '', contato: '', indicador: '', whats: '', obs: '',
  lojas: '3', etq: '2.000', custoHoje: '0,35', sistemaHoje: '0', tabela: '99,90', condicao: '99,90', custoPrazzo: '0,05', invest: '0', meta: '1.000',
  aplicarIndicacao: false,
};
let idAtual = null;
let statusAtual = 'novo';
let exemplo = true;

function lerFormulario() {
  const e = {};
  for (const c of TEXTOS) e[c] = $(c).value.trim();
  for (const c of NUMEROS) e[c] = lerNumero($(c).value);
  e.aplicarIndicacao = $('aplicarIndicacao').checked;
  return e;
}
// Campos que precisam de um número válido para a conta fazer sentido.
function camposRuins(e) {
  const obrig = ['lojas', 'etq', 'custoHoje', 'tabela', 'custoPrazzo'].concat(e.aplicarIndicacao ? ['condicao'] : []);
  const ruins = [];
  for (const c of NUMEROS) {
    const vazio = !$(c).value.trim();
    const invalido = !Number.isFinite(e[c]) || e[c] < 0;
    const faltando = obrig.includes(c) && (vazio || ((c === 'lojas' || c === 'etq') && e[c] <= 0));
    const ruim = invalido || faltando;
    $(c).setAttribute('aria-invalid', ruim ? 'true' : 'false');
    if (ruim) ruins.push(c);
  }
  return ruins;
}
function formatarCampo(c, n) {
  if (c === 'lojas' || c === 'etq') return fmtInt.format(n);
  if (c === 'custoHoje' || c === 'custoPrazzo') return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(n);
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);
}
function escreverFormulario(v) {
  for (const c of CAMPOS) {
    if (!(c in v)) continue;
    const x = v[c];
    $(c).value = NUMEROS.includes(c) && typeof x === 'number' ? formatarCampo(c, x) : (x ?? '');
  }
  if ('aplicarIndicacao' in v) $('aplicarIndicacao').checked = v.aplicarIndicacao !== false;
}

// ---------- Desenho do resultado ----------
function li(oQue, conta, destaque) {
  const item = document.createElement('li');
  if (destaque) item.className = 'destaque';
  const d = document.createElement('div');
  const s = document.createElement('span');
  s.className = 'o-que';
  s.textContent = oQue;
  const c = document.createElement('code');
  c.textContent = conta;
  d.append(s, c);
  item.append(d);
  return item;
}
function fato(titulo, texto, forte) {
  const d = document.createElement('div');
  d.className = 'fato' + (forte ? ' forte' : '');
  const s = document.createElement('strong');
  s.textContent = titulo;
  const p = document.createElement('p');
  p.textContent = texto;
  d.append(s, p);
  return d;
}

function desenhar() {
  const e = lerFormulario();
  const ruins = camposRuins(e);
  const r = calcular(e);
  const umaLoja = r.lojas === 1;
  const lojasTxt = r.lojas + ' ' + plural(r.lojas, 'loja', 'lojas');
  const das = umaLoja ? 'da loja' : 'das ' + lojasTxt;
  const nas = umaLoja ? 'na loja' : 'nas ' + lojasTxt;

  // Aviso da condição acima da tabela.
  const dCond = $('d-condicao');
  dCond.hidden = !(e.aplicarIndicacao && Number.isFinite(e.condicao) && Number.isFinite(e.tabela) && e.condicao > e.tabela);
  dCond.className = 'dica alerta';
  dCond.textContent = 'Está acima da mensalidade: a conta usa a mensalidade.';

  $('r-rotulo').textContent = 'Economia por mês' + (r.lojas > 0 ? ', ' + lojasTxt : '');
  const em = $('r-econ-mes');
  const barra = $('b-econ');
  const selo = $('r-selo');
  const dica = $('r-meta-dica');
  selo.hidden = true;
  dica.hidden = true;

  if (ruins.length) {
    const nomes = ruins.map((c) => ROTULOS[c]).join(', ');
    em.textContent = 'R$ —';
    em.className = 'grande vazio';
    barra.textContent = 'Preencha os campos';
    barra.className = '';
    $('r-econ-ano').textContent = 'Preencha: ' + nomes;
    for (const id of ['r-hoje-mes', 'r-pz-mes']) $(id).textContent = '—';
    for (const id of ['r-hoje-loja', 'r-pz-loja']) $(id).textContent = '';
    $('r-conta').replaceChildren(li('Falta preencher', nomes));
    $('r-fatos').replaceChildren(fato('Preencha os campos marcados', 'A conta aparece assim que ' + nomes + ' ' + plural(ruins.length, 'estiver certo', 'estiverem certos') + '.'));
    $('r-msg').textContent = 'Preencha: ' + nomes + '.';
    $('copiar').disabled = true;
    $('abrir-whats').hidden = true;
    $('copiar-status').className = 'aviso-linha alerta';
    $('copiar-status').textContent = 'A mensagem aparece quando a conta estiver completa.';
    $('r-anuncio').textContent = 'Falta preencher: ' + nomes + '.';
    salvarRascunho();
    return;
  }

  em.textContent = real(r.econMes);
  em.className = 'grande ' + (r.econMes >= 0 ? 'pos' : 'neg');
  barra.textContent = real(r.econMes) + ' por mês';
  barra.className = r.econMes >= 0 ? 'pos' : 'neg';
  $('r-econ-ano').textContent = real(r.econAno) + ' no ano';
  $('r-hoje-mes').textContent = real(r.hojeMes);
  $('r-hoje-loja').textContent = real(r.hojeLoja) + ' por loja';
  $('r-pz-mes').textContent = real(r.pzMes);
  $('r-pz-loja').textContent = real(r.pzLoja) + ' por loja';
  $('r-anuncio').textContent = 'Economia de ' + real(r.econMes) + ' por mês, ' + real(r.econAno) + ' no ano.';

  if (r.econMes < 0) {
    selo.hidden = false;
    selo.className = 'selo critico so-vendedor';
    selo.textContent = 'Neste cenário o Prazzo custa ' + real(-r.econMes) + ' a mais por mês';
  } else if (r.temMeta) {
    selo.hidden = false;
    if (r.bateMeta) {
      selo.className = 'selo ok so-vendedor';
      selo.textContent = (r.econMes > r.meta ? 'Acima da meta de ' : 'Bate a meta de ') + real(r.meta) + ' por mês';
    } else {
      selo.className = 'selo aviso so-vendedor';
      selo.textContent = 'Faltam ' + real(r.faltaMeta) + ' para a meta de ' + real(r.meta) + ' por mês';
      if (r.etqParaMeta != null) {
        dica.hidden = false;
        dica.textContent = 'A meta chega com ' + fmtInt.format(r.etqParaMeta) + ' etiquetas por mês em cada loja, com estes preços.';
      }
    }
  }

  // Passo a passo: por loja, vezes as lojas, vezes 12.
  const passos = [
    li('Hoje, por loja', fmtInt.format(r.etq) + ' × ' + realEtq(r.custoHoje) + (r.sistemaHoje ? ' + ' + real(r.sistemaHoje) + ' de sistema' : '') + ' = ' + real(r.hojeLoja)),
    li('Com o Prazzo, por loja', fmtInt.format(r.etq) + ' × ' + realEtq(r.custoPrazzo) + ' + ' + real(r.mensalidade) + ' de mensalidade = ' + real(r.pzLoja)),
    li('Economia por loja', real(r.hojeLoja) + ' − ' + real(r.pzLoja) + ' = ' + real(r.econLoja)),
    li('Vezes as lojas', real(r.econLoja) + ' × ' + r.lojas + ' = ' + real(r.econMes) + ' por mês', true),
    li('Vezes 12 meses', real(r.econMes) + ' × 12 = ' + real(r.econAno) + ' no ano', true),
  ];
  if (r.invest > 0) passos.push(li('Menos as impressoras (uma vez)', real(r.econAno) + ' − ' + real(r.invest) + ' = ' + real(r.sobraAno) + ' no 1º ano', true));
  $('r-conta').replaceChildren(...passos);

  // Em 1 ano.
  const itens = [];
  if (r.econMes > 0) {
    if (r.sobraAno > 0) {
      itens.push(fato('O Prazzo se paga e ainda sobra',
        'Com a etiqueta de hoje, ' + (umaLoja ? 'a loja gastaria ' : 'as ' + lojasTxt + ' gastariam ') + real(r.hojeAno) +
        ' no ano. Com o Prazzo, o ano todo (mensalidade, etiqueta térmica' + (r.invest > 0 ? ' e impressoras' : '') + ') sai ' +
        real(cent(r.pzAno + r.invest)) + '. Sobram ' + real(r.sobraAno) + '.', true));
    }
    if (r.invest > 0) {
      itens.push(r.sobraAno >= 0
        ? fato('Paga as impressoras em ' + prazo(r.payback), 'A economia cobre os ' + real(r.invest) + ' das impressoras dentro do primeiro ano.')
        : fato('As impressoras voltam em ' + prazo(r.payback), 'Em 12 meses a economia cobre ' + real(r.econAno) + ' dos ' + real(r.invest) + ' das impressoras.'));
    }
    if (r.etqSobra != null && r.mesesEtq != null && r.mesesEtq >= 1) {
      itens.push(fato('Sobra etiqueta',
        'Os ' + real(r.sobraAno) + ' que sobram compram ' + fmtInt.format(r.etqSobra) + ' etiquetas térmicas: o consumo ' + das + ' por ' + tempoEtiquetas(r.mesesEtq) + '.'));
    }
  } else {
    itens.push(fato('Sem economia neste cenário', 'Com estes números, o custo com o Prazzo não fica abaixo do de hoje. Confira o consumo e o preço que ele paga por etiqueta.'));
  }
  if (r.descontoAno > 0) {
    itens.push(fato('Valor por ser indicação' + (e.indicador ? ' de ' + e.indicador : ''),
      real(r.mensalidade) + ' por loja em vez de ' + real(r.tabela) + ': ' + real(r.descontoAno) + ' a menos no ano' + (umaLoja ? '.' : ', ' + nas + '.')));
  }
  $('r-fatos').replaceChildren(...itens);

  // Mensagem.
  const msg = montarMensagem(e, r);
  $('r-msg').textContent = msg;
  const w = numeroWhats(e.whats);
  $('abrir-whats').href = 'https://wa.me/' + w.destino + '?text=' + encodeURIComponent(msg);
  $('abrir-whats').hidden = exemplo;
  $('copiar').disabled = exemplo;
  const st = $('copiar-status');
  if (exemplo) {
    st.className = 'aviso-linha alerta';
    st.textContent = 'Troque os valores de exemplo pelos do interessado antes de mandar.';
  } else if (w.invalido) {
    st.className = 'aviso-linha alerta';
    st.textContent = 'Número de WhatsApp não reconhecido: o WhatsApp abre para você escolher o contato.';
  } else if (st.dataset.copiado !== '1') {
    st.className = 'aviso-linha';
    st.textContent = r.econMes > 0 ? '' : 'Sem economia neste cenário: a mensagem vai sem a conta.';
  }
  salvarRascunho();
}

// ---------- Rascunho e preferências neste navegador (só conveniência) ----------
const CHAVE_RASCUNHO = 'prazzo-calc-rascunho';
function salvarRascunho() {
  try {
    if (!guarda) return;
    const v = {};
    for (const c of CAMPOS) v[c] = $(c).value;
    v.aplicarIndicacao = $('aplicarIndicacao').checked;
    guarda.setItem(CHAVE_RASCUNHO, JSON.stringify({ ...v, idAtual, statusAtual, exemplo, apresentando: document.body.classList.contains('apresentando') }));
  } catch {
    // Sem armazenamento (ou cheio): segue sem rascunho.
  }
}
function lerRascunho() {
  try {
    const salvo = guarda ? JSON.parse(guarda.getItem(CHAVE_RASCUNHO) || 'null') : null;
    return salvo && typeof salvo === 'object' && !Array.isArray(salvo) ? salvo : null;
  } catch {
    return null;
  }
}
function marcarExemplo(sim) {
  exemplo = sim;
  $('selo-exemplo').hidden = !sim;
}
function apresentar(sim) {
  document.body.classList.toggle('apresentando', sim);
  $('apresentar').setAttribute('aria-pressed', sim ? 'true' : 'false');
  $('apresentar').textContent = sim ? 'Voltar ao modo vendedor' : 'Mostrar ao cliente';
}

// ---------- Eventos ----------
const ACESSORIOS = ['etqDia', 'diasMes', 'hojeRoloPreco', 'hojeRoloQtd', 'pzRoloPreco', 'pzRoloQtd'];
$('form').addEventListener('input', (ev) => {
  const id = ev.target && ev.target.id;
  if (ACESSORIOS.includes(id)) return;
  if (!['vendedor', 'obs', 'whats', 'meta'].includes(id)) marcarExemplo(false);
  $('copiar-status').dataset.copiado = '';
  desenhar();
});
$('form').addEventListener('change', (ev) => { if (ev.target && ev.target.id === 'aplicarIndicacao') desenhar(); });
$('form').addEventListener('submit', (ev) => ev.preventDefault());

document.querySelectorAll('[data-usar-rolo]').forEach((b) => b.addEventListener('click', () => {
  const lado = b.dataset.usarRolo;
  const preco = lerNumero($(lado === 'hoje' ? 'hojeRoloPreco' : 'pzRoloPreco').value);
  const qtd = lerNumero($(lado === 'hoje' ? 'hojeRoloQtd' : 'pzRoloQtd').value);
  const alvo = $(lado === 'hoje' ? 'custoHoje' : 'custoPrazzo');
  if (!(preco > 0 && qtd > 0)) { $(lado === 'hoje' ? 'hojeRoloPreco' : 'pzRoloPreco').focus(); return; }
  alvo.value = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(preco / qtd);
  marcarExemplo(false);
  desenhar();
}));
$('usar-dia').addEventListener('click', () => {
  const dia = lerNumero($('etqDia').value);
  const dias = lerNumero($('diasMes').value);
  if (!(dia > 0 && dias > 0)) { $('etqDia').focus(); return; }
  $('etq').value = fmtInt.format(Math.round(dia * dias));
  marcarExemplo(false);
  desenhar();
});

$('copiar').addEventListener('click', () => {
  const texto = $('r-msg').textContent;
  const st = $('copiar-status');
  const ok = () => { st.className = 'aviso-linha'; st.dataset.copiado = '1'; st.textContent = 'Mensagem copiada. Cole no WhatsApp do interessado.'; };
  const falhou = () => {
    const sel = window.getSelection();
    const faixa = document.createRange();
    faixa.selectNodeContents($('r-msg'));
    sel.removeAllRanges();
    sel.addRange(faixa);
    st.className = 'aviso-linha';
    st.dataset.copiado = '1';
    st.textContent = 'Não deu para copiar sozinho: o texto ficou selecionado. Toque e segure para copiar (no computador, Ctrl+C).';
  };
  try { navigator.clipboard.writeText(texto).then(ok, falhou); } catch { falhou(); }
});

$('apresentar').addEventListener('click', () => {
  apresentar(!document.body.classList.contains('apresentando'));
  salvarRascunho();
});

$('novo').addEventListener('click', () => {
  idAtual = null;
  statusAtual = 'novo';
  // Mantém quem indicou e o seu nome: é comum o mesmo padrinho indicar vários interessados.
  escreverFormulario({ ...PADRAO, indicador: $('indicador').value });
  marcarExemplo(true);
  $('salvar').textContent = 'Salvar interessado';
  $('salvar-status').textContent = '';
  desenhar();
  $('nome').focus();
});

// ---------- Começo: rascunho deste navegador ou o exemplo ----------
const rascunho = lerRascunho();
if (rascunho) {
  for (const c of CAMPOS) if (typeof rascunho[c] === 'string') $(c).value = rascunho[c];
  $('aplicarIndicacao').checked = rascunho.aplicarIndicacao !== false;
  idAtual = typeof rascunho.idAtual === 'string' ? rascunho.idAtual : null;
  statusAtual = statusDe({ status: rascunho.statusAtual });
  marcarExemplo(rascunho.exemplo !== false);
  apresentar(rascunho.apresentando === true);
  if (idAtual) $('salvar').textContent = 'Atualizar interessado';
} else {
  marcarExemplo(true);
}
desenhar();

// ---------- Lista de interessados (neste aparelho) ----------
// Sem login, não há onde guardar na nuvem: a lista fica no localStorage deste
// navegador. Cada mudança relê a lista guardada antes de gravar, porque outra aba
// aberta da calculadora pode ter salvo alguém nesse meio-tempo.
let registros = [];
/** true: a lista vem deste aparelho e volta para ele; false: vale só enquanto a página estiver aberta. */
let listaGuardada = false;
let confirmando = null;
let filtro = 'todos';

const dataCurta = (iso) => {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';
};

function carregarLista() {
  const { ok, itens } = lerInteressados(guarda);
  listaGuardada = ok;
  if (ok) registros = itens;
  const aviso = $('aviso-lista');
  aviso.hidden = ok;
  if (!ok) {
    aviso.textContent = guarda
      ? 'Não deu para ler a lista guardada neste navegador. Para não apagar nada, o que você salvar agora vale só enquanto esta página estiver aberta: baixe a lista (CSV) antes de fechar.'
      : 'Este navegador não está deixando guardar dados (aba anônima ou armazenamento bloqueado): a lista vale só enquanto esta página estiver aberta. Baixe a lista (CSV) antes de fechar.';
  }
}

/** Erro com um código nosso (ex.: lista cheia), para o aviso certo. */
function erroLista(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

/**
 * Aplica uma mudança na lista mais recente e grava. Se o navegador recusar a
 * gravação (cheio, bloqueado), lança o erro e a lista da tela fica como estava.
 * Se a lista guardada deixou de ser legível depois que a página abriu (outra
 * aba, de uma versão mais nova, gravou noutro formato e o aviso "storage" não
 * chegou), a página passa para o modo só na memória, com o aviso, e não grava
 * por cima: a mudança vale na tela até fechar.
 */
function mudarLista(mudanca) {
  if (listaGuardada) {
    const { ok, itens } = lerInteressados(guarda);
    if (ok) registros = itens;
    else carregarLista();
  }
  const nova = ordenarInteressados(mudanca(registros.slice()));
  if (listaGuardada) gravarInteressados(guarda, nova);
  registros = nova;
}

function vazio(titulo, texto) {
  const v = document.createElement('div');
  v.className = 'lista-vazia';
  const s = document.createElement('strong');
  s.textContent = titulo;
  const p = document.createElement('p');
  p.textContent = texto;
  v.append(s, p);
  return v;
}

function desenharLista() {
  const lista = $('lista');
  const resumo = $('resumo');
  const filtros = $('filtros');
  $('baixar-csv').disabled = !registros.length;
  if (!registros.length) {
    lista.replaceChildren(vazio('Nenhum interessado salvo ainda',
      'Faça a conta de um interessado acima e toque em Salvar interessado. Ele aparece aqui com a economia, a mensalidade e o andamento da venda.'));
    resumo.replaceChildren();
    filtros.replaceChildren();
    return;
  }

  // Resumo: em negociação e fechados (com a mensalidade que entra), lojas e economia mapeada.
  let negN = 0, negMens = 0, fechN = 0, fechMens = 0, lojas = 0, econAno = 0;
  const porStatus = {};
  for (const { d } of registros) {
    const st = statusDe(d);
    porStatus[st] = (porStatus[st] || 0) + 1;
    if (st === 'perdido') continue;
    lojas += numero(d.lojas);
    if (numero(d.econAno) > 0) econAno += numero(d.econAno);
    if (st === 'fechado') { fechN += 1; fechMens += mensalidadeDe(d); } else { negN += 1; negMens += mensalidadeDe(d); }
  }
  const chip = (forte, resto) => {
    const s = document.createElement('span');
    const b = document.createElement('b');
    b.textContent = forte;
    s.append(b, document.createTextNode(' ' + resto));
    return s;
  };
  resumo.replaceChildren(
    chip(fmtInt.format(negN), 'em negociação · ' + real(negMens) + '/mês'),
    chip(fmtInt.format(fechN), plural(fechN, 'fechado', 'fechados') + ' · ' + real(fechMens) + '/mês'),
    chip(fmtInt.format(lojas), plural(lojas, 'loja', 'lojas')),
    chip(real(econAno), 'de economia por ano para os clientes'),
  );

  // Filtros por andamento, com a contagem de cada um.
  const botoes = [['todos', 'Todos', registros.length]].concat(STATUS.map(([v, t]) => [v, t, porStatus[v] || 0]));
  filtros.replaceChildren(...botoes.map(([v, t, n]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = t + ' (' + n + ')';
    b.setAttribute('aria-pressed', filtro === v ? 'true' : 'false');
    b.addEventListener('click', () => { filtro = v; desenharLista(); });
    return b;
  }));

  const visiveis = registros.filter(({ d }) => filtro === 'todos' || statusDe(d) === filtro);
  if (!visiveis.length) {
    lista.replaceChildren(vazio('Nenhum interessado nesta etapa', 'Escolha outro filtro acima para ver os demais.'));
    return;
  }

  const cab = document.createElement('div');
  cab.className = 'linha cabecalho';
  for (const t of ['Interessado', 'Lojas', 'Economia/mês', 'Mensalidade', 'Andamento', '']) {
    const s = document.createElement('span');
    s.textContent = t;
    cab.append(s);
  }
  const linhas = [cab];
  for (const { id, d } of visiveis) {
    const linha = document.createElement('div');
    linha.className = 'linha';

    const nome = document.createElement('div');
    nome.className = 'nome-cel';
    const n = document.createElement('span');
    n.className = 'nome';
    n.textContent = d.nome || 'Sem nome';
    nome.append(n);
    const partes = [];
    if (d.contato) partes.push(d.contato);
    if (d.indicador) partes.push('indicação de ' + d.indicador);
    const quando = dataCurta(d.atualizadoEm);
    if (quando) partes.push('atualizado em ' + quando);
    if (partes.length) {
      const sub = document.createElement('span');
      sub.className = 'sub';
      sub.textContent = partes.join(' · ');
      nome.append(sub);
    }
    if (d.obs) {
      const prox = document.createElement('span');
      prox.className = 'sub';
      prox.textContent = 'Próximo passo: ' + d.obs;
      nome.append(prox);
    }

    const cel = (rot, texto, classe) => {
      const c = document.createElement('div');
      const r = document.createElement('span');
      r.className = 'rot-mobile';
      r.textContent = rot;
      const v = document.createElement('span');
      v.className = 'val' + (classe ? ' ' + classe : '');
      v.textContent = texto;
      c.append(r, v);
      return c;
    };
    const em = numero(d.econMes);

    const stCel = document.createElement('div');
    stCel.className = 'status-cel';
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Andamento de ' + (d.nome || 'interessado'));
    sel.dataset.id = id;
    for (const [v, t] of STATUS) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = t;
      if (statusDe(d) === v) o.selected = true;
      sel.append(o);
    }
    sel.addEventListener('change', () => {
      try {
        mudarLista((itens) => itens.map((x) => (x.id === id ? { id, d: { ...x.d, status: sel.value, atualizadoEm: new Date().toISOString() } } : x)));
        if (id === idAtual) { statusAtual = sel.value; salvarRascunho(); }
      } catch (err) {
        avisarErro(err);
      }
      desenharLista();
      // A lista foi redesenhada (o mais recente sobe): o foco volta para o andamento que a pessoa mexeu.
      const volta = [...document.querySelectorAll('#lista select')].find((s) => s.dataset.id === id);
      if (volta) volta.focus();
    });
    stCel.append(sel);

    const acoes = document.createElement('div');
    acoes.className = 'acoes-linha';
    if (confirmando === id) {
      const pergunta = document.createElement('span');
      pergunta.className = 'sub';
      pergunta.textContent = 'Excluir este interessado?';
      const sim = document.createElement('button');
      sim.type = 'button';
      sim.className = 'mini perigo';
      sim.textContent = 'Excluir';
      sim.addEventListener('click', () => {
        confirmando = null;
        try {
          mudarLista((itens) => itens.filter((x) => x.id !== id));
          if (id === idAtual) { idAtual = null; $('salvar').textContent = 'Salvar interessado'; salvarRascunho(); }
        } catch (err) {
          avisarErro(err);
        }
        desenharLista();
      });
      const nao = document.createElement('button');
      nao.type = 'button';
      nao.className = 'mini';
      nao.textContent = 'Cancelar';
      nao.addEventListener('click', () => { confirmando = null; desenharLista(); });
      acoes.append(pergunta, sim, nao);
    } else {
      const abrir = document.createElement('button');
      abrir.type = 'button';
      abrir.className = 'mini';
      abrir.textContent = 'Abrir';
      abrir.addEventListener('click', () => abrirRegistro(id, d));
      const excluir = document.createElement('button');
      excluir.type = 'button';
      excluir.className = 'mini perigo';
      excluir.textContent = 'Excluir';
      excluir.addEventListener('click', () => { confirmando = id; desenharLista(); });
      acoes.append(abrir, excluir);
    }

    linha.append(
      nome,
      cel('Lojas', fmtInt.format(numero(d.lojas))),
      cel('Economia/mês', real(em), em >= 0 ? 'pos' : 'neg'),
      cel('Mensalidade', real(mensalidadeDe(d)) + '/mês'),
      stCel,
      acoes,
    );
    linhas.push(linha);
  }
  lista.replaceChildren(...linhas);
}

function abrirRegistro(id, d) {
  idAtual = id;
  statusAtual = statusDe(d);
  escreverFormulario({
    nome: d.nome || '', contato: d.contato || '', whats: d.whats || '', indicador: d.indicador || '', obs: d.obs || '',
    lojas: numero(d.lojas), etq: numero(d.etq), custoHoje: numero(d.custoHoje), sistemaHoje: numero(d.sistemaHoje),
    tabela: numero(d.tabela), condicao: numero(d.condicao), custoPrazzo: numero(d.custoPrazzo),
    invest: numero(d.invest), meta: numero(d.meta), aplicarIndicacao: d.aplicarIndicacao !== false,
  });
  marcarExemplo(false);
  $('salvar').textContent = 'Atualizar interessado';
  $('salvar-status').className = 'status-salvar';
  $('salvar-status').textContent = 'Editando ' + (d.nome || 'interessado') + '. Ajuste os números e toque em Atualizar.';
  desenhar();
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function avisarErro(err) {
  const st = $('salvar-status');
  st.className = 'status-salvar erro';
  const code = err && err.code;
  const cheio = err && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014);
  st.textContent = code === 'limite'
    ? 'A lista chegou ao limite de ' + fmtInt.format(LIMITE_LISTA) + ' interessados. Exclua interessados antigos para salvar novos.'
    : cheio
      ? 'O espaço deste navegador acabou. Baixe a lista (CSV) e exclua interessados antigos para salvar novos.'
      : 'Não deu para guardar neste navegador agora. Tente de novo; se continuar, baixe a lista (CSV) para não perder nada.';
}

$('salvar').addEventListener('click', () => {
  const e = lerFormulario();
  const st = $('salvar-status');
  if (!e.nome) {
    st.className = 'status-salvar erro';
    st.textContent = 'Dê um nome ao interessado para salvar.';
    $('nome').focus();
    return;
  }
  const ruins = camposRuins(e);
  if (ruins.length) {
    st.className = 'status-salvar erro';
    st.textContent = 'Corrija os campos marcados antes de salvar.';
    $(ruins[0]).focus();
    return;
  }
  const r = calcular(e);
  const agora = new Date().toISOString();
  const dados = {
    nome: e.nome, contato: e.contato, whats: e.whats, indicador: e.indicador, obs: e.obs,
    lojas: r.lojas, etq: r.etq, custoHoje: r.custoHoje, sistemaHoje: r.sistemaHoje,
    tabela: r.tabela, condicao: r.condicao, aplicarIndicacao: e.aplicarIndicacao, custoPrazzo: r.custoPrazzo,
    invest: r.invest, meta: r.meta, econMes: r.econMes, econAno: r.econAno,
    status: statusAtual, atualizadoEm: agora,
  };
  try {
    let atualizou = false;
    const id = idAtual || novoId();
    mudarLista((itens) => {
      const atual = itens.find((x) => x.id === id);
      atualizou = Boolean(atual);
      if (atual) return itens.map((x) => (x.id === id ? { id, d: { ...dados, criadoEm: x.d.criadoEm || agora } } : x));
      // Interessado novo (ou um que estava aberto aqui e outra aba excluiu: volta para a lista).
      if (itens.length >= LIMITE_LISTA) throw erroLista('limite');
      return [{ id, d: { ...dados, criadoEm: agora } }, ...itens];
    });
    idAtual = id;
    $('salvar').textContent = 'Atualizar interessado';
    st.className = 'status-salvar ok';
    st.textContent = e.nome + (atualizou ? ' atualizado na lista.' : ' salvo na lista.');
    salvarRascunho();
  } catch (err) {
    avisarErro(err);
  }
  desenharLista();
});

// Baixar a lista: o arquivo é montado aqui mesmo, no navegador (sem servidor).
$('baixar-csv').addEventListener('click', () => {
  if (!registros.length) return;
  const arquivo = new Blob([csvInteressados(registros)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivoCsv();
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  // Alguns navegadores ainda leem o endereço logo depois do clique: libera só mais tarde.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
});

// Outra aba desta calculadora mexeu na lista: mostra a lista nova aqui também.
window.addEventListener('storage', (ev) => {
  if (!listaGuardada || (ev.key !== CHAVE_LISTA && ev.key !== null)) return;
  carregarLista();
  if (listaGuardada && idAtual && !registros.some((x) => x.id === idAtual)) {
    idAtual = null;
    $('salvar').textContent = 'Salvar interessado';
    salvarRascunho();
  }
  desenharLista();
});

// Lista só na memória (navegador sem armazenamento): avisa antes de fechar com interessados salvos.
window.addEventListener('beforeunload', (ev) => {
  if (listaGuardada || !registros.length) return;
  ev.preventDefault();
  ev.returnValue = '';
});

carregarLista();
// O rascunho aponta para alguém que não está mais na lista (excluído em outra aba): volta a ser cálculo novo.
if (listaGuardada && idAtual && !registros.some((x) => x.id === idAtual)) {
  idAtual = null;
  $('salvar').textContent = 'Salvar interessado';
  salvarRascunho();
}
desenharLista();
