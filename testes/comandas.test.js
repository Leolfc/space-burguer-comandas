import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { abrirLoja, Aparelho, COCA, LANCHE, limparMesas, prisma } from './apoio.js';

let loja;
let ana;
let caixa;
let comanda; // todo teste começa com a Mesa 2 aberta e vazia

before(async () => {
  loja = await abrirLoja();
  ({ ana, caixa } = loja);
});
after(() => loja.fechar());
beforeEach(async () => {
  await limparMesas();
  comanda = await loja.abrirMesa(2);
});

const itens = () => `/comandas/${comanda.id}/itens`;
const ler = async () => (await ana.pedir('GET', `/comandas/${comanda.id}`)).dados;
const lancar = (linhaId, item, aparelho = ana) => aparelho.pedir('POST', itens(), { linhaId, ...item });
const editar = (linhaId, pedido, aparelho = ana) => aparelho.pedir('PUT', `${itens()}/${linhaId}`, pedido);
const remover = (linhaId, aparelho = ana) => aparelho.pedir('DELETE', `${itens()}/${linhaId}`);
const fechar = (versao, formaPagamento = 'PIX') =>
  caixa.pedir('POST', `/comandas/${comanda.id}/fechar`, { versao, formaPagamento });
const cancelar = () => ana.pedir('POST', `/comandas/${comanda.id}/cancelar`);

function confere(resposta, status, codigo) {
  assert.equal(resposta.status, status, JSON.stringify(resposta.dados));
  assert.equal(resposta.dados.codigo, codigo);
}

// ---------- Abrir ----------

test('a comanda nasce no formato combinado no plano', async () => {
  const mesa = await prisma.mesa.findUnique({ where: { numero: 2 } });
  assert.deepEqual(comanda, {
    id: comanda.id,
    versao: 1,
    status: 'ABERTA',
    mesa: { id: mesa.id, numero: 2, nome: null },
    abertaEm: comanda.abertaEm,
    abertaPor: 'Ana',
    itens: [],
    totalCentavos: 0,
    encerradaEm: null,
    encerradaPor: null,
    formaPagamento: null,
  });
  assert.deepEqual(await ler(), comanda);
});

test('10 aparelhos abrem a mesma mesa juntos: 1 consegue, e 9 recebem a comanda que já existe', async () => {
  const { id: mesaId } = await prisma.mesa.create({ data: { numero: 3 } });
  const respostas = await Promise.all(
    Array.from({ length: 10 }, () => ana.pedir('POST', '/comandas', { mesaId })),
  );
  const abertas = respostas.filter(({ status }) => status === 201);
  assert.equal(abertas.length, 1);
  for (const resposta of respostas) {
    if (resposta === abertas[0]) continue;
    confere(resposta, 409, 'MESA_OCUPADA');
    assert.equal(resposta.dados.comandaId, abertas[0].dados.id);
  }
});

test('mesa desativada ou que não existe não abre comanda', async () => {
  const { id } = await prisma.mesa.create({ data: { numero: 3, ativa: false } });
  confere(await ana.pedir('POST', '/comandas', { mesaId: id }), 409, 'MESA_DESATIVADA');
  for (const mesaId of [undefined, 'abc', '0'.repeat(24), { $ne: null }]) {
    confere(await ana.pedir('POST', '/comandas', { mesaId }), 404, 'MESA_INEXISTENTE');
  }
  confere(await ana.pedir('POST', '/comandas'), 404, 'MESA_INEXISTENTE');
});

test('comanda que não existe responde 404, e sem login ninguém vê nada', async () => {
  for (const id of ['abc', '0'.repeat(24)]) {
    confere(await ana.pedir('GET', `/comandas/${id}`), 404, 'COMANDA_INEXISTENTE');
    confere(await ana.pedir('POST', `/comandas/${id}/cancelar`), 404, 'COMANDA_INEXISTENTE');
  }
  const estranho = new Aparelho(loja.servidor);
  confere(await estranho.pedir('GET', `/comandas/${comanda.id}`), 401, 'SEM_LOGIN');
  confere(await estranho.pedir('POST', itens(), { linhaId: 'l1', ...COCA }), 401, 'SEM_LOGIN');
});

