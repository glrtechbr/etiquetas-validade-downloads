// Calculadora de economia do Prazzo: as contas, os textos e a lista de
// interessados, sem tela.
//
// A página (calculadora.html + calculadora.js) só lê os campos e desenha; tudo o
// que decide um número ou um texto fica aqui, para o teste
// (tests/calculadora.test.js) conferir exatamente as funções que o vendedor usa.
// A calculadora é pública (abre sem login, em qualquer navegador) e nada aqui
// fala com a nuvem: a lista de interessados fica no próprio aparelho.

// ---------- Números em português: 2.000 · 0,35 · 0.045 · 1.234,56 · R$ 1.000 ----------

/** Vazio vale 0; texto que não é número vale NaN (o campo fica marcado). */
export function lerNumero(texto) {
  let t = String(texto ?? '').replace(/R\$|\s/g, '');
  if (!t) return 0;
  if (t.includes(',') && t.includes('.') && t.lastIndexOf('.') > t.lastIndexOf(',')) t = t.replace(/,/g, '');
  else if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(t)) return NaN;
  return Number(t);
}

export const fmtReal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const fmtInt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
export const fmtUm = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const fmtEtq = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
export const real = (n) => fmtReal.format(n || 0);
export const realEtq = (n) => 'R$ ' + fmtEtq.format(n || 0);
// Na mensagem, valores grandes sem centavos (R$ 18.000), que leem melhor no celular.
export const realMsg = (n) => (Math.abs(n) >= 100 ? 'R$ ' + fmtInt.format(Math.round(n)) : real(n));
// Preço na mensagem: sempre com centavos e espaço comum (R$ 99,90, R$ 149,90).
const fmtPreco = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const precoMsg = (n) => 'R$ ' + fmtPreco.format(n || 0);
export const plural = (n, um, varios) => (n === 1 ? um : varios);

/** Prazo em meses, arredondado para cima: "12,1 meses" nunca vira "12 meses". */
export function prazo(m) {
  if (m < 1) return 'menos de 1 mês';
  const x = Math.ceil(m * 10) / 10;
  return fmtUm.format(x) + ' ' + plural(x, 'mês', 'meses');
}

/** Por quanto tempo a sobra compra etiqueta: em anos a partir de 2 anos, senão em meses (para baixo). */
export function tempoEtiquetas(meses) {
  if (meses >= 24) return fmtUm.format(Math.floor(meses / 12 * 10) / 10) + ' anos';
  const x = Math.floor(meses * 10) / 10;
  return fmtUm.format(x) + ' ' + plural(x, 'mês', 'meses');
}

// ---------- A conta (pura), em centavos: por loja, vezes as lojas, vezes 12 ----------

/** Arredonda para centavos como na conta à mão: o 1e-7 faz 1,005 (guardado como 1,00499…) virar 1,01. */
export const cent = (x) => Math.round(x * 100 + (x >= 0 ? 1e-7 : -1e-7)) / 100;

