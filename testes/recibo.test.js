// O que sai escrito nos dois papéis. As comandas vêm do servidor de verdade, então, se ele mudar
// o nome de um campo, estes testes percebem.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { definirSeImprime, esteAparelhoImprime } from '../public/js/impressao.js';
import { comandaDoCaixa, semEmoji, ultimaVia, viaDaCozinha } from '../public/js/recibo.js';
import { abrirLoja, COCA, LANCHE, limparMesas, prisma } from './apoio.js';

// O Node não tem página. Este "document" de mentira só guarda o que o recibo.js monta.
globalThis.document = {
  createElement: () => ({
    filhos: [],
    append(...novos) {
      this.filhos.push(...novos);
    },
  }),
};

// O papel como uma lista de linhas. Texto à esquerda e valor à direita viram "TOTAL | R$ 82,00".
function linhas({ className = '', filhos }) {
  if (className.startsWith('linha')) return [filhos.map((filho) => linhas(filho)[0]).join(' | ')];
  return filhos.flatMap((filho) => (typeof filho === 'string' ? [filho] : linhas(filho)));
}

const UM_BACON = [{ adicionalId: 'bacon', quantidade: 1 }];

let loja;
let comanda;

before(async () => (loja = await abrirLoja()));
after(() => loja.fechar());
beforeEach(async () => {
  await limparMesas();
  comanda = await loja.abrirMesa(2);
});

async function pelo(metodo, caminho, corpo) {
  const { status, dados } = await loja.caixa.pedir(metodo, `/comandas/${comanda.id}${caminho}`, corpo);
  assert.equal(status, 200, dados.erro);
  return dados;
}
const enviar = () => pelo('POST', '/enviar-cozinha');

// ---------- Emoji ----------

test('tira o emoji e deixa os números e os acentos', () => {
  assert.equal(semEmoji('Coca 350ml 🥤'), 'Coca 350ml');
  assert.equal(semEmoji('🔥 Promoção 2x1 🍔🍟 até às 20h #1'), 'Promoção 2x1 até às 20h #1');
  // Emoji feito de vários pedaços: família, bandeira, tom de pele e número na caixinha.
  assert.equal(semEmoji('A 👨‍👩‍👧 B 🇧🇷 C 👍🏽 D ❤️ E 1️⃣'), 'A B C D E 1');
  assert.equal(semEmoji('🥓'), '');
  assert.equal(semEmoji(null), '');
});

// ---------- Via da cozinha ----------

test('a via da cozinha diz o que preparar, e não tem preço nenhum', async () => {
  await loja.lancar(comanda, 'l1', { ...LANCHE, quantidade: 2, adicionais: UM_BACON, observacao: 'Sem cebola 🧅' });
  await loja.lancar(comanda, 'l2', COCA);
  await prisma.mesa.updateMany({ data: { nome: 'Varanda 🌴' } });

  const papel = linhas(viaDaCozinha(await enviar()));
  const [horario] = papel[2].match(/\d\d:\d\d$/);
  assert.deepEqual(papel, [
    'MESA 2',
    'Varanda',
    `Via 1 | ${horario}`,
    '2x Space Bacon',
    'Ao ponto',
    '+ 1x Bacon em cada',
    'Sem cebola',
    '1x Coca 350ml',
  ]);
  assert.doesNotMatch(papel.join('\n'), /R\$|\d,\d\d/);
});

test('com uma unidade só, o papel não diz "em cada"', async () => {
  await loja.lancar(comanda, 'l1', { ...LANCHE, adicionais: UM_BACON });
  const enviada = await enviar();
  assert.ok(linhas(viaDaCozinha(enviada)).includes('+ 1x Bacon'));
  assert.ok(linhas(comandaDoCaixa(enviada)).includes('+ 1x Bacon | 9,00'));
});

test('a via 2 leva só os itens dela, e o item pendente não sai em via nenhuma', async () => {
  await loja.lancar(comanda, 'l1', LANCHE);
  await enviar();
  await loja.lancar(comanda, 'l2', COCA);
  await enviar();
  const atual = await loja.lancar(comanda, 'l3', { ...COCA, itemId: 'porcao' });

  const papel = linhas(viaDaCozinha(atual));
  assert.match(papel[1], /^Via 2 \| /);
  assert.deepEqual(papel.slice(2), ['1x Coca 350ml']);
});