// ---------- Lançar ----------

test('o item entra com nome, tipo e preço do cardápio, e a conta fecha', async () => {
  const { status, dados } = await lancar('l1', {
    ...LANCHE,
    quantidade: 2,
    adicionais: [{ adicionalId: 'bacon', quantidade: 1 }, { adicionalId: 'queijo', quantidade: 2 }],
    observacao: '  Sem cebola\n e sem  tomate ',
  });
  assert.equal(status, 201);
  assert.equal(dados.versao, 2);
  const [item] = dados.itens;
  assert.deepEqual(item, {
    linhaId: 'l1',
    itemId: 'lanche',
    nome: 'Space Bacon 🥓',
    tipo: 'HAMBURGUER',
    precoCentavos: 3200,
    quantidade: 2,
    adicionais: [
      { adicionalId: 'bacon', nome: 'Bacon 🥓', precoCentavos: 900, quantidade: 1 },
      { adicionalId: 'queijo', nome: 'Queijo', precoCentavos: 450, quantidade: 2 },
    ],
    pontoCarne: 'AO_PONTO',
    observacao: 'Sem cebola e sem tomate',
    subtotalCentavos: 2 * (3200 + 900 + 2 * 450),
    lancadoEm: item.lancadoEm,
    lancadoPor: 'Ana',
    viaCozinha: null,
    enviadoEm: null,
    enviadoPor: null,
  });
  assert.equal((await lancar('l2', COCA)).dados.totalCentavos, 10_000 + 700);
});

test('pastel entra com o adicional de pastel e sem ponto da carne', async () => {
  const { status, dados } = await lancar('l1', {
    ...COCA,
    itemId: 'pastel',
    adicionais: [{ adicionalId: 'catupiry', quantidade: 2 }],
  });
  assert.equal(status, 201);
  assert.equal(dados.itens[0].tipo, 'PASTEL');
  assert.deepEqual(dados.itens[0].adicionais, [
    { adicionalId: 'catupiry', nome: 'Catupiry', precoCentavos: 600, quantidade: 2 },
  ]);
  assert.equal(dados.totalCentavos, 1200 + 2 * 600);
});

test('preço, nome e tipo mandados pela tela são ignorados', async () => {
  const { dados } = await lancar('l1', {
    ...LANCHE,
    nome: 'Lanche barato',
    tipo: 'BEBIDA',
    precoCentavos: 100,
    subtotalCentavos: 100,
    adicionais: [{ adicionalId: 'bacon', quantidade: 1, precoCentavos: 1 }],
  });
  assert.equal(dados.itens[0].nome, 'Space Bacon 🥓');
  assert.equal(dados.itens[0].tipo, 'HAMBURGUER');
  assert.equal(dados.totalCentavos, 4100);
});

test('observação é aceita em todos os tipos de item, e é sempre opcional', async () => {
  const exemplos = [
    ['lanche', 'AO_PONTO', 'Sem cebola'],
    ['combo', 'AO_PONTO', '1 ao ponto, 1 bem passado'],
    ['porcao', null, 'Acompanhamentos: cheddar e barbecue'],
    ['pastel', null, 'Bem frito'],
    ['coca', null, 'Sem gelo'],
  ];
  for (const [itemId, pontoCarne, observacao] of exemplos) {
    await loja.lancar(comanda, `${itemId}-com`, { itemId, quantidade: 1, pontoCarne, observacao });
    await loja.lancar(comanda, `${itemId}-sem`, { itemId, quantidade: 1, pontoCarne });
  }
  const gravadas = (await ler()).itens.map((item) => item.observacao);
  assert.deepEqual(gravadas, exemplos.flatMap(([, , observacao]) => [observacao, null]));

  const editada = await editar('coca-sem', { ...COCA, observacao: 'Com limão' });
  assert.equal(editada.dados.itens.at(-1).observacao, 'Com limão');
});

