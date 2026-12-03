// Regras e contas que valem no servidor E no navegador, para os dois nunca discordarem.
// Por isso aqui não pode entrar nada que só exista em um dos lados (banco, arquivos, tela).
// São as mesmas regras do site de delivery, reescritas.

// A ordem importa: um item que está em "combo" e em "bebidas" é combo.
// Categoria que não está aqui vira hambúrguer, igual ao site, e pede ponto da carne.
export function tipoDoItem(categorias) {
  if (categorias.includes('porcoes')) return 'PORCAO';
  if (categorias.some(ehCategoriaDePastel)) return 'PASTEL';
  if (categorias.includes('combo')) return 'COMBO';
  if (categorias.includes('bebidas')) return 'BEBIDA';
  return 'HAMBURGUER';
}

// Alguma palavra começa com "pastel" ou "pastei": "pastel", "pasteis", "pasteis-doces", "mini-pastel".
function ehCategoriaDePastel(categoria) {
  return /(^|-)paste[li]/.test(categoria);
}

// Hoje as três respostas são iguais. São três funções porque uma pode mudar sem as outras:
// se a bebida passar a aceitar "sem gelo", só muda aceitaObservacao.
export function aceitaAdicionais(tipo) {
  return tipo === 'HAMBURGUER' || tipo === 'COMBO';
}

export function aceitaObservacao(tipo) {
  return tipo === 'HAMBURGUER' || tipo === 'COMBO';
}

export function exigePontoDaCarne(tipo) {
  return tipo === 'HAMBURGUER' || tipo === 'COMBO';
}

// Quantos de cada adicional cabem em uma unidade do item.
export const LIMITE_POR_ADICIONAL = 4;

// (preço + adicionais) × quantidade. Tudo em centavos inteiros, então a conta é exata.
export function subtotalCentavos(item) {
  let umaUnidade = item.precoCentavos;
  for (const adicional of item.adicionais) {
    umaUnidade += adicional.precoCentavos * adicional.quantidade;
  }
  return umaUnidade * item.quantidade;
}
