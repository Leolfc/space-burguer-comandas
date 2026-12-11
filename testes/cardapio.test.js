import assert from 'node:assert/strict';
import { after, before, beforeEach, mock, test } from 'node:test';
import {
  aceitaAdicionais,
  exigePontoDaCarne,
  grupoDoAdicional,
  grupoDoTipo,
  subtotalCentavos,
  tipoDoItem,
} from '../compartilhado/regras.js';
import { config } from '../src/config.js';
import { lerCardapio, montarCardapio } from '../src/servicos/cardapio.js';
import { criarUsuario } from '../src/servicos/usuarios.js';
import { Aparelho, comServidorProprio, ligarSiteDeMentira, limparBanco, prisma, rodarPrograma } from './apoio.js';

const UMA_BUSCA = ['GET /adicionais', 'GET /buscar/hamburguers', 'GET /categorias'];

// O que o site de mentira responde, no mesmo formato do site de verdade.
const respostasDoSite = () => ({
  '/buscar/hamburguers': [
    { id: 'i1', nome: 'Space Bacon 🥓', descricao: 'Pão', categoria: ['space'], preco: 32, imagem_url: '/uploads/bacon.jpg' },
    { id: 'i2', nome: 'Space Salada', descricao: '', categoria: ['space'], preco: 19.9, indisponivel: true },
    { id: 'i3', nome: 'Coca 350ml 🥤', descricao: '', categoria: ['bebidas'], preco: 7 },
    { id: 'i4', nome: 'Pastel de Queijo', descricao: '', categoria: ['pasteis'], preco: 12 },
    { id: 'i5', nome: 'Item Antigo', descricao: '', categoria: ['apagada'], preco: 10 },
  ],
  '/categorias': [{ id: 'c1', valor: 'pasteis', label: 'Pastéis' }],
  '/adicionais': [
    { id: 'a1', nome: 'Bacon 🥓', preco: 9, ativo: true },
    { id: 'a2', nome: 'Picles', preco: 8, ativo: false },
    { id: 'a3', nome: 'Catupiry', preco: 6, ativo: true, grupo: 'pastel' },
  ],
});

// ---------- Regras ----------

test('o tipo sai da categoria, na mesma ordem do site', () => {
  assert.equal(tipoDoItem(['space']), 'HAMBURGUER');
  assert.equal(tipoDoItem(['smash']), 'HAMBURGUER');
  assert.equal(tipoDoItem(['combo']), 'COMBO');
  assert.equal(tipoDoItem(['porcoes']), 'PORCAO');
  assert.equal(tipoDoItem(['bebidas']), 'BEBIDA');
  for (const categoria of ['pastel', 'pasteis', 'pasteis-doces', 'mini-pastel']) {
    assert.equal(tipoDoItem([categoria]), 'PASTEL', categoria);
  }

  // Em duas categorias, vale a primeira da ordem do site, e não a primeira da lista.
  assert.equal(tipoDoItem(['bebidas', 'combo']), 'COMBO');
  assert.equal(tipoDoItem(['combo', 'porcoes']), 'PORCAO');
});

test('categoria que não é space nem smash entra sem adicional, igual ao site', () => {
  for (const categoria of ['espetos', 'chopp', 'copo-limao-e-gelo', 'sucos']) {
    assert.equal(tipoDoItem([categoria]), 'OUTRO', categoria);
  }
});

// A observação vale para todos os tipos. Quem confere isso é comandas.test.js.
const TODOS_OS_TIPOS = ['HAMBURGUER', 'COMBO', 'PORCAO', 'PASTEL', 'BEBIDA', 'OUTRO'];

test('só hambúrguer e combo têm ponto da carne', () => {
  assert.deepEqual(TODOS_OS_TIPOS.filter(exigePontoDaCarne), ['HAMBURGUER', 'COMBO']);
});

test('hambúrguer, combo e pastel têm adicionais', () => {
  assert.deepEqual(TODOS_OS_TIPOS.filter(aceitaAdicionais), ['HAMBURGUER', 'COMBO', 'PASTEL']);
});

