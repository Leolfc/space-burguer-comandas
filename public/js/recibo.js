// Monta os dois papéis: a via da cozinha, sem preço, e a comanda do caixa.
// Aqui só se decide O QUE sai. O tamanho das letras está em impressao.css, e quem imprime é impressao.js.
import { criar } from './dom.js';
import { diaEHora, emReais, FORMAS_DE_PAGAMENTO, hora, PONTOS_DA_CARNE } from './formatar.js';

// A térmica não imprime emoji direito. "Coca 350ml 🥤" vira "Coca 350ml".
// O \p{Emoji}, que parece o certo, apagaria também os números: "Coca ml".
// Os outros são pedaços que sobram em volta: tom de pele, bandeiras e caracteres invisíveis de ligação.
export const semEmoji = (texto) =>
  (texto ?? '')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u{200D}\u{FE0F}\u{20E3}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

// A última via enviada à cozinha, ou null se nenhuma foi.
// Serve para a primeira impressão e para "Reimprimir": a que acabou de ser marcada é sempre a maior.
export function ultimaVia({ itens }) {
  const numero = Math.max(0, ...itens.map((item) => item.viaCozinha ?? 0));
  if (numero === 0) return null;
  const daVia = itens.filter((item) => item.viaCozinha === numero);
  return { numero, enviadoEm: daVia[0].enviadoEm, itens: daVia };
}

// ---------- Via da cozinha ----------

export function viaDaCozinha(comanda, reimpressao = false) {
  const { numero, enviadoEm, itens } = ultimaVia(comanda);
  return criar(
    'article',
    { className: 'papel-cozinha' },
    reimpressao && criar('p', { className: 'centro' }, 'REIMPRESSÃO'),
    ...mesa(comanda),
    linha(`Via ${numero}`, hora(enviadoEm)),
    criar('ul', {}, ...itens.map(itemDaCozinha)),
  );
}

function itemDaCozinha({ quantidade, nome, pontoCarne, adicionais, observacao }) {
  const emCada = quantidade > 1 ? ' em cada' : ''; // sem isto, a cozinha poria um bacon só para os dois lanches
  const obs = semEmoji(observacao);
  return criar(
    'li',
    {},
    criar('p', { className: 'nome' }, `${quantidade}x ${semEmoji(nome)}`),
    pontoCarne && criar('p', { className: 'detalhe' }, PONTOS_DA_CARNE[pontoCarne]),
    ...adicionais.map((adicional) =>
      criar('p', { className: 'detalhe' }, `+ ${adicional.quantidade}x ${semEmoji(adicional.nome)}${emCada}`),
    ),
    obs && criar('p', { className: 'detalhe moldura' }, obs),
  );
}

// ---------- Comanda do caixa ----------

export function comandaDoCaixa(comanda) {
  const { status, itens, abertaEm, abertaPor, encerradaEm, encerradaPor, formaPagamento, totalCentavos } = comanda;
  const fechada = status === 'FECHADA';
  return criar(
    'article',
    { className: 'papel-caixa' },
    criar('p', { className: 'centro' }, 'SPACE BURGUER'),
    ...mesa(comanda),
    !fechada && criar('p', { className: 'centro' }, 'Para conferência'),
    criar('p', {}, `Aberta ${diaEHora(abertaEm)}, ${semEmoji(abertaPor)}`),
    fechada && criar('p', {}, `Fechada ${diaEHora(encerradaEm)}, ${semEmoji(encerradaPor)}`),
    criar('ul', {}, ...itens.map(itemDoCaixa)),
    criar('div', { className: 'total' }, linha('TOTAL', emReais(totalCentavos))),
    fechada && criar('p', {}, `Pagamento: ${FORMAS_DE_PAGAMENTO[formaPagamento]}`),
    criar('p', { className: 'centro' }, 'Não é documento fiscal'),
  );
}

// O item e cada adicional têm o próprio valor, já multiplicado. Somar a coluna da direita dá o total.
function itemDoCaixa({ quantidade, nome, precoCentavos, pontoCarne, adicionais, observacao }) {
  const cada = quantidade > 1 ? ' (cada)' : '';
  const preparo = [PONTOS_DA_CARNE[pontoCarne], semEmoji(observacao)].filter(Boolean).join('. ');
  return criar(
    'li',
    {},
    linha(`${quantidade}x ${semEmoji(nome)}`, valor(precoCentavos * quantidade)),
    ...adicionais.map((adicional) =>
      linha(
        `+ ${adicional.quantidade}x ${semEmoji(adicional.nome)}${cada}`,
        valor(adicional.precoCentavos * adicional.quantidade * quantidade),
        'detalhe',
      ),
    ),
    preparo && criar('p', { className: 'detalhe' }, preparo),
  );
}

// ---------- Pedaços que os dois papéis usam ----------

// Um texto à esquerda e outro à direita, na mesma linha.
const linha = (esquerda, direita, classe = '') =>
  criar('div', { className: `linha ${classe}` }, criar('span', {}, esquerda), criar('span', {}, direita));

// O número grande e, se a mesa tiver nome, ele embaixo.
function mesa({ mesa: { numero, nome } }) {
  return [criar('h1', {}, `MESA ${numero}`), semEmoji(nome) && criar('p', { className: 'centro' }, semEmoji(nome))];
}

// "41,00": no meio da lista, o R$ só tiraria espaço do nome.
const valor = (centavos) => emReais(centavos).replace('R$', '').trim();
