// Tela inicial: a grade de mesas. Tocar numa livre abre comanda; tocar numa aberta entra nela.
import './topo.js';
import { api } from './api.js';
import { atualizarSempre } from './atualizar.js';
import { alertar, avisar, confirmar, criar, trocarConteudo } from './dom.js';
import { emReais, nomeDaMesa, tempoDesde } from './formatar.js';

const grade = document.querySelector('#mesas');
let jaDesenhado = ''; // a última resposta, como texto, para saber se algo mudou

atualizarSempre(async () => {
  const mesas = await api('GET', '/mesas');

  const resposta = JSON.stringify(mesas);
  if (resposta !== jaDesenhado) {
    desenhar(mesas);
    jaDesenhado = resposta;
  }

  // O "há 35 min" muda mesmo quando a resposta é igual.
  for (const tempo of grade.querySelectorAll('time')) tempo.textContent = tempoDesde(tempo.dateTime);
});

function desenhar(mesas) {
  // Uma mesa desativada que ainda tem comanda continua aqui, para nenhuma comanda sumir de vista.
  const visiveis = mesas.filter((mesa) => mesa.ativa || mesa.comanda);
  trocarConteudo(
    grade,
    visiveis.length > 0
      ? visiveis.map((mesa) => (mesa.comanda ? mesaAberta(mesa) : mesaLivre(mesa)))
      : [criar('p', {}, 'Nenhuma mesa ativa. Cadastre em Gerenciar.')],
  );
}

// Livre é um botão, porque faz uma pergunta. Aberta é um link, porque leva a outra tela.
function mesaLivre(mesa) {
  return criar(
    'button',
    { id: `mesa-${mesa.id}`, className: 'mesa livre', onclick: () => abrir(mesa) },
    ...numeroENome(mesa),
    criar('span', {}, 'Livre'),
  );
}

function mesaAberta(mesa) {
  const { id, abertaEm, totalCentavos, itensParaCozinha } = mesa.comanda;
  return criar(
    'a',
    { id: `mesa-${mesa.id}`, className: 'mesa aberta', href: enderecoDaComanda(id) },
    ...numeroENome(mesa, criar('time', { dateTime: abertaEm })),
    criar('strong', {}, emReais(totalCentavos)),
    itensParaCozinha > 0 && criar('span', { className: 'pendente' }, `${itensParaCozinha} p/ cozinha`),
  );
}

// O começo do card: o número, com o tempo ao lado se estiver aberta, e o nome embaixo, se tiver.
function numeroENome(mesa, tempo) {
  return [
    criar(
      'span',
      { className: 'mesa-topo' },
      criar('span', { className: 'mesa-numero', ariaLabel: `Mesa ${mesa.numero}` }, String(mesa.numero)),
      tempo,
    ),
    mesa.nome && criar('span', { className: 'mesa-nome' }, mesa.nome),
  ];
}

const enderecoDaComanda = (id) => `/comanda.html?id=${id}`;

async function abrir(mesa) {
  if (!(await confirmar(`Abrir comanda na ${nomeDaMesa(mesa)}?`, 'Abrir'))) return;

  avisar('Abrindo a comanda...');
  try {
    const comanda = await api('POST', '/comandas', { mesaId: mesa.id });
    location.href = enderecoDaComanda(comanda.id);
  } catch (erro) {
    // Outro garçom abriu antes, ou este toque é a repetição de um que perdeu a resposta:
    // nos dois casos a comanda já existe, e é só entrar nela.
    if (erro.codigo === 'MESA_OCUPADA') location.href = enderecoDaComanda(erro.dados.comandaId);
    else alertar(erro.message);
  }
}