export function calcular(e) {
  const lojas = Math.max(0, Math.round(e.lojas || 0));
  const etq = Math.max(0, Math.round(e.etq || 0));
  const tabela = Math.max(0, e.tabela || 0);
  const condicao = Math.max(0, e.condicao || 0);
  // A condição de indicação nunca encarece: acima da tabela, vale a tabela.
  const mensalidade = e.aplicarIndicacao ? Math.min(condicao, tabela) : tabela;
  const custoHoje = Math.max(0, e.custoHoje || 0);
  const custoPrazzo = Math.max(0, e.custoPrazzo || 0);
  const sistemaHoje = Math.max(0, e.sistemaHoje || 0);
  const invest = Math.max(0, e.invest || 0);
  const meta = Math.max(0, e.meta || 0);

  const etqHojeLoja = cent(etq * custoHoje);
  const hojeLoja = cent(etqHojeLoja + sistemaHoje);
  const etqPzLoja = cent(etq * custoPrazzo);
  const pzLoja = cent(etqPzLoja + mensalidade);
  const econLoja = cent(hojeLoja - pzLoja);
  const hojeMes = cent(hojeLoja * lojas);
  const pzMes = cent(pzLoja * lojas);
  const econMes = cent(econLoja * lojas);
  const econAno = cent(econMes * 12);
  const hojeAno = cent(hojeMes * 12);
  const pzAno = cent(pzMes * 12);
  const sobraAno = cent(econAno - invest);
  const payback = invest > 0 && econMes > 0 ? invest / econMes : null;
  const etqMesTotal = etq * lojas;
  const etqSobra = custoPrazzo > 0 && sobraAno > 0 ? Math.floor(sobraAno / custoPrazzo + 1e-9) : null;
  const mesesEtq = etqSobra != null && etqMesTotal > 0 ? etqSobra / etqMesTotal : null;
  const descontoAno = e.aplicarIndicacao ? cent((tabela - mensalidade) * lojas * 12) : 0;
  const temMeta = meta > 0;
  const bateMeta = temMeta && econMes >= meta;
  const faltaMeta = temMeta ? Math.max(0, cent(meta - econMes)) : 0;
  const ganhoPorEtq = custoHoje - custoPrazzo;
  let etqParaMeta = null;
  if (temMeta && !bateMeta && lojas > 0 && ganhoPorEtq > 0) {
    etqParaMeta = Math.max(0, Math.ceil((meta / lojas + mensalidade - sistemaHoje) / ganhoPorEtq - 1e-9));
  }
  return {
    lojas, etq, tabela, condicao, mensalidade, custoHoje, custoPrazzo, sistemaHoje, invest, meta,
    etqHojeLoja, hojeLoja, etqPzLoja, pzLoja, econLoja, hojeMes, pzMes, econMes, econAno, hojeAno, pzAno,
    sobraAno, payback, etqMesTotal, etqSobra, mesesEtq, descontoAno, temMeta, bateMeta, faltaMeta, etqParaMeta,
  };
}

/** Número do WhatsApp para o wa.me: com DDI 55, sem o 0 do DDD; "+" mantém o DDI de outro país. */
export function numeroWhats(bruto) {
  const b = String(bruto || '');
  let tel = b.replace(/\D/g, '');
  if (!tel) return { destino: '', invalido: false };
  if (/^\s*\+/.test(b)) return tel.length >= 8 ? { destino: tel, invalido: false } : { destino: '', invalido: true };
  tel = tel.replace(/^0+/, '');
  if (/^\d{10,11}$/.test(tel)) return { destino: '55' + tel, invalido: false };
  if (/^55\d{10,11}$/.test(tel)) return { destino: tel, invalido: false };
  return { destino: '', invalido: true };
}

/** A mensagem para o interessado (WhatsApp): `e` são os campos do formulário e `r`, o resultado de calcular(e). */
export function montarMensagem(e, r) {
  const L = [];
  const umaLoja = r.lojas === 1;
  L.push('Oi' + (e.contato ? ', ' + e.contato : '') + '! Tudo bem?' + (e.vendedor ? ' Aqui é ' + e.vendedor + ', do Prazzo.' : ''));
  L.push((e.indicador ? e.indicador + ' me passou seu contato. ' : '') +
    'O Prazzo imprime a etiqueta de validade de cada pote (produto, validade e quem fez) e avisa o que está para vencer.');
  L.push('');
  if (r.econMes > 0) {
    L.push('Fiz a conta com o consumo de vocês (' + fmtInt.format(r.etq) + ' etiquetas por mês' + (umaLoja ? '' : ' em cada uma das ' + r.lojas + ' lojas') + '):');
    L.push('• Hoje: ' + realMsg(r.hojeMes) + ' por mês');
    L.push('• Com o Prazzo: ' + realMsg(r.pzMes) + ' por mês (mensalidade e etiqueta térmica)');
    L.push('• Economia: ' + realMsg(r.econMes) + ' por mês, ' + realMsg(r.econAno) + ' no ano');
    L.push('');
  }
  // O preço sempre com centavos (R$ 99,90 nunca vira "R$ 100"); a indicação, só quando ligada e menor.
  let preco = 'A mensalidade é ' + precoMsg(r.tabela) + ' por loja/mês.';
  if (e.aplicarIndicacao && r.mensalidade < r.tabela) {
    preco += ' Por ser indicação, fica ' + precoMsg(r.mensalidade) + ' por loja/mês' + (r.econMes > 0 ? ', e é esse valor que está na conta.' : '.');
  }
  L.push(preco);
  if (r.invest > 0) {
    L.push('Impressoras a comprar (uma vez): ' + realMsg(r.invest) + '.' + (r.econMes > 0 ? ' A economia paga em ' + prazo(r.payback) + '.' : ''));
  } else if (r.econMes > 0) {
    L.push('Na conta considerei que vocês já têm impressora térmica; se precisar, eu incluo.');
  }
  if (r.econMes > 0 && r.sobraAno > 0) {
    L.push('');
    L.push('Em 1 ano, o que vocês gastam hoje paga o Prazzo' + (r.invest > 0 ? ', as impressoras' : '') +
      ' e as etiquetas térmicas, e ainda sobram ' + realMsg(r.sobraAno) + '.');
  }
  L.push('');
  L.push('Posso te mostrar funcionando? Qual dia fica melhor para você?');
  L.push('prazzoetiqueta.com');
  return L.join('\n');
}

