// Painel do Proprietário (site): os clientes do Prazzo, a assinatura de cada
// um e o suporte.
//
// Entrada: e-mail e senha → eh_dono (quem não é o Proprietário vê "Acesso
// restrito" e sai) → clientes. Sem verificação em duas etapas e sem saída por
// inatividade (decisão do dono, 16/10/2026): a sessão fica guardada neste
// navegador, numa chave só deste painel, até clicar em Sair; ao abrir de novo,
// entra direto. Toda chamada à nuvem passa por proprietario-api.js (lista
// fechada); o servidor confere tudo de novo. As do serviço de e-mail do Prazzo
// (aba E-mail, e o envio dos dados de acesso ao criar um cliente ou redefinir
// o acesso de um master) passam por proprietario-email-api.js (lista fechada,
// mesma origem). Nada de innerHTML: o que vem da nuvem entra sempre como texto.
import { NUVEM_PADRAO } from '../main/nuvem-config.js';
import { dataCompleta, dataHoraDeBrasilia, diaDeBrasilia } from './licenca-site.js';
import { ApiProprietario } from './proprietario-api.js';
import { ApiEmail } from './proprietario-email-api.js';
import {
  alertaLojas, CLIENTE_NUMERO_1, configEmailMudou, conexaoMudou, corpoConfigEmail, descreverEvento, descreverEventoAcesso, descreverPrevia,
  desdeQuando, emailValido, enderecoPermitido, estadoEmail, filtrarClientes, formatarValor, FORMAS_PAGAMENTO, formularioJaEnviado,
  gerarSenhaProvisoria, haQuantoTempo, HISTORICO_DO_CLIENTE, HISTORICO_DOS_ACESSOS, lerValor, novaOperacao, ofertaDeEnvio, ordenarClientes,
  PAPEIS, PORTAS_EMAIL, PROVEDORES_EMAIL, resumoClientes, segurancaDaPorta, situacaoCliente, sugerirPagoAte, talvezGravado, testeValeParaLigar,
  textoAcessoRedefinido, textoBloqueio, textoChave, textoDesdeProprietario, textoEnvioAcesso, textoLojas, textoParaCliente, textoPausa,
  textoSemClientes, textoUltimoTeste, ultimoAcesso, validarConfigEmail, voltaAData,
} from './proprietario-logica.js';
import { ErroPainel, SessaoPainel } from './sessao.js';

// Não roda dentro de outra página (evita sobreposição/clickjacking).
if (window.top !== window.self) {
  document.documentElement.textContent = '';
  throw new Error('Painel do Proprietário aberto dentro de outra página.');
}

/** Endereço próprio do painel (posto pelo gerar-painel.mjs, PRAZZO_URL_PROPRIETARIO): a URL inteira, ou ''. */
const ENDERECO_PROPRIO = (() => {
  const v = document.querySelector('meta[name="prazzo-endereco-proprietario"]')?.getAttribute('content') || '';
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !/\.github\.io$/i.test(u.hostname) ? u.href : '';
  } catch {
    return '';
  }
})();

// Só no endereço próprio (na VPS por padrão; nunca no *.github.io, de origem
// dividida) ou num endereço local de testes. Fora dele: um botão leva até lá.
if (!enderecoPermitido(window.location, ENDERECO_PROPRIO ? new URL(ENDERECO_PROPRIO).origin : '')) {
  document.body.className = 'pagina-proprietario na-entrada';
  document.body.replaceChildren(el('section', { class: 'tela-login', id: 'tela-endereco' },
    el('div', { class: 'cartao-login' },
      el('img', { class: 'login-logo', src: 'prazzo-negativo.svg', alt: 'Prazzo' }),
      el('h1', {}, 'Endereço não liberado'),
      el('p', {}, `Por segurança, o Painel do Proprietário só abre no endereço dele. Este endereço (${window.location.host}${window.location.pathname}) não é o do painel.`),
      ENDERECO_PROPRIO && el('a', { class: 'botao-principal', href: ENDERECO_PROPRIO, rel: 'noopener' }, 'Abrir o Painel do Proprietário'),
      el('a', { class: 'botao-secundario botao-largo', href: './' }, 'Ir para o Painel de Gestão'))));
  throw new Error('Painel do Proprietário fora do endereço próprio.');
}

const $ = (id) => document.getElementById(id);
const DIA_MS = 864e5;
const TELAS = ['tela-login', 'tela-restrito', 'tela-clientes', 'tela-cliente', 'tela-novo', 'tela-criado', 'tela-acessos', 'tela-email'];
const ENTRADA = new Set(['tela-login', 'tela-restrito']);

/** Chave da sessão deste painel (o Painel de Gestão, no mesmo endereço, usa a dele). */
const SESSAO_DO_PROPRIETARIO = 'proprietario-sessao';
const sessao = new SessaoPainel(NUVEM_PADRAO, { nomeGuardado: SESSAO_DO_PROPRIETARIO });
const api = new ApiProprietario(sessao);
// Serviço de e-mail no mesmo endereço do painel (caminho relativo: a CSP continua connect-src 'self').
const apiEmail = new ApiEmail(sessao);
/** Link do instalador do app (posto no HTML pelo gerar-painel.mjs). */
const INSTALADOR = (() => {
  const v = document.querySelector('meta[name="prazzo-instalador"]')?.getAttribute('content') || '';
  return /^https:\/\/\S+$/.test(v) ? v : '';
})();

const tela = { atual: '', clientes: [], filtro: '', busca: '', clienteId: null, criadoId: null, computadores: null, acessos: null };

/** Cria elementos sem innerHTML (todo texto vindo da nuvem entra como texto). */
function el(tag, props = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else if (k === 'checked') n.checked = Boolean(v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) n.append(f instanceof Node ? f : String(f));
  return n;
}

const n = (q, um, varios) => `${q} ${q === 1 ? um : varios}`;

function novoId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function erroEm(id, texto) {
  $(id).textContent = texto || '';
  $(id).hidden = !texto;
}

function aviso(texto) {
  erroEm('aviso', texto);
}

function mensagem(texto) {
  erroEm('mensagem', texto);
}

function mostrar(id) {
  // A senha provisória do cliente novo aparece só na tela "Cliente criado".
  if (tela.atual === 'tela-criado' && id !== 'tela-criado') limparCriado();
  // A senha do servidor de e-mail é só de escrita: digitada e não salva, some ao sair da aba.
  if (tela.atual === 'tela-email' && id !== 'tela-email') $('email-senha').value = '';
  if (tela.atual !== id) {
    aviso('');
    if (!['tela-clientes', 'tela-cliente'].includes(id) || ENTRADA.has(tela.atual)) mensagem('');
  }
  tela.atual = id;
  for (const t of TELAS) $(t).hidden = t !== id;
  $('menu-conta').open = false;
  const entrada = ENTRADA.has(id);
  $('topo').hidden = entrada;
  document.body.classList.toggle('na-entrada', entrada);
  const abaNovo = id === 'tela-novo' || id === 'tela-criado';
  const abaAcessos = id === 'tela-acessos';
  const abaEmail = id === 'tela-email';
  for (const [aba, atual] of [['aba-clientes', !entrada && !abaNovo && !abaAcessos && !abaEmail], ['aba-novo', abaNovo], ['aba-acessos', abaAcessos], ['aba-email', abaEmail]]) {
    if (atual) $(aba).setAttribute('aria-current', 'page');
    else $(aba).removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
}

/** Relógio da nuvem (da última lista de clientes), para "hoje" não depender do relógio do aparelho. */
function agoraServidor() {
  const ms = Date.parse(tela.clientes.find((c) => c?.licenca?.agora)?.licenca?.agora || '');
  return Number.isFinite(ms) ? ms : Date.now();
}

function limparDados() {
  tela.clientes = [];
  tela.clienteId = null;
  tela.criadoId = null;
  tela.computadores = null;
  // Uma leitura que ainda está a caminho (de antes da saída) não desenha mais nada.
  leituraClientes += 1;
  leituraAcessos += 1;
  leituraComputadores += 1;
  tela.filtro = '';
  tela.busca = '';
  $('busca-clientes').value = '';
  $('clientes-corpo').replaceChildren();
  $('clientes-status').textContent = '';
  $('historico-corpo').replaceChildren();
  $('computadores-corpo').replaceChildren();
  $('cliente-ficha').replaceChildren();
  $('cliente-acoes').replaceChildren();
  $('cliente-mensal').replaceChildren();
  $('cliente-sub').textContent = '';
  for (const id of ['conta-historico', 'conta-computadores', 'menu-conta-email', 'conta-inicial', 'topo-sub']) $(id).textContent = '';
  tela.acessos = null;
  $('acessos-lista').replaceChildren();
  $('acessos-historico-corpo').replaceChildren();
  $('acessos-status').textContent = '';
  $('btn-incluir-acesso').hidden = true;
  $('acessos-so-principal').hidden = true;
  desenharClientes();
  limparCriado();
  novo.op = null;
  $('form-novo').reset();
  limparEmail();
}

async function sair(motivo = '') {
  fecharDialogo();
  limparDados();
  // A sessão some daqui na hora; a nuvem é avisada em seguida.
  const saida = sessao.sair();
  mostrar('tela-login');
  erroEm('login-erro', motivo);
  mensagem('');
  await saida;
}
$('btn-sair').addEventListener('click', () => {
  fecharMenuConta();
  sair();
});
for (const b of document.querySelectorAll('[data-sair]')) b.addEventListener('click', () => sair());
$('btn-restrito-voltar').addEventListener('click', () => sair());

// ---------- Menu da conta (tema, trocar senha, sair) ----------

/** Fecha o menu da conta; com devolverFoco, o foco volta para o botão "Conta" (e não some com o menu). */
function fecharMenuConta(devolverFoco = false) {
  if (!$('menu-conta').open) return;
  $('menu-conta').open = false;
  if (devolverFoco) $('btn-conta').focus();
}
// Clique fora fecha; o clique no tema (dentro do menu) não, para a pessoa ver o tema trocar.
document.addEventListener('click', (ev) => {
  if ($('menu-conta').open && !$('menu-conta').contains(ev.target)) fecharMenuConta();
});
$('menu-conta').addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && $('menu-conta').open) {
    ev.stopPropagation();
    fecharMenuConta(true);
  }
});
// O foco saiu do menu pelo teclado (Tab): fecha, para ele não ficar aberto por cima da página.
$('menu-conta').addEventListener('focusout', (ev) => {
  if ($('menu-conta').open && ev.relatedTarget && !$('menu-conta').contains(ev.relatedTarget)) fecharMenuConta();
});

/**
 * Erros que mudam de tela. Devolve true se tratou:
 * sessão expirada ou desativada → entrada; quem não é o Proprietário → acesso restrito.
 */
function tratarErro(e) {
  if (e?.status === 401 || e?.status === 403) {
    fecharDialogo();
    limparDados();
    mostrar('tela-login');
    erroEm('login-erro', e.message);
    return true;
  }
  if (e?.restrito) {
    fecharDialogo();
    limparDados();
    sessao.sair().catch(() => {});
    mostrar('tela-restrito');
    return true;
  }
  return false;
}

// ---------- Entrada ----------

$('form-login').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const botao = $('btn-entrar');
  erroEm('login-erro', '');
  botao.disabled = true;
  botao.textContent = 'Entrando…';
  try {
    // Fica guardada neste navegador até Sair (sem "manter conectado" para escolher).
    await sessao.entrar($('login-email').value, $('login-senha').value, true);
    $('login-senha').value = '';
    await aposEntrar();
  } catch (e) {
    erroEm('login-erro', e.message);
  } finally {
    botao.disabled = false;
    botao.textContent = 'Entrar';
  }
});

async function aposEntrar() {
  let dono;
  try {
    dono = await api.ehDono();
  } catch (e) {
    if (tratarErro(e)) return;
    mostrar('tela-login');
    erroEm('login-erro', e.message);
    return;
  }
  if (!dono) {
    // Nada fica aberto com a conta de quem não é o Proprietário.
    await sessao.sair();
    mostrar('tela-restrito');
    return;
  }
  await abrirClientes();
}

// ---------- Clientes ----------