test('pastel enxerga os adicionais de pastel; os antigos, sem grupo, são de hambúrguer', () => {
  assert.equal(grupoDoTipo('PASTEL'), 'pastel');
  assert.equal(grupoDoTipo('HAMBURGUER'), 'hamburguer');
  assert.equal(grupoDoTipo('COMBO'), 'hamburguer');
  assert.equal(grupoDoAdicional({ grupo: 'pastel' }), 'pastel');
  assert.equal(grupoDoAdicional({ grupo: null }), 'hamburguer');
  assert.equal(grupoDoAdicional({}), 'hamburguer');
});

test('subtotal: (preço + adicionais) × quantidade', () => {
  const adicionais = [
    { precoCentavos: 900, quantidade: 2 },
    { precoCentavos: 450, quantidade: 1 },
  ];
  assert.equal(subtotalCentavos({ precoCentavos: 3200, quantidade: 1, adicionais: [] }), 3200);
  assert.equal(subtotalCentavos({ precoCentavos: 3200, quantidade: 3, adicionais }), 16350);
  assert.equal(subtotalCentavos({ precoCentavos: 230, quantidade: 3, adicionais: [] }), 690);
});

// ---------- Arrumar o que chegou do site ----------

// Arruma um item só, completando o que o teste não informou.
function arrumar(item) {
  const itens = [{ id: 'x', nome: 'X', descricao: '', categoria: ['space'], preco: 10, ...item }];
  const { cardapio, escondidos } = montarCardapio({ itens, categorias: [], adicionais: [] });
  return { item: cardapio.itens[0], escondidos };
}

test('o item sai no formato combinado no plano', () => {
  const { item } = arrumar({ nome: 'Space Bacon 🥓', preco: 32, novoItem: true, destaque: false });
  assert.deepEqual(item, {
    id: 'x',
    nome: 'Space Bacon 🥓',
    descricao: '',
    categorias: ['space'],
    tipo: 'HAMBURGUER',
    precoCentavos: 3200,
    indisponivel: false,
    imagemUrl: null,
  });
});

test('preço vira centavos exatos', () => {
  const exemplos = [[19.9, 1990], [8.7, 870], [32, 3200], ['7.50', 750], [0, 0]];
  for (const [preco, centavos] of exemplos) assert.equal(arrumar({ preco }).item.precoCentavos, centavos);
});

test('preço inválido esconde só aquele item e diz o motivo', () => {
  for (const preco of [null, undefined, 'a combinar', -5]) {
    const { item, escondidos } = arrumar({ preco });
    assert.equal(item, undefined);
    assert.deepEqual(escondidos, [{ nome: 'X', motivo: 'preço inválido' }]);
  }
});

test('o HTML sai dos textos e o que a pessoa escreveu fica', () => {
  const exemplos = [
    ['<b>Pão</b>, carne<br>e queijo', 'Pão, carne e queijo'],
    ['<p>Pão</p><p class="x">Carne</p>', 'Pão Carne'],
    ['Arroz&nbsp;&amp;&nbsp;feijão\n  da casa', 'Arroz & feijão da casa'],
    ['Pronto em < 10 min, serve > 2', 'Pronto em < 10 min, serve > 2'],
    [null, ''],
  ];
  for (const [descricao, limpa] of exemplos) assert.equal(arrumar({ descricao }).item.descricao, limpa);
  assert.equal(arrumar({ nome: 'X-Tudo <small>novo</small>' }).item.nome, 'X-Tudo novo');
});

test('a foto ganha o endereço completo do site', () => {
  const foto = (imagem_url) => arrumar({ imagem_url }).item.imagemUrl;
  assert.equal(foto('/uploads/a.jpg'), `${config.sitePrincipalUrl}/uploads/a.jpg`);
  assert.equal(foto('./img/a b.png'), `${config.sitePrincipalUrl}/img/a%20b.png`);
  assert.equal(foto('https://fotos.exemplo/a.jpg'), 'https://fotos.exemplo/a.jpg');
  assert.equal(foto(null), null);
  assert.equal(foto(''), null);
  assert.equal(foto('http://'), null);
});

