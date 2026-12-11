// Tudo o que acontece com uma comanda. São quatro partes: abrir e ler, o caminho único das
// mudanças (alterarComanda), os itens, e as ações da comanda inteira (cozinha, fechar, cancelar).
import { setTimeout as esperar } from 'node:timers/promises';
import { FormaPagamento, PontoCarne } from '@prisma/client';
import {
  aceitaAdicionais,
  exigePontoDaCarne,
  faltaIrParaCozinha,
  grupoDoTipo,
  LIMITE_DA_OBSERVACAO,
  LIMITE_DE_QUANTIDADE,
  LIMITE_POR_ADICIONAL,
  subtotalCentavos,
  totalCentavos,
} from '../../compartilhado/regras.js';
import { ErroHttp } from '../erros.js';
import { ehId, prisma } from '../prisma.js';
import { lerCardapio } from './cardapio.js';

const COM_A_MESA = { mesa: true }; // a comanda vem do banco junto com os dados da mesa

// Remover um item é marcar, não apagar. Os marcados ficam só no banco, para consulta.
export function itensQueValem(comanda) {
  return comanda.itens.filter((item) => !item.removidoEm);
}

// O formato combinado no plano: sem os itens removidos e com as contas prontas.
function paraTela(comanda) {
  const itens = itensQueValem(comanda);
  return {
    id: comanda.id,
    versao: comanda.versao,
    status: comanda.status,
    mesa: { id: comanda.mesa.id, numero: comanda.mesa.numero, nome: comanda.mesa.nome },
    abertaEm: comanda.abertaEm,
    abertaPor: comanda.abertaPor,
    itens: itens.map(({ removidoEm, removidoPor, ...item }) => ({
      ...item,
      subtotalCentavos: subtotalCentavos(item),
    })),
    // Aberta: soma agora. Encerrada: o valor que foi gravado naquele momento.
    totalCentavos: comanda.totalCentavos ?? totalCentavos(itens),
    encerradaEm: comanda.encerradaEm,
    encerradaPor: comanda.encerradaPor,
    formaPagamento: comanda.formaPagamento,
  };
}

// ---------- 1. Abrir e ler ----------

// Não pergunta antes se a mesa está livre: tenta criar, e o índice único de travaMesa recusa a segunda.
export async function abrirComanda(mesaId, usuario) {
  const mesa = ehId(mesaId) ? await prisma.mesa.findUnique({ where: { id: mesaId } }) : null;
  if (!mesa) throw new ErroHttp(404, 'MESA_INEXISTENTE', 'Esta mesa não existe.');
  if (!mesa.ativa) throw new ErroHttp(409, 'MESA_DESATIVADA', 'Esta mesa está desativada.');

  const travaMesa = `aberta:${mesa.id}`;
  try {
    const comanda = await prisma.comanda.create({
      data: { mesaId: mesa.id, travaMesa, abertaPor: usuario.nome },
      include: COM_A_MESA,
    });
    return paraTela(comanda);
  } catch (erro) {
    if (erro.code !== 'P2002') throw erro; // P2002 = valor repetido num índice único
  }

  const existente = await prisma.comanda.findUnique({ where: { travaMesa } });
  // Foi encerrada entre a recusa e esta busca: a mesa ficou livre, então tenta de novo.
  if (!existente) return abrirComanda(mesaId, usuario);
  throw new ErroHttp(409, 'MESA_OCUPADA', 'Esta mesa já tem uma comanda aberta.', { comandaId: existente.id });
}

export async function lerComanda(id) {
  return paraTela(await buscarComanda(prisma, id));
}

// "banco" é o prisma ou, dentro de uma transação, o que ela fornece.
async function buscarComanda(banco, id) {
  const comanda = ehId(id) ? await banco.comanda.findUnique({ where: { id }, include: COM_A_MESA }) : null;
  if (!comanda) throw new ErroHttp(404, 'COMANDA_INEXISTENTE', 'Esta comanda não existe.');
  return comanda;
}

// O banco guarda as horas em UTC, 3 horas à frente de Brasília. Sem o fuso, uma venda das 21h30
// cairia no dia seguinte. Se o horário de verão voltar, é aqui que muda.
const FUSO_DE_BRASILIA = '-03:00';
const UM_DIA = 24 * 60 * 60 * 1000; // em milissegundos