async function abrirClientes() {
  const email = api.email();
  $('topo-sub').textContent = email;
  $('menu-conta-email').textContent = email;
  $('conta-inicial').textContent = (email[0] || '?').toUpperCase();
  mostrar('tela-clientes');
  desenharClientes();
  await carregarClientes();
}

$('aba-clientes').addEventListener('click', () => {
  mostrar('tela-clientes');
  desenharClientes();
  carregarClientes();
});
$('btn-atualizar').addEventListener('click', () => carregarClientes());
$('btn-voltar-clientes').addEventListener('click', () => {
  mostrar('tela-clientes');
  desenharClientes();
});

/** Número da última leitura dos clientes: uma resposta mais antiga que chegue depois é descartada. */
let leituraClientes = 0;

async function carregarClientes() {
  // Ex.: um "Atualizar" antigo que responde DEPOIS da releitura de um pagamento não volta com dados velhos.
  const minha = ++leituraClientes;
  $('clientes-status').textContent = 'Carregando os clientes…';
  try {
    const lista = await api.listarClientes();
    if (minha !== leituraClientes || !sessao.logado) return false;
    tela.clientes = Array.isArray(lista) ? lista : [];
    const hora = dataHoraDeBrasilia(agoraServidor()).slice(-5);
    $('clientes-status').textContent = `${n(tela.clientes.length, 'cliente', 'clientes')} · atualizado às ${hora}`;
    desenharClientes();
    if (tela.atual === 'tela-cliente') desenharCliente();
    return true;
  } catch (e) {
    if (tratarErro(e)) return false;
    if (minha !== leituraClientes) return false;
    $('clientes-status').textContent = e.message;
    return false;
  }
}

// Os cartões do resumo e o chip "Precisa de atenção" são UM filtro só (tocar de novo no ativo volta a "Todos").
for (const b of document.querySelectorAll('#tela-clientes [data-filtro]')) {
  b.addEventListener('click', () => {
    tela.filtro = b.dataset.filtro && b.dataset.filtro === tela.filtro ? '' : b.dataset.filtro;
    desenharClientes();
  });
}
// A busca vale por cima do filtro; só o corpo da tabela é redesenhado (o foco fica no campo).
$('busca-clientes').addEventListener('input', () => {
  tela.busca = $('busca-clientes').value;
  desenharClientes();
});

/** Célula com rótulo (no celular, a tabela vira cartões e o rótulo aparece ao lado). */
const td = (rotulo, conteudo, classe = '') => el('td', { 'data-rotulo': rotulo, class: classe || null }, conteudo);
/**
 * Célula de histórico: vazia, ganha a classe "vazia" e some no celular (nada de linhas
 * em branco em cada cartão). No computador, todas as colunas continuam no lugar.
 */
const tdOpcional = (rotulo, v, classe = '') => td(rotulo, v, `${classe}${v ? '' : ' vazia'}`.trim());

function celulaBloqueio(l) {
  if (l.estado === 'consulta') {
    return l.motivo === 'suspensa' ? `suspenso desde ${dataCompleta(l.suspensaEm)}` : l.bloqueadoDesde ? `bloqueado desde ${dataCompleta(l.bloqueadoDesde)}` : 'bloqueado';
  }
  if (l.semVencimento) return '—';
  return textoBloqueio(l.bloqueiaEm) || '—';
}

function desenharClientes() {
  const carregou = tela.clientes.length > 0;
  const r = resumoClientes(tela.clientes);
  const numero = (q) => (carregou ? String(q) : '—');
  $('resumo-todos').textContent = numero(r.total);
  $('resumo-em-dia').textContent = numero(r.em_dia);
  $('resumo-vencendo').textContent = numero(r.vencendo);
  $('resumo-atrasados').textContent = numero(r.atrasado);
  $('resumo-consulta').textContent = numero(r.consulta);
  $('resumo-receita').textContent = carregou ? formatarValor(r.receita) : '—';
  // "com vencimento": a receita deixa de fora quem está sem vencimento (e em consulta), mesmo com
  // mensalidade na lista; o cartão diz isso (e a dica dele, a regra inteira) para o número bater com a lista.
  $('resumo-receita-sub').textContent = carregou
    ? `${n(r.receitaClientes, 'cliente com vencimento', 'clientes com vencimento')}${r.emAtraso ? ` · ${formatarValor(r.emAtraso)} em atraso` : ''}`
    : '';
  $('conta-atencao').textContent = r.atencao ? String(r.atencao) : '';
  for (const b of document.querySelectorAll('#tela-clientes [data-filtro]')) {
    const ativo = b.dataset.filtro === tela.filtro;
    b.classList.toggle('ativo', ativo);
    b.setAttribute('aria-pressed', String(ativo));
  }
  const lista = ordenarClientes(filtrarClientes(tela.clientes, { filtro: tela.filtro, busca: tela.busca }));
  const agora = agoraServidor();
  $('clientes-corpo').replaceChildren(...lista.map((c) => linhaCliente(c, agora)));
  if (!lista.length && carregou) {
    $('clientes-corpo').append(el('tr', {}, el('td', { colspan: '6', class: 'vazio-tabela' }, textoSemClientes(tela.filtro, tela.busca))));
  }
}

/** Uma linha da lista: o essencial (o resto fica na ficha do cliente). */
function linhaCliente(c, agora) {
  const l = c.licenca || {};
  const s = situacaoCliente(l);
  const lojas = textoLojas(c);
  const desde = desdeQuando(l);
  const etiqueta = haQuantoTempo(c.ultimaEtiqueta, agora);
  return el('tr', {
    dataset: { cliente: c.id },
    // A linha inteira abre o cliente (o botão do nome continua sendo o caminho pelo teclado);
    // texto selecionado com o mouse (ex.: copiar o CNPJ) não abre.
    onclick: (ev) => {
      if (ev.target.closest('button, a') || String(window.getSelection?.() || '')) return;
      abrirCliente(c.id);
    },
  },
  td('Cliente', [
    el('button', { type: 'button', class: 'link-cliente', onclick: () => abrirCliente(c.id) }, c.nome),
    c.documento ? el('small', {}, `CNPJ ${c.documento}`) : null,
  ], 'principal'),
  // O chip é o 1º .chip-situacao da linha (o E2E lê a situação por ele).
  td('Situação', [el('span', { class: `chip-situacao ${s.classe}` }, s.texto), desde ? el('small', {}, desde) : null], 'col-situacao'),
  td('Pago até', l.semVencimento ? '—' : dataCompleta(l.pagoAte) || '—', 'num'),
  td('Mensalidade', formatarValor(l.valorMensal), 'num'),
  el('td', { 'data-rotulo': 'Lojas', class: `num${lojas.alerta ? ' alerta-celula' : ''}`, title: lojas.titulo },
    // O número e o ⚠ juntos (no celular, a célula é uma coluna: não podem virar duas linhas).
    el('span', {}, lojas.texto, lojas.alerta ? el('span', { 'aria-hidden': 'true' }, ' ⚠') : null),
    lojas.alerta ? el('span', { class: 'so-leitor' }, ` ${lojas.alerta}`) : null,
    lojas.alerta ? el('small', { 'aria-hidden': 'true' }, 'acima do contratado') : null),
  el('td', { 'data-rotulo': 'Última etiqueta', class: 'num', title: c.ultimaEtiqueta ? dataHoraDeBrasilia(c.ultimaEtiqueta) : null }, etiqueta || 'nenhuma'));
}

// ---------- Um cliente ----------

const clienteAtual = () => tela.clientes.find((c) => c.id === tela.clienteId) || null;

function abrirCliente(id) {
  tela.clienteId = id;
  tela.computadores = null;
  mostrar('tela-cliente');
  // Cliente aberto: sempre na guia Histórico (os contadores voltam a zero até a leitura).
  escolherGuia('guia-historico');
  $('conta-historico').textContent = '';
  $('conta-computadores').textContent = '';
  desenharCliente();
  $('historico-corpo').replaceChildren();
  $('computadores-corpo').replaceChildren();
  carregarHistorico();
  carregarComputadores();
}

/** Uma linha da ficha (rótulo à esquerda, valor à direita). */
function item(rotulo, valor, classe = '') {
  return el('div', { class: 'ficha-linha' }, el('dt', {}, rotulo), el('dd', { class: classe || null }, valor || '—'));
}

/** Um bloco da ficha (Assinatura, Uso, Cadastro e contato, Licença e computadores). */
function blocoFicha(titulo, linhas) {
  return el('section', { class: 'ficha-bloco' }, el('h2', {}, titulo), el('dl', {}, ...linhas.filter(Boolean)));
}

/** Botão de ação do cliente; data-acao é o gancho estável (o foco volta para ele depois de redesenhar). */
function botaoAcao(texto, acao, chave, classe = 'botao-secundario') {
  return el('button', { type: 'button', class: classe, dataset: { acao: chave }, onclick: acao }, texto);
}

/** Depois de redesenhar, o foco volta ao mesmo botão (ou ao que ficou no lugar dele: suspender ↔ reativar). */
const ACAO_NO_LUGAR = { suspender: 'reativar', reativar: 'suspender', zerar: 'dias' };

function desenharCliente() {
  const c = clienteAtual();
  if (!c) {
    mostrar('tela-clientes');
    desenharClientes();
    return;
  }
  const l = c.licenca || {};
  const s = situacaoCliente(l);
  const numero1 = c.id === CLIENTE_NUMERO_1;
  $('cliente-nome').textContent = c.nome;
  $('cliente-chip').className = `chip-situacao ${s.classe}`;
  $('cliente-chip').textContent = s.texto;
  $('cliente-sub').textContent = [c.documento ? `CNPJ ${c.documento}` : '', c.criadoEm ? `cliente desde ${dataCompleta(c.criadoEm)}` : ''].filter(Boolean).join(' · ');
  const semValor = l.valorMensal === null || l.valorMensal === undefined;
  $('cliente-mensal').replaceChildren(
    el('strong', {}, numero1 ? 'Sem cobrança' : semValor ? 'Sem mensalidade' : formatarValor(l.valorMensal)),
    el('small', {}, numero1
      ? 'cliente nº 1'
      : [semValor ? '' : 'por mês', l.semVencimento ? 'sem vencimento' : `pago até ${dataCompleta(l.pagoAte) || '—'}`].filter(Boolean).join(' · ')));
  const alerta = alertaLojas(c);
  $('cliente-alerta').textContent = alerta ? `⚠ ${alerta} Confira com o cliente e, se for o caso, ajuste as lojas contratadas em "Configurar".` : '';
  $('cliente-alerta').hidden = !alerta;

  // Ações agrupadas: assinatura | acesso do cliente | suspender/reativar (longe das outras).
  const acoes = $('cliente-acoes');
  const ativo = document.activeElement;
  const foco = ativo && acoes.contains(ativo) ? ativo.dataset.acao : '';
  const grupo = (rotulo, classe, botoes) => (botoes.some(Boolean)
    ? el('div', { class: `acoes-grupo${classe ? ` ${classe}` : ''}`, role: 'group', 'aria-label': rotulo }, ...botoes.filter(Boolean))
    : null);
  acoes.replaceChildren(...[
    grupo('Assinatura', '', [
      numero1 ? null : botaoAcao('Registrar pagamento', () => formPagamento(c), 'pagamento', 'botao-principal botao-compacto'),
      l.semVencimento ? null : botaoAcao('Dar dias extras', () => formDias(c), 'dias'),
      l.liberadoAte ? botaoAcao('Zerar dias extras', () => formZerar(c), 'zerar') : null,
      botaoAcao('Configurar', () => formConfigurar(c), 'configurar'),
    ]),
    grupo('Acesso do cliente', '', [
      botaoAcao('Chave da licença', () => formGerarChave(c), 'chave'),
      botaoAcao('Suporte', () => abrirSuporte(c), 'suporte'),
    ]),
    numero1 ? null : grupo('Suspensão', 'acoes-perigo', [
      l.suspensa
        ? botaoAcao('Reativar', () => formReativar(c), 'reativar', 'botao-secundario botao-ok-contorno')
        : botaoAcao('Suspender agora', () => formSuspender(c), 'suspender', 'botao-secundario botao-perigo-contorno'),
    ]),
  ].filter(Boolean));
  if (foco) {
    const alvo = acoes.querySelector(`[data-acao="${foco}"]`) || acoes.querySelector(`[data-acao="${ACAO_NO_LUGAR[foco] || ''}"]`) || acoes.querySelector('button');
    alvo?.focus();
  }

  // A ficha em 4 blocos.
  const contratadas = l.lojasContratadas === null || l.lojasContratadas === undefined ? null : Number(l.lojasContratadas);
  // Acima do contratado (como no alerta): no "sem vencimento", não conta.
  const acima = (q) => !l.semVencimento && contratadas !== null && Number.isFinite(contratadas) && Number(q) > contratadas;
  // O ⚠ marca além da cor (quem não distingue o laranja); o motivo está no alerta acima das ações.
  const lojas = (q) => [String(Number(q) || 0), acima(q) ? el('span', { 'aria-hidden': 'true' }, ' ⚠') : null];
  $('cliente-ficha').replaceChildren(
    blocoFicha('Assinatura', [
      item('Pago até', l.semVencimento ? 'sem vencimento' : dataCompleta(l.pagoAte)),
      item('Bloqueia em', celulaBloqueio(l)),
      l.semVencimento ? null : item('Dias extras até', l.liberadoAte ? dataCompleta(l.liberadoAte) : 'nenhum'),
      l.semVencimento ? null : item('Aviso e tolerância', `${n(l.diasAviso ?? 0, 'dia', 'dias')} antes · ${n(l.diasTolerancia ?? 0, 'dia', 'dias')} depois`),
      item('Mensalidade', formatarValor(l.valorMensal)),
      item('Lojas contratadas', contratadas === null ? '—' : String(contratadas)),
    ]),
    blocoFicha('Uso', [
      item('Lojas ativas', lojas(c.lojasAtivas), acima(c.lojasAtivas) ? 'alerta-celula' : ''),
      item('Lojas com etiqueta (30 dias)', lojas(c.lojasComEtiqueta30d), acima(c.lojasComEtiqueta30d) ? 'alerta-celula' : ''),
      item('Lojas cadastradas (30 dias)', lojas(c.lojasCriadas30d), acima(c.lojasCriadas30d) ? 'alerta-celula' : ''),
      item('Usuários ativos', String(c.usuariosAtivos ?? 0)),
      item('Última etiqueta', c.ultimaEtiqueta ? dataHoraDeBrasilia(c.ultimaEtiqueta) : 'nenhuma'),
      item('Números em aberto (30 dias)', `${c.numerosEmAberto ?? 0}${c.reservasAntigas ? ` · ${c.reservasAntigas} de reserva antigos (descarte em Suporte)` : ''}`),
    ]),
    blocoFicha('Cadastro e contato', [
      item('Contato', c.contato?.nome),
      item('E-mail', c.contato?.email),
      item('Telefone', c.contato?.telefone),
      item('CNPJ', c.documento),
      item('Cliente desde', c.criadoEm ? dataCompleta(c.criadoEm) : ''),
      item('Termos de uso', c.versaoTermos ? `versão ${c.versaoTermos}` : 'a versão do app'),
    ]),
    blocoFicha('Licença e computadores', linhasDaChave()));
}