test('o que fere uma regra é recusado, e a comanda continua como estava', async () => {
  const bacon = (quantidade) => ({ adicionalId: 'bacon', quantidade });
  const recusados = {
    'hambúrguer sem ponto': { ...LANCHE, pontoCarne: null },
    'ponto que não existe': { ...LANCHE, pontoCarne: 'CRU' },
    'ponto em lista': { ...LANCHE, pontoCarne: ['AO_PONTO'] },
    'combo sem ponto': { ...LANCHE, itemId: 'combo', pontoCarne: undefined },
    'ponto em bebida': { ...COCA, pontoCarne: 'AO_PONTO' },
    'adicional em bebida': { ...COCA, adicionais: [bacon(1)] },
    'adicional em porção': { ...COCA, itemId: 'porcao', adicionais: [bacon(1)] },
    'adicional de hambúrguer no pastel': { ...COCA, itemId: 'pastel', adicionais: [bacon(1)] },
    'adicional de pastel no hambúrguer': { ...LANCHE, adicionais: [{ adicionalId: 'catupiry', quantidade: 1 }] },
    'ponto da carne no pastel': { ...COCA, itemId: 'pastel', pontoCarne: 'AO_PONTO' },
    '5 do mesmo adicional': { ...LANCHE, adicionais: [bacon(5)] },
    'o mesmo adicional duas vezes': { ...LANCHE, adicionais: [bacon(4), bacon(1)] },
    'zero do adicional': { ...LANCHE, adicionais: [bacon(0)] },
    'adicional vazio': { ...LANCHE, adicionais: [null] },
    'adicionais que não são lista': { ...LANCHE, adicionais: 'bacon' },
    'quantidade zero': { ...COCA, quantidade: 0 },
    'quantidade negativa': { ...COCA, quantidade: -1 },
    'quantidade quebrada': { ...COCA, quantidade: 1.5 },
    'quantidade em texto': { ...COCA, quantidade: '2' },
    'quantidade de 100': { ...COCA, quantidade: 100 },
    'observação de 201 letras': { ...COCA, observacao: 'x'.repeat(201) },
  };
  for (const [motivo, item] of Object.entries(recusados)) {
    const { status, dados } = await lancar('l1', item);
    assert.equal(status, 400, motivo);
    assert.equal(dados.codigo, 'PEDIDO_INVALIDO', motivo);
  }
  for (const linhaId of [undefined, '', 'com espaço', 'x'.repeat(65), 7]) {
    confere(await lancar(linhaId, COCA), 400, 'PEDIDO_INVALIDO');
  }
  confere(await ana.pedir('POST', itens()), 400, 'PEDIDO_INVALIDO');
  assert.deepEqual(await ler(), comanda);

  // No limite exato, passa.
  await loja.lancar(comanda, 'l1', { ...LANCHE, quantidade: 99, adicionais: [bacon(4)], observacao: 'x'.repeat(200) });
});

test('item esgotado, item que saiu do cardápio e adicional desconhecido são recusados', async () => {
  confere(await lancar('l1', { ...LANCHE, itemId: 'esgotado' }), 409, 'ITEM_INDISPONIVEL');
  confere(await lancar('l1', { ...LANCHE, itemId: 'nao-existe' }), 409, 'ITEM_INDISPONIVEL');
  const adicionais = [{ adicionalId: 'nao-existe', quantidade: 1 }];
  confere(await lancar('l1', { ...LANCHE, adicionais }), 409, 'ITEM_INDISPONIVEL');
  assert.deepEqual(await ler(), comanda);
});

test('o mesmo linhaId enviado de novo não duplica o item, nem com os dois pedidos juntos', async () => {
  const primeiro = await lancar('l1', COCA);
  const repetido = await lancar('l1', COCA);
  assert.equal(repetido.status, 201);
  assert.deepEqual(repetido.dados, primeiro.dados);

  await Promise.all([1, 2, 3].map(() => loja.lancar(comanda, 'l2', LANCHE)));
  assert.deepEqual((await ler()).itens.map(({ linhaId }) => linhaId), ['l1', 'l2']);
});

test('reenvio de um item já removido não o traz de volta', async () => {
  await lancar('l1', COCA);
  await remover('l1');
  const { status, dados } = await lancar('l1', COCA);
  assert.equal(status, 201);
  assert.deepEqual(dados.itens, []);
});