// As comandas encerradas num dia, da mais recente para a mais antiga. "dia" é como "2026-12-02".
export async function lerHistorico(dia) {
  const inicio = new Date(`${dia}T00:00:00${FUSO_DE_BRASILIA}`);
  // A segunda conferência pega o "30 de fevereiro", que o JavaScript transforma em 2 de março.
  if (Number.isNaN(inicio.getTime()) || inicio.toISOString().slice(0, 10) !== dia) {
    throw new ErroHttp(400, 'DIA_INVALIDO', 'Escolha um dia válido.');
  }

  const comandas = await prisma.comanda.findMany({
    where: {
      status: { in: ['FECHADA', 'CANCELADA'] },
      encerradaEm: { gte: inicio, lt: new Date(inicio.getTime() + UM_DIA) },
    },
    orderBy: { encerradaEm: 'desc' },
    select: {
      id: true,
      mesa: { select: { id: true, numero: true, nome: true } },
      status: true,
      abertaEm: true,
      encerradaEm: true,
      formaPagamento: true,
      totalCentavos: true,
    },
  });

  // Começa com as quatro formas em zero, para a tela mostrar sempre as quatro: { DINHEIRO: 0, PIX: 0, ... }
  const totalPorPagamento = Object.fromEntries(Object.keys(FormaPagamento).map((forma) => [forma, 0]));
  for (const comanda of comandas) {
    // A cancelada não tem forma de pagamento.
    if (comanda.formaPagamento) totalPorPagamento[comanda.formaPagamento] += comanda.totalCentavos;
  }

  return {
    dia,
    totalCentavos: comandas.reduce((soma, comanda) => soma + comanda.totalCentavos, 0),
    totalPorPagamento,
    comandas,
  };
}

// ---------- 2. O caminho único das mudanças ----------

const TENTATIVAS = 10;

// TODA mudança numa comanda passa por aqui. Gravar direto no banco fura a proteção.
// "mudar" recebe a comanda como está agora e devolve os campos a gravar, ou null se não há o que mudar.
// Ela pode rodar mais de uma vez, então não pode fazer nada além de calcular e recusar.
async function alterarComanda(id, mudar) {
  for (let tentativa = 1; tentativa <= TENTATIVAS; tentativa++) {
    try {
      // Transação: ler, conferir e gravar valem como uma coisa só. Se outro aparelho gravar
      // nesta comanda no meio, o MongoDB recusa a nossa gravação inteira.
      return await prisma.$transaction(async (transacao) => {
        const comanda = await buscarComanda(transacao, id);
        if (comanda.status !== 'ABERTA') {
          throw new ErroHttp(409, 'COMANDA_ENCERRADA', `Esta comanda já foi encerrada por ${comanda.encerradaPor}.`);
        }

        const mudancas = mudar(comanda);
        if (!mudancas) return paraTela(comanda);

        const gravada = await transacao.comanda.update({
          where: { id },
          data: { ...mudancas, versao: comanda.versao + 1 },
          include: COM_A_MESA,
        });
        return paraTela(gravada);
      });
    } catch (erro) {
      if (erro.code !== 'P2034') throw erro; // P2034 = outro aparelho gravou no meio
    }
    // Recomeça com os dados novos. A espera é sorteada para os dois aparelhos não baterem de novo juntos.
    await esperar(Math.random() * 50 * tentativa);
  }
  throw new ErroHttp(503, 'COMANDA_DISPUTADA', 'Muita gente mexeu nesta comanda ao mesmo tempo. Tente de novo.');
}

// ---------- 3. Os itens ----------

function recusar(mensagem) {
  throw new ErroHttp(400, 'PEDIDO_INVALIDO', mensagem);
}

const vaiDeUmAte = (limite, numero) => Number.isInteger(numero) && numero >= 1 && numero <= limite;

// Confere o que a pessoa escolheu e devolve já arrumado. Não olha preço nem disponibilidade.
function conferirEscolhas(pedido, tipo) {
  const { quantidade } = pedido;
  const adicionais = pedido.adicionais ?? [];
  const pontoCarne = pedido.pontoCarne ?? null;
  const observacao = String(pedido.observacao ?? '').replace(/\s+/g, ' ').trim() || null;

  if (!vaiDeUmAte(LIMITE_DE_QUANTIDADE, quantidade)) {
    recusar(`A quantidade precisa ser de 1 a ${LIMITE_DE_QUANTIDADE}.`);
  }

  if (!Array.isArray(adicionais)) recusar('A lista de adicionais está errada.');
  if (adicionais.length > 0 && !aceitaAdicionais(tipo)) recusar('Este item não aceita adicionais.');
  if (!adicionais.every((adicional) => vaiDeUmAte(LIMITE_POR_ADICIONAL, adicional?.quantidade))) {
    recusar(`Cada adicional pode ir de 1 a ${LIMITE_POR_ADICIONAL} por item.`);
  }
  // Repetir o adicional na lista seria um jeito de passar do limite.
  const diferentes = new Set(adicionais.map(({ adicionalId }) => adicionalId));
  if (diferentes.size < adicionais.length) recusar('O mesmo adicional apareceu duas vezes.');

  if (exigePontoDaCarne(tipo)) {
    if (!Object.values(PontoCarne).includes(pontoCarne)) recusar('Escolha o ponto da carne.');
  } else if (pontoCarne) {
    recusar('Este item não tem ponto da carne.');
  }

  if (observacao?.length > LIMITE_DA_OBSERVACAO) {
    recusar(`A observação pode ter até ${LIMITE_DA_OBSERVACAO} letras.`);
  }
  return { quantidade, adicionais, pontoCarne, observacao };
}