/** A chave atual do cliente aberto (só o final; a chave inteira aparece uma vez, ao gerar) e os computadores. */
function linhasDaChave() {
  const k = tela.computadores;
  const leu = Boolean(k) && k.clienteId === tela.clienteId;
  let chave = 'ainda não gerada';
  if (!leu) chave = 'carregando…';
  else if (k.erro) chave = 'não carregou (veja a guia Computadores)';
  else if (k.chaveFinal) chave = `final ${k.chaveFinal}`;
  const total = leu && !k.erro ? Number(k.total) || 0 : null;
  return [
    item('Chave da licença', chave),
    leu && !k.erro && k.chaveGeradaEm ? item('Gerada em', dataCompleta(k.chaveGeradaEm)) : null,
    item('Computadores', total === null
      ? (leu ? '—' : 'carregando…')
      : [n(total, 'computador ativado', 'computadores ativados'),
        el('button', { type: 'button', class: 'link-texto', onclick: () => escolherGuia('guia-computadores', true) }, 'Ver')]),
  ];
}

// ---------- Guias Histórico / Computadores (tabindex móvel: Tab entra na guia ativa, as setas trocam) ----------

const GUIAS = [['guia-historico', 'painel-historico'], ['guia-computadores', 'painel-computadores']];

function escolherGuia(id, foco = false) {
  for (const [guia, painel] of GUIAS) {
    const sim = guia === id;
    $(guia).setAttribute('aria-selected', String(sim));
    $(guia).tabIndex = sim ? 0 : -1;
    $(painel).hidden = !sim;
  }
  if (foco) $(id).focus();
}

for (const [guia] of GUIAS) $(guia).addEventListener('click', () => escolherGuia(guia));
document.querySelector('#tela-cliente [role="tablist"]').addEventListener('keydown', (ev) => {
  const i = GUIAS.findIndex(([guia]) => guia === ev.target.id);
  if (i < 0) return;
  const proxima = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: GUIAS.length - 1 }[ev.key];
  if (proxima === undefined) return;
  ev.preventDefault();
  escolherGuia(GUIAS[(proxima + GUIAS.length) % GUIAS.length][0], true);
});

/** Número da última leitura dos computadores: uma resposta mais antiga que chegue depois é descartada. */
let leituraComputadores = 0;

async function carregarComputadores() {
  const id = tela.clienteId;
  if (!id) return;
  const minha = ++leituraComputadores;
  const vigente = () => minha === leituraComputadores && id === tela.clienteId;
  $('computadores-status').textContent = 'Carregando os computadores…';
  try {
    const r = await api.computadores(id);
    if (!vigente()) return;
    tela.computadores = { ...r, clienteId: id };
    const lista = Array.isArray(r?.computadores) ? r.computadores : [];
    $('conta-computadores').textContent = String(Number(r?.total) || 0);
    $('computadores-corpo').replaceChildren(...lista.map((x) => el('tr', {},
      td('Computador', x.nome || 'sem nome'),
      td('Ativado em', dataHoraDeBrasilia(x.ativadoEm), 'num'),
      td('Última ativação', x.ativacoes > 1 ? `${dataHoraDeBrasilia(x.ultimaAtivacaoEm)} (${x.ativacoes} vezes)` : '—', 'num'),
      td('Versão do app', x.versaoApp || '—', 'num'),
      td('Chave', x.chaveFinal ? `final ${x.chaveFinal}` : '—', 'num'))));
    if (!lista.length) {
      $('computadores-corpo').append(el('tr', {}, el('td', { colspan: '5', class: 'vazio-tabela' },
        r?.chaveFinal ? 'Nenhum computador ativado com a chave ainda.' : 'Gere a chave da licença para ativar os computadores novos deste cliente.')));
    }
    $('computadores-status').textContent = Number(r?.total) > lista.length ? `Mostrando os ${lista.length} mais recentes de ${r.total}.` : '';
  } catch (e) {
    if (tratarErro(e)) return;
    if (!vigente()) return;
    tela.computadores = { clienteId: id, erro: e.message };
    $('computadores-status').textContent = e.message;
  }
  if (tela.atual === 'tela-cliente' && id === tela.clienteId) desenharCliente();
}

// ---------- Chave da licença ----------

function formGerarChave(c) {
  const k = tela.computadores?.clienteId === c.id && !tela.computadores.erro ? tela.computadores : null;
  // Sem a resposta ainda (carregando ou com erro): o aviso vale para quem já tem uma chave.
  const troca = k ? Boolean(k.chaveFinal) : null;
  abrirDialogo({
    titulo: `${troca === false ? 'Gerar chave da licença' : 'Gerar chave nova'} · ${c.nome}`,
    corpo: [
      el('p', {}, 'O app do Prazzo pede esta chave na primeira vez que abre num computador novo (antes do e-mail e da senha). A mesma chave serve para todos os computadores deste cliente. Os computadores que já usam o Prazzo não pedem a chave.'),
      troca === false ? null : el('p', { class: 'previa' }, troca
        ? `A chave atual (final ${k.chaveFinal}) deixa de ativar computadores novos. Os computadores já ativados continuam funcionando normalmente.`
        : 'Se este cliente já tem uma chave, ela deixa de ativar computadores novos. Os computadores já ativados continuam funcionando normalmente.'),
      el('p', {}, 'A chave aparece uma vez só, na próxima tela, para você copiar e mandar ao cliente.'),
      campo('chave-observacao', 'Observação (opcional, ex.: cliente perdeu a chave)', areaObservacao(false)),
    ],
    enviar: troca === false ? 'Gerar chave' : 'Gerar chave nova',
    perigo: troca !== false,
    valores: () => ({ observacao: valorDe('chave-observacao') }),
    aoEnviar: async (v, operacao, ctx) => {
      const r = await api.gerarChave({ operacao, cliente: c.id, observacao: v.observacao.trim() });
      carregarComputadores();
      carregarHistorico();
      if (!r?.chave) {
        // Resposta de uma tentativa anterior que se perdeu: a chave gerada não volta.
        throw new ErroPainel('A chave foi gerada, mas a resposta não chegou até aqui e ela não pode ser mostrada de novo. Feche e gere outra.');
      }
      if (!ctx.vigente() && ($('dialogo').open || !sessao.logado)) {
        aviso(`Chave de ${c.nome} gerada (final ${r.chaveFinal}), mas ela não pôde ser mostrada porque este formulário saiu da tela. Gere outra.`);
        return;
      }
      mostrarChaveUmaVez(c.nome, r.chave);
    },
  });
}

/** A chave aparece só aqui; ao fechar o diálogo ela some da tela. */
function mostrarChaveUmaVez(nome, chave) {
  const pronto = textoChave({ cliente: nome, chave, instalador: INSTALADOR || '(link do instalador do Prazzo)' });
  const area = el('textarea', { class: 'campo texto-pronto', id: 'chave-texto', readonly: true, rows: '9' });
  area.value = pronto;
  const copia = el('p', { class: 'ajuda-campo', role: 'status' });
  abrirDialogo({
    titulo: 'Chave da licença gerada',
    corpo: [
      el('p', {}, `Chave da licença de ${nome}. Ela aparece só agora: copie antes de fechar.`),
      el('div', { class: 'senha-uma-vez', id: 'chave-gerada' }, chave),
      el('label', { class: 'rotulo', for: 'chave-texto' }, 'Texto para mandar'),
      area,
      el('button', { type: 'button', class: 'botao-secundario', onclick: () => copiar(pronto, copia, area) }, 'Copiar texto'),
      copia,
    ],
  });
}

async function carregarHistorico() {
  const id = tela.clienteId;
  if (!id) return;
  $('historico-status').textContent = 'Carregando o histórico…';
  try {
    const eventos = await api.historico(id, 200);
    if (id !== tela.clienteId || !sessao.logado) return;
    const lista = Array.isArray(eventos) ? eventos : [];
    // No celular (cartões), a célula vazia some: nada de 9 linhas em branco por evento. No computador, as 9 colunas ficam.
    const tdH = tdOpcional;
    $('historico-corpo').replaceChildren(...lista.map((ev) => {
      const d = descreverEvento(ev);
      return el('tr', {},
        tdH('Quando', d.quando, 'num'), tdH('Quem', d.quem), tdH('O quê', d.oque), tdH('Antes → depois', d.mudanca),
        tdH('Dias', d.dias, 'num'), tdH('Valor', d.valor, 'num'), tdH('Forma', d.forma), tdH('Referência', d.referencia), tdH('Observação', d.observacao));
    }));
    if (!lista.length) $('historico-corpo').append(el('tr', {}, el('td', { colspan: '9', class: 'vazio-tabela' }, 'Nada registrado ainda.')));
    $('historico-status').textContent = lista.length >= 200 ? 'Mostrando os 200 registros mais recentes.' : '';
    $('conta-historico').textContent = lista.length >= 200 ? '200+' : String(lista.length);
  } catch (e) {
    if (tratarErro(e)) return;
    $('historico-status').textContent = e.message;
  }
}

// ---------- Diálogo das ações (um formulário de cada vez) ----------

