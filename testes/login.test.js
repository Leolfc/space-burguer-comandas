import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { criarUsuario } from '../src/servicos/usuarios.js';
import { Aparelho, comServidorProprio, ligarServidor, limparBanco, prisma } from './apoio.js';

let servidor;
let celular;

before(async () => {
  servidor = await ligarServidor();
});

after(async () => {
  await servidor.desligar();
  await prisma.$disconnect();
});

beforeEach(async () => {
  await limparBanco();
  await criarUsuario({ nome: 'Ana', login: 'ana', senha: 'senha-da-ana' });
  celular = new Aparelho(servidor);
});

test('senha certa entra, e o sistema sabe quem é', async () => {
  const entrada = await celular.entrar('ana', 'senha-da-ana');
  assert.equal(entrada.status, 200);
  assert.equal(entrada.dados.usuario.nome, 'Ana');

  const eu = await celular.pedir('GET', '/eu');
  assert.equal(eu.status, 200);
  assert.deepEqual(eu.dados, entrada.dados);
});

test('a resposta do login não traz a senha nem o hash', async () => {
  const entrada = await celular.entrar('ana', 'senha-da-ana');
  assert.deepEqual(Object.keys(entrada.dados.usuario), ['id', 'nome']);
});

test('maiúscula e espaço no login não atrapalham (o teclado do celular põe sozinho)', async () => {
  assert.equal((await celular.entrar(' Ana ', 'senha-da-ana')).status, 200);
});

test('senha errada e login que não existe recebem a mesma resposta', async () => {
  const senhaErrada = await celular.entrar('ana', 'outra-senha');
  const loginErrado = await celular.entrar('ninguem', 'senha-da-ana');
  assert.equal(senhaErrada.status, 401);
  assert.equal(senhaErrada.dados.codigo, 'LOGIN_INVALIDO');
  assert.deepEqual(loginErrado.dados, senhaErrada.dados);
  assert.equal((await celular.pedir('GET', '/eu')).status, 401);
});

test('sem login, a API inteira responde 401, até em endereço que não existe', async () => {
  for (const caminho of ['/eu', '/mesas', '/qualquer-coisa']) {
    const resposta = await celular.pedir('GET', caminho);
    assert.equal(resposta.status, 401, caminho);
    assert.equal(resposta.dados.codigo, 'SEM_LOGIN');
  }
});

test('com login, endereço que não existe responde 404', async () => {
  await celular.entrar('ana', 'senha-da-ana');
  assert.equal((await celular.pedir('GET', '/qualquer-coisa')).status, 404);
});

test('depois de sair, o cookie antigo não serve mais', async () => {
  await celular.entrar('ana', 'senha-da-ana');
  const cookieAntigo = celular.cookie;
  assert.equal((await celular.pedir('POST', '/logout')).status, 204);

  celular.cookie = cookieAntigo;
  assert.equal((await celular.pedir('GET', '/eu')).status, 401);
});

test('entrar de novo troca o número da sessão, e o antigo deixa de valer', async () => {
  await celular.entrar('ana', 'senha-da-ana');
  const cookieAntigo = celular.cookie;
  await celular.entrar('ana', 'senha-da-ana');
  assert.notEqual(celular.cookie, cookieAntigo);

  celular.cookie = cookieAntigo;
  assert.equal((await celular.pedir('GET', '/eu')).status, 401);
});

test('usuário desativado perde o acesso na hora e não entra de novo', async () => {
  await celular.entrar('ana', 'senha-da-ana');
  await prisma.usuario.update({ where: { login: 'ana' }, data: { ativo: false } });

  assert.equal((await celular.pedir('GET', '/eu')).status, 401);
  assert.equal((await celular.entrar('ana', 'senha-da-ana')).status, 401);
});

test('o login sobrevive ao reinício do servidor', async () => {
  await celular.entrar('ana', 'senha-da-ana');
  // Um processo novo, com a memória vazia, é o mesmo que reiniciar.
  await comServidorProprio({}, async (reiniciado) => {
    celular.endereco = reiniciado.endereco;
    assert.equal((await celular.pedir('GET', '/eu')).dados.usuario?.nome, 'Ana');
  });
});

