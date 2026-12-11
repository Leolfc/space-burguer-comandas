// A janela de um item. Serve para lançar um novo e para editar ou remover um que já está na comanda.
import {
  aceitaAdicionais,
  exigePontoDaCarne,
  grupoDoTipo,
  LIMITE_DA_OBSERVACAO,
  LIMITE_DE_QUANTIDADE,
  LIMITE_POR_ADICIONAL,
  subtotalCentavos,
} from '../../compartilhado/regras.js';
import { api } from './api.js';
import { cardapioNaTela, limparBusca } from './cardapio.js';
import { alertar, avisar, confirmar, criar } from './dom.js';
import { emReais } from './formatar.js';
import { lancarItem } from './salvar-item.js';

const janela = document.querySelector('#janela-item');
const formulario = document.querySelector('#formulario-item');
const campoPonto = document.querySelector('#campo-ponto');
const campoAdicionais = document.querySelector('#campo-adicionais');
const campoObservacao = document.querySelector('#campo-observacao');
const observacao = document.querySelector('#observacao');
const atalhos = document.querySelector('#atalhos');
const avisoDeErro = document.querySelector('#item-erro');
const botaoRemover = document.querySelector('#item-remover');
const botaoSalvar = document.querySelector('#item-salvar');

observacao.maxLength = LIMITE_DA_OBSERVACAO;

let tela; // o que a tela da comanda empresta para esta janela (ver comanda.js)
let pedido; // o que a janela está mostrando; nasce de novo a cada abertura

export function prepararJanelaDoItem(telaDaComanda) {
  tela = telaDaComanda;
}

// ---------- Abrir ----------

export function abrirParaLancar(item) {
  abrir({
    linha: null,
    // Nasce aqui, e não a cada toque em "Adicionar". É por ele que o servidor reconhece uma repetição.
    linhaId: novoId(),
    itemId: item.id,
    nome: item.nome,
    descricao: item.descricao,
    tipo: item.tipo,
    precoCentavos: item.precoCentavos,
    quantidade: 1,
    adicionais: opcoesDeAdicionais(item.tipo, []),
  });
}

export function abrirParaEditar(linha) {
  abrir({
    linha,
    linhaId: linha.linhaId,
    itemId: linha.itemId,
    nome: linha.nome,
    descricao: cardapioNaTela()?.itens.find((item) => item.id === linha.itemId)?.descricao,
    tipo: linha.tipo,
    precoCentavos: linha.precoCentavos, // o preço com que a linha nasceu
    quantidade: linha.quantidade,
    adicionais: opcoesDeAdicionais(linha.tipo, linha.adicionais),
  });
}

// Todos os adicionais que dá para escolher, com a quantidade de cada um (0 = não escolhido).
// Os que já estão na linha mantêm o preço dela, e aparecem mesmo que tenham saído do cardápio.
function opcoesDeAdicionais(tipo, daLinha) {
  if (!aceitaAdicionais(tipo)) return [];
  // Só os do grupo do item: pastel vê os de pastel, hambúrguer e combo veem os outros
  const doGrupo = (cardapioNaTela()?.adicionais ?? []).filter((adicional) => adicional.grupo === grupoDoTipo(tipo));
  const doCardapio = doGrupo.map(({ id, nome, precoCentavos }) => ({
    adicionalId: id,
    nome,
    precoCentavos,
    quantidade: 0,
  }));
  const novos = doCardapio.filter((opcao) => !daLinha.some((antigo) => antigo.adicionalId === opcao.adicionalId));
  // O "..." faz uma cópia. Sem ela, os botões − e + mudariam a comanda que está na tela.
  return [...daLinha.map((antigo) => ({ ...antigo })), ...novos];
}

