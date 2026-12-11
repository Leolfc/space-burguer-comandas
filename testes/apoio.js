// Ferramentas usadas por todos os testes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { prisma } from '../src/prisma.js';
import { criarUsuario } from '../src/servicos/usuarios.js';

// Trava de segurança: os testes apagam tudo, então só rodam no banco temporário.
if (!process.env.DATABASE_URL?.startsWith('mongodb://127.0.0.1:')) {
  throw new Error('Os testes só rodam no banco temporário. Use: npm test');
}

export { prisma };

export async function limparMesas() {
  await prisma.comanda.deleteMany();
  await prisma.mesa.deleteMany();
}

export async function limparBanco() {
  await limparMesas();
  await prisma.usuario.deleteMany();
  await prisma.$runCommandRaw({ delete: 'sessoes', deletes: [{ q: {}, limit: 0 }] });
}

// Roda um programa do projeto e devolve o que ele escreveu na tela e o código de saída.
// "digitado" é o que a pessoa responderia no terminal, uma linha por resposta.
export function rodarPrograma(arquivo, { digitado = [], ambiente = {} } = {}) {
  return new Promise((ok) => {
    const processo = spawn(process.execPath, [arquivo], {
      env: { ...process.env, ...ambiente },
      timeout: 20_000, // se o programa travar, o teste falha em vez de esperar para sempre
    });
    let tela = '';
    processo.stdout.on('data', (texto) => (tela += texto));
    processo.stderr.on('data', (texto) => (tela += texto));
    processo.on('close', (codigo) => ok({ codigo, tela }));
    processo.stdin.end(digitado.map((linha) => `${linha}\n`).join(''));
  });
}

// Liga o servidor de verdade (src/server.js) numa porta livre.
export function ligarServidor(ambiente = {}) {
  return new Promise((ok, falhou) => {
    const processo = spawn(process.execPath, ['src/server.js'], { env: { ...process.env, ...ambiente } });
    let tela = '';
    const ler = (texto) => {
      tela += texto;
      const porta = tela.match(/http:\/\/localhost:(\d+)/)?.[1];
      if (porta) ok({ endereco: `http://127.0.0.1:${porta}`, desligar });
    };
    const desligar = () =>
      new Promise((desligou) => {
        processo.on('close', desligou);
        processo.kill();
      });
    processo.stdout.on('data', ler);
    processo.stderr.on('data', ler);
    processo.on('close', () => falhou(new Error(`O servidor não ligou:\n${tela}`)));
  });
}

// Liga um servidor só para um teste e desliga no fim, mesmo que o teste falhe.
export async function comServidorProprio(ambiente, teste) {
  const servidor = await ligarServidor(ambiente);
  try {
    await teste(servidor);
  } finally {
    await servidor.desligar();
  }
}

// Finge ser o site de delivery. O teste muda "respostas", "foraDoAr" e "mudo" quando quiser,
// e "pedidos" guarda tudo o que chegou, como "GET /categorias".
export async function ligarSiteDeMentira(respostas) {
  const site = { respostas, pedidos: [], foraDoAr: false, mudo: false };

  const servidor = createServer((req, res) => {
    const caminho = req.url.split('?')[0];
    site.pedidos.push(`${req.method} ${caminho}`);
    if (site.mudo) return; // aceita a conexão e nunca responde
    if (site.foraDoAr) res.statusCode = 500;
    res.end(JSON.stringify(site.respostas[caminho]));
  });
  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');

  site.endereco = `http://127.0.0.1:${servidor.address().port}`;
  site.desligar = () => {
    servidor.close();
    servidor.closeAllConnections();
  };
  return site;
}

// Um celular ou notebook: guarda o cookie entre um pedido e outro, como o navegador faz.
export class Aparelho {
  cookie = '';

  constructor(servidor, cabecalhos = {}) {
    this.endereco = servidor.endereco;
    this.cabecalhos = cabecalhos;
  }

