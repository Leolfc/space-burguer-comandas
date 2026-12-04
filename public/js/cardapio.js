// O cardápio dentro da tela da comanda: lista, busca e categorias.
import { agruparPorCategoria } from './agrupar.js';
import { api } from './api.js';
import { criar, trocarConteudo } from './dom.js';
import { emReais, hora } from './formatar.js';

const VALIDADE = 60_000; // a cópia do servidor também vale 60 segundos; antes disso, viria igual

const busca = document.querySelector('#busca');
const listaDeCategorias = document.querySelector('#categorias');
const listaDeGrupos = document.querySelector('#grupos');
const aviso = document.querySelector('#aviso-cardapio');
const nadaEncontrado = document.querySelector('#nada-encontrado');

let cardapio = null; // o último que chegou
let chegouEm = 0;
let buscando = false;
let jaDesenhado = '';
let grupos = []; // um { valor, elemento, pratos } para cada categoria desenhada
let categoria = ''; // a escolhida; vazio = todas
let aoEscolher = () => {}; // o que fazer quando alguém toca num item

export function quandoEscolher(funcao) {
  aoEscolher = funcao;
}

// Os adicionais e a descrição dos itens também são usados pela janela do item.
export const cardapioNaTela = () => cardapio;

// É chamada a cada 5 segundos, mas só vai ao servidor quando o cardápio da tela venceu.
// Nunca lança erro: sem cardápio, ainda dá para ver, editar e fechar a comanda.
export async function atualizarCardapio() {
  if (buscando || Date.now() - chegouEm < VALIDADE) return;
  buscando = true;
  try {
    cardapio = await api('GET', '/cardapio');
    chegouEm = Date.now();
    aviso.textContent = cardapio.desatualizado
      ? `O site não respondeu. Preços das ${hora(cardapio.atualizadoEm)}.`
      : '';
    desenharSeMudou();
  } catch (erro) {
    if (!cardapio) aviso.textContent = erro.message; // com um cardápio na tela, continua nele
  }
  buscando = false;
}

function desenharSeMudou() {
  const { categorias, itens } = cardapio;
  const conteudo = JSON.stringify([categorias, itens]);
  if (conteudo === jaDesenhado) return;
  jaDesenhado = conteudo;

  const agrupados = agruparPorCategoria(cardapio);
  if (!agrupados.some(({ valor }) => valor === categoria)) categoria = '';
  trocarConteudo(listaDeCategorias, [{ valor: '', label: 'Todos' }, ...agrupados].map(desenharCategoria));

  grupos = agrupados.map(desenharGrupo);
  trocarConteudo(listaDeGrupos, grupos.map(({ elemento }) => elemento));
  filtrar();
}

function desenharCategoria({ valor, label }) {
  const botao = criar('button', { type: 'button', id: `categoria-${valor}`, className: 'categoria' }, label);
  botao.dataset.valor = valor; // vira o atributo data-valor, lido em filtrar()
  botao.onclick = () => {
    categoria = valor;
    filtrar();
    scrollTo(0, 0); // quem estava no fim da lista cairia no fim da nova, onde ficam os indisponíveis
  };
  return botao;
}

// Devolve também os pratos, um { item, elemento } para cada, porque filtrar() esconde um por um.
function desenharGrupo({ valor, label, itens }) {
  const pratos = itens.map((item) => ({ item, elemento: desenharPrato(item, valor) }));
  const elemento = criar(
    'section',
    { className: 'grupo' },
    criar('h2', {}, label),
    criar('ul', { className: 'pratos' }, ...pratos.map((prato) => prato.elemento)),
  );
  return { valor, elemento, pratos };
}

function desenharPrato(item, valor) {
  return criar(
    'li',
    {},
    criar(
      'button',
      // A categoria entra no id porque um item pode estar em duas, e um id não pode se repetir na página.
      { id: `prato-${valor}-${item.id}`, className: 'prato', disabled: item.indisponivel, onclick: () => aoEscolher(item) },
      criar('span', {}, item.nome),
      criar('strong', {}, item.indisponivel ? 'Indisponível' : emReais(item.precoCentavos)),
    ),
  );
}

// Não recria nada: só esconde e mostra o que já está desenhado.
function filtrar() {
  const procurado = simplificar(busca.value);
  for (const { valor, elemento, pratos } of grupos) {
    for (const prato of pratos) prato.elemento.hidden = !simplificar(prato.item.nome).includes(procurado);

    // O título some junto com o grupo: se é de outra categoria, ou se a busca não achou nada nele.
    const deOutraCategoria = categoria !== '' && categoria !== valor;
    elemento.hidden = deOutraCategoria || pratos.every((prato) => prato.elemento.hidden);
  }
  for (const botao of listaDeCategorias.children) {
    botao.ariaPressed = String(botao.dataset.valor === categoria);
  }
  nadaEncontrado.hidden = grupos.length === 0 || grupos.some(({ elemento }) => !elemento.hidden);
}

// "Porção" vira "porcao". O NFD separa a letra do acento, e o replace joga o acento fora.
function simplificar(texto) {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

busca.addEventListener('input', filtrar);

// Depois de lançar um item, a próxima busca começa do zero.
export function limparBusca() {
  busca.value = '';
  filtrar();
}
