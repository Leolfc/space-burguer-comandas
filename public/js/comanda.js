// A tela de uma comanda. Este arquivo desenha a comanda e liga as outras partes:
// o cardápio (cardapio.js), a janela do item (janela-item.js) e a de fechar (janela-fechar.js).
import { contarUnidades, faltaIrParaCozinha } from '../../compartilhado/regras.js';
import { api } from './api.js';
import { atualizarSempre } from './atualizar.js';
import { atualizarCardapio, quandoEscolher } from './cardapio.js';
import { alertar, confirmar, criar, trocarConteudo } from './dom.js';
import { diaDe, diaEHora, emReais, FORMAS_DE_PAGAMENTO, hora, nomeDaMesa, plural, PONTOS_DA_CARNE } from './formatar.js';
import { abrirParaFechar, desistirDeFechar, prepararJanelaDeFechar } from './janela-fechar.js';
import { abrirParaEditar, abrirParaLancar, prepararJanelaDoItem } from './janela-item.js';

const comandaId = new URLSearchParams(location.search).get('id'); // /comanda.html?id=...
const achar = (id) => document.getElementById(id);

let comanda = null; // a comanda que está na tela

// Recarregou a página com o cardápio do celular aberto: começa pela comanda.
if (location.hash) location.replace('#');

// ---------- Receber e desenhar ----------

// TODA comanda que chega do servidor passa por aqui: da atualização automática, de um lançamento, de um erro.
function receber(nova) {
  // A tela não volta no tempo. Uma busca que saiu antes de um lançamento pode chegar depois dele,
  // e o item recém-lançado sumiria da tela por 5 segundos.
  if (comanda && nova.versao < comanda.versao) return;

  const igual = JSON.stringify(nova) === JSON.stringify(comanda);
  comanda = nova;
  if (!igual) desenhar();
}

// Desenha tudo a partir da comanda. Não existe "acrescentar uma linha": mudou algo, desenha de novo.
function desenhar() {
  const aberta = comanda.status === 'ABERTA';
  const { itens, totalCentavos } = comanda;
  const pendentes = contarUnidades(itens.filter(faltaIrParaCozinha));

  document.title = `${nomeDaMesa(comanda.mesa)} - Comandas Space Burguer`;
  achar('titulo').textContent = nomeDaMesa(comanda.mesa);
  achar('situacao').textContent = descreverSituacao();
  achar('total').textContent = emReais(totalCentavos);
  // No celular, com o cardápio aberto, é este botão que diz em qual mesa o garçom está lançando.
  const resumo = `${plural(contarUnidades(itens), 'item', 'itens')} · ${emReais(totalCentavos)}`;
  achar('ver-comanda').textContent = `Ver Mesa ${comanda.mesa.numero} · ${resumo}`;
  achar('pendentes').textContent =
    aberta && pendentes > 0 ? `${plural(pendentes, 'item falta', 'itens faltam')} ir à cozinha` : '';

  trocarConteudo(
    achar('itens'),
    itens.length > 0 ? itens.map(desenharItem) : [criar('li', { className: 'vazio' }, 'Nenhum item.')],
  );

  // Comanda vazia não se fecha, se cancela. Com item, é o contrário.
  achar('fechar').hidden = itens.length === 0;
  achar('cancelar').hidden = itens.length > 0;
  achar('acoes').hidden = !aberta;
  achar('colunas').hidden = false;

  if (!aberta) virarSoLeitura();
}

function descreverSituacao() {
  const { status, abertaEm, abertaPor, encerradaEm, encerradaPor, formaPagamento } = comanda;
  if (status === 'ABERTA') return `Aberta às ${hora(abertaEm)} por ${abertaPor}`;
  const fim = `${diaEHora(encerradaEm)} por ${encerradaPor}`;
  return status === 'FECHADA'
    ? `Fechada em ${fim}. Pagamento: ${FORMAS_DE_PAGAMENTO[formaPagamento]}.`
    : `Cancelada em ${fim}.`;
}

function desenharItem(item) {
  const partes = [
    criar('span', { className: 'item-nome' }, `${item.quantidade}x ${item.nome}`),
    criar('span', {}, emReais(item.subtotalCentavos)),
    ...descreverPreparo(item).map((texto) => criar('span', { className: 'item-detalhe' }, texto)),
  ];

  // Encerrada: só mostra.
  if (comanda.status !== 'ABERTA') return criar('li', {}, criar('div', { className: 'item' }, ...partes));

  const naCozinha = faltaIrParaCozinha(item)
    ? criar('span', { className: 'item-detalhe pendente' }, 'falta enviar')
    : criar('span', { className: 'item-detalhe enviado' }, `cozinha ${hora(item.enviadoEm)}`);
  return criar(
    'li',
    {},
    criar(
      'button',
      { id: `item-${item.linhaId}`, className: 'item', onclick: () => abrirParaEditar(item) },
      ...partes,
      naCozinha,
    ),
  );
}

function descreverPreparo({ adicionais, quantidade, pontoCarne, observacao }) {
  const emCada = quantidade > 1 ? ' em cada' : '';
  return [
    ...adicionais.map((adicional) => `+ ${adicional.quantidade}x ${adicional.nome}${emCada}`),
    [PONTOS_DA_CARNE[pontoCarne], observacao].filter(Boolean).join('. '),
  ].filter(Boolean);
}

// Uma comanda encerrada nunca mais muda nem reabre: tira o cardápio e para de buscar.
function virarSoLeitura() {
  atualizacao.parar();
  desistirDeFechar();
  achar('cardapio')?.remove();
  achar('ver-historico').hidden = false;
  achar('ver-historico').href = `/historico.html?dia=${diaDe(comanda.encerradaEm)}`;
}

// ---------- Ações ----------

achar('fechar').addEventListener('click', () => abrirParaFechar(comanda));

achar('cancelar').addEventListener('click', async () => {
  if (!(await confirmar(`Cancelar a comanda da ${nomeDaMesa(comanda.mesa)}?`, 'Cancelar comanda'))) return;
  try {
    await api('POST', `/comandas/${comandaId}/cancelar`);
    location.replace('/'); // não há mais nada para ver aqui
  } catch (erro) {
    atualizacao.agora();
    alertar(erro.message);
  }
});

// No celular, o cardápio abriu como uma página nova no endereço (#cardapio). Fechar é voltar.
achar('ver-comanda').addEventListener('click', () => history.back());

// ---------- Ligar as partes ----------

// O que as janelas podem usar daqui. Elas não mexem na comanda: entregam a resposta para receber().
const tela = {
  comandaId,
  receber,
  atualizarAgora: () => atualizacao.agora(),
  linhaAtual: (linhaId) => comanda.itens.find((item) => item.linhaId === linhaId),
};
prepararJanelaDoItem(tela);
prepararJanelaDeFechar(tela);
quandoEscolher(abrirParaLancar);

const atualizacao = atualizarSempre(async () => {
  receber(await api('GET', `/comandas/${comandaId}`));
  if (comanda.status === 'ABERTA') atualizarCardapio(); // sem await: o site lento não atrasa a comanda
});
