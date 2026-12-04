// As comandas encerradas num dia. Começa em hoje.
import './topo.js';
import { api } from './api.js';
import { criar } from './dom.js';
import { diaDe, emReais, FORMAS_DE_PAGAMENTO, hora, nomeDaMesa, plural } from './formatar.js';

const campoDia = document.querySelector('#dia');
const avisoDeErro = document.querySelector('#erro');
const quantas = document.querySelector('#quantas');
const total = document.querySelector('#total');
const pagamentos = document.querySelector('#pagamentos');
const lista = document.querySelector('#comandas');

const hoje = diaDe(new Date());
campoDia.max = hoje;
campoDia.value = new URLSearchParams(location.search).get('dia') ?? hoje;
campoDia.addEventListener('change', () => {
  // Guarda o dia no endereço. Quem abre uma comanda e volta encontra o mesmo dia.
  history.replaceState(null, '', `?dia=${campoDia.value}`);
  mostrarDia();
});
mostrarDia();

async function mostrarDia() {
  const dia = campoDia.value;
  avisoDeErro.textContent = '';
  quantas.textContent = 'Carregando...';
  total.textContent = '';
  pagamentos.replaceChildren();
  lista.replaceChildren();

  let historico;
  try {
    historico = await api('GET', `/comandas?dia=${dia}`);
  } catch (erro) {
    if (dia !== campoDia.value) return;
    quantas.textContent = '';
    avisoDeErro.textContent = erro.message;
    return;
  }
  if (dia !== campoDia.value) return; // a pessoa já trocou de dia, e esta resposta chegou atrasada

  quantas.textContent = plural(historico.comandas.length, 'comanda', 'comandas');
  total.textContent = emReais(historico.totalCentavos);
  pagamentos.replaceChildren(...Object.entries(historico.totalPorPagamento).map(desenharPagamento));
  lista.replaceChildren(...historico.comandas.map(desenharComanda));
}

// Para o dono conferir o caixa: "PIX" à esquerda, o total do dia em PIX à direita.
function desenharPagamento([forma, centavos]) {
  return criar('div', {}, criar('dt', {}, FORMAS_DE_PAGAMENTO[forma]), criar('dd', {}, emReais(centavos)));
}

function desenharComanda(comanda) {
  const fechada = comanda.status === 'FECHADA';
  return criar(
    'li',
    {},
    criar(
      'a',
      { className: 'item', href: `/comanda.html?id=${comanda.id}` },
      criar('span', { className: 'item-nome' }, nomeDaMesa(comanda.mesa)),
      criar('span', {}, fechada ? emReais(comanda.totalCentavos) : 'Cancelada'),
      criar('span', { className: 'item-detalhe' }, `${hora(comanda.abertaEm)} às ${hora(comanda.encerradaEm)}`),
      fechada && criar('span', { className: 'item-detalhe' }, FORMAS_DE_PAGAMENTO[comanda.formaPagamento]),
    ),
  );
}