// ---------- Lista de interessados (neste aparelho) ----------
//
// No site não há login: a lista fica no armazenamento deste navegador
// (localStorage), por aparelho. Quem troca de celular ou limpa os dados do
// navegador perde a lista; por isso a página oferece baixar a lista em CSV.

export const STATUS = Object.freeze([
  ['novo', 'Novo'],
  ['proposta', 'Proposta enviada'],
  ['demonstracao', 'Demonstração marcada'],
  ['fechado', 'Fechado'],
  ['perdido', 'Perdido'],
]);
export const NOME_STATUS = Object.freeze(Object.fromEntries(STATUS));
/** Andamento conhecido, ou "novo" (registro antigo ou mexido à mão). */
export const statusDe = (d) => (d && Object.prototype.hasOwnProperty.call(NOME_STATUS, d.status) ? d.status : 'novo');

export const numero = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
/** Mensalidade de todas as lojas do interessado, por mês. */
export const mensalidadeDe = (d) => (d.aplicarIndicacao !== false ? Math.min(numero(d.condicao), numero(d.tabela)) : numero(d.tabela)) * numero(d.lojas);

/** Chave da lista no localStorage (a do rascunho do formulário é outra: 'prazzo-calc-rascunho'). */
export const CHAVE_LISTA = 'prazzo-calc-interessados';
const VERSAO_LISTA = 1;
/** Teto da lista: o armazenamento do navegador é pequeno (uns 5 MB por site, dividido com o rascunho e o tema). */
export const LIMITE_LISTA = 500;

/** O mais recente primeiro (como a lista sempre aparece). */
export const ordenarInteressados = (itens) =>
  itens.slice().sort((a, b) => String(b.d.atualizadoEm || '').localeCompare(String(a.d.atualizadoEm || '')));

/**
 * Lê a lista guardada: { ok, itens } com itens [{ id, d }], o mais recente primeiro.
 * ok = false quando não dá para ler: armazenamento bloqueado, lista de uma versão
 * mais nova da página (seja qual for o formato dela) ou texto que não é uma lista
 * desta versão (estragado, cortado, formato desconhecido). Aí a página avisa e não
 * grava por cima, para não apagar nada. Só sem lista nenhuma começa vazia.
 */
export function lerInteressados(guarda) {
  if (!guarda) return { ok: false, itens: [] };
  let texto;
  try {
    texto = guarda.getItem(CHAVE_LISTA);
  } catch {
    return { ok: false, itens: [] };
  }
  if (texto === null || texto === undefined || texto === '') return { ok: true, itens: [] };
  let salvo;
  try {
    salvo = JSON.parse(texto);
  } catch {
    return { ok: false, itens: [] };
  }
  // A versão antes do formato: uma versão mais nova pode guardar a lista de outro jeito
  // (outro nome, um objeto), e "não é um array" não quer dizer "lista vazia".
  if (!salvo || typeof salvo !== 'object' || Array.isArray(salvo) || salvo.versao !== VERSAO_LISTA) return { ok: false, itens: [] };
  if (!Array.isArray(salvo.interessados)) return { ok: false, itens: [] };
  const vistos = new Set();
  const itens = [];
  for (const x of salvo.interessados) {
    if (!x || typeof x !== 'object' || Array.isArray(x) || typeof x.id !== 'string' || !x.id || vistos.has(x.id)) continue;
    vistos.add(x.id);
    const { id, ...d } = x;
    itens.push({ id, d });
  }
  return { ok: true, itens: ordenarInteressados(itens).slice(0, LIMITE_LISTA) };
}