test('10 itens lançados ao mesmo tempo por dois aparelhos: todos aparecem na comanda', async () => {
  const linhas = Array.from({ length: 10 }, (_, i) => `l${i}`);
  const respostas = await Promise.all(linhas.map((linhaId, i) => lancar(linhaId, COCA, i % 2 ? ana : caixa)));
  for (const { status, dados } of respostas) assert.equal(status, 201, dados.erro);

  const { itens: lancados, versao, totalCentavos } = await ler();
  assert.deepEqual(lancados.map(({ linhaId }) => linhaId).sort(), linhas);
  assert.equal(versao, 11, 'a versão sobe 1 por mudança');
  assert.equal(totalCentavos, 7000);
});

// ---------- Cardápio que muda depois do lançamento ----------

test('o preço muda no site: a linha lançada não muda, e só o que é novo tem o preço novo', async () => {
  await lancar('l1', { ...LANCHE, adicionais: [{ adicionalId: 'bacon', quantidade: 1 }] });

  await loja.comSiteMudado(
    (site) => {
      site.respostas['/buscar/hamburguers'][0].preco = 40;
      site.respostas['/adicionais'][0].preco = 10;
      site.respostas['/adicionais'][1].preco = 5;
    },
    async (aparelho) => {
      assert.equal((await aparelho.pedir('GET', `/comandas/${comanda.id}`)).dados.totalCentavos, 4100);

      const adicionais = [{ adicionalId: 'bacon', quantidade: 2 }, { adicionalId: 'queijo', quantidade: 1 }];
      const { dados } = await editar('l1', { ...LANCHE, quantidade: 2, adicionais }, aparelho);
      const [item] = dados.itens;
      assert.equal(item.precoCentavos, 3200);
      assert.deepEqual(item.adicionais.map(({ precoCentavos }) => precoCentavos), [900, 500]);
      assert.equal(item.subtotalCentavos, 2 * (3200 + 2 * 900 + 500));

      assert.equal((await lancar('l2', LANCHE, aparelho)).dados.itens[1].precoCentavos, 4000);
    },
  );
});

test('o lanche esgotou: reenvio e diminuir funcionam, aumentar não', async () => {
  const pedido = { ...LANCHE, quantidade: 2 };
  await lancar('l1', pedido);

  await loja.comSiteMudado(
    (site) => (site.respostas['/buscar/hamburguers'][0].indisponivel = true),
    async (aparelho) => {
      assert.equal((await lancar('l1', pedido, aparelho)).status, 201);
      confere(await lancar('l2', pedido, aparelho), 409, 'ITEM_INDISPONIVEL');
      confere(await editar('l1', { ...pedido, quantidade: 3 }, aparelho), 409, 'ITEM_INDISPONIVEL');
      assert.equal((await editar('l1', { ...pedido, quantidade: 1 }, aparelho)).dados.totalCentavos, 3200);
    },
  );
});

test('o bacon acabou: quem já tem fica, mas ninguém pede mais bacon', async () => {
  const bacon = (quantidade) => [{ adicionalId: 'bacon', quantidade }];
  await lancar('l1', { ...LANCHE, quantidade: 2, adicionais: bacon(2) });
  await lancar('l2', LANCHE);

  await loja.comSiteMudado(
    (site) => (site.respostas['/adicionais'][0].ativo = false),
    async (aparelho) => {
      const tentar = (linhaId, mudanca) => editar(linhaId, { ...LANCHE, ...mudanca }, aparelho);
      confere(await tentar('l1', { quantidade: 2, adicionais: bacon(3) }), 409, 'ITEM_INDISPONIVEL');
      // Um lanche a mais com 2 bacons também pede mais bacon.
      const maisUm = await tentar('l1', { quantidade: 3, adicionais: bacon(2) });
      confere(maisUm, 409, 'ITEM_INDISPONIVEL');
      assert.match(maisUm.dados.erro, /Bacon/);
      confere(await tentar('l2', { adicionais: bacon(1) }), 409, 'ITEM_INDISPONIVEL');

      assert.equal((await tentar('l1', { quantidade: 2, adicionais: bacon(1) })).status, 200);
      assert.equal((await tentar('l1', { quantidade: 3, adicionais: [] })).status, 200);
    },
  );
});

