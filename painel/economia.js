// "Quanto você economiza com o Prazzo" (economia.html): a tela da calculadora do
// cliente. A conta e a mensagem do WhatsApp ficam em economia-logica.js (que usa
// a conta da calculadora do vendedor), conferidas em tests/economia.test.js.
//
// Página pública do site: abre em qualquer navegador, sem login e sem nuvem, e
// não coleta nada. A única coisa guardada são os números do último cálculo,
// neste navegador, para a pessoa achar a conta dela ao voltar. O acesso ao
// localStorage passa por try/catch: numa aba anônima ou com o armazenamento
// bloqueado o simples acesso lança erro, e a página tem de funcionar assim mesmo.
//
// Sem JavaScript, o HTML mostra só o aviso, o formulário e o botão do WhatsApp: o
// resultado, a conta e a barra começam escondidos e são revelados aqui (estado()).
import { fmtInt, fmtUm, lerNumero, real, realEtq } from './calculadora-logica.js';
import {
  juntarLista, linkWhats, lojasTexto, MENSALIDADE, mensagemCliente, notaEquilibrio, recadoSemEconomia, simular,
} from './economia-logica.js';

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
const NUMEROS = ['lojas', 'etqDia', 'custoHoje', 'dias', 'custoPrazzo', 'sistemaHoje'];
const ACESSORIOS = ['roloPreco', 'roloQtd'];
const ROTULOS = {
  lojas: 'lojas', etqDia: 'etiquetas por dia', custoHoje: 'preço da etiqueta', dias: 'dias abertos no mês',
  custoPrazzo: 'etiqueta térmica (em Ajustes)', sistemaHoje: 'sistema de hoje (em Ajustes)',
};
const NOS_AJUSTES = ['custoPrazzo', 'sistemaHoje'];
let exemplo = true;

function lerFormulario() {
  const e = {};
  for (const c of NUMEROS) e[c] = lerNumero($(c).value);
  return e;
}