  async pedir(metodo, caminho, corpo) {
    const resposta = await fetch(`${this.endereco}/api${caminho}`, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', Cookie: this.cookie, ...this.cabecalhos },
      body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
    });
    const [cookieNovo] = resposta.headers.getSetCookie();
    if (cookieNovo) this.cookie = cookieNovo.split(';')[0];
    const texto = await resposta.text();
    return { status: resposta.status, dados: texto ? JSON.parse(texto) : null, cookieNovo };
  }

  entrar(login, senha) {
    return this.pedir('POST', '/login', { login, senha });
  }
}

// O cardápio dos testes de mesas e comandas: um item de cada tipo, um esgotado, dois adicionais
// de hambúrguer e um de pastel.
const cardapioDaLoja = () => ({
  '/buscar/hamburguers': [
    { id: 'lanche', nome: 'Space Bacon 🥓', descricao: '', categoria: ['space'], preco: 32 },
    { id: 'combo', nome: 'Combo Casal', descricao: '', categoria: ['combo'], preco: 52 },
    { id: 'porcao', nome: 'Batata', descricao: '', categoria: ['porcoes'], preco: 22 },
    { id: 'pastel', nome: 'Pastel de Queijo', descricao: '', categoria: ['pasteis'], preco: 12 },
    { id: 'coca', nome: 'Coca 350ml 🥤', descricao: '', categoria: ['bebidas'], preco: 7 },
    { id: 'esgotado', nome: 'Space Salada', descricao: '', categoria: ['space'], preco: 19.9, indisponivel: true },
  ],
  '/categorias': [{ id: 'c1', valor: 'pasteis', label: 'Pastéis' }],
  '/adicionais': [
    { id: 'bacon', nome: 'Bacon 🥓', preco: 9, ativo: true },
    { id: 'queijo', nome: 'Queijo', preco: 4.5, ativo: true },
    { id: 'catupiry', nome: 'Catupiry', preco: 6, ativo: true, grupo: 'pastel' },
  ],
});

// O que a tela manda ao lançar, sem o linhaId.
export const LANCHE = { itemId: 'lanche', quantidade: 1, adicionais: [], pontoCarne: 'AO_PONTO', observacao: null };
export const COCA = { itemId: 'coca', quantidade: 1, adicionais: [], pontoCarne: null, observacao: null };

// A loja pronta para trabalhar: site de mentira, servidor ligado, a Ana no celular e o caixa no notebook.
export async function abrirLoja() {
  await limparBanco();
  const site = await ligarSiteDeMentira(cardapioDaLoja());
  const servidor = await ligarServidor({ SITE_PRINCIPAL_URL: site.endereco });

  async function entrarComo(nome, login) {
    await criarUsuario({ nome, login, senha: 'senha-de-teste' });
    const aparelho = new Aparelho(servidor);
    await aparelho.entrar(login, 'senha-de-teste');
    return aparelho;
  }

  return {
    servidor,
    ana: await entrarComo('Ana', 'ana'),
    caixa: await entrarComo('Caixa', 'caixa'),

    // Cria a mesa e abre a comanda dela, pela Ana.
    async abrirMesa(numero) {
      const mesa = await prisma.mesa.create({ data: { numero } });
      const { status, dados } = await this.ana.pedir('POST', '/comandas', { mesaId: mesa.id });
      assert.equal(status, 201);
      return dados;
    },

    // Lança um item que tem que dar certo e devolve a comanda. Ex.: lancar(comanda, 'l1', LANCHE)
    async lancar(comanda, linhaId, item) {
      const { status, dados } = await this.ana.pedir('POST', `/comandas/${comanda.id}/itens`, { linhaId, ...item });
      assert.equal(status, 201, dados.erro);
      return dados;
    },

    // Muda o site e continua num servidor recém-ligado, que ainda não tem cópia do cardápio.
    // É como esperar os 60 segundos da cópia vencer. O login continua valendo.
    async comSiteMudado(mudar, teste) {
      mudar(site);
      try {
        await comServidorProprio({ SITE_PRINCIPAL_URL: site.endereco }, async (outro) => {
          const aparelho = new Aparelho(outro);
          aparelho.cookie = this.ana.cookie;
          await teste(aparelho);
        });
      } finally {
        Object.assign(site, { respostas: cardapioDaLoja(), foraDoAr: false });
      }
    },

    async fechar() {
      await servidor.desligar();
      site.desligar();
      await prisma.$disconnect();
    },
  };
}