const dialogo = { op: null, valores: null, aoEnviar: null, aoMudar: null, podeEnviar: null, rotulo: '', historico: HISTORICO_DO_CLIENTE, ocupado: false, voltarFoco: null };
/** Resposta de um envio que só mostrou a prévia (nada gravado). */
const PREVIA = Symbol('previa');

/** Enviando: nada no formulário muda nem fecha até a nuvem responder (ou o tempo acabar). */
function ocupar(sim) {
  dialogo.ocupado = sim;
  $('dialogo-fechar').disabled = sim;
  $('dialogo-corpo').inert = sim;
  const b = $('dialogo-enviar');
  if (sim) {
    b.disabled = true;
    b.textContent = 'Enviando…';
  } else if (dialogo.aoEnviar) {
    b.textContent = dialogo.rotulo;
    b.disabled = Boolean(dialogo.podeEnviar && !dialogo.podeEnviar(dialogo.valores()));
  }
}

/**
 * Abre um formulário. Cada abertura é uma operação nova (operacao_id); outro
 * conteúdo dos campos, outra operação; o mesmo conteúdo (reenviar sem mudar
 * nada, ou mudar e desfazer) repete a mesma, e a nuvem só confirma o que já
 * gravou. `historico`: onde conferir se um envio sem resposta foi gravado (o
 * do cliente, ou o dos acessos na aba Acessos, que não é de cliente nenhum).
 */
function abrirDialogo({
  titulo, corpo, enviar = '', perigo = false, valores = () => ({}), aoEnviar = null, aoMudar = null, podeEnviar = null, historico = HISTORICO_DO_CLIENTE,
}) {
  if (!sessao.logado) return;
  if (!$('dialogo').open) dialogo.voltarFoco = document.activeElement;
  mensagem('');
  $('dialogo-titulo').textContent = titulo;
  $('dialogo-corpo').replaceChildren(...corpo.filter(Boolean));
  erroEm('dialogo-erro', '');
  Object.assign(dialogo, { valores, aoEnviar, aoMudar, podeEnviar, rotulo: enviar, historico, op: novaOperacao(novoId) });
  dialogo.op.campos(valores());
  ocupar(false);
  const b = $('dialogo-enviar');
  b.hidden = !aoEnviar;
  b.textContent = enviar;
  b.classList.toggle('perigo', perigo);
  b.disabled = Boolean(podeEnviar && !podeEnviar(valores()));
  $('dialogo-fechar').textContent = aoEnviar ? 'Cancelar' : 'Fechar';
  if (!$('dialogo').open) $('dialogo').showModal();
  const primeiro = $('dialogo-corpo').querySelector('input:not([disabled]):not([type="hidden"]), select, textarea');
  (primeiro || $('dialogo-fechar')).focus();
}

/** Some tudo o que estava no diálogo (inclusive uma senha provisória mostrada). */
function limparDialogo() {
  $('dialogo-corpo').replaceChildren();
  $('dialogo-corpo').inert = false;
  $('dialogo-fechar').disabled = false;
  erroEm('dialogo-erro', '');
  Object.assign(dialogo, { op: null, valores: null, aoEnviar: null, aoMudar: null, podeEnviar: null, ocupado: false });
}

function fecharDialogo() {
  if ($('dialogo').open) $('dialogo').close();
  limparDialogo();
}

// Enviando, o Esc não fecha (e o "Cancelar" fica desabilitado): a resposta tem
// de cair no formulário que a pediu.
$('dialogo').addEventListener('cancel', (ev) => {
  if (dialogo.ocupado) ev.preventDefault();
});
// Fechado também pelo Esc: limpa (se não abriu outro nesse meio-tempo) e devolve o foco.
$('dialogo').addEventListener('close', () => {
  if (!$('dialogo').open) limparDialogo();
  const volta = dialogo.voltarFoco;
  dialogo.voltarFoco = null;
  if (volta && document.contains(volta)) volta.focus();
});
$('dialogo-fechar').addEventListener('click', () => {
  if (!dialogo.ocupado) fecharDialogo();
});

function aoMudarDialogo() {
  if (!dialogo.op || dialogo.ocupado) return;
  const v = dialogo.valores();
  dialogo.op.campos(v);
  dialogo.aoMudar?.(v);
  if (dialogo.podeEnviar) $('dialogo-enviar').disabled = !dialogo.podeEnviar(v);
}
$('dialogo-form').addEventListener('input', aoMudarDialogo);
$('dialogo-form').addEventListener('change', aoMudarDialogo);

$('dialogo-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!dialogo.aoEnviar || dialogo.ocupado) return;
  const v = dialogo.valores();
  // Esta instância do formulário: a resposta só vale para ela, mesmo que outro abra no meio-tempo.
  const meu = dialogo.op;
  const operacao = meu.campos(v);
  if (meu.divergente) {
    erroEm('dialogo-erro', formularioJaEnviado(dialogo.historico));
    return;
  }
  const enviar = dialogo.aoEnviar;
  const titulo = $('dialogo-titulo').textContent;
  const rotulo = dialogo.rotulo;
  // Guardado agora: a resposta pode chegar quando outro formulário (de outro lugar) já estiver aberto.
  const historico = dialogo.historico;
  const vigente = () => dialogo.op === meu && $('dialogo').open;
  const ctx = {
    vigente,
    // Reenvio depois de um envio sem resposta certa (o anterior pode ter sido gravado).
    reenvio: meu.incerto,
    // Concluído: fecha ESTE formulário; se ele já saiu da tela, só avisa (sem fechar outro aberto agora).
    concluir: (textoFinal) => concluir(textoFinal, { fechar: vigente() || !$('dialogo').open }),
  };
  ocupar(true);
  erroEm('dialogo-erro', '');
  try {
    // A prévia não grava nem diz se um envio anterior foi gravado: não libera o formulário.
    if ((await enviar(v, operacao, ctx)) !== PREVIA) meu.respondida();
  } catch (e) {
    // Só a resposta da nuvem libera o formulário (uma conferência daqui não diz nada sobre o envio anterior).
    if (e.incerto) meu.marcarIncerto();
    else if (e.status) meu.respondida();
    if (tratarErro(e)) return;
    if (!vigente()) {
      // A resposta chegou depois que este formulário saiu da tela: aviso geral, com o cliente e a ação.
      aviso(`${titulo}: ${e.message}${e.incerto ? talvezGravado(historico) : ''}`);
      return;
    }
    erroEm('dialogo-erro', e.incerto
      ? `${e.message} Pode já ter sido gravado: toque em “${rotulo}” de novo sem mudar nada (se já foi, a nuvem só confirma).`
      : e.message);
  } finally {
    if (dialogo.op === meu) {
      ocupar(false);
      // O botão desabilitado (e os campos travados) perderam o foco: volta para o formulário.
      if ($('dialogo').open && !$('dialogo').contains(document.activeElement)) {
        ($('dialogo-enviar').disabled ? $('dialogo-fechar') : $('dialogo-enviar')).focus();
      }
    }
  }
});

/**
 * Avisa e recarrega o que a tela mostra: o cliente e o histórico, ou os
 * acessos. Fecha o diálogo, a não ser que a resposta seja de um formulário
 * que já saiu da tela (outro aberto agora).
 */
async function concluir(textoFinal, { fechar = true } = {}) {
  if (fechar) fecharDialogo();
  mensagem(textoFinal);
  // Acessos: relê a lista e o histórico dos acessos (nada dos clientes mudou).
  if (tela.atual === 'tela-acessos') {
    await carregarAcessos();
    return;
  }
  await carregarClientes();
  if (tela.atual === 'tela-cliente') carregarHistorico();
}

/** Campo com rótulo (e ajuda). */
function campo(id, rotulo, entrada, ajuda = '') {
  entrada.id = id;
  return el('div', { class: 'campo-dialogo' },
    el('label', { class: 'rotulo', for: id }, rotulo),
    entrada,
    ajuda ? el('p', { class: 'ajuda-campo', id: `${id}-ajuda` }, ajuda) : null);
}
const texto = (props = {}) => el('input', { class: 'campo', type: 'text', autocomplete: 'off', ...props });
const areaObservacao = (obrigatoria) => el('textarea', { class: 'campo', maxlength: '500', rows: '2', required: obrigatoria || null });
const valorDe = (id) => $(id)?.value ?? '';

/** Valor em reais digitado: null (vazio) ou o número; recusa o resto. */
function valorDigitado(textoValor) {
  const v = lerValor(textoValor);
  if (Number.isNaN(v) || (v !== null && v < 0)) throw new ErroPainel('Valor inválido. Use só números, por exemplo 199,90.');
  return v;
}
const valorParaCampo = (v) => (v === null || v === undefined ? '' : Number(v).toFixed(2).replace('.', ','));

// ---------- Registrar pagamento ----------

function formPagamento(c) {
  const l = c.licenca || {};
  const atual = l.pagoAte || null;
  abrirDialogo({
    titulo: `Registrar pagamento · ${c.nome}`,
    corpo: [
      el('p', {}, atual ? `Hoje está pago até ${dataCompleta(atual)}. A data sugerida é a de agora + 1 mês.` : 'Ainda sem "pago até". A data sugerida é hoje + 1 mês.'),
      campo('pg-pago-ate', 'Pago até *', el('input', { class: 'campo', type: 'date', required: true, value: sugerirPagoAte(atual, agoraServidor()) }), ''),
      campo('pg-valor', 'Valor (R$)', texto({ inputmode: 'decimal', placeholder: '0,00', value: valorParaCampo(l.valorMensal) })),
      campo('pg-forma', 'Forma', el('select', { class: 'campo' }, ...FORMAS_PAGAMENTO.map(([v, nome]) => el('option', { value: v }, nome)))),
      campo('pg-referencia', 'Referência (ex.: comprovante, nº do boleto)', texto({ maxlength: '120' })),
      campo('pg-observacao', 'Observação', areaObservacao(false)),
    ],
    enviar: 'Registrar pagamento',
    valores: () => ({ pagoAte: valorDe('pg-pago-ate'), valor: valorDe('pg-valor'), forma: valorDe('pg-forma'), referencia: valorDe('pg-referencia'), observacao: valorDe('pg-observacao') }),
    aoMudar: (v) => {
      // Voltar a data exige motivo (a nuvem grava como ajuste).
      const volta = voltaAData(atual, v.pagoAte);
      $('pg-observacao').required = volta;
      $('pg-observacao').previousElementSibling.textContent = volta ? 'Observação * (obrigatória: a data volta para trás)' : 'Observação';
    },
    aoEnviar: async (v, operacao, ctx) => {
      const r = await api.registrarPagamento({
        operacao, cliente: c.id, pagoAte: v.pagoAte, valor: valorDigitado(v.valor), forma: v.forma, referencia: v.referencia.trim(), observacao: v.observacao.trim(),
      });
      await ctx.concluir(`${r?.tipo === 'ajuste' ? 'Ajuste registrado' : 'Pagamento registrado'}: ${c.nome} pago até ${dataCompleta(r?.pagoAteDepois)}.${r?.suspensa ? ' O cliente continua suspenso: para liberar, use "Reativar".' : ''}`);
    },
  });
  $('pg-forma').value = 'manual';
}

// ---------- Dias extras ----------

function formDias(c) {
  let previa = null;
  const caixa = el('p', { class: 'previa', id: 'dias-previa', role: 'status', hidden: true });
  const limparPrevia = () => {
    previa = null;
    caixa.hidden = true;
    caixa.textContent = '';
    dialogo.rotulo = 'Ver prévia';
    if (!dialogo.ocupado) $('dialogo-enviar').textContent = 'Ver prévia';
  };
  abrirDialogo({
    titulo: `Dar dias extras · ${c.nome}`,
    corpo: [
      el('p', {}, 'Os dias extras adiam o BLOQUEIO sem mexer no "pago até". Bloqueado: N dias a partir de hoje. Ainda liberado: N dias depois do bloqueio previsto.'),
      campo('dias-quantidade', 'Dias extras (1 a 90) *', el('input', { class: 'campo', type: 'number', required: true, min: '1', max: '90', step: '1', inputmode: 'numeric' })),
      campo('dias-observacao', 'Observação * (o motivo)', areaObservacao(true)),
      caixa,
    ],
    enviar: 'Ver prévia',
    valores: () => ({ dias: valorDe('dias-quantidade'), observacao: valorDe('dias-observacao') }),
    aoMudar: limparPrevia,
    aoEnviar: async (v, operacao, ctx) => {
      const dias = Number(v.dias);
      if (!previa) {
        // Prévia: nada é gravado (se o formulário saiu da tela no meio-tempo, ela não vale para nenhum outro).
        const resposta = await api.concederDias({ operacao, cliente: c.id, dias, observacao: v.observacao.trim(), previa: true });
        if (!ctx.vigente()) return PREVIA;
        previa = resposta;
        caixa.textContent = descreverPrevia(previa) + (ctx.reenvio
          ? ' Se o envio anterior (sem resposta) já tinha sido gravado, confirmar só repete aquele: nada é somado de novo.'
          : '');
        caixa.hidden = false;
        dialogo.rotulo = `Confirmar ${n(dias, 'dia extra', 'dias extras')}`;
        return PREVIA;
      }
      const r = await api.concederDias({ operacao, cliente: c.id, dias, observacao: v.observacao.trim(), previa: false });
      await ctx.concluir(`${c.nome}: ${n(dias, 'dia extra', 'dias extras')}. ${descreverPrevia(r)}`);
    },
  });
}