function abrir(novoPedido) {
  pedido = { ...novoPedido, jaTentou: false, naDuvida: false };
  const { linha, tipo } = pedido;
  const jaFoiParaCozinha = Boolean(linha?.viaCozinha);

  formulario.reset();
  avisoDeErro.textContent = '';
  travar(false);

  document.querySelector('#item-nome').textContent = pedido.nome;
  document.querySelector('#item-descricao').textContent = pedido.descricao ?? '';
  document.querySelector('#item-enviado').hidden = !jaFoiParaCozinha;
  botaoRemover.hidden = !linha;

  const maximo = jaFoiParaCozinha ? linha.quantidade : LIMITE_DE_QUANTIDADE;
  document.querySelector('#item-quantidade').replaceChildren(...contador(pedido, pedido.nome, 1, maximo));

  usarCampo(campoPonto, exigePontoDaCarne(tipo) && !jaFoiParaCozinha);
  if (linha?.pontoCarne) formulario.elements.ponto.value = linha.pontoCarne;

  usarCampo(campoAdicionais, pedido.adicionais.length > 0 && !jaFoiParaCozinha);
  document.querySelector('#item-adicionais').replaceChildren(...pedido.adicionais.map(desenharAdicional));

  usarCampo(campoObservacao, !jaFoiParaCozinha);
  observacao.value = linha?.observacao ?? '';
  atalhos.hidden = !aceitaAdicionais(tipo); // "Sem tomate" e os outros são de lanche

  mostrarValor();
  janela.showModal();
  janela.scrollTop = 0;
}

function usarCampo(campo, usar) {
  campo.hidden = !usar;
  campo.disabled = !usar;
}

function desenharAdicional(adicional) {
  return criar(
    'div',
    { className: 'linha-contador' },
    criar('span', {}, adicional.nome, criar('small', {}, emReais(adicional.precoCentavos))),
    criar('span', { className: 'contador' }, ...contador(adicional, adicional.nome, 0, LIMITE_POR_ADICIONAL)),
  );
}

// Os botões − e + com o número no meio. "coisa" é o pedido ou um adicional: os dois têm "quantidade".
function contador(coisa, nome, minimo, maximo) {
  const botao = (sinal, diferenca, ariaLabel) =>
    criar('button', { type: 'button', className: 'secundario', ariaLabel, onclick: () => mudar(diferenca) }, sinal);
  const menos = botao('−', -1, `Menos ${nome}`);
  const numero = criar('output');
  const mais = botao('+', +1, `Mais ${nome}`);

  function mudar(diferenca) {
    coisa.quantidade += diferenca;
    numero.textContent = coisa.quantidade;
    menos.disabled = coisa.quantidade <= minimo;
    mais.disabled = coisa.quantidade >= maximo;
    mostrarValor();
  }
  mudar(0); // só para desenhar o valor inicial
  return [menos, numero, mais];
}

// A mesma função que o servidor usa, então o valor daqui é o que vai entrar na comanda.
function mostrarValor() {
  botaoSalvar.textContent = `${pedido.linha ? 'Salvar' : 'Adicionar'} · ${emReais(subtotalCentavos(pedido))}`;
}

atalhos.addEventListener('click', ({ target }) => {
  const texto = target.closest('button')?.textContent;
  if (!texto || observacao.value.includes(texto)) return;
  observacao.value = observacao.value ? `${observacao.value}, ${texto}` : texto;
});

// ---------- Salvar e remover ----------

formulario.addEventListener('submit', (evento) => {
  evento.preventDefault(); // sem isto, o navegador recarregaria a página
  if (pedido.linha) salvarEdicao();
  else lancar();
});

// Só ids e escolhas. Nome e preço quem põe é o servidor.
function lerEscolhas() {
  return {
    quantidade: pedido.quantidade,
    adicionais: pedido.adicionais
      .filter(({ quantidade }) => quantidade > 0)
      .map(({ adicionalId, quantidade }) => ({ adicionalId, quantidade })),
    pontoCarne: formulario.elements.ponto.value || null,
    observacao: observacao.value || null,
  };
}

