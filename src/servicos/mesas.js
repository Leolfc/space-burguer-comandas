// As mesas e o resumo da comanda de cada uma. Mesa não tem campo "ocupada":
// ela está ocupada se existir comanda aberta, então os dois nunca discordam.
import {
  contarUnidades,
  faltaIrParaCozinha,
  LIMITE_DO_NOME_DA_MESA,
  LIMITE_DO_NUMERO_DA_MESA,
  totalCentavos,
} from '../../compartilhado/regras.js';
import { ErroHttp } from '../erros.js';
import { ehId, prisma } from '../prisma.js';
import { itensQueValem } from './comandas.js';

// Cada mesa vem com uma lista "comandas" que tem a aberta, ou nada.
const COM_A_COMANDA_ABERTA = { comandas: { where: { status: 'ABERTA' } } };

function paraTela({ id, numero, nome, ativa, comandas: [comanda] }) {
  return { id, numero, nome, ativa, comanda: comanda ? resumir(comanda) : null };
}

function resumir(comanda) {
  const itens = itensQueValem(comanda);
  return {
    id: comanda.id,
    abertaEm: comanda.abertaEm,
    quantidadeItens: contarUnidades(itens),
    itensParaCozinha: contarUnidades(itens.filter(faltaIrParaCozinha)),
    totalCentavos: totalCentavos(itens),
  };
}

// Vêm todas, até as desativadas. Se alguém desativar uma mesa no mesmo instante em que outro abre
// comanda nela, as duas coisas valem. Por isso a tela deve mostrar as ativas E as que têm comanda.
export async function listarMesas() {
  const mesas = await prisma.mesa.findMany({ orderBy: { numero: 'asc' }, include: COM_A_COMANDA_ABERTA });
  return mesas.map(paraTela);
}

export async function criarMesa({ numero, nome } = {}) {
  if (!Number.isInteger(numero) || numero < 1 || numero > LIMITE_DO_NUMERO_DA_MESA) {
    throw new ErroHttp(400, 'PEDIDO_INVALIDO', `O número da mesa precisa ser de 1 a ${LIMITE_DO_NUMERO_DA_MESA}.`);
  }
  try {
    const mesa = await prisma.mesa.create({ data: { numero, nome: arrumarNome(nome) }, include: COM_A_COMANDA_ABERTA });
    return paraTela(mesa);
  } catch (erro) {
    if (erro.code !== 'P2002') throw erro; // P2002 = valor repetido num índice único
    throw new ErroHttp(409, 'MESA_JA_EXISTE', `A mesa ${numero} já existe. Se ela não aparece, está desativada.`);
  }
}

// Muda só o que veio no pedido. O número não muda, para o histórico continuar fazendo sentido.
export async function alterarMesa(id, { nome, ativa } = {}) {
  if (ativa !== undefined && typeof ativa !== 'boolean') {
    throw new ErroHttp(400, 'PEDIDO_INVALIDO', 'A mesa só pode ficar ativa ou desativada.');
  }

  const mesa = ehId(id) ? await prisma.mesa.findUnique({ where: { id }, include: COM_A_COMANDA_ABERTA }) : null;
  if (!mesa) throw new ErroHttp(404, 'MESA_INEXISTENTE', 'Esta mesa não existe.');
  if (ativa === false && mesa.comandas.length > 0) {
    throw new ErroHttp(409, 'MESA_OCUPADA', 'Esta mesa tem uma comanda aberta. Feche antes de desativar.', {
      comandaId: mesa.comandas[0].id,
    });
  }

  const alterada = await prisma.mesa.update({
    where: { id },
    // Para o Prisma, undefined quer dizer "não mexa neste campo", e null quer dizer "apague o nome".
    data: { ativa, nome: nome === undefined ? undefined : arrumarNome(nome) },
    include: COM_A_COMANDA_ABERTA,
  });
  return paraTela(alterada);
}

function arrumarNome(nome) {
  const arrumado = String(nome ?? '').replace(/\s+/g, ' ').trim() || null;
  if (arrumado?.length > LIMITE_DO_NOME_DA_MESA) {
    throw new ErroHttp(400, 'PEDIDO_INVALIDO', `O nome da mesa pode ter até ${LIMITE_DO_NOME_DA_MESA} letras.`);
  }
  return arrumado;
}