function formZerar(c) {
  const l = c.licenca || {};
  abrirDialogo({
    titulo: `Zerar dias extras · ${c.nome}`,
    corpo: [
      el('p', {}, `Os dias extras (liberado até ${dataCompleta(l.liberadoAte)}) são retirados: o bloqueio volta a seguir só o "pago até" + tolerância. Se esse prazo já passou, o cliente entra em modo consulta na hora.`),
      campo('zerar-observacao', 'Observação * (o motivo, ex.: pagamento estornado)', areaObservacao(true)),
    ],
    enviar: 'Zerar dias extras',
    perigo: true,
    valores: () => ({ observacao: valorDe('zerar-observacao') }),
    aoEnviar: async (v, operacao, ctx) => {
      const r = await api.zerarDiasExtras({ operacao, cliente: c.id, observacao: v.observacao.trim() });
      const depois = r?.licenca?.estado === 'consulta' ? 'O cliente está em modo consulta.' : `O bloqueio agora é em ${textoBloqueio(r?.licenca?.bloqueiaEm) || '—'}.`;
      await ctx.concluir(`Dias extras de ${c.nome} zerados. ${depois}`);
    },
  });
}

// ---------- Suspender / reativar (nunca o cliente nº 1) ----------

function formSuspender(c) {
  const confere = (v) => v.nome.trim().toLowerCase() === c.nome.trim().toLowerCase();
  abrirDialogo({
    titulo: `Suspender agora · ${c.nome}`,
    corpo: [
      el('p', {}, 'Modo consulta na hora: em até 1 minuto, os computadores do cliente param de imprimir etiquetas e de cadastrar. Consultar validades, rastrear e dar baixa continuam. Registrar pagamento NÃO tira a suspensão: só "Reativar".'),
      campo('susp-nome', `Para confirmar, digite o nome do cliente: ${c.nome}`, texto({ required: true, spellcheck: 'false' })),
      campo('susp-observacao', 'Observação', areaObservacao(false)),
    ],
    enviar: 'Suspender agora',
    perigo: true,
    valores: () => ({ nome: valorDe('susp-nome'), observacao: valorDe('susp-observacao') }),
    podeEnviar: confere,
    aoEnviar: async (v, operacao, ctx) => {
      await api.suspender({ operacao, cliente: c.id, confirmacaoNome: v.nome.trim(), observacao: v.observacao.trim() });
      await ctx.concluir(`${c.nome} suspenso: modo consulta a partir de agora.`);
    },
  });
}

function formReativar(c) {
  abrirDialogo({
    titulo: `Reativar · ${c.nome}`,
    corpo: [
      el('p', {}, 'Tira a suspensão. Se o "pago até" + tolerância (ou os dias extras) ainda valem, a impressão e o cadastro voltam em até 1 minuto; senão, o cliente continua em modo consulta por atraso.'),
      campo('reat-observacao', 'Observação', areaObservacao(false)),
    ],
    enviar: 'Reativar',
    valores: () => ({ observacao: valorDe('reat-observacao') }),
    aoEnviar: async (v, operacao, ctx) => {
      const r = await api.reativar({ operacao, cliente: c.id, observacao: v.observacao.trim() });
      await ctx.concluir(`${c.nome} reativado. Situação agora: ${situacaoCliente(r?.licenca).texto}.`);
    },
  });
}

// ---------- Configurar ----------

function formConfigurar(c) {
  const l = c.licenca || {};
  const numero1 = c.id === CLIENTE_NUMERO_1;
  const numero = (props) => el('input', { class: 'campo', type: 'number', step: '1', inputmode: 'numeric', required: true, ...props });
  abrirDialogo({
    titulo: `Configurar · ${c.nome}`,
    corpo: [
      el('div', { class: 'linha-campos' },
        campo('cfg-aviso', 'Aviso (dias antes)', numero({ min: '0', max: '60', value: String(l.diasAviso ?? 7) })),
        campo('cfg-tolerancia', 'Tolerância (dias depois)', numero({ min: '0', max: '60', value: String(l.diasTolerancia ?? 5) }))),
      el('div', { class: 'linha-campos' },
        campo('cfg-valor', 'Valor mensal (R$)', texto({ inputmode: 'decimal', placeholder: '0,00', value: valorParaCampo(l.valorMensal) }), 'Vazio: mantém o atual.'),
        campo('cfg-lojas', 'Lojas contratadas', numero({ min: '1', max: '1000', value: String(l.lojasContratadas ?? 1) }), 'Máximo de lojas que conta no teto de números sem internet.')),
      el('label', { class: 'marcar-campo' },
        el('input', { type: 'checkbox', id: 'cfg-sem-vencimento', checked: Boolean(l.semVencimento), disabled: numero1 || null }),
        el('span', {}, numero1 ? 'Sem vencimento (o cliente nº 1 fica sempre sem vencimento)' : 'Sem vencimento (nunca entra em aviso, atraso ou consulta por data)')),
      campo('cfg-observacao', 'Observação', areaObservacao(false)),
    ],
    enviar: 'Salvar configuração',
    valores: () => ({
      aviso: valorDe('cfg-aviso'), tolerancia: valorDe('cfg-tolerancia'), valor: valorDe('cfg-valor'), lojas: valorDe('cfg-lojas'),
      semVencimento: Boolean($('cfg-sem-vencimento')?.checked), observacao: valorDe('cfg-observacao'),
    }),
    aoEnviar: async (v, operacao, ctx) => {
      // Só o que mudou (o resto vai como "mantém").
      const mud = {};
      if (Number(v.aviso) !== l.diasAviso) mud.diasAviso = Number(v.aviso);
      if (Number(v.tolerancia) !== l.diasTolerancia) mud.diasTolerancia = Number(v.tolerancia);
      const valor = valorDigitado(v.valor);
      if (valor !== null && valor !== Number(l.valorMensal ?? Number.NaN)) mud.valorMensal = valor;
      if (Number(v.lojas) !== l.lojasContratadas) mud.lojasContratadas = Number(v.lojas);
      if (!numero1 && v.semVencimento !== Boolean(l.semVencimento)) mud.semVencimento = v.semVencimento;
      if (!Object.keys(mud).length) throw new ErroPainel('Nada mudou.');
      await api.configurar({ operacao, cliente: c.id, ...mud, observacao: v.observacao.trim() });
      await ctx.concluir(`Configuração de ${c.nome} salva.`);
    },
  });
}

// ---------- Suporte: usuários, acesso de master e reservas antigas ----------

async function abrirSuporte(c) {
  const lista = el('ul', { class: 'lista-usuarios', id: 'suporte-usuarios', 'aria-live': 'polite' });
  const status = el('p', { role: 'status' }, 'Carregando os usuários…');
  abrirDialogo({
    titulo: `Suporte · ${c.nome}`,
    corpo: [
      el('p', {}, 'Os acessos de gestores e operadores o master do cliente redefine no app. Por aqui, só o de um master (por exemplo, o único master perdeu a senha).'),
      status,
      lista,
      el('section', { class: 'secao-dialogo' },
        el('h3', {}, 'Reservas antigas'),
        el('p', {}, c.reservasAntigas
          ? `${n(c.reservasAntigas, 'número de reserva emitido', 'números de reserva emitidos')} há mais de 30 dias e nunca usado (computador formatado?). Descartar tira esses números do teto; uma etiqueta impressa com eles continua subindo.`
          : 'Nenhum número de reserva com mais de 30 dias sem uso.'),
        el('button', { type: 'button', class: 'botao-secundario', onclick: () => formDescartar(c) }, 'Descartar reservas antigas')),
    ],
  });
  try {
    const usuarios = await api.listarUsuarios(c.id);
    if (!lista.isConnected) return;
    status.textContent = Array.isArray(usuarios) && usuarios.length ? '' : 'Nenhum usuário neste cliente.';
    // O excluído (com histórico) pode ter o mesmo nome e e-mail de um cadastro novo da mesma pessoa:
    // aparece como "excluído" e sem "Redefinir acesso" (a conta antiga não entra por e-mail nenhum).
    lista.replaceChildren(...(Array.isArray(usuarios) ? usuarios : []).map((u) => el('li', { class: u.ativo ? '' : 'inativo' },
      el('div', { class: 'usuario-textos' },
        el('strong', {}, u.nome),
        el('span', {}, [u.email, PAPEIS[u.papel] || u.papel, u.excluido ? 'excluído' : u.ativo ? 'ativo' : 'desativado',
          u.trocarSenha && !u.excluido ? 'troca de senha pendente' : null].filter(Boolean).join(' · ')),
        el('span', {}, `Último acesso: ${ultimoAcesso(u.ultimoAcesso, agoraServidor())}`)),
      u.proprietario
        ? el('small', {}, 'Proprietário do Prazzo (a senha desta conta é trocada por ela mesma, em "Trocar senha")')
        : u.excluido
          ? el('small', {}, 'Excluído pela Administração do app: não entra mais, e o histórico continua com o nome. Para a pessoa voltar, um master do cliente a cadastra de novo, com o mesmo e-mail (um acesso novo).')
          : u.papel === 'master'
            ? el('button', { type: 'button', class: 'botao-secundario', onclick: () => formRedefinir(c, u) }, 'Redefinir acesso')
            : null)));
  } catch (e) {
    if (tratarErro(e)) return;
    status.textContent = e.message;
  }
}

function formRedefinir(c, u) {
  // Uma senha por operação: o reenvio (mesma operação) manda a mesma senha, que é a que a nuvem guardou.
  const senhas = new Map();
  // Fora dos valores do formulário: marcar ou desmarcar não vira outra operação na nuvem.
  const caixa = caixaDeEnvio('redef-enviar-email');
  const ajuda = el('p', { class: 'ajuda-campo', id: 'redef-email-ajuda' }, 'Conferindo o envio de e-mails…');
  abrirDialogo({
    titulo: `Redefinir acesso · ${u.nome}`,
    corpo: [
      el('p', {}, `Uma senha provisória nova é criada para ${u.nome} (${u.email}), master de ${c.nome}. Ela aparece uma vez só, aqui, para você mandar; no próximo acesso o app pede uma senha nova.`),
      campo('redef-observacao', 'Observação * (o motivo, ex.: pedido do cliente por telefone)', areaObservacao(true)),
      el('label', { class: 'marcar-campo', for: 'redef-enviar-email' }, caixa, el('span', {}, `Mandar a senha provisória por e-mail para ${u.email}`)),
      ajuda,
    ],
    enviar: 'Redefinir acesso',
    perigo: true,
    valores: () => ({ observacao: valorDe('redef-observacao') }),
    aoEnviar: async (v, operacao, ctx) => {
      if (!senhas.has(operacao)) senhas.set(operacao, gerarSenhaProvisoria());
      const senha = senhas.get(operacao);
      // Lido antes de chamar a nuvem (enquanto envia, o formulário fica travado).
      const mandar = caixa.checked && !caixa.disabled;
      const r = await api.redefinirAcessoMaster({ operacao, cliente: c.id, usuario: u.id, senha, observacao: v.observacao.trim() });
      // O e-mail sai só depois que a nuvem confirmou a senha nova (a mesma desta operação).
      const destino = { usuarioId: r?.usuarioId || u.id, senha, tipo: 'nova-senha' };
      // A senha só aparece se nada tomou o lugar deste formulário (nem outro formulário, nem a saída).
      if (!ctx.vigente() && ($('dialogo').open || !sessao.logado)) {
        if (mandar && sessao.logado) {
          // Ela não aparece, mas o e-mail marcado ainda leva a senha a quem precisa.
          aviso(`O acesso de ${u.nome} (${c.nome}) foi redefinido, mas a senha provisória não pôde ser mostrada porque este formulário saiu da tela. Mandando a senha por e-mail…`);
          mandarAcesso(destino).then(({ texto, ok }) => {
            if (texto && sessao.logado) aviso(`Acesso de ${u.nome} (${c.nome}) redefinido. ${texto}${ok ? '' : ' Redefina de novo para gerar outra senha.'}`);
          });
        } else {
          aviso(`O acesso de ${u.nome} (${c.nome}) foi redefinido, mas a senha provisória não pôde ser mostrada porque este formulário saiu da tela. Redefina de novo para gerar outra senha.`);
        }
        return;
      }
      const para = r?.email || u.email;
      const linha = mostrarSenhaUmaVez(r?.nome || u.nome, para, senha);
      if (mandar) {
        resultadoEmail(linha, `Mandando a senha provisória por e-mail para ${para}…`, null);
        mandarAcesso(destino).then(({ texto, ok }) => {
          if (!texto) return;
          if (linha.isConnected) resultadoEmail(linha, texto, ok);
          else if (sessao.logado) (ok ? mensagem : aviso)(`${u.nome} (${c.nome}): ${texto}`);
        });
      }
      carregarHistorico();
    },
  });
  prepararCaixaDeEnvio(caixa, ajuda);
}

