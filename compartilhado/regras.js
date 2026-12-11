// Regras e contas que valem no servidor E no navegador, para os dois nunca discordarem.
// Por isso aqui não pode entrar nada que só exista em um dos lados (banco, arquivos, tela).
// São as mesmas regras do site de delivery, reescritas.

// A ordem importa: um item que está em "combo" e em "bebidas" é combo.
// Só "space" e "smash" são hambúrguer, igual ao site. Qualquer outra categoria
// (espetos, chope, copo de limão e as que forem criadas no painel) vira OUTRO:
// sem adicionais e sem ponto da carne.
export function tipoDoItem(categorias) {
  if (categorias.includes('porcoes')) return 'PORCAO';
  if (categorias.some(ehCategoriaDePastel)) return 'PASTEL';
  if (categorias.includes('combo')) return 'COMBO';
  if (categorias.includes('bebidas')) return 'BEBIDA';
  if (categorias.includes('space') || categorias.includes('smash')) return 'HAMBURGUER';
  return 'OUTRO';
}

// Alguma palavra começa com "pastel" ou "pastei": "pastel", "pasteis", "pasteis-doces", "mini-pastel".
function ehCategoriaDePastel(categoria) {
  return /(^|-)paste[li]/.test(categoria);
}

// Pastel tem adicionais, mas não tem ponto da carne. Por isso são duas funções.
// Observação não tem função: no salão todo item aceita, e ela é sempre opcional.
export function aceitaAdicionais(tipo) {
  return tipo === 'HAMBURGUER' || tipo === 'COMBO' || tipo === 'PASTEL';
}

// Cada adicional é de um grupo, escolhido no painel do site. Pastel só enxerga os do grupo
// "pastel"; hambúrguer e combo, os outros. Adicional sem grupo (os antigos) é de hambúrguer.
export function grupoDoTipo(tipo) {
  return tipo === 'PASTEL' ? 'pastel' : 'hamburguer';
}

export function grupoDoAdicional(adicional) {
  return adicional?.grupo === 'pastel' ? 'pastel' : 'hamburguer';
}

export function exigePontoDaCarne(tipo) {
  return tipo === 'HAMBURGUER' || tipo === 'COMBO';
}

// Quantos de cada adicional cabem em uma unidade do item. É o limite do site.
export const LIMITE_POR_ADICIONAL = 4;

// Os outros limites são nossos e só seguram erro de digitação. Pode mudar à vontade.
export const LIMITE_DE_QUANTIDADE = 99;
export const LIMITE_DA_OBSERVACAO = 200; // letras
export const LIMITE_DO_NUMERO_DA_MESA = 999;
export const LIMITE_DO_NOME_DA_MESA = 30; // letras

// (preço + adicionais) × quantidade. Tudo em centavos inteiros, então a conta é exata.
export function subtotalCentavos(item) {
  let umaUnidade = item.precoCentavos;
  for (const adicional of item.adicionais) {
    umaUnidade += adicional.precoCentavos * adicional.quantidade;
  }
  return umaUnidade * item.quantidade;
}

// As três abaixo recebem só os itens que valem, sem os removidos.
export function totalCentavos(itens) {
  return itens.reduce((soma, item) => soma + subtotalCentavos(item), 0);
}

// "2x Space Bacon" são 2 unidades numa linha só.
export function contarUnidades(itens) {
  return itens.reduce((soma, item) => soma + item.quantidade, 0);
}

// O item ainda precisa sair numa via da cozinha? Hoje sai tudo. Se o cliente não quiser
// bebida no papel, a mudança é aqui: acrescente && item.tipo !== 'BEBIDA'.
export function faltaIrParaCozinha(item) {
  return !item.viaCozinha;
}
