// O cardápio vem do site de delivery, que está em produção. Daqui só saem pedidos GET.
// São três partes: buscar no site, arrumar o que chegou e guardar uma cópia por um tempo.
import { grupoDoAdicional, tipoDoItem } from '../../compartilhado/regras.js';
import { config } from '../config.js';
import { ErroHttp } from '../erros.js';

const VALIDADE_DA_COPIA = 60_000; // em milissegundos, como os outros dois
const ESPERA_APOS_FALHA = 15_000;
const PRAZO_DO_SITE = 5_000;

// ---------- 1. Buscar no site ----------

// O único lugar do projeto que acessa o site principal. Sem "method", o fetch faz GET.
async function buscarLista(caminho) {
  // O "?t=" muda a cada pedido, como no site, para nenhum cache no caminho devolver resposta velha.
  const resposta = await fetch(`${config.sitePrincipalUrl}${caminho}?t=${Date.now()}`, {
    signal: AbortSignal.timeout(PRAZO_DO_SITE),
  });
  if (!resposta.ok) throw new Error(`${caminho} respondeu ${resposta.status}`);
  const lista = await resposta.json();
  if (!Array.isArray(lista)) throw new Error(`${caminho} não devolveu uma lista`);
  return lista;
}

// Se uma das três falhar, tudo falha: melhor o cardápio completo de minutos atrás
// do que um de agora sem os adicionais.
export async function buscarNoSite() {
  const [itens, categorias, adicionais] = await Promise.all([
    buscarLista('/buscar/hamburguers'), // apesar do nome, vem tudo: bebidas, porções...
    buscarLista('/categorias'),
    buscarLista('/adicionais'),
  ]);
  return montarCardapio({ itens, categorias, adicionais });
}

// ---------- 2. Arrumar o que chegou ----------

// Estas cinco são fixas no código do site. A rota /categorias traz só as criadas no painel.
const CATEGORIAS_FIXAS = [
  { valor: 'space', label: 'Space' },
  { valor: 'smash', label: 'Smash' },
  { valor: 'combo', label: 'Combos' },
  { valor: 'porcoes', label: 'Porções' },
  { valor: 'bebidas', label: 'Bebidas' },
];

// Devolve o cardápio no nosso formato e, à parte, o que ficou de fora e por quê.
export function montarCardapio({ itens, categorias, adicionais }) {
  const cardapio = { categorias: juntarCategorias(categorias), itens: [], adicionais: [] };
  const escondidos = [];

  for (const item of itens) {
    const nome = limparTexto(item.nome);
    const precoCentavos = paraCentavos(item.preco);
    const categoriasDoItem = Array.isArray(item.categoria) ? item.categoria : [];
    const noSite = cardapio.categorias.some(({ valor }) => categoriasDoItem.includes(valor));

    if (!noSite) {
      escondidos.push({ nome, motivo: 'não está em nenhuma categoria que o site mostra' });
    } else if (precoCentavos === null) {
      escondidos.push({ nome, motivo: 'preço inválido' });
    } else {
      cardapio.itens.push({
        id: item.id,
        nome,
        descricao: limparTexto(item.descricao),
        categorias: categoriasDoItem,
        tipo: tipoDoItem(categoriasDoItem),
        precoCentavos,
        indisponivel: item.indisponivel === true,
        imagemUrl: enderecoDaFoto(item.imagem_url),
      });
    }
  }
  cardapio.itens.sort((a, b) => a.precoCentavos - b.precoCentavos); // do mais barato ao mais caro, como no site

  for (const adicional of adicionais) {
    const nome = limparTexto(adicional.nome);
    const precoCentavos = paraCentavos(adicional.preco);

    if (adicional.ativo === false) {
      escondidos.push({ nome, motivo: 'adicional desativado no painel' });
    } else if (precoCentavos === null) {
      escondidos.push({ nome, motivo: 'preço inválido' });
    } else {
      cardapio.adicionais.push({ id: adicional.id, nome, precoCentavos, grupo: grupoDoAdicional(adicional) });
    }
  }

  return { cardapio, escondidos };
}

function juntarCategorias(extras) {
  const todas = [...CATEGORIAS_FIXAS];
  for (const { valor, label } of extras) {
    const repetida = todas.some((categoria) => categoria.valor === valor);
    if (valor && !repetida) todas.push({ valor, label: limparTexto(label) });
  }
  return todas;
}

// 19.9 vira 1990. O arredondamento é necessário: em JavaScript, 19.9 * 100 dá 1989.9999999999998.
function paraCentavos(preco) {
  const centavos = Math.round(parseFloat(preco) * 100);
  return centavos >= 0 ? centavos : null; // negativo ou que não é número
}

// O site monta a página com HTML, então os textos podem ter <br>, &nbsp; e afins.
// A limpeza é pela aparência. A segurança vem das telas, que só escrevem com textContent.
const SIMBOLOS = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };

function limparTexto(html) {
  return String(html ?? '')
    .replace(/<(br|\/p|\/div|\/li)\b[^>]*>/gi, ' ') // quebra de linha vira espaço
    .replace(/<\/?[a-z][^>]*>/gi, '') // as outras tags somem
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (tudo, nome) => SIMBOLOS[nome])
    .replace(/\s+/g, ' ')
    .trim();
}

// "/uploads/x.jpg" vira o endereço completo no site. O que já é completo fica como está.
function enderecoDaFoto(imagemUrl) {
  if (!imagemUrl || !URL.canParse(imagemUrl, config.sitePrincipalUrl)) return null;
  return new URL(imagemUrl, config.sitePrincipalUrl).href;
}

// ---------- 3. Guardar uma cópia ----------

// Ficam na memória do servidor: somem quando ele reinicia.
let copia = null; // o último cardápio que chegou inteiro
let desatualizado = false; // a última tentativa falhou?
let proximaBusca = 0; // antes desta hora, ninguém vai ao site
let buscaEmAndamento = null;

// É o que o resto do sistema usa.
export async function lerCardapio() {
  if (Date.now() >= proximaBusca) {
    // O primeiro que chega começa a busca. Quem chega no meio espera a mesma, sem abrir outra.
    buscaEmAndamento ??= atualizarCopia().finally(() => (buscaEmAndamento = null));
    await buscaEmAndamento;
  }
  if (!copia) {
    throw new ErroHttp(
      503,
      'CARDAPIO_FORA_DO_AR',
      'O cardápio não está disponível porque o site principal não respondeu. Tente de novo em instantes.',
    );
  }
  return { ...copia, desatualizado };
}

// Nunca lança erro: se o site falhar, a cópia antiga continua valendo.
async function atualizarCopia() {
  try {
    const { cardapio } = await buscarNoSite();
    copia = { atualizadoEm: new Date().toISOString(), ...cardapio };
    desatualizado = false;
    proximaBusca = Date.now() + VALIDADE_DA_COPIA;
  } catch (erro) {
    console.error('Não consegui buscar o cardápio no site principal:', erro.message, erro.cause?.message ?? '');
    desatualizado = true;
    proximaBusca = Date.now() + ESPERA_APOS_FALHA;
  }
}
