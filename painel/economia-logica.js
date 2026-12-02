// "Quanto você economiza com o Prazzo" (economia.html): a versão da calculadora
// para o CLIENTE, que simula sozinho no site. Aqui ficam as contas e os textos,
// sem tela, para o teste (tests/economia.test.js) conferir exatamente o que a
// página mostra e o que vai na mensagem do WhatsApp.
//
// A conta é a mesma da calculadora do vendedor (calcular, em calculadora-logica.js),
// com a mensalidade de R$ 99,90 por loja/mês direto: sem valor de tabela riscado,
// sem condição especial e sem impressora na conta. Nada aqui fala com a nuvem.
import { calcular, fmtInt, fmtUm, plural, real, realEtq } from './calculadora-logica.js';

/** Mensalidade do Prazzo, por loja/mês. */
export const MENSALIDADE = 99.9;
/** WhatsApp de vendas: o número para o wa.me e o número escrito na página. */
export const WHATS_VENDAS = '5521999316008';
export const WHATS_ESCRITO = '(21) 99931-6008';
export const LINK_WHATS = 'https://wa.me/' + WHATS_VENDAS;

/** Os valores de exemplo da página (o que a pessoa vê antes de mexer). */
export const EXEMPLO = Object.freeze({ lojas: 1, etqDia: 80, custoHoje: 0.35, dias: 30, custoPrazzo: 0.05, sistemaHoje: 0 });

// No texto do WhatsApp, espaço comum no lugar do espaço fixo do "R$ 0,00" (lê igual em qualquer celular).
const sp = (t) => t.replace(/ /g, ' ');

/**
 * O número com as casas que a tela mostra (etiquetas por dia com 1 casa, preço da
 * etiqueta com 4, reais com 2): o que entra na conta é o que está escrito no passo
 * a passo, e a conta fecha (0,123456 vira 0,1235; 33,33 por dia vira 33,3).
 */
const casas = (x, n) => Math.round(Math.max(0, x || 0) * 10 ** n + 1e-7) / 10 ** n;

/**
 * Etiquetas por mês de cada loja a partir das quais a economia paga a mensalidade
 * (com estes preços). 0: já se paga com qualquer consumo; null: com estes preços
 * a etiqueta térmica não sai mais barata que a de hoje, então não há um ponto.
 */
export function pontoEquilibrio({ custoHoje = 0, custoPrazzo = 0, sistemaHoje = 0 } = {}) {
  const ganho = Math.max(0, custoHoje || 0) - Math.max(0, custoPrazzo || 0);
  const falta = MENSALIDADE - Math.max(0, sistemaHoje || 0);
  if (falta <= 0) return ganho >= 0 ? 0 : null;
  if (!(ganho > 0)) return null;
  return Math.ceil(falta / ganho - 1e-9);
}

/**
 * A simulação: `e` = { lojas, etqDia, dias, custoHoje, custoPrazzo, sistemaHoje }.
 * Etiquetas por mês de cada loja = por dia × dias abertos; o resto é o calcular()
 * da calculadora com a mensalidade de R$ 99,90 (sem indicação, sem impressora).
 * `semEconomia` diz por que não há economia: 'consumo' (abaixo do ponto de
 * equilíbrio) ou 'preco' (a etiqueta de hoje já custa perto ou menos que a térmica).
 */
export function simular(e) {
  const etqDia = casas(e.etqDia, 1);
  const dias = Math.max(0, e.dias || 0);
  const etqExato = etqDia * dias;
  const r = calcular({
    lojas: e.lojas,
    etq: Math.round(etqExato),
    tabela: MENSALIDADE,
    aplicarIndicacao: false,
    custoHoje: casas(e.custoHoje, 4),
    custoPrazzo: casas(e.custoPrazzo, 4),
    sistemaHoje: casas(e.sistemaHoje, 2),
    invest: 0,
    meta: 0,
  });
  const equilibrioMes = pontoEquilibrio(r);
  const equilibrioDia = equilibrioMes != null && dias > 0 ? Math.ceil(equilibrioMes / dias - 1e-9) : null;
  const temEconomia = r.econMes > 0;
  const semEconomia = temEconomia ? null : equilibrioMes > 0 ? 'consumo' : 'preco';
  return {
    ...r, etqDia, dias, etqAproximado: Math.abs(etqExato - r.etq) > 1e-6,
    temEconomia, semEconomia, equilibrioMes, equilibrioDia,
  };
}

/** Texto curto das lojas: "1 loja", "3 lojas". */
export const lojasTexto = (n) => fmtInt.format(n) + ' ' + plural(n, 'loja', 'lojas');