/** Grava a lista inteira. Lança o erro do navegador (cheio, bloqueado): quem chama avisa a pessoa. */
export function gravarInteressados(guarda, itens) {
  const interessados = itens.map(({ id, d }) => ({ ...d, id }));
  guarda.setItem(CHAVE_LISTA, JSON.stringify({ versao: VERSAO_LISTA, interessados }));
}

/** Identificador de um interessado novo (o randomUUID só existe em página segura: https ou localhost). */
export function novoId(c = globalThis.crypto) {
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

// ---------- Baixar a lista (CSV) ----------
//
// Gerado no próprio navegador, sem servidor. Ponto e vírgula e vírgula decimal,
// como o Excel em português abre com dois cliques; o BOM no começo faz o Excel
// ler os acentos em UTF-8.

const fmtCsv = new Intl.NumberFormat('pt-BR', { useGrouping: false, maximumFractionDigits: 6 });
const dois = (n) => String(n).padStart(2, '0');

/** Data e hora locais "27/11/2026 09:05"; vazio quando não é data. */
export function dataHoraCsv(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()} ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** Célula do CSV: aspas quando precisa e, em texto que começa com = + - @, um apóstrofo (senão o Excel roda como fórmula). */
export function celulaCsv(v) {
  let t = typeof v === 'number' ? fmtCsv.format(v) : String(v ?? '');
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return /[";\r\n]|^\s|\s$/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}

const COLUNAS_CSV = [
  ['Interessado', (d) => String(d.nome ?? '')],
  ['Contato', (d) => String(d.contato ?? '')],
  ['WhatsApp', (d) => String(d.whats ?? '')],
  ['Indicado por', (d) => String(d.indicador ?? '')],
  ['Andamento', (d) => NOME_STATUS[statusDe(d)]],
  ['Lojas', (d) => numero(d.lojas)],
  ['Etiquetas por mês (cada loja)', (d) => numero(d.etq)],
  ['Paga por etiqueta hoje (R$)', (d) => numero(d.custoHoje)],
  ['Sistema hoje por loja/mês (R$)', (d) => numero(d.sistemaHoje)],
  ['Valor de tabela por loja/mês (R$)', (d) => numero(d.tabela)],
  ['Valor por indicação por loja/mês (R$)', (d) => numero(d.condicao)],
  ['Indicação aplicada', (d) => (d.aplicarIndicacao !== false ? 'Sim' : 'Não')],
  ['Etiqueta térmica (R$)', (d) => numero(d.custoPrazzo)],
  ['Impressoras (R$)', (d) => numero(d.invest)],
  ['Mensalidade total por mês (R$)', (d) => mensalidadeDe(d)],
  ['Economia por mês (R$)', (d) => numero(d.econMes)],
  ['Economia no ano (R$)', (d) => numero(d.econAno)],
  ['Meta por mês (R$)', (d) => numero(d.meta)],
  ['Próximo passo', (d) => String(d.obs ?? '')],
  ['Criado em', (d) => dataHoraCsv(d.criadoEm)],
  ['Atualizado em', (d) => dataHoraCsv(d.atualizadoEm)],
];

/** O arquivo CSV da lista (com o BOM do UTF-8 e quebras de linha do Windows). */
export function csvInteressados(itens) {
  const linhas = [COLUNAS_CSV.map(([titulo]) => celulaCsv(titulo)).join(';')];
  for (const { d } of itens) linhas.push(COLUNAS_CSV.map(([, valor]) => celulaCsv(valor(d))).join(';'));
  return '﻿' + linhas.join('\r\n') + '\r\n';
}

/** Nome do arquivo baixado, com a data local: interessados-prazzo-2026-11-27.csv. */
export const nomeArquivoCsv = (agora = new Date()) =>
  `interessados-prazzo-${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}.csv`;