test('reimprimir: a mesma via, com REIMPRESSÃO no topo e os itens como estão agora', async () => {
  await loja.lancar(comanda, 'l1', { ...LANCHE, quantidade: 3 });
  await loja.lancar(comanda, 'l2', COCA);
  const enviada = await enviar();
  assert.equal(linhas(viaDaCozinha(enviada)).includes('REIMPRESSÃO'), false);
  assert.deepEqual(linhas(viaDaCozinha(enviada, true)), ['REIMPRESSÃO', ...linhas(viaDaCozinha(enviada))]);

  await pelo('PUT', '/itens/l1', { ...LANCHE, quantidade: 1 });
  const atual = await pelo('DELETE', '/itens/l2');
  const papel = linhas(viaDaCozinha(atual, true));
  assert.ok(papel.includes('1x Space Bacon'));
  assert.equal(papel.includes('1x Coca 350ml'), false, 'item removido saiu no papel');
});

test('última via: nenhuma antes do primeiro envio, e a anterior se a última foi toda removida', async () => {
  assert.equal(ultimaVia(comanda), null);
  assert.equal(ultimaVia(await loja.lancar(comanda, 'l1', LANCHE)), null);
  await enviar();
  await loja.lancar(comanda, 'l2', COCA);
  assert.equal(ultimaVia(await enviar()).numero, 2);
  assert.equal(ultimaVia(await pelo('DELETE', '/itens/l2')).numero, 1);
});

// ---------- Comanda do caixa ----------

test('a comanda do caixa: aberta é para conferência, fechada traz o pagamento', async () => {
  const aberta = await loja.lancar(comanda, 'l1', { ...LANCHE, observacao: 'Sem cebola' });
  const antes = linhas(comandaDoCaixa(aberta));
  assert.ok(antes.includes('Para conferência'));
  assert.ok(antes.includes('Ao ponto. Sem cebola'));
  assert.doesNotMatch(antes.join('\n'), /Pagamento|Fechada/);

  const fechada = await pelo('POST', '/fechar', { versao: aberta.versao, formaPagamento: 'CARTAO_DEBITO' });
  const depois = linhas(comandaDoCaixa(fechada));
  assert.equal(depois[0], 'SPACE BURGUER');
  assert.match(depois.join('\n'), /Fechada \d\d\/\d\d\/\d{4} às \d\d:\d\d, Caixa/);
  assert.ok(depois.includes('Pagamento: Cartão de débito'));
  assert.equal(depois.includes('Para conferência'), false);
  assert.equal(depois.at(-1), 'Não é documento fiscal');
});

test('somar a coluna da direita dá o total, com adicionais e mais de uma unidade', async () => {
  const doisAdicionais = [...UM_BACON, { adicionalId: 'queijo', quantidade: 3 }];
  await loja.lancar(comanda, 'l1', { ...LANCHE, quantidade: 2, adicionais: doisAdicionais });
  await loja.lancar(comanda, 'l2', { ...COCA, quantidade: 3 });
  const atual = await loja.lancar(comanda, 'l3', { ...LANCHE, itemId: 'combo' });

  const papel = linhas(comandaDoCaixa(atual));
  assert.ok(papel.includes('2x Space Bacon | 64,00'));
  assert.ok(papel.includes('+ 1x Bacon (cada) | 18,00'));
  assert.ok(papel.includes('+ 3x Queijo (cada) | 27,00'));

  const valores = papel.filter((linha) => / \| \d+,\d\d$/.test(linha)).map((linha) => linha.split(' | ')[1]);
  assert.equal(valores.length, 5);
  const soma = valores.reduce((total, valor) => total + Number(valor.replace(',', '')), 0); // "64,00" = 6400 centavos
  assert.equal(soma, atual.totalCentavos);
  assert.ok(papel.includes('TOTAL | R$\u00a0182,00'), papel.join('\n'));
});

// ---------- Este aparelho imprime ----------

test('"Este aparelho imprime" começa desligado, e dá para ligar e desligar', () => {
  const gaveta = new Map();
  globalThis.localStorage = {
    getItem: (chave) => gaveta.get(chave) ?? null,
    setItem: (chave, valor) => gaveta.set(chave, String(valor)),
    removeItem: (chave) => gaveta.delete(chave),
  };
  assert.equal(esteAparelhoImprime(), false);
  definirSeImprime(true);
  assert.equal(esteAparelhoImprime(), true);
  definirSeImprime(false);
  assert.equal(esteAparelhoImprime(), false);
});
