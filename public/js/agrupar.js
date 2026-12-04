// Separa os itens do cardápio por categoria. Fica fora do cardapio.js para dar para testar.

// Devolve [{ valor: 'space', label: 'Space', itens: [...] }, ...], na ordem das categorias do servidor.
// Categoria sem item não vira grupo. Um item em duas categorias aparece nas duas.
export function agruparPorCategoria({ categorias, itens }) {
  return categorias
    .map((categoria) => ({
      ...categoria,
      itens: indisponiveisNoFim(itens.filter((item) => item.categorias.includes(categoria.valor))),
    }))
    .filter((grupo) => grupo.itens.length > 0);
}

// Na conta, false vale 0 e true vale 1, então o indisponível vai para depois. Quando os dois são iguais
// dá 0, e o sort() não troca a ordem deles: continua do mais barato ao mais caro, como veio do servidor.
function indisponiveisNoFim(itens) {
  return itens.sort((a, b) => a.indisponivel - b.indisponivel);
}