// ---------- A senha da conta do Proprietário ----------

/**
 * Troca a senha da própria conta (a mesma do app e do Painel de Gestão; no app,
 * "Trocar senha" também serve).
 */
function formTrocarSenha() {
  let semResposta = false;
  const senha = () => el('input', { class: 'campo', type: 'password', autocomplete: 'new-password', required: true, minlength: '8', spellcheck: 'false' });
  abrirDialogo({
    titulo: 'Trocar a minha senha',
    corpo: [
      el('p', {}, `Troca a senha da sua conta (${api.email()}), a mesma do app e do Painel de Gestão. Os outros computadores e celulares conectados com ela pedem a senha nova (em até 1 hora); esta sessão continua.`),
      campo('senha-nova', 'Senha nova * (pelo menos 8 caracteres)', senha()),
      campo('senha-repetir', 'Repita a senha nova *', senha()),
    ],
    enviar: 'Trocar senha',
    // As senhas não entram no conteúdo do formulário (não há operacao_id nesta ação).
    valores: () => ({}),
    aoEnviar: async (_v, _operacao, ctx) => {
      const nova = valorDe('senha-nova');
      if (nova !== valorDe('senha-repetir')) throw new ErroPainel('As duas senhas não são iguais.');
      try {
        await api.trocarSenha(nova);
      } catch (e) {
        // Depois de uma resposta perdida, "igual à atual" quer dizer que a troca já tinha valido.
        if (!(semResposta && e.codigo === 'same_password')) {
          if (!e.incerto) throw e;
          semResposta = true;
          throw new ErroPainel(`${e.message} A senha pode já ter sido trocada: toque em "Trocar senha" de novo com a mesma senha para conferir.`);
        }
      }
      await ctx.concluir('Senha trocada. Use a senha nova no app, no Painel de Gestão e aqui.');
    },
  });
}
$('btn-trocar-senha').addEventListener('click', () => {
  // O foco volta ao botão "Conta" ANTES do diálogo: é para ele que o foco volta ao fechar
  // (o "Trocar senha", dentro do menu fechado, não recebe foco).
  fecharMenuConta(true);
  formTrocarSenha();
});

/**
 * A senha provisória aparece só aqui; ao fechar o diálogo ela some da tela.
 * Devolve a linha onde aparece o resultado do e-mail (quando foi pedido).
 */
function mostrarSenhaUmaVez(nome, email, senha) {
  const pronto = textoAcessoRedefinido({ nome, email, senha });
  const area = el('textarea', { class: 'campo texto-pronto', id: 'redef-texto', readonly: true, rows: '6' });
  area.value = pronto;
  const copia = el('p', { class: 'ajuda-campo', role: 'status' });
  const linhaEmail = el('p', { class: 'resultado-email', id: 'redef-email', role: 'status', hidden: true });
  abrirDialogo({
    titulo: 'Acesso redefinido',
    corpo: [
      el('p', {}, `Senha provisória de ${nome} (${email}). Ela aparece só agora: copie antes de fechar.`),
      el('div', { class: 'senha-uma-vez', id: 'redef-senha' }, senha),
      linhaEmail,
      el('label', { class: 'rotulo', for: 'redef-texto' }, 'Texto para mandar'),
      area,
      el('button', { type: 'button', class: 'botao-secundario', onclick: () => copiar(pronto, copia, area) }, 'Copiar texto'),
      copia,
    ],
  });
  return linhaEmail;
}

function formDescartar(c) {
  const antes = diaDeBrasilia(agoraServidor() - 30 * DIA_MS);
  abrirDialogo({
    titulo: `Descartar reservas antigas · ${c.nome}`,
    corpo: [
      el('p', {}, 'Os números emitidos antes do dia escolhido e nunca usados saem do teto de números sem internet (ex.: computador formatado). Eles continuam ACEITOS: uma etiqueta impressa com eles ainda sobe.'),
      campo('desc-antes', 'Emitidos antes de *', el('input', { class: 'campo', type: 'date', required: true, value: antes })),
      campo('desc-observacao', 'Observação * (o motivo, ex.: computador formatado)', areaObservacao(true)),
    ],
    enviar: 'Descartar reservas',
    perigo: true,
    valores: () => ({ antesDe: valorDe('desc-antes'), observacao: valorDe('desc-observacao') }),
    aoEnviar: async (v, operacao, ctx) => {
      // Meia-noite de Brasília do dia escolhido.
      const r = await api.descartarReservas({ operacao, cliente: c.id, emitidasAntesDe: `${v.antesDe}T00:00:00-03:00`, observacao: v.observacao.trim() });
      await ctx.concluir(`${c.nome}: ${n(Number(r?.descartados) || 0, 'número descartado', 'números descartados')} (emitidos antes de ${dataCompleta(v.antesDe)}).`);
    },
  });
}

// ---------- Novo cliente ----------

const novo = { op: null };

function valoresNovo() {
  return Object.fromEntries(new FormData($('form-novo')));
}

function abrirNovo() {
  mostrar('tela-novo');
  if (!novo.op) {
    $('form-novo').reset();
    $('novo-senha').value = gerarSenhaProvisoria();
    $('novo-pago-ate').value = diaDeBrasilia(agoraServidor() + 30 * DIA_MS);
    // Formulário novo: a caixa do e-mail volta a seguir o estado do envio.
    delete $('novo-enviar-email').dataset.escolha;
    novo.op = novaOperacao(novoId);
    novo.op.campos(valoresNovo());
  }
  erroEm('novo-erro', '');
  $('novo-nome').focus();
  prepararCaixaDeEnvio($('novo-enviar-email'), $('novo-email-ajuda'));
}
$('aba-novo').addEventListener('click', abrirNovo);
lembrarEscolha($('novo-enviar-email'));

for (const tipo of ['input', 'change']) {
  $('form-novo').addEventListener(tipo, () => novo.op?.campos(valoresNovo()));
}
$('btn-gerar-senha').addEventListener('click', () => {
  $('novo-senha').value = gerarSenhaProvisoria();
  novo.op?.campos(valoresNovo());
});

$('form-novo').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!novo.op) return;
  const botao = $('btn-criar');
  if (botao.disabled) return;
  const v = valoresNovo();
  const operacao = novo.op.campos(v);
  // Lido antes de chamar a nuvem; fica fora do conteúdo do formulário (sem "name").
  const caixaEmail = $('novo-enviar-email');
  const mandarEmail = caixaEmail.checked && !caixaEmail.disabled;
  erroEm('novo-erro', '');
  botao.disabled = true;
  botao.textContent = 'Criando…';
  try {
    const r = await api.criarCliente({
      operacao,
      nome: v.nome.trim(),
      documento: v.documento.trim(),
      contatoNome: v.contatoNome.trim(),
      contatoEmail: v.contatoEmail.trim(),
      contatoTelefone: v.contatoTelefone.trim(),
      marcaNome: v.marcaNome.trim(),
      marcaCor: v.marcaCor,
      masterNome: v.masterNome.trim(),
      masterEmail: v.masterEmail.trim().toLowerCase(),
      masterSenha: v.masterSenha,
      pagoAte: v.pagoAte,
      valorMensal: valorDigitado(v.valorMensal),
      diasAviso: Number(v.diasAviso),
      diasTolerancia: Number(v.diasTolerancia),
      lojasContratadas: Number(v.lojasContratadas),
      observacao: v.observacao.trim(),
    });
    // A chave da licença sai junto (outra operação). Se falhar, o cliente já existe: a tela "Cliente criado"
    // aparece do mesmo jeito (com a senha provisória) e a chave é gerada depois, na ficha.
    botao.textContent = 'Gerando a chave…';
    let chave = '';
    let falhaChave = '';
    try {
      const k = r?.clienteId ? await api.gerarChave({ operacao: novoId(), cliente: r.clienteId }) : null;
      chave = typeof k?.chave === 'string' ? k.chave : '';
      if (!chave) falhaChave = 'a nuvem não devolveu a chave';
    } catch (e) {
      falhaChave = e.message;
    }
    mostrarCriado(r, v, mandarEmail, { chave, falhaChave });
  } catch (e) {
    if (tratarErro(e)) return;
    erroEm('novo-erro', e.incerto ? `${e.message} O cliente pode já ter sido criado: toque em “Criar cliente” de novo sem mudar nada (se já foi, a nuvem só confirma).` : e.message);
  } finally {
    botao.disabled = false;
    botao.textContent = 'Criar cliente';
  }
});

function mostrarCriado(r, v, mandarEmail = false, { chave = '', falhaChave = '' } = {}) {
  tela.criadoId = r?.clienteId || null;
  const nome = r?.nome || v.nome.trim();
  const email = r?.masterEmail || v.masterEmail.trim().toLowerCase();
  const mensal = valorDigitado(v.valorMensal);
  $('criado-resumo').textContent = `${nome}${v.documento.trim() ? ` (CNPJ ${v.documento.trim()})` : ''}: mensalidade ${formatarValor(mensal)}, vencimento (pago até) ${dataCompleta(v.pagoAte)}, marca ${v.marcaNome.trim()} e o master ${v.masterNome.trim()} (${email}).`;
  $('criado-chave').textContent = chave;
  $('criado-chave-bloco').hidden = !chave;
  $('criado-chave-falhou').textContent = chave ? '' : `A chave da licença não pôde ser mostrada agora (${falhaChave || 'sem resposta'}). Abra o cliente e toque em “Chave da licença” para gerar uma (a nova vale no lugar de qualquer outra).`;
  $('criado-chave-falhou').hidden = Boolean(chave);
  $('criado-texto').value = textoParaCliente({
    cliente: nome, masterNome: v.masterNome.trim(), email, senha: v.masterSenha, instalador: INSTALADOR || '(link do instalador do Prazzo)', chave,
  });
  $('criado-copia').textContent = '';
  resultadoEmail($('criado-email'), '');
  // O próximo cliente começa com um formulário novo (outra operação, outra senha).
  novo.op = null;
  $('form-novo').reset();
  mostrar('tela-criado');
  $('criado-texto').focus();
  carregarClientes();
  if (mandarEmail) mandarBoasVindas(r, { nome, email, senha: v.masterSenha });
}

/**
 * Os dados de acesso por e-mail ao 1º master, depois que a nuvem criou o
 * cliente (uma vez: um reenvio do formulário só confirma o que já foi
 * gravado e chega aqui como o primeiro). O texto pronto continua na tela.
 */