async function lancar() {
  const { linhaId, itemId, nome, jaTentou } = pedido;
  const escolhas = lerEscolhas();
  const resultado = await enviar(() =>
    lancarItem(tela.comandaId, linhaId, { itemId, escolhas, repetindo: jaTentou }),
  );
  if (!resultado) return;

  tela.receber(resultado.comanda);
  limparBusca();
  if (resultado.problema) alertar(resultado.problema);
  else avisar(`${escolhas.quantidade}x ${nome} na comanda`);
}

async function salvarEdicao() {
  const { linha, linhaId, nome } = pedido;
  const escolhas = lerEscolhas();
  const comanda = await enviar(() => api('PUT', `/comandas/${tela.comandaId}/itens/${linhaId}`, escolhas));
  if (!comanda) return;

  tela.receber(comanda);
  // Olha a resposta, e não a linha que estava aberta: outro aparelho pode ter enviado à cozinha neste meio-tempo.
  const jaFoiParaCozinha = comanda.itens.find((item) => item.linhaId === linhaId)?.viaCozinha;
  if (jaFoiParaCozinha && escolhas.quantidade < linha.quantidade) {
    alertar(`Avise a cozinha: ${nome} mudou de ${linha.quantidade} para ${escolhas.quantidade}.`);
  }
}

botaoRemover.addEventListener('click', async () => {
  const { linhaId, nome } = pedido;
  const linha = tela.linhaAtual(linhaId) ?? pedido.linha;
  const lembrete = linha.viaCozinha ? ' Ele já foi para a cozinha, então avise lá também.' : '';
  if (!(await confirmar(`Remover ${linha.quantidade}x ${nome}?${lembrete}`, 'Remover'))) return;

  const comanda = await enviar(() => api('DELETE', `/comandas/${tela.comandaId}/itens/${linhaId}`));
  if (!comanda) return;
  tela.receber(comanda);
  avisar(`${nome} removido`);
});

// Faz o pedido com o botão travado. Deu certo: fecha a janela e devolve a resposta.
// Deu errado: mostra o motivo, deixa a janela aberta e devolve null.
async function enviar(acao) {
  // Se a pessoa fechar esta janela e abrir outro item, a resposta deste não pode mexer na janela nova.
  const meu = pedido;
  const aindaAberto = () => meu === pedido;

  avisoDeErro.textContent = '';
  travar(true);
  meu.naDuvida = true; // do envio até a resposta, ninguém sabe se o servidor gravou
  try {
    const resposta = await acao();
    meu.naDuvida = false;
    if (aindaAberto()) janela.close();
    return resposta;
  } catch (erro) {
    meu.jaTentou = true;
    meu.naDuvida = Boolean(erro.semResposta);
    if (aindaAberto()) avisoDeErro.textContent = erro.semResposta ? avisoDeDuvida(meu) : erro.message;
    if (!erro.semResposta) tela.atualizarAgora(); // a recusa costuma querer dizer que a comanda mudou
    return null;
  } finally {
    if (aindaAberto()) travar(false);
  }
}

const avisoDeDuvida = ({ linha }) =>
  linha
    ? 'Sem resposta do servidor. Não sei se a mudança foi gravada. Pode tocar de novo.'
    : 'Sem resposta do servidor. Não sei se o item entrou. Pode tocar de novo, ele não duplica.';

function travar(sim) {
  botaoSalvar.disabled = sim;
  botaoRemover.disabled = sim;
}

// ---------- Fechar sem salvar ----------

document.querySelector('#item-voltar').addEventListener('click', () => janela.close());

// Vale para o botão Voltar e para a tecla Esc.
janela.addEventListener('close', () => {
  if (!pedido.naDuvida) return;
  tela.atualizarAgora();
  alertar(
    pedido.linha
      ? `A resposta do servidor não chegou. Confira na comanda como ficou: ${pedido.nome}.`
      : `A resposta do servidor não chegou. Antes de lançar de novo, confira na comanda se entrou: ${pedido.nome}.`,
  );
});

// O crypto.randomUUID() faria isto sozinho, mas só existe em página com HTTPS,
// e no teste pelo celular o endereço é http://192.168...
function novoId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