/** Campos sem um número que sirva para a conta (marcados em vermelho). */
function camposRuins(e) {
  const ruins = [];
  for (const c of NUMEROS) {
    const vazio = !$(c).value.trim();
    const v = e[c];
    let ruim = !Number.isFinite(v) || v < 0;
    if (!ruim && c !== 'sistemaHoje' && vazio) ruim = true;
    // Lojas e dias abertos são contados inteiros ("26,5 dias" não existe).
    if (!ruim && c === 'lojas') ruim = v < 1 || !Number.isInteger(v);
    if (!ruim && c === 'etqDia') ruim = v <= 0;
    if (!ruim && c === 'dias') ruim = v < 1 || v > 31 || !Number.isInteger(v);
    $(c).setAttribute('aria-invalid', ruim ? 'true' : 'false');
    if (ruim) ruins.push(c);
  }
  return ruins;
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

/** Os dois botões "Quero ver funcionando" levam a mesma mensagem. */
function ligarWhats(mensagem) {
  const href = linkWhats(mensagem);
  for (const id of ['quero-ver', 'quero-ver-2']) $(id).href = href;
}

/**
 * A barra presa embaixo no celular. Com economia: "Economia · R$ 620,10 por mês ·
 * Ver a conta". Sem economia ou com campo faltando, só um texto: a conta não está
 * na tela, então nada de "Economia" nem "Ver a conta".
 */
function barra(texto, comEconomia) {
  $('barra-econ').hidden = false;
  $('b-rotulo').hidden = !comEconomia;
  $('b-acao').hidden = !comEconomia;
  $('b-econ').textContent = texto;
  $('b-econ').className = comEconomia ? 'pos' : '';
}

function estado(qual) {
  $('r-com-economia').hidden = qual !== 'economia';
  $('r-sem-economia').hidden = qual !== 'sem-economia';
  $('r-falta').hidden = qual !== 'falta';
  $('r-compara').hidden = qual !== 'economia';
  $('cartao-conta').hidden = qual === 'sem-economia';
}

function desenhar() {
  const e = lerFormulario();
  const ruins = camposRuins(e);
  const dica = $('cta-dica');

  if (ruins.length) {
    const nomes = juntarLista(ruins.map((c) => ROTULOS[c]));
    if (ruins.some((c) => NOS_AJUSTES.includes(c))) $('ajustes').open = true;
    estado('falta');
    $('r-falta-texto').textContent = 'Falta preencher: ' + nomes + '.';
    barra('Preencha os campos', false);
    $('r-conta').replaceChildren(li('Falta preencher', nomes));
    $('r-equilibrio').textContent = '';
    ligarWhats(mensagemCliente(null));
    dica.textContent = 'Sem a conta completa, a mensagem vai sem os números.';
    $('r-anuncio').textContent = 'Falta preencher: ' + nomes + '.';
    return;
  }

  const s = simular(e);
  ligarWhats(mensagemCliente(s, { exemplo }));
  dica.textContent = exemplo
    ? 'Coloque os números da sua loja para a mensagem ir com a sua simulação.'
    : 'A mensagem já vai com a sua simulação.';

  if (!s.temEconomia) {
    // Nada de número negativo nem "custa mais": o recado honesto (pela causa) e o mesmo botão.
    const recado = recadoSemEconomia(s);
    estado('sem-economia');
    $('r-sem-rotulo').textContent = recado.rotulo;
    $('r-sem-titulo').textContent = recado.titulo;
    $('r-sem-texto').textContent = recado.texto;
    barra('Veja o resultado', false);
    $('r-conta').replaceChildren();
    $('r-equilibrio').textContent = '';
    $('r-anuncio').textContent = recado.titulo + '. ' + recado.texto;
    guardarNumeros();
    return;
  }

  estado('economia');
  const varias = s.lojas > 1;
  $('r-rotulo').textContent = 'Economia estimada por mês' + (varias ? ' nas ' + lojasTexto(s.lojas) : '');
  $('r-econ-mes').textContent = real(s.econMes);
  $('r-econ-ano').textContent = real(s.econAno) + ' no ano';
  barra(real(s.econMes) + ' por mês', true);
  $('r-hoje-mes').textContent = real(s.hojeMes);
  $('r-hoje-det').textContent = 'por mês' + (varias ? ' nas ' + lojasTexto(s.lojas) : '') + ', com a etiqueta' + (s.sistemaHoje > 0 ? ' e o sistema' : '') + ' de hoje';
  $('r-pz-mes').textContent = real(s.pzMes);
  $('r-pz-det').textContent = 'por mês: mensalidade ' + real(MENSALIDADE) + ' por loja + etiqueta térmica';
  $('r-anuncio').textContent = 'Economia estimada de ' + real(s.econMes) + ' por mês, ' + real(s.econAno) + ' no ano.';

  // Passo a passo: etiquetas do mês, por loja, vezes as lojas, vezes 12. O que aparece
  // aqui é o que entrou na conta (com as mesmas casas), e a conta fecha.
  const passos = [
    li('Etiquetas por mês, em cada loja', fmtUm.format(s.etqDia) + ' por dia × ' + fmtInt.format(s.dias) + ' dias ' + (s.etqAproximado ? '≈ ' : '= ') + fmtInt.format(s.etq)),
    li('Hoje, por loja', fmtInt.format(s.etq) + ' × ' + realEtq(s.custoHoje) + (s.sistemaHoje > 0 ? ' + ' + real(s.sistemaHoje) + ' de sistema' : '') + ' = ' + real(s.hojeLoja)),
    li('Com o Prazzo, por loja', fmtInt.format(s.etq) + ' × ' + realEtq(s.custoPrazzo) + ' + ' + real(MENSALIDADE) + ' de mensalidade = ' + real(s.pzLoja)),
    li('Economia por loja', real(s.hojeLoja) + ' − ' + real(s.pzLoja) + ' = ' + real(s.econLoja) + ' por mês', !varias),
  ];
  if (varias) passos.push(li('Vezes as lojas', real(s.econLoja) + ' × ' + fmtInt.format(s.lojas) + ' = ' + real(s.econMes) + ' por mês', true));
  passos.push(li('Vezes 12 meses', real(s.econMes) + ' × 12 = ' + real(s.econAno) + ' no ano', true));
  $('r-conta').replaceChildren(...passos);
  $('r-equilibrio').textContent = notaEquilibrio(s);
  guardarNumeros();
}

// ---------- Os números do último cálculo, neste navegador (só conveniência) ----------
const CHAVE = 'prazzo-economia';
function guardarNumeros() {
  if (exemplo || !guarda) return;
  try {
    const campos = {};
    for (const c of NUMEROS) campos[c] = $(c).value;
    guarda.setItem(CHAVE, JSON.stringify({ versao: 1, campos }));
  } catch {
    // Sem armazenamento (ou cheio): segue sem lembrar.
  }
}
function lerNumerosGuardados() {
  if (!guarda) return null;
  try {
    const salvo = JSON.parse(guarda.getItem(CHAVE) || 'null');
    if (!salvo || typeof salvo !== 'object' || salvo.versao !== 1 || !salvo.campos || typeof salvo.campos !== 'object') return null;
    return salvo.campos;
  } catch {
    return null;
  }
}
function marcarExemplo(sim) {
  exemplo = sim;
  $('selo-exemplo').hidden = !sim;
}

// ---------- Eventos ----------
$('form').addEventListener('input', (ev) => {
  const id = ev.target && ev.target.id;
  if (ACESSORIOS.includes(id)) return;
  marcarExemplo(false);
  desenhar();
});
$('form').addEventListener('submit', (ev) => ev.preventDefault());

$('usar-rolo').addEventListener('click', () => {
  const preco = lerNumero($('roloPreco').value);
  const qtd = lerNumero($('roloQtd').value);
  const st = $('rolo-status');
  if (!(preco > 0 && qtd > 0)) {
    st.className = 'dica alerta';
    st.textContent = 'Coloque o preço do rolo e quantas etiquetas vêm nele.';
    $(preco > 0 ? 'roloQtd' : 'roloPreco').focus();
    return;
  }
  const porEtq = preco / qtd;
  $('custoHoje').value = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(porEtq);
  st.className = 'dica';
  st.textContent = real(preco) + ' ÷ ' + fmtInt.format(qtd) + ' etiquetas = ' + realEtq(porEtq) + ' por etiqueta. Já está na conta.';
  marcarExemplo(false);
  desenhar();
});

// ---------- Começo: os números do último cálculo ou o exemplo ----------
const guardados = lerNumerosGuardados();
if (guardados) {
  for (const c of NUMEROS) if (typeof guardados[c] === 'string') $(c).value = guardados[c].slice(0, 30);
  marcarExemplo(false);
} else {
  marcarExemplo(true);
}
desenhar();