function mandarBoasVindas(r, { nome, email, senha }) {
  const id = tela.criadoId;
  const linha = $('criado-email');
  if (!r?.masterId) {
    resultadoEmail(linha, textoEnvioAcesso({ enviado: false, motivo: 'a nuvem não devolveu o usuário do master' }), false);
    return;
  }
  resultadoEmail(linha, `Mandando os dados de acesso por e-mail para ${email}…`, null);
  mandarAcesso({ usuarioId: r.masterId, senha, tipo: 'boas-vindas' }).then(({ texto, ok }) => {
    if (!texto) return;
    // Ainda na tela deste cliente: o resultado fica junto do texto pronto; senão, uma faixa com o nome.
    if (tela.atual === 'tela-criado' && tela.criadoId === id) resultadoEmail(linha, texto, ok);
    else if (sessao.logado) (ok ? mensagem : aviso)(`${nome}: ${texto}`);
  });
}

function limparCriado() {
  $('criado-texto').value = '';
  $('criado-resumo').textContent = '';
  $('criado-chave').textContent = '';
  $('criado-chave-bloco').hidden = true;
  $('criado-chave-falhou').hidden = true;
  $('criado-copia').textContent = '';
  resultadoEmail($('criado-email'), '');
}

async function copiar(conteudo, status, area) {
  try {
    await navigator.clipboard.writeText(conteudo);
    status.textContent = 'Texto copiado.';
  } catch {
    area.focus();
    area.select();
    status.textContent = 'Não deu para copiar sozinho: o texto está selecionado, use Ctrl+C.';
  }
}
$('btn-copiar-criado').addEventListener('click', () => copiar($('criado-texto').value, $('criado-copia'), $('criado-texto')));
$('btn-abrir-criado').addEventListener('click', async () => {
  const id = tela.criadoId;
  mostrar('tela-clientes');
  await carregarClientes();
  if (id && tela.clientes.some((c) => c.id === id)) abrirCliente(id);
});

// ---------- Acessos: quem entra no Painel do Proprietário ----------
//
// A lista, o histórico e os botões vêm de prazzo_proprietarios. Só o
// Proprietário principal (podeGerenciar) vê "Dar acesso" e "Tirar acesso", e
// a nuvem confere de novo (os outros recebem a recusa dela). Dar e tirar usam
// o diálogo das ações: operação por formulário, "Enviando…" sem Cancelar e
// reenvio seguro depois de uma resposta perdida.

/** Endereço deste painel (o que vai na mensagem para a pessoa que ganhou acesso). */
const enderecoDoPainel = () => ENDERECO_PROPRIO || `${location.origin}${location.pathname}`;

/** Número da última leitura dos acessos: uma resposta mais antiga que chegue depois é descartada. */
let leituraAcessos = 0;

async function abrirAcessos() {
  mostrar('tela-acessos');
  desenharAcessos();
  await carregarAcessos();
}
$('aba-acessos').addEventListener('click', abrirAcessos);
$('btn-atualizar-acessos').addEventListener('click', () => carregarAcessos());
$('btn-incluir-acesso').addEventListener('click', () => formIncluirProprietario());

async function carregarAcessos() {
  const minha = ++leituraAcessos;
  $('acessos-status').textContent = 'Carregando os acessos…';
  try {
    const r = await api.proprietarios();
    if (minha !== leituraAcessos || !sessao.logado) return false;
    tela.acessos = r && typeof r === 'object' ? r : null;
    desenharAcessos();
    const qtd = Array.isArray(tela.acessos?.proprietarios) ? tela.acessos.proprietarios.length : 0;
    $('acessos-status').textContent = `${n(qtd, 'pessoa com acesso', 'pessoas com acesso')} · atualizado às ${dataHoraDeBrasilia(agoraServidor()).slice(-5)}`;
    return true;
  } catch (e) {
    if (tratarErro(e)) return false;
    if (minha !== leituraAcessos) return false;
    // Inclui a função ainda fora da nuvem ("falta aplicar a migration").
    $('acessos-status').textContent = e.message;
    return false;
  }
}

function desenharAcessos() {
  const a = tela.acessos;
  const pode = Boolean(a?.podeGerenciar);
  // Os botões só aparecem com a resposta (nunca piscam para quem não é o principal).
  $('btn-incluir-acesso').hidden = !pode;
  $('acessos-so-principal').hidden = !a || pode;
  const pessoas = Array.isArray(a?.proprietarios) ? a.proprietarios : [];
  $('acessos-lista').replaceChildren(...pessoas.map((p) => el('li', { dataset: { usuario: p.usuarioId } },
    el('div', { class: 'acesso-textos' },
      el('div', { class: 'acesso-nome' },
        el('strong', {}, p.nome || p.email),
        p.principal ? el('span', { class: 'chip-situacao selo' }, 'Principal') : null,
        p.voce ? el('span', { class: 'chip-situacao cinza' }, 'Você') : null),
      el('span', { class: 'acesso-email' }, p.email),
      el('span', { class: 'acesso-desde' }, textoDesdeProprietario(p))),
    // O principal e a própria conta nunca têm o botão (a nuvem recusa de qualquer jeito).
    pode && !p.principal && !p.voce
      ? el('button', { type: 'button', class: 'botao-secundario botao-perigo-contorno', onclick: () => formRemoverProprietario(p) }, 'Tirar acesso')
      : null)));
  const historico = Array.isArray(a?.historico) ? a.historico : [];
  $('acessos-historico-corpo').replaceChildren(...historico.map((ev) => {
    const d = descreverEventoAcesso(ev);
    return el('tr', {}, td('Quando', d.quando, 'num'), td('O quê', d.oque), td('Conta', d.conta), td('Feito por', d.quem), tdOpcional('Observação', d.observacao));
  }));
  if (a && !historico.length) {
    $('acessos-historico-corpo').append(el('tr', {}, el('td', { colspan: '5', class: 'vazio-tabela' }, 'Nenhum acesso dado ou tirado por aqui ainda.')));
  }
  // Depois de "Tirar acesso", o botão que tinha o foco sumiu: o foco vai para o título (não se perde na página).
  if (document.activeElement === document.body && tela.atual === 'tela-acessos' && !$('dialogo').open) $('acessos-titulo').focus();
}

function formIncluirProprietario() {
  abrirDialogo({
    titulo: 'Dar acesso ao Painel do Proprietário',
    corpo: [
      el('p', {}, 'A pessoa passa a entrar neste painel com o mesmo e-mail e a mesma senha que já usa no app do Prazzo.'),
      el('p', { class: 'previa' }, 'Ela precisa já ter uma conta de master ativa da sua empresa (o cliente nº 1) e já ter trocado a senha provisória no app. Se ainda não tiver, crie no app, em Administração → Usuários, peça para ela entrar no app e criar a senha dela, e volte aqui.'),
      campo('acesso-email', 'E-mail da conta *', el('input', {
        class: 'campo', type: 'email', required: true, maxlength: '254', inputmode: 'email', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false',
      })),
      campo('acesso-observacao', 'Observação (opcional, ex.: sócio, financeiro)', texto({ maxlength: '200' })),
    ],
    enviar: 'Dar acesso',
    historico: HISTORICO_DOS_ACESSOS,
    valores: () => ({ email: valorDe('acesso-email'), observacao: valorDe('acesso-observacao') }),
    aoEnviar: async (v, operacao, ctx) => {
      // Conferido aqui antes da nuvem (sem status: não marca nem libera a operação); a nuvem confere de novo.
      const email = v.email.trim().toLowerCase();
      if (!email) throw new ErroPainel('Digite o e-mail da pessoa.');
      if (!emailValido(email)) throw new ErroPainel('E-mail inválido.');
      const r = await api.incluirProprietario({ operacao, email, observacao: v.observacao.trim() });
      // repetida (resposta perdida e reenvio): a nuvem só confirma o que já gravou, com o mesmo texto.
      const quem = r?.nome ? `${r.nome} (${r?.email || email})` : r?.email || email;
      await ctx.concluir(`${quem} agora entra no Painel do Proprietário (${enderecoDoPainel()}) com o mesmo e-mail e a mesma senha do app.`);
    },
  });
}

function formRemoverProprietario(p) {
  abrirDialogo({
    titulo: `Tirar acesso · ${p.email}`,
    corpo: [
      el('p', {}, `${p.nome || p.email} (${p.email}) deixa de entrar no Painel do Proprietário. A conta continua no app, como master da sua empresa: só a entrada neste painel sai.`),
      el('p', {}, 'Se ela estiver com o painel aberto agora, a próxima ação dela já é recusada.'),
      campo('tirar-observacao', 'Observação (opcional, o motivo)', texto({ maxlength: '200' })),
    ],
    enviar: 'Tirar acesso',
    perigo: true,
    historico: HISTORICO_DOS_ACESSOS,
    valores: () => ({ observacao: valorDe('tirar-observacao') }),
    aoEnviar: async (v, operacao, ctx) => {
      await api.removerProprietario({ operacao, usuario: p.usuarioId, observacao: v.observacao.trim() });
      await ctx.concluir(`Acesso de ${p.email} ao Painel do Proprietário tirado. A conta continua no app.`);
    },
  });
}

// ---------- E-mail: o envio dos dados de acesso ----------
//
// A configuração fica no serviço do Prazzo (deploy/vps/email), como em
// Administração › E-mail do ERP: servidor, porta, segurança, usuário, senha
// (só de escrita: vai cifrada para lá e nunca volta), remetente e
// liga/desliga. Mudar a conexão desliga o envio até um e-mail de teste
// passar; o serviço confere tudo de novo e é ele quem decide.

/** A configuração salva (GET config, sem a senha), se o envio deve ficar ligado e se há um pedido em andamento. */
const telaEmail = { config: null, querLigado: false, ocupado: false };

const CAMPOS_EMAIL = {
  servidor: 'email-servidor', porta: 'email-porta', seguranca: 'email-seguranca', usuario: 'email-usuario', senha: 'email-senha',
  remetenteNome: 'email-remetente-nome', remetenteEmail: 'email-remetente-email', responderPara: 'email-responder-para',
};

function valoresEmail() {
  const v = Object.fromEntries(Object.entries(CAMPOS_EMAIL).map(([k, id]) => [k, $(id).value]));
  v.ligado = $('email-ligado').checked;
  return v;
}

/** Uma linha de resultado (e-mail enviado ou não): ok = verde, false = vermelho, null = andamento. */
function resultadoEmail(linha, texto, ok = null) {
  linha.textContent = texto || '';
  linha.hidden = !texto;
  linha.classList.toggle('ok', ok === true);
  linha.classList.toggle('erro', ok === false);
}

/**
 * O serviço de e-mail recusou a sessão (401) ou disse que esta conta não é a
 * do Proprietário (403). Quem decide é a nuvem: confere com ela (eh_dono) e
 * só então sai, como nas outras telas. Devolve true se mudou de tela.
 */
async function conferirComANuvem(e) {
  if (!e?.sessao && !e?.recusado) return false;
  let dono;
  try {
    dono = await api.ehDono();
  } catch (x) {
    return tratarErro(x);
  }
  if (dono) return false;
  fecharDialogo();
  limparDados();
  await sessao.sair();
  mostrar('tela-restrito');
  return true;
}

/** Erros das telas do e-mail que mudam de tela (sessão vencida, não é o Proprietário). */
async function errosDoEmail(e) {
  return tratarErro(e) || conferirComANuvem(e);
}

function desenharEstadoEmail() {
  const c = telaEmail.config;
  const s = estadoEmail(c);
  $('email-chip').className = `chip-situacao ${s.classe}`;
  $('email-chip').textContent = s.texto;
  // Parado (o motivo inteiro, com a resposta do servidor de e-mail) ou o servidor do Prazzo sem a chave dos segredos.
  const pausa = textoPausa(c) || (c?.chaveConfigurada === false && c.motivo ? c.motivo : '');
  $('email-parado').textContent = pausa;
  $('email-parado').hidden = !pausa;
  $('email-ultimo-teste').textContent = c ? textoUltimoTeste(c.teste) : '';
  atualizarLigado();
}

/**
 * A caixa "Envio ligado" mostra o que vai acontecer ao salvar: com a conexão
 * mudada, desligado (até um teste passar); sem um teste que passou, não liga.
 */
