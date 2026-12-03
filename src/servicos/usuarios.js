// Regras de usuário e senha. Usadas pela rota de login e pelo script criar-usuario.
import bcrypt from 'bcrypt';
import { prisma } from '../prisma.js';

// Cada número a mais dobra o tempo de testar uma senha. Com 12 leva uma fração de segundo:
// não incomoda quem entra uma vez por turno e atrapalha quem tenta milhões de senhas.
const CUSTO_DO_BCRYPT = 12;

// "Ana " digitado no celular vira "ana", igual ao que está no banco.
export function arrumarLogin(login) {
  return String(login ?? '').trim().toLowerCase();
}

// As duas funções abaixo devolvem o texto do problema, ou null se estiver tudo certo.
export function problemaNoLogin(login) {
  if (/^[a-z0-9._-]{3,30}$/.test(login)) return null;
  return 'O login precisa ter de 3 a 30 caracteres, só com letras sem acento, números, ponto, hífen e _.';
}

export function problemaNaSenha(senha) {
  if (senha.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  // O bcrypt ignora em silêncio o que passa de 72 bytes.
  if (Buffer.byteLength(senha) > 72) return 'A senha é comprida demais (o máximo é 72 caracteres).';
  return null;
}

export async function criarUsuario({ nome, login, senha }) {
  const senhaHash = await bcrypt.hash(senha, CUSTO_DO_BCRYPT);
  return prisma.usuario.create({ data: { nome, login, senhaHash } });
}

export async function trocarSenha(usuarioId, senha) {
  const senhaHash = await bcrypt.hash(senha, CUSTO_DO_BCRYPT);
  await prisma.usuario.update({ where: { id: usuarioId }, data: { senhaHash } });
}

// Comparado quando o login não existe, só para gastar o mesmo tempo. Se a resposta viesse
// mais rápido nesse caso, daria para descobrir de fora quais logins existem.
const HASH_DE_NINGUEM = bcrypt.hashSync('senha de ninguém', CUSTO_DO_BCRYPT);

// Devolve o usuário, ou null se o login, a senha ou o cadastro (desativado) não servirem.
export async function conferirLogin(login, senha) {
  const usuario = await prisma.usuario.findUnique({ where: { login: arrumarLogin(login) } });
  const senhaCerta = await bcrypt.compare(String(senha ?? ''), usuario?.senhaHash ?? HASH_DE_NINGUEM);
  return usuario?.ativo && senhaCerta ? usuario : null;
}