test('site fora do ar e sem cópia: dá para diminuir, trocar o ponto e remover, mas não pedir mais', async () => {
  await lancar('l1', { ...LANCHE, quantidade: 2 });

  await loja.comSiteMudado(
    (site) => (site.foraDoAr = true),
    async (aparelho) => {
      confere(await editar('l1', { ...LANCHE, quantidade: 3 }, aparelho), 503, 'CARDAPIO_FORA_DO_AR');
      confere(await lancar('l2', COCA, aparelho), 503, 'CARDAPIO_FORA_DO_AR');

      const { status, dados } = await editar('l1', { ...LANCHE, pontoCarne: 'BEM_PASSADO', observacao: 'Sem sal' }, aparelho);
      assert.equal(status, 200);
      const [item] = dados.itens;
      assert.deepEqual([item.quantidade, item.pontoCarne, item.observacao], [1, 'BEM_PASSADO', 'Sem sal']);
      assert.equal((await remover('l1', aparelho)).status, 200);
    },
  );
});

// ---------- Editar e remover ----------

test('editar segue as mesmas regras de lançar e não perde quem lançou', async () => {
  const { dados: antes } = await lancar('l1', LANCHE);
  confere(await editar('l1', { ...LANCHE, pontoCarne: null }), 400, 'PEDIDO_INVALIDO');
  confere(await editar('l1', { ...LANCHE, quantidade: 0 }), 400, 'PEDIDO_INVALIDO');
  confere(await ana.pedir('PUT', `${itens()}/l1`), 400, 'PEDIDO_INVALIDO');
  assert.deepEqual(await ler(), antes);

  const { dados } = await editar('l1', { ...LANCHE, itemId: 'coca', pontoCarne: 'MAL_PASSADO' }, caixa);
  assert.equal(dados.versao, 3);
  assert.deepEqual(dados.itens, [{ ...antes.itens[0], pontoCarne: 'MAL_PASSADO' }]);
});

test('editar sem mudar nada não sobe a versão, então não atrapalha quem está fechando', async () => {
  const adicionais = [{ adicionalId: 'bacon', quantidade: 1 }, { adicionalId: 'queijo', quantidade: 1 }];
  const { dados } = await lancar('l1', { ...LANCHE, adicionais });
  const igual = await editar('l1', { ...LANCHE, adicionais: adicionais.toReversed(), observacao: ' ' });
  assert.equal(igual.status, 200);
  assert.deepEqual(igual.dados, dados);
});

test('item removido some da tela e do total, mas fica no banco com quem removeu', async () => {
  await lancar('l1', LANCHE);
  await lancar('l2', COCA);
  const { status, dados } = await remover('l1', caixa);
  assert.equal(status, 200);
  assert.deepEqual(dados.itens.map(({ linhaId }) => linhaId), ['l2']);
  assert.equal(dados.totalCentavos, 700);

  const { itens: noBanco } = await prisma.comanda.findUnique({ where: { id: comanda.id } });
  assert.equal(noBanco.length, 2);
  assert.equal(noBanco[0].removidoPor, 'Caixa');
  assert.ok(noBanco[0].removidoEm instanceof Date);

  // Pedido repetido: continua tudo igual, e quem removeu primeiro continua registrado.
  assert.deepEqual((await remover('l1', ana)).dados, dados);
  confere(await editar('l1', LANCHE), 404, 'ITEM_REMOVIDO');
  confere(await remover('nunca-existiu'), 404, 'ITEM_INEXISTENTE');
});

// ---------- Fechar e cancelar ----------

test('fechar grava total, pagamento, quem e quando, e libera a mesa', async () => {
  await lancar('l1', { ...LANCHE, quantidade: 2 });
  const { dados: antes } = await lancar('l2', COCA);

  const { status, dados } = await fechar(antes.versao, 'CARTAO_DEBITO');
  assert.equal(status, 200);
  assert.deepEqual(dados, {
    ...antes,
    versao: antes.versao + 1,
    status: 'FECHADA',
    totalCentavos: 7100,
    encerradaEm: dados.encerradaEm,
    encerradaPor: 'Caixa',
    formaPagamento: 'CARTAO_DEBITO',
  });
  assert.ok(dados.encerradaEm);
  assert.equal((await prisma.comanda.findUnique({ where: { id: comanda.id } })).totalCentavos, 7100);

  const outra = await ana.pedir('POST', '/comandas', { mesaId: comanda.mesa.id });
  assert.equal(outra.status, 201);
  assert.notEqual(outra.dados.id, comanda.id);
  assert.deepEqual(await ler(), dados, 'abrir de novo mexeu na comanda antiga');
});