function atualizarLigado() {
  const c = telaEmail.config;
  const caixa = $('email-ligado');
  const mudou = conexaoMudou(c, valoresEmail());
  const pode = Boolean(c) && !mudou && (testeValeParaLigar(c) || Boolean(c.ligado));
  caixa.disabled = !pode || telaEmail.ocupado;
  caixa.checked = pode && telaEmail.querLigado;
  let ajuda = '';
  if (!c) ajuda = '';
  else if (mudou) ajuda = 'Você mudou a conexão: ao salvar, o envio fica desligado até um e-mail de teste passar.';
  else if (!pode) ajuda = 'Para ligar, salve a conexão e mande antes um e-mail de teste que passe.';
  else if (caixa.checked) ajuda = 'Ligado: os dados de acesso saem por e-mail na hora (o texto pronto continua aparecendo).';
  else ajuda = 'Desligado: ninguém recebe e-mail; o app e este painel mostram só o texto pronto.';
  $('email-ligado-ajuda').textContent = ajuda;
}

function preencherEmail(c) {
  telaEmail.config = c && typeof c === 'object' ? c : null;
  const porta = PORTAS_EMAIL.includes(Number(c?.porta)) ? Number(c.porta) : 587;
  $('email-servidor').value = c?.servidor || '';
  $('email-porta').value = String(porta);
  $('email-seguranca').value = ['starttls', 'ssl'].includes(c?.seguranca) ? c.seguranca : segurancaDaPorta(porta);
  $('email-usuario').value = c?.usuario || '';
  $('email-senha').value = '';
  $('email-senha').placeholder = c?.senhaGuardada ? 'guardada — deixe em branco para manter' : '';
  $('email-remetente-nome').value = c?.remetenteNome || '';
  $('email-remetente-email').value = c?.remetenteEmail || '';
  $('email-responder-para').value = c?.responderPara || '';
  telaEmail.querLigado = Boolean(c?.ligado);
  // Padrão do teste: o e-mail desta conta (o do Proprietário).
  if (!$('email-teste-para').value) $('email-teste-para').value = api.email() || c?.remetenteEmail || '';
  desenharEstadoEmail();
}

/** Enviando: nada no formulário muda até o serviço responder. */
function ocuparEmail(sim) {
  telaEmail.ocupado = sim;
  $('form-email').inert = sim;
  for (const b of ['btn-salvar-email', 'btn-teste-email', 'btn-atualizar-email']) $(b).disabled = sim;
  atualizarLigado();
}

function limparEmail() {
  telaEmail.config = null;
  telaEmail.querLigado = false;
  $('form-email').reset();
  $('form-teste-email').reset();
  $('email-senha').placeholder = '';
  $('email-dica-provedor').hidden = true;
  $('email-dica-provedor').textContent = '';
  $('email-status').textContent = '';
  for (const id of ['email-salvo', 'email-teste-resultado']) resultadoEmail($(id), '');
  erroEm('email-erro', '');
  desenharEstadoEmail();
}

async function abrirEmail() {
  mostrar('tela-email');
  // Resultados de uma visita anterior já não valem (o envio pode ter parado ou voltado); o "Último teste" fica.
  if (!telaEmail.ocupado) for (const id of ['email-salvo', 'email-teste-resultado']) resultadoEmail($(id), '');
  await carregarEmail();
}
$('aba-email').addEventListener('click', abrirEmail);
$('btn-atualizar-email').addEventListener('click', () => carregarEmail());

/** Lê a configuração salva no serviço (sem a senha) e preenche o formulário. */
async function carregarEmail({ silencioso = false } = {}) {
  if (telaEmail.ocupado) return false;
  if (!silencioso) $('email-status').textContent = 'Carregando a configuração do envio…';
  $('form-email').inert = true;
  try {
    const c = await apiEmail.config();
    // Saiu enquanto carregava: nada da configuração volta para a tela.
    if (!sessao.logado) return false;
    preencherEmail(c);
    $('email-status').textContent = '';
    return true;
  } catch (e) {
    if (await errosDoEmail(e)) return false;
    $('email-status').textContent = e.message;
    return false;
  } finally {
    $('form-email').inert = telaEmail.ocupado;
  }
}

// A porta escolhe a segurança (465 = SSL/TLS; as outras, STARTTLS) e vice-versa.
$('email-porta').addEventListener('change', () => {
  $('email-seguranca').value = segurancaDaPorta($('email-porta').value);
});
$('email-seguranca').addEventListener('change', () => {
  const s = $('email-seguranca').value;
  if (segurancaDaPorta($('email-porta').value) !== s) $('email-porta').value = s === 'ssl' ? '465' : '587';
});

function aoMudarEmail(ev) {
  if (ev?.target?.id === 'email-ligado') telaEmail.querLigado = $('email-ligado').checked;
  erroEm('email-erro', '');
  resultadoEmail($('email-salvo'), '');
  atualizarLigado();
}
$('form-email').addEventListener('input', aoMudarEmail);
$('form-email').addEventListener('change', aoMudarEmail);

// Dicas prontas: servidor, porta e segurança do provedor (usuário e senha são da conta de cada um).
for (const b of document.querySelectorAll('[data-provedor]')) {
  b.addEventListener('click', () => {
    const p = PROVEDORES_EMAIL[b.dataset.provedor];
    if (!p || telaEmail.ocupado) return;
    $('email-servidor').value = p.servidor;
    $('email-porta').value = String(p.porta);
    $('email-seguranca').value = p.seguranca;
    $('email-dica-provedor').textContent = `${p.nome}: ${p.dica}`;
    $('email-dica-provedor').hidden = false;
    aoMudarEmail();
    $('email-usuario').focus();
  });
}

$('form-email').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (telaEmail.ocupado) return;
  if (!telaEmail.config) {
    erroEm('email-erro', 'A configuração do envio não carregou: toque em “Atualizar” e tente de novo.');
    return;
  }
  const v = valoresEmail();
  const problema = validarConfigEmail(v, telaEmail.config);
  if (problema) {
    erroEm('email-erro', problema);
    return;
  }
  const mudou = conexaoMudou(telaEmail.config, v);
  erroEm('email-erro', '');
  resultadoEmail($('email-salvo'), '');
  const botao = $('btn-salvar-email');
  ocuparEmail(true);
  botao.textContent = 'Salvando…';
  let salva = null;
  try {
    salva = await apiEmail.salvarConfig(corpoConfigEmail(v));
  } catch (e) {
    ocuparEmail(false);
    botao.textContent = 'Salvar';
    if (await errosDoEmail(e)) return;
    erroEm('email-erro', e.incerto ? `${e.message} A configuração pode ter sido salva ou não: toque em “Atualizar” para conferir.` : e.message);
    return;
  }
  ocuparEmail(false);
  botao.textContent = 'Salvar';
  if (!sessao.logado) return;
  preencherEmail(salva);
  // O resultado do teste (com a dica "para ligar, marque…") fica velho depois de salvar; o "Último teste" continua.
  resultadoEmail($('email-teste-resultado'), '');
  resultadoEmail($('email-salvo'), mudou && !salva?.ligado
    ? 'Configuração salva. Agora mande um e-mail de teste: o envio só liga depois de um teste que passe.'
    : `Configuração salva. Envio ${salva?.ligado ? 'ligado' : 'desligado'}.`, true);
});

$('form-teste-email').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (telaEmail.ocupado) return;
  const linha = $('email-teste-resultado');
  const c = telaEmail.config;
  const para = $('email-teste-para').value.trim();
  // O teste usa a configuração SALVA no serviço: o que está só na tela não conta.
  let antes = '';
  if (!c) antes = 'A configuração do envio não carregou: toque em “Atualizar” e tente de novo.';
  else if (!c.senhaGuardada || !c.servidor) antes = 'Salve a configuração antes do teste (o teste usa a configuração salva).';
  else if (configEmailMudou(c, valoresEmail())) antes = 'Salve antes de testar: o teste usa a configuração salva, e a da tela mudou.';
  else if (!emailValido(para)) antes = 'Digite um e-mail válido para o teste.';
  if (antes) {
    resultadoEmail(linha, antes, false);
    return;
  }
  const botao = $('btn-teste-email');
  ocuparEmail(true);
  botao.textContent = 'Enviando…';
  resultadoEmail(linha, `Mandando o e-mail de teste para ${para}…`, null);
  let texto;
  let ok = false;
  // O teste muda o estado no serviço (teste guardado, saída da pausa): a resposta traz a configuração depois dele.
  let depois = null;
  try {
    depois = (await apiEmail.testar(para))?.config || null;
    ok = true;
    texto = `E-mail de teste enviado para ${para}. Confira a caixa de entrada (e o spam).`;
  } catch (e) {
    ocuparEmail(false);
    botao.textContent = 'Enviar e-mail de teste';
    if (await errosDoEmail(e)) return;
    depois = e.config || null;
    texto = e.incerto ? `${e.message} O teste pode ter saído ou não: confira a caixa de entrada antes de repetir.` : `O teste falhou: ${e.message}`;
  }
  ocuparEmail(false);
  botao.textContent = 'Enviar e-mail de teste';
  if (!sessao.logado) return;
  // Sem a configuração na resposta (sem resposta, recusa antes do envio): relê.
  if (depois && typeof depois === 'object') preencherEmail(depois);
  else await carregarEmail({ silencioso: true });
  if (ok && !telaEmail.config?.ligado) texto += ' Para ligar o envio, marque “Envio ligado” e toque em “Salvar”.';
  resultadoEmail(linha, texto, ok);
});

/** A caixa "Mandar por e-mail" lembra o que a pessoa marcou (senão, segue o estado do envio). */
function lembrarEscolha(caixa) {
  caixa.addEventListener('change', () => {
    caixa.dataset.escolha = caixa.checked ? 'sim' : 'nao';
  });
}

/** Caixa "Mandar por e-mail" de um diálogo (começa travada até o serviço dizer se dá). */
function caixaDeEnvio(id) {
  const caixa = el('input', { type: 'checkbox', id, disabled: true });
  lembrarEscolha(caixa);
  return caixa;
}

/**
 * Pergunta ao serviço se dá para mandar e-mail agora e prepara a caixa:
 * marcada quando o envio está ligado (a não ser que a pessoa tenha
 * desmarcado), travada e com o motivo quando não está.
 */
async function prepararCaixaDeEnvio(caixa, ajuda) {
  caixa.disabled = true;
  ajuda.hidden = false;
  ajuda.textContent = 'Conferindo o envio de e-mails…';
  let oferta;
  try {
    oferta = ofertaDeEnvio(await apiEmail.estado());
  } catch (e) {
    if (tratarErro(e)) return;
    oferta = { pode: false, dica: `${e.message} Mande o texto pronto.` };
  }
  if (!caixa.isConnected) return;
  caixa.disabled = !oferta.pode;
  caixa.checked = oferta.pode && (caixa.dataset.escolha ? caixa.dataset.escolha === 'sim' : true);
  ajuda.textContent = oferta.dica;
  ajuda.hidden = !oferta.dica;
}

/**
 * Manda os dados de acesso (com a senha provisória) pelo serviço, NA HORA.
 * Nunca lança: devolve o texto do resultado (vazio se a tela mudou porque a
 * sessão acabou) e se foi enviado. A senha não fica guardada em lugar nenhum.
 * @param {{ usuarioId: string, senha: string, tipo: 'boas-vindas' | 'nova-senha' }} d
 */
async function mandarAcesso(d) {
  let r;
  try {
    r = await apiEmail.enviarAcesso(d);
  } catch (e) {
    // Recusa da nuvem (403) é a resposta para ESTE usuário: só a sessão recusada pede conferência.
    if (tratarErro(e) || (e?.sessao && (await conferirComANuvem(e)))) return { texto: '', ok: false };
    r = { enviado: false, motivo: e.message, incerto: Boolean(e?.incerto) };
  }
  return { texto: textoEnvioAcesso(r), ok: r.enviado };
}

// ---------- Início ----------

$('copyright').textContent = `© ${new Date().getFullYear()} Prazzo. Todos os direitos reservados.`;
// Com a sessão guardada, entra direto (eh_dono confere de novo); sem ela, a entrada.
if (sessao.logado) aposEntrar();
else mostrar('tela-login');