test('o login vence 12 horas depois de feito, mesmo com a pessoa usando o sistema', async () => {
  await celular.entrar('ana', 'senha-da-ana');
  const vencimento = async () => {
    const { cursor } = await prisma.$runCommandRaw({ find: 'sessoes', filter: {} });
    return new Date(cursor.firstBatch[0].expires.$date).getTime();
  };

  const combinado = await vencimento();
  const horas = (combinado - Date.now()) / 3_600_000;
  assert.ok(horas > 11.9 && horas <= 12, `venceria em ${horas} horas`);

  await celular.pedir('GET', '/eu');
  assert.equal(await vencimento(), combinado, 'usar o sistema empurrou o vencimento');

  await prisma.$runCommandRaw({
    update: 'sessoes',
    updates: [{ q: {}, u: { $set: { expires: { $date: new Date(Date.now() - 1000).toISOString() } } } }],
  });
  assert.equal((await celular.pedir('GET', '/eu')).status, 401);
});

// A contagem de erros fica na memória do servidor, então este teste usa um só dele.
test('10 senhas erradas travam aquele login por um tempo, sem travar os outros', async () => {
  await criarUsuario({ nome: 'Bia', login: 'bia', senha: 'senha-da-bia' });
  await comServidorProprio({}, async (outro) => {
    const invasor = new Aparelho(outro);
    for (let i = 0; i < 10; i++) {
      assert.equal((await invasor.entrar('ana', 'chute')).status, 401);
    }

    const travado = await invasor.entrar('ana', 'senha-da-ana');
    assert.equal(travado.status, 429);
    assert.equal(travado.dados.codigo, 'MUITAS_TENTATIVAS');

    assert.equal((await new Aparelho(outro).entrar('bia', 'senha-da-bia')).status, 200);
  });
});

test('acertar a senha não gasta tentativa', async () => {
  for (let i = 0; i < 12; i++) {
    assert.equal((await celular.entrar('ana', 'senha-da-ana')).status, 200);
  }
});

test('pedido malformado é recusado sem derrubar o servidor', async () => {
  assert.equal((await celular.pedir('POST', '/login', '{"login": ')).status, 400);
  assert.equal((await celular.pedir('POST', '/login')).status, 401);
  // Tentativa clássica de burlar login em MongoDB: mandar um comando no lugar do texto.
  assert.equal((await celular.entrar({ $ne: null }, { $ne: null })).status, 401);
  assert.equal((await celular.entrar('ana', 'senha-da-ana')).status, 200);
});

test('o cookie fica fora do alcance dos scripts da página e de outros sites', async () => {
  const { cookieNovo } = await celular.entrar('ana', 'senha-da-ana');
  assert.match(cookieNovo, /HttpOnly/);
  assert.match(cookieNovo, /SameSite=Lax/);
  assert.doesNotMatch(cookieNovo, /Secure/); // aqui não há HTTPS
});

test('em produção, atrás do proxy, o cookie só viaja por HTTPS e cada endereço tem sua contagem', async () => {
  await comServidorProprio({ NODE_ENV: 'production' }, async (producao) => {
    const deFora = (endereco) =>
      new Aparelho(producao, { 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': endereco });

    const daLoja = deFora('203.0.113.7');
    const entrada = await daLoja.entrar('ana', 'senha-da-ana');
    assert.equal(entrada.status, 200);
    assert.match(entrada.cookieNovo, /Secure/);
    assert.equal((await daLoja.pedir('GET', '/eu')).status, 200);

    // Alguém de fora chutando a senha da Ana não pode impedir a Ana de entrar.
    const invasor = deFora('198.51.100.9');
    for (let i = 0; i < 11; i++) await invasor.entrar('ana', 'chute');
    assert.equal((await invasor.entrar('ana', 'senha-da-ana')).status, 429);
    assert.equal((await daLoja.entrar('ana', 'senha-da-ana')).status, 200);
  });
});