test('categorias: as cinco fixas e depois as extras, sem repetir', () => {
  const categorias = [
    { valor: 'pasteis', label: 'Pastéis' },
    { valor: 'space', label: 'Space de novo' },
    { valor: 'pasteis', label: 'Pastéis' },
  ];
  const { cardapio } = montarCardapio({ itens: [], categorias, adicionais: [] });
  assert.deepEqual(
    cardapio.categorias.map(({ label }) => label),
    ['Space', 'Smash', 'Combos', 'Porções', 'Bebidas', 'Pastéis'],
  );
});

test('item sem categoria que o site mostre fica escondido', () => {
  for (const categoria of [['apagada'], [], null, 'space']) {
    const { item, escondidos } = arrumar({ categoria });
    assert.equal(item, undefined);
    assert.match(escondidos[0].motivo, /nenhuma categoria/);
  }
});

// ---------- Cópia guardada por 60 segundos ----------

let site;

before(async () => {
  site = await ligarSiteDeMentira(respostasDoSite());
  config.sitePrincipalUrl = site.endereco;
  // Só o relógio é falso: passarSegundos() adianta a hora sem o teste ter que esperar.
  mock.timers.enable({ apis: ['Date'], now: Date.now() });
});

after(async () => {
  mock.timers.reset();
  site.desligar();
  await prisma.$disconnect();
});

const passarSegundos = (segundos) => mock.timers.tick(segundos * 1000);

// Cada teste começa com o site funcionando e a cópia do teste anterior vencida.
beforeEach(() => {
  passarSegundos(61);
  Object.assign(site, { respostas: respostasDoSite(), pedidos: [], foraDoAr: false, mudo: false });
});

test('20 pedidos juntos geram uma busca só, e só com GET', async () => {
  const cardapios = await Promise.all(Array.from({ length: 20 }, lerCardapio));
  assert.deepEqual(site.pedidos.sort(), UMA_BUSCA);
  for (const cardapio of cardapios) assert.deepEqual(cardapio, cardapios[0]);
});

test('o cardápio vem do mais barato ao mais caro, sem o que o site esconde', async () => {
  const cardapio = await lerCardapio();
  assert.equal(cardapio.desatualizado, false);
  assert.equal(cardapio.atualizadoEm, new Date().toISOString());
  assert.deepEqual(
    cardapio.itens.map((item) => [item.nome, item.tipo, item.precoCentavos, item.indisponivel]),
    [
      ['Coca 350ml 🥤', 'BEBIDA', 700, false],
      ['Pastel de Queijo', 'PASTEL', 1200, false],
      ['Space Salada', 'HAMBURGUER', 1990, true],
      ['Space Bacon 🥓', 'HAMBURGUER', 3200, false],
    ],
  );
  assert.deepEqual(cardapio.adicionais, [
    { id: 'a1', nome: 'Bacon 🥓', precoCentavos: 900, grupo: 'hamburguer' },
    { id: 'a3', nome: 'Catupiry', precoCentavos: 600, grupo: 'pastel' },
  ]);
});

test('a cópia vale 60 segundos; depois disso chega o preço novo', async () => {
  const precoDaCoca = async () => (await lerCardapio()).itens.find(({ id }) => id === 'i3').precoCentavos;
  assert.equal(await precoDaCoca(), 700);
  site.respostas['/buscar/hamburguers'][2].preco = 8;

  passarSegundos(59);
  assert.equal(await precoDaCoca(), 700);
  assert.equal(site.pedidos.length, 3, 'buscou de novo antes da hora');

  passarSegundos(1);
  assert.equal(await precoDaCoca(), 800);
  assert.equal(site.pedidos.length, 6);
});