// Acha o item ou o adicional no cardápio de agora, ou recusa. "lista" é 'itens' ou 'adicionais'.
function acharDisponivel(cardapio, lista, id, nomeConhecido = 'O que você escolheu') {
  if (cardapio.erro) throw cardapio.erro; // ver editarItem
  const achado = cardapio[lista].find((opcao) => opcao.id === id);
  if (!achado || achado.indisponivel) {
    throw new ErroHttp(409, 'ITEM_INDISPONIVEL', `${achado?.nome ?? nomeConhecido} não está disponível agora.`);
  }
  return achado;
}

// Põe nome e preço nos adicionais escolhidos. "antes" é a linha como estava.
// Pedir mais de um adicional exige que ele esteja disponível agora. A conta é da linha inteira:
// passar de 1 para 2 lanches com bacon também pede mais um bacon.
// Adicional novo precisa ser do grupo do item: o Catupiry do pastel não entra no hambúrguer.
function montarAdicionais(escolhas, antes, cardapio, tipo) {
  return escolhas.adicionais.map(({ adicionalId, quantidade }) => {
    const antigo = antes.adicionais.find((adicional) => adicional.adicionalId === adicionalId);
    const pediaAntes = antigo ? antigo.quantidade * antes.quantidade : 0;
    const pedeAgora = quantidade * escolhas.quantidade;

    const doCardapio =
      pedeAgora > pediaAntes ? acharDisponivel(cardapio, 'adicionais', adicionalId, antigo?.nome) : null;
    if (!antigo && doCardapio && doCardapio.grupo !== grupoDoTipo(tipo)) {
      recusar(`${doCardapio.nome} não é adicional deste item.`);
    }
    // O que já estava na linha mantém o preço com que entrou.
    const { nome, precoCentavos } = antigo ?? doCardapio;
    return { adicionalId, nome, precoCentavos, quantidade };
  });
}

const LINHA_VAZIA = { quantidade: 0, adicionais: [] };

// A tela manda só ids e escolhas. Nome e preço saem do cardápio que está no servidor.
export async function lancarItem(comandaId, pedido = {}, usuario) {
  const { linhaId, itemId } = pedido;
  if (typeof linhaId !== 'string' || !/^[\w-]{1,64}$/.test(linhaId)) recusar('O pedido veio sem o id da linha.');

  // Antes da transação, porque o site pode demorar 5 segundos, e nesse tempo ela expira.
  const cardapio = await lerCardapio();

  return alterarComanda(comandaId, (comanda) => {
    // Reenvio: a internet caiu depois de gravar e antes de responder. O item já está aqui.
    // Vem antes de tudo porque ele pode ter esgotado nesse meio-tempo.
    if (comanda.itens.some((item) => item.linhaId === linhaId)) return null;

    const { nome, tipo, precoCentavos } = acharDisponivel(cardapio, 'itens', itemId);
    const escolhas = conferirEscolhas(pedido, tipo);
    const linha = {
      linhaId,
      itemId,
      nome,
      tipo,
      precoCentavos,
      ...escolhas,
      adicionais: montarAdicionais(escolhas, LINHA_VAZIA, cardapio, tipo),
      lancadoEm: new Date(),
      lancadoPor: usuario.nome,
    };
    return { itens: [...comanda.itens, linha] };
  });
}

// O pedido traz a linha inteira como deve ficar, e não só o que mudou.
export async function editarItem(comandaId, linhaId, pedido = {}) {
  // Se o site estiver fora do ar, o erro fica guardado e só aparece se a edição pedir mais de
  // alguma coisa. Diminuir, trocar o ponto ou mudar a observação não precisa do cardápio.
  const cardapio = await lerCardapio().catch((erro) => ({ erro }));

  return alterarComanda(comandaId, (comanda) => {
    const linha = itensQueValem(comanda).find((item) => item.linhaId === linhaId);
    if (!linha) throw new ErroHttp(404, 'ITEM_REMOVIDO', 'Este item não está mais na comanda.');

    const escolhas = conferirEscolhas(pedido, linha.tipo);
    const mudouOPreparo =
      escolhas.pontoCarne !== linha.pontoCarne ||
      escolhas.observacao !== linha.observacao ||
      !mesmosAdicionais(escolhas.adicionais, linha.adicionais);
    const aumentou = escolhas.quantidade > linha.quantidade;

    if (!mudouOPreparo && escolhas.quantidade === linha.quantidade) return null;

    // O papel que está na cozinha não muda sozinho.
    if (linha.viaCozinha && (mudouOPreparo || aumentou)) {
      throw new ErroHttp(
        409,
        'ITEM_JA_ENVIADO',
        'Este item já foi para a cozinha. Só dá para diminuir ou remover. Para mudar, remova e lance de novo.',
      );
    }

    if (aumentou) acharDisponivel(cardapio, 'itens', linha.itemId, linha.nome);
    const adicionais = montarAdicionais(escolhas, linha, cardapio, linha.tipo);
    return trocarLinha(comanda, { ...linha, ...escolhas, adicionais });
  });
}

