// Ferramentas usadas por todos os testes.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { prisma } from '../src/prisma.js';

// Trava de segurança: os testes apagam tudo, então só rodam no banco temporário.
if (!process.env.DATABASE_URL?.startsWith('mongodb://127.0.0.1:')) {
  throw new Error('Os testes só rodam no banco temporário. Use: npm test');
}

export { prisma };

export async function limparBanco() {
  await prisma.comanda.deleteMany();
  await prisma.mesa.deleteMany();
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