test('site fora do ar: usa a última cópia, espera 15 segundos e se recupera sozinho', async () => {
  const bom = await lerCardapio();
  passarSegundos(60);
  site.foraDoAr = true;
  site.pedidos = [];

  assert.deepEqual(await lerCardapio(), { ...bom, desatualizado: true });
  assert.equal(site.pedidos.length, 3);

  passarSegundos(14);
  assert.equal((await lerCardapio()).desatualizado, true);
  assert.equal(site.pedidos.length, 3, 'insistiu antes dos 15 segundos');

  passarSegundos(1);
  site.foraDoAr = false;
  const recuperado = await lerCardapio();
  assert.equal(recuperado.desatualizado, false);
  assert.notEqual(recuperado.atualizadoEm, bom.atualizadoEm);
});

test('se só os adicionais falharem, vale a cópia antiga inteira', async () => {
  const bom = await lerCardapio();
  passarSegundos(60);
  site.respostas['/adicionais'] = { erro: 'algo deu errado' };
  assert.deepEqual(await lerCardapio(), { ...bom, desatualizado: true });
});

test('site que aceita a conexão e não responde é abandonado em 5 segundos', async () => {
  await lerCardapio();
  passarSegundos(60);
  site.mudo = true;

  const inicio = performance.now();
  assert.equal((await lerCardapio()).desatualizado, true);
  const segundos = (performance.now() - inicio) / 1000;
  assert.ok(segundos > 4 && segundos < 7, `levou ${segundos} segundos`);
});

// ---------- Rota e script, com os programas de verdade ----------

test('GET /api/cardapio exige login e devolve o cardápio', async () => {
  await limparBanco();
  await criarUsuario({ nome: 'Ana', login: 'ana', senha: 'senha-da-ana' });

  await comServidorProprio({ SITE_PRINCIPAL_URL: `${site.endereco}/` }, async (servidor) => {
    const celular = new Aparelho(servidor);
    assert.equal((await celular.pedir('GET', '/cardapio')).status, 401);
    assert.deepEqual(site.pedidos, [], 'quem não entrou fez o servidor ir ao site');

    await celular.entrar('ana', 'senha-da-ana');
    const { status, dados } = await celular.pedir('GET', '/cardapio');
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(dados), ['atualizadoEm', 'categorias', 'itens', 'adicionais', 'desatualizado']);
    assert.equal(dados.itens.at(-1).imagemUrl, `${site.endereco}/uploads/bacon.jpg`);
  });
});

test('site fora do ar e nenhuma cópia: o servidor liga, e o cardápio responde 503', async () => {
  await limparBanco();
  await criarUsuario({ nome: 'Ana', login: 'ana', senha: 'senha-da-ana' });
  site.foraDoAr = true;

  await comServidorProprio({ SITE_PRINCIPAL_URL: site.endereco }, async (servidor) => {
    const celular = new Aparelho(servidor);
    await celular.entrar('ana', 'senha-da-ana');
    const { status, dados } = await celular.pedir('GET', '/cardapio');
    assert.equal(status, 503);
    assert.equal(dados.codigo, 'CARDAPIO_FORA_DO_AR');
  });
});

test('ver-cardapio mostra tipos, preços, indisponíveis e escondidos, só com GET', async () => {
  const { codigo, tela } = await rodarPrograma('scripts/ver-cardapio.js', {
    ambiente: { SITE_PRINCIPAL_URL: site.endereco },
  });
  assert.equal(codigo, 0, tela);
  assert.match(tela, /SPACE \(categoria "space"\): tipo HAMBURGUER, pede ponto da carne/);
  assert.match(tela, /PASTÉIS \(categoria "pasteis"\): tipo PASTEL, não pede ponto da carne/);
  assert.match(tela, /R\$ {2}19,90 {2}Space Salada {2}\[INDISPONÍVEL\]/);
  assert.match(tela, /Item Antigo: não está em nenhuma categoria/);
  assert.match(tela, /Picles: adicional desativado/);
  assert.deepEqual(site.pedidos.sort(), UMA_BUSCA);
});

test('ver-cardapio com o site fora do ar explica o que conferir', async () => {
  site.foraDoAr = true;
  const { codigo, tela } = await rodarPrograma('scripts/ver-cardapio.js', {
    ambiente: { SITE_PRINCIPAL_URL: site.endereco },
  });
  assert.equal(codigo, 1);
  assert.match(tela, /Não consegui buscar o cardápio/);
});
