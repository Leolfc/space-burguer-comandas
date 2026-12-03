import { ErroHttp } from '../erros.js';
import { prisma } from '../prisma.js';

// Barra quem não entrou. Confere o usuário no banco a cada pedido, e não só no login,
// para que desativar alguém (ativo: false) valha na hora, e não só 12 horas depois.
export async function exigirLogin(req, res, next) {
  const { usuarioId } = req.session;
  const usuario = usuarioId ? await prisma.usuario.findUnique({ where: { id: usuarioId } }) : null;

  if (!usuario?.ativo) {
    throw new ErroHttp(401, 'SEM_LOGIN', 'Entre com seu login para continuar.');
  }

  req.usuario = { id: usuario.id, nome: usuario.nome };
  next();
}