test('fechar com versão antiga é recusado e mostra a comanda atual, que continua aberta', async () => {
  const { dados: oQueOCaixaVe } = await lancar('l1', LANCHE);
  const { dados: atual } = await lancar('l2', COCA);

  const resposta = await fechar(oQueOCaixaVe.versao);
  confere(resposta, 409, 'COMANDA_MUDOU');
  assert.deepEqual(resposta.dados.comanda, atual);
  assert.deepEqual(await ler(), atual);
  assert.equal((await fechar(atual.versao)).status, 200);
});

test('lançar e fechar no mesmo instante: nunca valem os dois', async () => {
  for (let rodada = 1; rodada <= 10; rodada++) {
    await limparMesas();
    comanda = await loja.abrirMesa(2);
    const { dados: oQueOCaixaVe } = await lancar('l1', LANCHE);

    const [lancamento, fechamento] = await Promise.all([lancar('l2', COCA), fechar(oQueOCaixaVe.versao)]);
    const final = await ler();
    if (fechamento.status === 200) {
      confere(lancamento, 409, 'COMANDA_ENCERRADA');
      assert.deepEqual([final.status, final.totalCentavos, final.itens.length], ['FECHADA', 3200, 1]);
    } else {
      confere(fechamento, 409, 'COMANDA_MUDOU');
      assert.equal(lancamento.status, 201);
      assert.deepEqual([final.status, final.totalCentavos, final.itens.length], ['ABERTA', 3900, 2]);
    }
  }
});

test('fechar sem itens, sem versão ou com pagamento desconhecido é recusado', async () => {
  confere(await fechar(1), 400, 'COMANDA_VAZIA');
  const { dados } = await lancar('l1', COCA);
  for (const forma of [null, 'FIADO', ['PIX']]) confere(await fechar(dados.versao, forma), 400, 'PEDIDO_INVALIDO');
  for (const versao of [undefined, null, String(dados.versao)]) confere(await fechar(versao), 400, 'PEDIDO_INVALIDO');
  confere(await ana.pedir('POST', `/comandas/${comanda.id}/fechar`), 400, 'PEDIDO_INVALIDO');
  assert.deepEqual(await ler(), dados);
});

test('comanda encerrada não muda mais, e o erro diz quem encerrou', async () => {
  const { dados } = await lancar('l1', COCA);
  const { dados: fechada } = await fechar(dados.versao);

  const tentativas = [
    await lancar('l2', COCA),
    await editar('l1', { ...COCA, quantidade: 2 }),
    await remover('l1'),
    await fechar(fechada.versao),
    await cancelar(),
  ];
  for (const tentativa of tentativas) {
    confere(tentativa, 409, 'COMANDA_ENCERRADA');
    assert.match(tentativa.dados.erro, /encerrada por Caixa/);
  }
  assert.deepEqual(await ler(), fechada);
});

test('cancelar só vale para comanda sem itens, e libera a mesa', async () => {
  await lancar('l1', COCA);
  confere(await cancelar(), 409, 'COMANDA_COM_ITENS');

  await remover('l1');
  const { status, dados } = await cancelar();
  assert.equal(status, 200);
  assert.deepEqual(
    [dados.status, dados.encerradaPor, dados.formaPagamento, dados.totalCentavos],
    ['CANCELADA', 'Ana', null, 0],
  );
  assert.equal((await ana.pedir('POST', '/comandas', { mesaId: comanda.mesa.id })).status, 201);
});

// ---------- Histórico ----------

const historico = (dia) => ana.pedir('GET', `/comandas?dia=${dia}`);