function mesmosAdicionais(escolhidos, antigos) {
  return (
    escolhidos.length === antigos.length &&
    escolhidos.every((escolhido) =>
      antigos.some(
        (antigo) => antigo.adicionalId === escolhido.adicionalId && antigo.quantidade === escolhido.quantidade,
      ),
    )
  );
}

export async function removerItem(comandaId, linhaId, usuario) {
  return alterarComanda(comandaId, (comanda) => {
    const linha = comanda.itens.find((item) => item.linhaId === linhaId);
    if (!linha) throw new ErroHttp(404, 'ITEM_INEXISTENTE', 'Este item não está na comanda.');
    if (linha.removidoEm) return null; // pedido repetido: já está como a pessoa quer
    return trocarLinha(comanda, { ...linha, removidoEm: new Date(), removidoPor: usuario.nome });
  });
}

function trocarLinha(comanda, nova) {
  return { itens: comanda.itens.map((item) => (item.linhaId === nova.linhaId ? nova : item)) };
}

// ---------- 4. A comanda inteira ----------

// Marca tudo o que está pendente com o próximo número de via. Quem imprime é a tela, depois,
// com a resposta daqui. Se dois aparelhos pedirem juntos, só um leva os itens.
export async function enviarParaCozinha(comandaId, usuario) {
  return alterarComanda(comandaId, (comanda) => {
    const pendentes = itensQueValem(comanda).filter(faltaIrParaCozinha);
    if (pendentes.length === 0) {
      throw new ErroHttp(409, 'NADA_PARA_ENVIAR', 'Nenhum item está esperando para ir à cozinha.');
    }

    // Conta também os removidos, para nunca saírem dois papéis diferentes com o mesmo número.
    const ultimaVia = Math.max(...comanda.itens.map((item) => item.viaCozinha ?? 0));
    const marca = { viaCozinha: ultimaVia + 1, enviadoEm: new Date(), enviadoPor: usuario.nome };
    return { itens: comanda.itens.map((item) => (pendentes.includes(item) ? { ...item, ...marca } : item)) };
  });
}

// A tela manda a versão que está mostrando, e nunca o total. Se a comanda mudou depois disso,
// o caixa pode ter cobrado o valor velho: não fecha e devolve a comanda atual para conferir.
export async function fecharComanda(comandaId, { versao, formaPagamento } = {}, usuario) {
  if (!Number.isInteger(versao)) recusar('O pedido veio sem a versão da comanda.');
  if (!Object.values(FormaPagamento).includes(formaPagamento)) recusar('Escolha a forma de pagamento.');

  return alterarComanda(comandaId, (comanda) => {
    if (comanda.versao !== versao) {
      throw new ErroHttp(409, 'COMANDA_MUDOU', 'A comanda mudou. Confira o novo valor antes de fechar.', {
        comanda: paraTela(comanda),
      });
    }
    const itens = itensQueValem(comanda);
    if (itens.length === 0) {
      throw new ErroHttp(400, 'COMANDA_VAZIA', 'Esta comanda não tem itens. Em vez de fechar, cancele.');
    }
    return { ...encerrar(comanda, usuario), status: 'FECHADA', formaPagamento, totalCentavos: totalCentavos(itens) };
  });
}

// Para a mesa aberta por engano. Comanda com item não se cancela: remova os itens antes.
export async function cancelarComanda(comandaId, usuario) {
  return alterarComanda(comandaId, (comanda) => {
    if (itensQueValem(comanda).length > 0) {
      throw new ErroHttp(409, 'COMANDA_COM_ITENS', 'Esta comanda tem itens. Remova todos antes de cancelar.');
    }
    return { ...encerrar(comanda, usuario), status: 'CANCELADA', totalCentavos: 0 };
  });
}

// O que fechar e cancelar têm em comum. Trocar o travaMesa é o que libera a mesa.
function encerrar(comanda, usuario) {
  return { travaMesa: `encerrada:${comanda.id}`, encerradaEm: new Date(), encerradaPor: usuario.nome };
}