/** Lista em português: "a", "a e b", "a, b e c". */
export function juntarLista(itens) {
  if (itens.length < 2) return itens.join('');
  return itens.slice(0, -1).join(', ') + ' e ' + itens[itens.length - 1];
}

/**
 * O recado quando a conta não dá economia: positivo e honesto, sem número negativo.
 * O texto segue a causa: consumo abaixo do ponto de equilíbrio ("Com esse consumo")
 * ou a etiqueta de hoje já perto (ou abaixo) do custo da térmica, quando o consumo
 * não muda nada e falar do "tamanho" da loja seria errado.
 */
export function recadoSemEconomia(s) {
  const alem = 'Mas o Prazzo também ajuda a evitar produto vencido e retrabalho.';
  if (s.semEconomia === 'consumo') {
    return {
      rotulo: 'Para o seu tamanho',
      titulo: 'Com esse consumo, a economia em etiqueta é pequena',
      texto: alem + ' Fale com a gente para ver a melhor condição para o seu tamanho.',
    };
  }
  return {
    rotulo: s.lojas > 1 ? 'Para as suas lojas' : 'Para a sua loja',
    titulo: 'Com esses números, a economia em etiqueta é pequena',
    texto: 'O que você paga hoje por etiqueta já fica perto (ou abaixo) do custo da etiqueta térmica. ' + alem +
      ' Fale com a gente para ver a melhor condição para ' + (s.lojas > 1 ? 'as suas lojas' : 'a sua loja') + '.',
  };
}

/**
 * A nota sob a conta: a partir de quantas etiquetas por dia a economia paga a
 * mensalidade. Quando há sistema hoje, diz que ele entra na conta (sem ele, o
 * número seria outro).
 */
export function notaEquilibrio(s) {
  if (!s || !s.temEconomia) return '';
  if (s.equilibrioMes === 0) {
    return 'Só o sistema de ' + real(s.sistemaHoje) + ' por loja/mês que você deixa de pagar já cobre a mensalidade do Prazzo.';
  }
  if (!(s.equilibrioDia > 0)) return '';
  return 'Pagando ' + realEtq(s.custoHoje) + ' por etiqueta' +
    (s.sistemaHoje > 0 ? ', e contando o sistema de ' + real(s.sistemaHoje) + ' que você deixa de pagar,' : ',') +
    ' a economia já cobre a mensalidade a partir de ' + fmtInt.format(s.equilibrioDia) + ' ' +
    plural(s.equilibrioDia, 'etiqueta', 'etiquetas') + ' por dia' + (s.lojas > 1 ? ' em cada loja' : '') + '.';
}

/**
 * A mensagem que o cliente manda para o WhatsApp de vendas, escrita por ele.
 * `s` é o resultado de simular(); null quando a conta não está completa. Com os
 * valores de exemplo (a pessoa ainda não mexeu), a mensagem vai sem números: os
 * números não são dela (como na calculadora do vendedor, que não manda o exemplo).
 */
export function mensagemCliente(s, { exemplo = false } = {}) {
  if (!s || exemplo) return 'Olá! Vi a calculadora de economia no site do Prazzo e quero ver o Prazzo funcionando.';
  // O que paga hoje; sem o preço quando ele é zero ("pago R$ 0,00 por etiqueta" soa estranho).
  const pago = [];
  if (s.custoHoje > 0) pago.push(realEtq(s.custoHoje) + ' por etiqueta');
  if (s.sistemaHoje > 0) pago.push(real(s.sistemaHoje) + ' de sistema por loja/mês');
  let t = 'Olá! Fiz a simulação no site do Prazzo: ' + lojasTexto(s.lojas) + ', ' + fmtUm.format(s.etqDia) + ' ' +
    plural(s.etqDia, 'etiqueta', 'etiquetas') + ' por dia' + (s.lojas > 1 ? ' em cada' : '') +
    (s.dias !== 30 ? ', ' + fmtUm.format(s.dias) + ' ' + plural(s.dias, 'dia aberto', 'dias abertos') + ' no mês' : '') +
    (pago.length ? ', pago ' + pago.join(' e ') : '') + '.';
  if (s.temEconomia) {
    t += ' A economia estimada é de ' + real(s.econMes) + ' por mês (' + real(s.econAno) + ' no ano). Quero ver o Prazzo funcionando.';
  } else {
    const para = s.semEconomia === 'consumo' ? 'o meu tamanho' : s.lojas > 1 ? 'as minhas lojas' : 'a minha loja';
    t += ' Quero ver o Prazzo funcionando e saber a melhor condição para ' + para + '.';
  }
  return sp(t);
}

/** O endereço do botão "Quero ver funcionando": a conversa com vendas, com a mensagem pronta. */
export const linkWhats = (mensagem) => LINK_WHATS + '?text=' + encodeURIComponent(mensagem);