test('o dia do histórico é o de Brasília, da meia-noite até um instante antes da outra', async () => {
  const encerradas = [
    ['2026-12-01T23:59:59.999-03:00', 100],
    ['2026-12-02T00:00:00.000-03:00', 1000],
    ['2026-12-02T21:30:00.000-03:00', 2000], // no banco já é dia 3, 00h30
    ['2026-12-02T23:59:59.999-03:00', 3000],
    ['2026-12-03T00:00:00.000-03:00', 100],
  ];
  for (const [i, [encerradaEm, totalCentavos]] of encerradas.entries()) {
    await prisma.comanda.create({
      data: {
        mesaId: comanda.mesa.id,
        travaMesa: `encerrada:${i}`,
        status: 'FECHADA',
        abertaPor: 'Ana',
        encerradaEm: new Date(encerradaEm),
        encerradaPor: 'Caixa',
        formaPagamento: 'PIX',
        totalCentavos,
      },
    });
  }

  const { status, dados } = await historico('2026-12-02');
  assert.equal(status, 200);
  assert.equal(dados.dia, '2026-12-02');
  assert.equal(dados.totalCentavos, 6000);
  assert.deepEqual(dados.comandas.map(({ totalCentavos }) => totalCentavos), [3000, 2000, 1000]);
});

test('o histórico mostra fechadas e canceladas, e não mostra a que está aberta', async () => {
  const { dados } = await lancar('l1', LANCHE);
  const { dados: fechada } = await fechar(dados.versao, 'DINHEIRO');
  const porEngano = await loja.abrirMesa(3);
  await ana.pedir('POST', `/comandas/${porEngano.id}/cancelar`);
  await loja.abrirMesa(4);

  // O dia em Brasília no momento do fechamento.
  const dia = new Date(new Date(fechada.encerradaEm) - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const { comandas, totalCentavos } = (await historico(dia)).dados;
  assert.equal(totalCentavos, 3200);
  assert.deepEqual(comandas.map(({ status }) => status), ['CANCELADA', 'FECHADA']);
  assert.deepEqual(comandas[1], {
    id: fechada.id,
    mesa: fechada.mesa,
    status: 'FECHADA',
    abertaEm: fechada.abertaEm,
    encerradaEm: fechada.encerradaEm,
    formaPagamento: 'DINHEIRO',
    totalCentavos: 3200,
  });
});

test('o histórico soma cada forma de pagamento, e as quatro juntas dão o total do dia', async () => {
  const encerradas = [
    ['PIX', 4100],
    ['PIX', 700],
    ['DINHEIRO', 3200],
    ['CARTAO_CREDITO', 5200],
    [null, 0], // cancelada
  ];
  for (const [i, [formaPagamento, totalCentavos]] of encerradas.entries()) {
    await prisma.comanda.create({
      data: {
        mesaId: comanda.mesa.id,
        travaMesa: `encerrada:${i}`,
        status: formaPagamento ? 'FECHADA' : 'CANCELADA',
        abertaPor: 'Ana',
        encerradaEm: new Date('2026-12-02T20:00:00-03:00'),
        encerradaPor: 'Caixa',
        formaPagamento,
        totalCentavos,
      },
    });
  }

  const { dados } = await historico('2026-12-02');
  assert.deepEqual(dados.totalPorPagamento, { DINHEIRO: 3200, PIX: 4800, CARTAO_DEBITO: 0, CARTAO_CREDITO: 5200 });
  assert.equal(dados.totalCentavos, 13200);
  assert.equal(dados.comandas.length, 5);
});

test('dia sem venda vem vazio, e data inválida é recusada', async () => {
  assert.deepEqual((await historico('2020-01-01')).dados, {
    dia: '2020-01-01',
    totalCentavos: 0,
    totalPorPagamento: { DINHEIRO: 0, PIX: 0, CARTAO_DEBITO: 0, CARTAO_CREDITO: 0 },
    comandas: [],
  });
  for (const dia of ['', 'hoje', '2026-13-01', '2026-02-30', '2026-12', '02/12/2026', '2026-12-02T10:00']) {
    confere(await historico(dia), 400, 'DIA_INVALIDO');
  }
  confere(await ana.pedir('GET', '/comandas'), 400, 'DIA_INVALIDO');
  confere(await ana.pedir('GET', '/comandas?dia=2026-12-02&dia=2026-12-03'), 400, 'DIA_INVALIDO');
});
