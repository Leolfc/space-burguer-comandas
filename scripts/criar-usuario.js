// Cria um usuário, perguntando tudo no terminal. Se o login já existe, oferece trocar a senha.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { conectar, prisma } from '../src/prisma.js';
import {
  arrumarLogin,
  criarUsuario,
  problemaNaSenha,
  problemaNoLogin,
  trocarSenha,
} from '../src/servicos/usuarios.js';

await conectar();

// O terminal repete na tela cada tecla digitada. Para a senha não aparecer, o que ele
// escreve passa por aqui, e é jogado fora enquanto "escondendo" for verdadeiro.
let escondendo = false;
const tela = new Writable({
  write(texto, codificacao, pronto) {
    if (!escondendo) process.stdout.write(texto);
    pronto();
  },
});
tela.columns = process.stdout.columns; // largura da janela, para apagar letras certo numa linha que dobrou

const terminal = createInterface({
  input: process.stdin,
  output: tela,
  terminal: process.stdin.isTTY,
  historySize: 0, // a seta para cima não mostra a senha digitada antes
});
const respostas = terminal[Symbol.asyncIterator]();

function sair(mensagem, codigo) {
  terminal.close(); // devolve o terminal ao modo normal antes de sair
  console.log(mensagem);
  process.exit(codigo);
}
terminal.on('SIGINT', () => sair('\nCancelado. Nada foi alterado.', 1)); // Ctrl+C

async function perguntar(pergunta) {
  terminal.setPrompt(pergunta); // para o terminal redesenhar a pergunta quando a pessoa apaga uma letra
  tela.write(pergunta);
  const { value, done } = await respostas.next();
  if (done) sair('\nCancelado. Nada foi alterado.', 1); // o terminal foi fechado no meio
  return value;
}

async function perguntarSenha(pergunta) {
  process.stdout.write(pergunta);
  escondendo = true;
  const senha = await perguntar('');
  escondendo = false;
  process.stdout.write('\n');
  return senha;
}

async function perguntarLogin() {
  for (;;) {
    const login = arrumarLogin(await perguntar('Login (o que a pessoa digita para entrar): '));
    const problema = problemaNoLogin(login);
    if (!problema) return login;
    console.log(problema);
  }
}

async function perguntarNome() {
  for (;;) {
    const nome = (await perguntar('Nome (aparece na comanda): ')).trim();
    if (nome) return nome;
    console.log('Digite o nome da pessoa.');
  }
}

async function perguntarSenhaNova() {
  for (;;) {
    const senha = await perguntarSenha('Senha (não aparece enquanto você digita): ');
    const problema = problemaNaSenha(senha);
    if (problema) {
      console.log(problema);
    } else if ((await perguntarSenha('Repita a senha: ')) !== senha) {
      console.log('As duas senhas não são iguais. Tente de novo.');
    } else {
      return senha;
    }
  }
}

const login = await perguntarLogin();
const existente = await prisma.usuario.findUnique({ where: { login } });

if (existente) {
  const resposta = await perguntar(`O login "${login}" já é de ${existente.nome}. Trocar a senha? (s/n) `);
  if (resposta.trim().toLowerCase() !== 's') sair('Nada foi alterado.', 0);
  await trocarSenha(existente.id, await perguntarSenhaNova());
  sair(`Senha de ${existente.nome} trocada.`, 0);
}

const nome = await perguntarNome();
await criarUsuario({ nome, login, senha: await perguntarSenhaNova() });
sair(`Pronto: ${nome} já pode entrar com o login "${login}".`, 0);
