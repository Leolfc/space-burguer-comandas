// Mostra o cardápio real como o sistema o enxerga, para comparar com o site.
// Só lê: faz três GETs no site principal e não usa o banco.
import { exigePontoDaCarne, tipoDoItem } from '../compartilhado/regras.js';
import { buscarNoSite } from '../src/servicos/cardapio.js';

try {
  mostrar(await buscarNoSite());
} catch (erro) {
  console.error('Não consegui buscar o cardápio. O site principal está no ar? A SITE_PRINCIPAL_URL está certa?');
  console.error(`Detalhe técnico: ${erro.message} ${erro.cause?.message ?? ''}`);
  process.exitCode = 1;
}

function mostrar({ cardapio, escondidos }) {
  const { categorias, itens, adicionais } = cardapio;

  for (const { valor, label } of categorias) {
    const tipo = tipoDoItem([valor]);
    const ponto = exigePontoDaCarne(tipo) ? 'pede ponto da carne' : 'não pede ponto da carne';
    console.log(`\n${label.toUpperCase()} (categoria "${valor}"): tipo ${tipo}, ${ponto}`);

    const daCategoria = itens.filter((item) => item.categorias.includes(valor));
    if (daCategoria.length === 0) console.log('  nenhum item');
    for (const item of daCategoria) {
      // Um item em duas categorias pode ter um tipo diferente do desta.
      const outroTipo = item.tipo === tipo ? '' : `  [tipo ${item.tipo}]`;
      const aviso = item.indisponivel ? '  [INDISPONÍVEL]' : '';
      console.log(`  ${emReais(item.precoCentavos)}  ${item.nome}${outroTipo}${aviso}`);
    }
  }

  console.log('\nADICIONAIS');
  if (adicionais.length === 0) console.log('  nenhum');
  for (const adicional of adicionais) {
    const deQuem = adicional.grupo === 'pastel' ? '  (pastel)' : '';
    console.log(`  ${emReais(adicional.precoCentavos)}  ${adicional.nome}${deQuem}`);
  }

  if (escondidos.length > 0) {
    console.log('\nESCONDIDOS (vieram do site, mas não aparecem no sistema)');
    for (const { nome, motivo } of escondidos) console.log(`  ${nome}: ${motivo}`);
  }

  const indisponiveis = itens.filter((item) => item.indisponivel).length;
  console.log(`\nTotal: ${itens.length} itens (${indisponiveis} indisponíveis) e ${adicionais.length} adicionais.`);
}

function emReais(centavos) {
  return `R$ ${(centavos / 100).toFixed(2).replace('.', ',').padStart(6)}`;
}
