# Como funciona, e por quê

As decisões técnicas do sistema em linguagem simples, etapa por etapa. Cada uma começa pelo problema que resolve e termina com o que você precisa saber para manter. A lista completa está no [plano.md](plano.md).

## Etapa 1: banco, login e mesas

### `travaMesa`: impede duas comandas abertas na mesma mesa

Dois garçons tocam na Mesa 2 no mesmo segundo. Os dois celulares perguntam "a mesa está livre?", os dois ouvem "sim", porque nada foi gravado ainda, e os dois criam uma comanda. Um `if` no código não resolve: sempre existe um instante entre perguntar e gravar.

Quem resolve é o banco. `travaMesa` tem `@unique`, então o MongoDB não aceita dois documentos com o mesmo valor. Toda comanda aberta na Mesa 2 grava ali o mesmo texto, `aberta:<id da mesa>`. O primeiro garçom consegue, o segundo é recusado, e a tela dele vai para a comanda que já existe. Ao fechar, o texto vira `encerrada:<id da comanda>`, que nunca se repete, e a mesa fica livre.

**Para manter:** só abrir, fechar e cancelar mexem nesse campo. Se alguém tirar o `@unique`, nada dá erro, mas a proteção some. Por isso o servidor confere ao ligar e não sobe sem ela.

### `versao`: percebe que a comanda mudou enquanto alguém olhava a tela

É um número que começa em 1 e sobe 1 a cada mudança. Imagine que o caixa vê R$ 50,00 e cobra R$ 50,00. No mesmo segundo, um garçom lança uma Coca de R$ 7,00. Sem a versão, o sistema gravaria uma venda de R$ 57,00 para um pagamento de R$ 50,00. Com ela, a tela do caixa diz "quero fechar a versão 7", o servidor responde "já está na 8", não fecha, e mostra o valor novo para conferir.

**Para manter:** toda mudança passa pela função `alterarComanda()`, explicada na Etapa 3, que já soma 1. Se um dia você criar algo como "trocar de mesa", use essa função também. Gravar direto no banco fura a proteção.

### Prisma 6.19.3: a última versão estável que funciona com MongoDB

O Prisma é a biblioteca que traduz o nosso JavaScript para comandos do banco. A versão 7 não funciona com MongoDB. A 8 volta a funcionar, mas em dezembro de 2026 ainda está em teste, e um `npm install prisma` sem número baixa justamente ela.

**Para manter:** no `package.json` o número fica sem `^` na frente, para o npm não trocar sozinho. `prisma` e `@prisma/client` têm que ter sempre o mesmo número. O Prisma às vezes mostra no terminal uma caixa dizendo `npm i --save-dev prisma@latest`. **Não rode esse comando.** Vale reavaliar quando a versão 8 sair da fase de teste (o "rc" no nome).

### Sessão no banco: ninguém é deslogado quando o servidor reinicia

Depois do login, o navegador guarda um cookie com um número, como a ficha de um guarda-volumes. A senha não vai nele. O servidor precisa guardar a lista "esta ficha é de tal pessoa". O padrão da biblioteca guarda na memória, que se apaga a cada reinício, e no EasyPanel toda atualização do sistema reinicia o servidor. Todos cairiam na tela de login no meio do movimento. Com a lista no banco, na coleção `sessoes`, o reinício passa despercebido.

**Para manter:** o login vale 12 horas, e o MongoDB apaga os vencidos sozinho. Se um celular for perdido, trocar o `SESSION_SECRET` desloga todos os aparelhos de uma vez.

### O caminho de um login no código

Serve para você se achar nos arquivos. As próximas telas seguem o mesmo caminho.

1. `public/js/login.js` pega o que foi digitado e chama `api('POST', '/login', ...)`.
2. `public/js/api.js` envia para o servidor. Se algo dá errado, transforma em uma mensagem para a tela.
3. `src/app.js` recebe. O pedido passa pelas linhas de cima para baixo, então a ordem delas importa.
4. `src/rotas/autenticacao.js` conta as senhas erradas e entrega o trabalho ao serviço.
5. `src/servicos/usuarios.js` procura o usuário e compara a senha.
6. Deu certo: a rota cria a sessão, e a resposta leva o cookie para o navegador.

Nos pedidos seguintes, `src/middlewares/exigir-login.js` lê o cookie, descobre quem é e coloca em `req.usuario`. Se não for ninguém, responde 401, e o `api.js` volta para a tela de login.

**Para manter:** rota nova entra no `app.js` depois da linha do `exigirLogin`. Assim ela já nasce protegida.

### Usuários e senhas

- A senha não fica no banco. Fica um embaralhamento dela (o "hash"), feito pelo bcrypt, que não dá para desfazer. Nem você consegue ver a senha de alguém.
- **Alguém esqueceu a senha:** rode `npm run criar-usuario` com o mesmo login. Ele oferece trocar.
- **Alguém saiu da equipe:** no site do Atlas, abra a coleção `Usuario` do banco `comandas` e mude `ativo` para `false`. Vale na hora, mesmo que a pessoa esteja com o sistema aberto. Não apague o usuário.
- Dez senhas erradas em 15 minutos travam aquele login naquele endereço de internet. Os outros continuam entrando.

## Etapa 2: cardápio do site principal

### O caminho do cardápio no código

1. O aparelho pede `GET /api/cardapio`, e `src/rotas/cardapio.js` chama `lerCardapio()`.
2. `src/servicos/cardapio.js` vê se a cópia guardada ainda vale. Se vale, responde com ela e acabou.
3. Se venceu, `buscarNoSite()` faz três GETs no site: `/buscar/hamburguers` (que traz todos os itens, apesar do nome), `/categorias` e `/adicionais`.
4. `montarCardapio()` arruma o que chegou: preço em centavos, texto sem HTML, tipo do item e endereço da foto.

**Para manter:** só a função `buscarLista()` acessa o site, e ela só faz GET. O site está em produção, então nenhum outro tipo de pedido pode sair daqui. Se um dia o cardápio parar de chegar depois de uma mudança no site, comece por estas duas: os endereços em `buscarNoSite()` e os nomes dos campos em `montarCardapio()`.

### A cópia de 60 segundos: muitos celulares, poucos pedidos ao site

Sem ela, cada toque de cada garçom viraria pedido ao site de delivery, justo na hora em que ele mais trabalha. Com ela, o servidor busca o cardápio uma vez e responde a todos com a mesma cópia por 60 segundos. Quando vence, o primeiro que pedir dispara a busca, e quem chegar no meio espera a mesma. São no máximo 3 GETs por minuto, com 1 ou 20 aparelhos.

**Para manter:** um preço ou um "indisponível" mudado no painel leva até 60 segundos para chegar ao salão. Não é defeito. Os tempos são as três constantes no começo de `src/servicos/cardapio.js`.

### Site fora do ar: o salão continua com a última cópia

Se o site falhar ou demorar mais de 5 segundos, o servidor responde com a última cópia boa e a marca `desatualizado: true`, que a tela vai mostrar como aviso. Ele espera 15 segundos para tentar de novo e se recupera sozinho. Se só uma das três respostas falhar, vale a cópia antiga inteira, porque um cardápio sem adicionais enganaria o garçom.

**Para manter:** a cópia fica na memória do servidor. Se ele reiniciar enquanto o site está fora do ar, não há cópia, e a resposta é o erro `CARDAPIO_FORA_DO_AR` até o site voltar. Ver o erro "Não consegui buscar o cardápio" no log, de vez em quando, é normal. Vê-lo a cada 15 segundos quer dizer que o site está fora.

### Dinheiro em centavos: R$ 19,90 é 1990

Em JavaScript, `19.9 * 100` dá `1989.9999999999998`, e somar valores quebrados acumula esses erros. A função `paraCentavos()` arredonda uma vez, quando o preço chega do site. Dali em diante tudo é número inteiro, e a soma é exata.

**Para manter:** todo campo com dinheiro termina em `Centavos`. Só divida por 100 na hora de mostrar.

### `compartilhado/regras.js`: a mesma regra no servidor e na tela

A tela precisa saber se o item pede ponto da carne para mostrar a pergunta. O servidor precisa saber a mesma coisa para recusar um pedido sem ponto. Se a regra estivesse escrita em dois lugares, um dia alguém mudaria só um. Por isso ela fica num arquivo que os dois lados usam.

O tipo sai da categoria, na ordem do site: porção, pastel, combo, bebida, e o que sobrar é hambúrguer. A ordem importa: um item que está em "combo" e em "bebidas" é combo.

**Para manter:** uma categoria nova criada no painel do site, como "Sucos", vira hambúrguer e passa a pedir ponto da carne. Para dar outro tipo a ela, acrescente uma linha em `tipoDoItem()`. Nesse arquivo não pode entrar nada que só exista em um dos lados, como banco de dados ou elementos da página.

### Itens escondidos: só aparece aqui o que aparece no site

O site só mostra um item se a categoria dele for uma das cinco fixas (Space, Smash, Combos, Porções e Bebidas) ou uma das criadas no painel. Se a categoria for apagada, o item some do site, mas continua vindo na resposta. Aqui ele some também. O mesmo vale para adicional desativado e para preço inválido.

**Para manter:** se alguém perguntar "cadê tal lanche?", rode `npm run ver-cardapio`. No fim ele lista o que ficou escondido e o motivo. Se não houver nada escondido, essa parte nem aparece.

### Limpeza do HTML

Os textos do site podem trazer coisas como `<br>` e `&nbsp;`, que na nossa tela apareceriam escritas. `limparTexto()` tira. Isso é só aparência: a proteção contra código malicioso vem de as telas escreverem apenas com `textContent`, que nunca executa HTML. Não troque por `innerHTML` contando com a limpeza.

## Etapa 3: mesas e comandas

### O caminho de um item lançado no código

1. A tela manda `POST /api/comandas/<id>/itens` com ids e escolhas, sem preço.
2. `src/rotas/comandas.js` só recebe e chama `lancarItem()`, em `src/servicos/comandas.js`.
3. `lancarItem()` lê o cardápio e entrega a mudança para `alterarComanda()`.
4. Lá dentro, o pedido é conferido (ponto, adicionais, quantidade) e a linha é montada com nome e preço do cardápio.
5. `alterarComanda()` grava, e `paraTela()` monta a resposta: sem os itens removidos e com as contas prontas.

As outras ações seguem o mesmo desenho. As regras das mesas ficam em `src/servicos/mesas.js`.

### `alterarComanda()`: dois garçons não apagam o item um do outro

Ana e Bia lançam na Mesa 2 no mesmo segundo. As duas leem a comanda com 3 itens, e cada uma grava "os 3 mais o meu". Quem grava por último apaga o item da outra, e nenhum erro aparece.

Por isso toda mudança passa por uma função só. Ela lê a comanda, confere se está aberta, aplica a mudança, soma 1 em `versao` e grava, tudo dentro de uma **transação**: ou vale inteiro, ou não vale nada. Se outro aparelho gravou no meio, o MongoDB recusa (erro `P2034` do Prisma), e a função recomeça com os dados novos. São até 10 tentativas, com uma espera curta e sorteada, para os dois não baterem de novo juntos. Num teste neste computador, 40 lançamentos no mesmo instante entraram todos.

**Para manter:** uma ação nova, como "trocar de mesa", é uma função que chama `alterarComanda(id, (comanda) => ...)` e devolve os campos a gravar, ou `null` se não há o que mudar. Essa função de dentro pode rodar mais de uma vez, então ela só calcula e recusa. Nada de buscar na internet ou imprimir ali.

### Wi-Fi caindo no meio: repetir o toque não estraga nada

O servidor gravou, mas a resposta se perdeu no caminho. Para o garçom parece que falhou, e ele toca de novo. O que acontece em cada caso:

| Ação repetida | Resultado |
| --- | --- |
| Lançar item | Não duplica. A tela dá um id a cada linha (`linhaId`) e manda o mesmo id ao repetir |
| Editar ou remover | Já está como pedido. Devolve a comanda sem mudar nada |
| Abrir mesa | `MESA_OCUPADA`, com o id da comanda, e a tela entra nela |
| Fechar | `COMANDA_ENCERRADA`. Não grava duas vendas |
| Enviar à cozinha | `NADA_PARA_ENVIAR`. Os itens já estão marcados, **mas o papel não saiu**: use "Reimprimir" (Etapa 5) |

**Para manter:** o `linhaId` tem que nascer quando a janela do item abre, e não a cada toque em "Adicionar". Se nascer no toque, cada repetição vira um item novo.

### O preço vem do servidor, e fica como era na hora do pedido

Se a tela mandasse o preço, qualquer pessoa com as ferramentas do navegador lançaria um lanche por R$ 1. A tela manda só o id, e o servidor copia nome, tipo e preço do cardápio para dentro da comanda. Como é uma cópia, mudar o preço no site no meio do jantar não altera o que a mesa já pediu.

O cardápio é lido **antes** de abrir a transação. O site pode demorar até 5 segundos, e a transação do Prisma expira justamente em 5.

**Para manter:** se um item sumir do site, as comandas antigas continuam completas. Não troque a cópia por uma busca no cardápio na hora de mostrar.

### Editar um item: pedir mais exige que ainda tenha

- **Aumentar** a quantidade, ou pôr mais de um adicional, exige que ele esteja disponível agora. A conta é da linha inteira: passar de 1 para 2 lanches com bacon também pede mais bacon.
- **Diminuir, trocar o ponto ou mudar a observação** funciona até com o site fora do ar.
- **O preço da linha não muda.** Só adicional novo entra com o preço de hoje.
- **Item que já foi para a cozinha** só pode ser diminuído ou removido, porque o papel que está lá não muda sozinho. O resto dá `ITEM_JA_ENVIADO`: remova e lance de novo, e o novo sai na próxima via.

Se duas pessoas editarem a mesma linha ao mesmo tempo, vale a última que salvou.

**Para manter:** remover é marcar, não apagar. A linha some da tela e do total, mas fica no banco com quem removeu e quando. Toda conta nova deve usar `itensQueValem(comanda)`, e não `comanda.itens`, senão os removidos voltam a ser somados.

### Via da cozinha: primeiro marcar, depois imprimir

O navegador não sabe se o papel saiu. Se a tela imprimisse primeiro e marcasse depois, dois aparelhos poderiam imprimir o mesmo pedido, e a cozinha faria em dobro.

Por isso `enviar-cozinha` marca primeiro: tudo que está pendente ganha o próximo número de via, quem enviou e quando. A tela imprime exatamente o que veio marcado na resposta. Como passa por `alterarComanda()`, se dois aparelhos pedirem juntos, um leva os itens e o outro recebe `NADA_PARA_ENVIAR`.

O número conta também os itens removidos, para nunca saírem dois papéis diferentes com o mesmo número. Se a cozinha receber a via 3 sem ter visto a 2, um papel pode ter se perdido.

**Para manter:** quem decide o que vai para a cozinha é `faltaIrParaCozinha()`, em `regras.js`. Para tirar a bebida do papel, a mudança é só ali.

### Fechar: o caixa manda a versão, e nunca o total

A tela manda a `versao` que está mostrando e a forma de pagamento. Se a comanda mudou depois, a resposta é `COMANDA_MUDOU` com a comanda atual, e nada é fechado. Se a versão é a mesma, o servidor soma, grava o total e troca o `travaMesa`, o que libera a mesa.

Cancelar é só para a mesa aberta por engano: com algum item, é recusado. A cancelada aparece no histórico com total zero.

**Para manter:** o total de uma comanda aberta nunca é gravado, é somado a cada leitura. Depois de fechada, vale o que foi gravado, mesmo que um dia a fórmula mude.

### Histórico: o dia é o de Brasília

O banco guarda as horas em UTC, 3 horas à frente. Uma venda das 21h30 do dia 2 está gravada como 00h30 do dia 3. `lerHistorico()` sabe disso e busca da meia-noite à meia-noite de Brasília.

**Para manter:** uma comanda fechada às 00h30 conta no dia seguinte. Se o cliente quiser somar na noite anterior, a mudança é em `lerHistorico()`. O Brasil não tem horário de verão desde 2019. Se ele voltar, a linha é `FUSO_DE_BRASILIA`.

### Observação em todos os itens

No site, só hambúrguer e combo têm observação. No salão, todos têm, e ela é sempre opcional, porque vai para o papel da cozinha. É ali que se anota "1 ao ponto, 1 bem passado" num combo de dois hambúrgueres, ou os acompanhamentos de uma porção.

**Para manter:** o combo continua exigindo um ponto da carne. Quando os hambúrgueres são diferentes, escolha um e escreva o detalhe na observação. Os limites (99 unidades, 200 letras) estão em `regras.js` e só seguram erro de digitação.

## Etapa 4: telas

Esta parte é mais comprida porque é a de Front-End. Está dividida em HTML, CSS e JavaScript, e termina com a internet caindo no meio do pedido.

### O caminho de um toque no código

O garçom toca em "Space Bacon" e depois em "Adicionar":

1. `cardapio.js` desenhou o botão do item. O toque chama `abrirParaLancar()`, em `janela-item.js`.
2. A janela abre, cria o `linhaId` e mostra o valor, calculado por `regras.js`, o mesmo arquivo do servidor.
3. "Adicionar" chama `lancarItem()`, em `salvar-item.js`, que usa o `api.js` para falar com o servidor.
4. A resposta é a comanda inteira, e vai para `receber()`, em `comanda.js`.
5. `receber()` chama `desenhar()`, e o item aparece na lista.

| Arquivo em `public/js` | O que faz |
| --- | --- |
| `mesas.js`, `comanda.js`, `historico.js`, `gerenciar-mesas.js`, `login.js` | Um por tela. Comece sempre por eles |
| `cardapio.js`, `janela-item.js`, `janela-fechar.js` | Partes da tela da comanda |
| `salvar-item.js` | O lançamento que aguenta a internet cair |
| `agrupar.js` | Separa o cardápio por categoria |
| `recibo.js`, `impressao.js` | Os dois papéis e a impressora (Etapa 5) |
| `api.js`, `atualizar.js`, `dom.js`, `formatar.js`, `topo.js` | Ferramentas que as telas dividem |

### HTML

**Cada tela é um arquivo.** Assim cada uma tem endereço, e o botão "voltar" do celular funciona sem código nenhum. A comanda é `/comanda.html?id=...`, e o `?id=` diz qual.

**Janela é `<dialog>`.** Com uma `<div>`, você teria que programar o fundo escuro, a tecla Esc e impedir o teclado de ir para os botões de trás. O `<dialog>`, aberto com `showModal()`, já faz tudo isso.

**Botão faz, link leva.** Mesa livre é `<button>`, porque faz uma pergunta. Mesa aberta é `<a>`, porque leva a outra página. Quem usa leitor de tela ouve a diferença, e num link dá para abrir em outra aba.

**O formulário confere sozinho.** O ponto da carne é um grupo de `<input type="radio" required>`. Se faltar, o navegador não envia e aponta o campo. O servidor confere de novo, porque qualquer pessoa consegue mudar o HTML da própria tela.

**`hidden` e `disabled` juntos.** Uma bebida não tem ponto da carne. Só esconder o campo não basta: um campo obrigatório escondido impede o envio, e a pessoa não vê por quê. O `<fieldset disabled>` desliga de uma vez tudo o que está dentro dele.

**Para manter:** dentro de um `<form>`, todo `<button>` envia o formulário, a não ser que tenha `type="button"`. Se um botão novo "recarregar a página sem motivo", é isso.

### CSS

**Primeiro o celular.** O CSS normal é o do celular, e `@media (min-width: 900px)` acrescenta o que muda no notebook. É o mesmo HTML nos dois.

**`grid` e `flex`.** Uso `grid` quando há linhas e colunas (as mesas) e `flex` quando é uma fila só (os botões do rodapé). Nas mesas do notebook, `repeat(auto-fill, minmax(170px, 1fr))` quer dizer "quantas couberem, com pelo menos 170px", e nem precisa de outro `@media`.

**O cardápio do celular abre com `:target`, sem JavaScript.** "+ Adicionar item" é um link para `#cardapio`. O endereço passa a terminar em `#cardapio`, e o seletor `:target` pega justamente o elemento com esse id. O CSS então mostra o cardápio e esconde a comanda. Como o endereço mudou, o "voltar" do celular fecha o cardápio, que é o que o garçom espera. Se fosse uma classe ligada por JavaScript, o "voltar" tiraria ele da comanda.

**`position: sticky` segura o rodapé.** A lista rola, e o total e os botões continuam perto do polegar.

**Cor nunca vai sozinha.** A mesa livre diz "Livre", a aberta mostra o tempo e o valor, e "falta enviar" está escrito. Há quem não distinga as cores, e o sol na tela as apaga.

**Os botões de ponto e pagamento são radios de verdade.** O radio está lá, transparente, por cima do botão desenhado. Assim ele recebe o toque e funciona com o teclado. Com `display: none`, nada disso funcionaria.

**O `:hover` só vale com mouse.** Na tela de toque não existe "passar por cima", e o navegador deixa o efeito grudado no último lugar tocado. Pareceria que o item está escolhido. `@media (hover: hover)` resolve.

**Para manter:**

- O cardápio precisa vir **antes** da comanda no HTML. O CSS `.cardapio:target + .comanda` só enxerga o irmão seguinte.
- As cores estão no começo do `base.css` e do `telas.css`, como `var(--laranja)`. Para mudar a cor da loja, mude ali.
- Letra de campo com menos de 16px faz o iPhone dar zoom sozinho.

### JavaScript

**Mudou o dado, desenha tudo de novo.** Não existe código para "acrescentar uma linha" ou "trocar o total". `desenhar()` olha a comanda e monta a tela inteira a partir dela. Parece desperdício, mas são poucas linhas, e a tela não tem como ficar com um pedaço velho. É a ideia central do React: se você aprender React depois, vai reconhecer.

**Só texto, nunca HTML.** Se a tela usasse `innerHTML` e alguém escrevesse `<img src=x onerror=...>` numa observação, aquilo rodaria no notebook do caixa. A função `criar()`, em `dom.js`, só escreve texto. Um teste falha se `innerHTML` aparecer em `public/js`.

**Atualização a cada 5 segundos, contados do fim da anterior.** Com `setInterval` e uma rede lenta, os pedidos se empilhariam. Em `atualizar.js`, cada busca só marca a próxima quando termina. Com a aba escondida ela para, e volta na hora quando a pessoa volta.

**A tela nunca volta no tempo.** Uma busca automática sai do celular. Em seguida o garçom lança uma Coca, e a resposta do lançamento chega primeiro. Quando a resposta velha da busca chega, ela não tem a Coca. Sem cuidado, o item sumiria da tela por 5 segundos, e o garçom lançaria outro. Por isso `receber()` compara a `versao` e ignora uma comanda mais velha que a da tela.

**Nenhum pedido espera para sempre.** No 4G ruim, um `fetch` pode ficar pendurado por minutos, com o botão travado. O `api.js` desiste em 15 segundos.

**O filtro do cardápio só esconde.** Os itens são desenhados uma vez, dentro do grupo da categoria. Buscar e trocar de categoria só ligam e desligam o `hidden` de cada item e de cada grupo, e por isso responde na hora. `simplificar()` tira os acentos dos dois lados, e "porcao" acha "Porção".

**Para manter:**

- Toda comanda que chega do servidor tem que passar por `receber()`. Se uma ação nova escrever direto na tela, ela fura a proteção da `versao`.
- `../../compartilhado/regras.js` parece um caminho errado, mas funciona nos dois lados: no navegador, subir além da raiz do site para na raiz. Escrito assim, os testes também conseguem importar.
- Tudo o que estiver em `public/` e em `compartilhado/` qualquer pessoa consegue ler. Nada de senha ali.
- Precisa de Chrome 108 ou iPhone com iOS 16 (os dois de 2022), ou mais novo.

### A internet cai no meio de um lançamento

O garçom lança **1** Space Bacon. O servidor grava, mas a resposta se perde, e a janela diz "Não sei se o item entrou". O garçom aproveita, muda para **2** e toca de novo.

O `linhaId` é o mesmo, então o servidor reconhece a linha, não duplica e devolve o que já tinha: 1. Se a tela parasse aí, o cliente pediria 2 e receberia 1.

Por isso, em toda repetição, `salvar-item.js` manda dois pedidos: o lançamento e, em seguida, a edição da mesma linha com o que está na janela. Se for igual ao gravado, o servidor não muda nada. Se for diferente, corrige para 2. Quem compara é o servidor, que já sabia fazer isso. A tela não precisa de uma segunda cópia da regra.

| Se, nesse meio-tempo... | A tela |
| --- | --- |
| o item já foi para a cozinha com 1 | Avisa que ele tinha entrado como 1 e que a mudança não foi aceita |
| alguém removeu o item | Avisa, e não lança de novo sozinha |
| o garçom desiste e fecha a janela | Atualiza a comanda e pede para conferir antes de lançar outro |

**Para manter:** o id nasce quando a janela abre, em `abrirParaLancar()`. Ele usa `crypto.getRandomValues()` porque o `crypto.randomUUID()`, mais conhecido, só existe em página com HTTPS, e no teste pelo celular o endereço é `http://`.

### Cardápio sem fotos

As fotos do site são pesadas: numa amostra de 5, uma tinha 7,6 MB. No 4G do garçom, só ela levaria uns 6 segundos. O CSS não ajuda, porque `width: 64px` muda o tamanho na tela, mas o arquivo baixado é o mesmo. Como o garçom conhece o cardápio, ficou só nome e preço, e a descrição aparece na janela do item.

**Para manter:** a API continua mandando `imagemUrl`. Se um dia quiserem fotos, o caminho é o nosso servidor fazer miniaturas, e não usar as originais.

### Ajustes depois do teste no celular

O que o uso num Android de verdade mostrou, e como cada coisa foi resolvida.

**Um toque no voltar fecha só o cardápio.** A dúvida era se um toque levava direto para Mesas. Não leva. O navegador guarda uma pilha de endereços, e cada link tocado põe mais um em cima:

```text
/comanda.html?id=1#cardapio    você está aqui
/comanda.html?id=1             1º voltar: a comanda
/                              2º voltar: as mesas
```

Lançar um item não muda o endereço, então a pilha é a mesma com 1 ou 10 lançamentos. Testei no Chrome com 0, 1 e 3. Num Chrome muito antigo (antes do 126, de 2024), o voltar não fecha a janela do item. Ele fecha o cardápio por trás dela, e o toque seguinte já vai para Mesas. Atualizar o navegador resolve.

**Cardápio em grupos.** O garçom pensa "uma bebida", e não "algo de R$ 7". `agruparPorCategoria()` devolve uma lista por categoria, e cada uma vira uma `<section>` com um `<h2>` e a sua `<ul>`. Para os indisponíveis irem ao fim sem perder a ordem de preço, basta um `sort()` que olha só a disponibilidade: ele não troca de lugar quem empata.

**Cabeçalho em uma linha.** Em 360px, os três links e o Sair ocupam quase tudo, e o nome ao lado caía para a linha de baixo. Agora o nome fica **dentro** do botão, em cima da palavra "Sair", e usa a altura que o botão já tinha. No CSS são três ideias:

- `flex-direction: column` empilha o nome e o "Sair". No notebook, o `@media` troca para `row`, e eles ficam lado a lado.
- `flex-shrink: 0` nos links diz "estes não encolhem". `min-width: 0` no botão diz "este pode", porque um item de `flex` normalmente se recusa a ficar menor que o texto dele.
- `text-overflow: ellipsis` põe "..." no nome que não coube. Só funciona junto com `overflow: hidden` e `white-space: nowrap`.

**As 15 mesas sem rolar.** A altura vinha de três lugares: o título "Mesas", a margem e o "2 para a cozinha", que quebrava em duas linhas. O tempo subiu para o lado do número, o texto virou "2 p/ cozinha", e o card tem `min-height: 88px`. É `min-height`, e não `height`, para o card crescer se tiver nome e item pendente, em vez de cortar o texto. Nesse pior caso, com todas abertas, a grade termina em 600px num celular de 360px de largura.

**Título que só o leitor de tela lê.** A aba marcada já diz "Mesas" para quem enxerga, mas quem usa leitor de tela se guia pelos títulos. A classe `so-leitor-de-tela` encolhe o `<h1>` a 1 pixel. Com `display: none`, o leitor também o ignoraria.

**Total por forma de pagamento.** `lerHistorico()` soma no servidor, ao lado do total do dia, e as quatro formas vêm sempre, mesmo com zero. Na tela é uma `<dl>`, a lista do HTML para pares de nome (`<dt>`) e valor (`<dd>`). O `tabular-nums` dá a mesma largura a todos os algarismos, e os centavos ficam em coluna, fáceis de conferir.

**O nome da mesa se salva sozinho.** O campo usa o evento `change`, que só acontece quando o texto mudou **e** a pessoa saiu do campo ou apertou Enter. O `input`, usado na busca do cardápio, acontece a cada letra, e mandaria um pedido por letra. Sem o botão, o aviso "Nome da Mesa 3 salvo" é a única confirmação. Se falhar, o campo volta ao nome anterior, para a tela não mostrar algo que não foi gravado.

**"Desativar" é discreto e pergunta antes.** O destaque de um botão deve combinar com o quanto ele é usado. Parece só um texto, mas continua com 48px de altura para o dedo acertar.

**Para manter:**

- Link novo no cabeçalho não cabe em 360px. O espaço que sobra é o do nome.
- Mais uma linha de texto no card da mesa faz a 5ª fileira sair da tela. Confira em 360px, com todas abertas e com nome.
- Forma de pagamento nova entra no `schema.prisma`, em `FORMAS_DE_PAGAMENTO` (`formatar.js`) e na janela de fechar (`comanda.html`). A soma do histórico a inclui sozinha.
- Em `gerenciar-mesas.js`, salvar o nome não redesenha a linha. Quem muda o nome e toca direto em "Desativar" já está com a pergunta aberta, e a linha trocada por baixo deixaria de responder.

### Para aprender mexendo

Com o sistema aberto no Chrome, aperte F12:

| Onde | O que fazer | O que você vai ver |
| --- | --- | --- |
| Ícone de celular, no alto do painel | Trocar entre 360px e 1366px | O `@media` mudando o desenho |
| Elements, com o cabeçalho em 360px | Clicar no `#sair` e desligar `min-width: 0` no CSS ao lado, com um nome comprido | O botão se recusando a encolher |
| Elements | Abrir o cardápio no modo celular e ver o endereço | O `#cardapio` e o `:target` |
| Network | Deixar aberto na tela das mesas | Um pedido `mesas` a cada 5 segundos |
| Network, de "No throttling" para "Offline" | Esperar e depois voltar | A faixa "Sem conexão" aparecendo e sumindo |
| Network, em "Slow 4G" | Lançar um item | O botão travado enquanto a resposta não chega |

## Etapa 5: impressão

A impressora é uma mini térmica Bluetooth de 58mm, e quem fala com ela é o app RawBT, num celular Android. São dois papéis: a via da cozinha, só com os itens novos e sem preço, e a comanda do caixa, completa.

### O caminho de um papel no código

Alguém toca em "Via da cozinha":

1. `comanda.js` manda `POST /api/comandas/<id>/enviar-cozinha`. O servidor marca os itens e devolve a comanda.
2. `viaDaCozinha()`, em `recibo.js`, monta o papel com o que veio na resposta.
3. `imprimir()`, em `impressao.js`, põe o papel na `<section id="recibo">` e chama `window.print()`.
4. O `impressao.css` esconde a tela e mostra só o papel.
5. O Android abre a janela de impressão dele e entrega tudo ao RawBT, que manda para a impressora.

"Reimprimir" e "Comanda do caixa" começam no passo 2. Não falam com o servidor, e por isso funcionam até sem internet.

### HTML: o papel já está na página, escondido

O anotador antigo abria uma janela nova para imprimir, e o bloqueador de pop-up às vezes barrava. Aqui não há janela nova. A `comanda.html` tem uma `<section id="recibo">` vazia e invisível, e o JavaScript a preenche na hora.

**O texto dentro do `<label>`.** A opção "Este aparelho imprime" é um `<input type="checkbox">` dentro de um `<label>`. Assim, tocar no texto também marca, e o dedo não precisa acertar o quadradinho.

**Para manter:** a `<section id="recibo">` tem que ser filha direta do `<body>`. O CSS esconde todos os filhos do `<body>` menos ela. Se ela for para dentro de outra parte, some junto, e o papel sai em branco.

### CSS: a mesma página, com outra roupa na impressão

```css
#recibo { display: none; }

@media print {
  @page { margin: 1mm 1.5mm; }
  body { width: 48mm; }
  body > :not(#recibo) { display: none; }
  #recibo { display: block; }
}
```

**`@media print`** você já conhece de outro jeito. `@media (min-width: 900px)` quer dizer "só em tela larga". `@media print` quer dizer "só enquanto imprime". Fora dele, o papel está escondido. Dentro, tudo se inverte: `body > :not(#recibo)` pega cada filho do `<body>` que não é o papel e esconde, até uma janela que esteja aberta.

**`@page` é a folha, e `body` é o que vai nela.** O papel tem 58mm de largura, mas a cabeça da impressora só alcança 48mm. Por isso há uma margem na folha e uma largura no conteúdo.

**`mm` e `pt` em vez de `px`.** Na tela, um `px` tem tamanhos diferentes em cada aparelho. No papel, queremos medidas de régua. `mm` é milímetro. `pt` é a medida de letra dos editores de texto, e 1pt é 0,35mm.

| Texto | Tamanho | Na régua |
| --- | --- | --- |
| Anotador antigo | 7pt | 2,5mm |
| Cozinha, nome do item | 14pt | 5mm |
| Cozinha, "MESA 2" | 28pt | 1cm |
| Caixa, itens | 9pt | 3mm |

**Por que não há `size` no `@page`.** O anotador tinha `size: 58mm auto`. Parece certo, mas o CSS só aceita `auto` sozinho ou duas medidas. O navegador joga fora essa linha, sem avisar, e obedece ao resto. Então a largura do papel sempre veio da configuração do RawBT. É bom que seja assim: se a página tivesse tamanho fixo, o Chrome do Android a centralizaria no papel e encolheria a letra quando não coubesse.

**`grid` para alinhar o preço.** `grid-template-columns: 1fr auto` quer dizer "o valor ocupa só o que precisa, e o nome fica com o resto". Um nome comprido quebra dentro da coluna dele, e os valores continuam alinhados com qualquer letra.

**`overflow-wrap: anywhere`** parte até uma palavra maior que a linha. Na tela seria só feio. Na impressão, se algo passa da largura, o Chrome encolhe a página inteira para caber, e a cozinha recebe letra miúda.

**`break-inside: avoid`** impede que um item seja cortado ao meio quando a comanda passa de uma página.

**Só preto, sem fundo.** A térmica queima ou não queima cada ponto. Cinza vira letra falhada, e fundo só é impresso se uma opção do navegador estiver ligada. Por isso a observação se destaca com uma moldura.

**Para manter:** as medidas são as variáveis no começo do `impressao.css`. Com o papel na mão:

| O papel saiu... | Onde mexer |
| --- | --- |
| com letra pequena ou grande demais | As variáveis `--cozinha-...` e `--caixa-...` |
| cortado do lado direito | Diminua `--largura` de 48 para 46mm |
| todo miúdo, ou com largura errada | No RawBT e na janela de impressão do Android: o papel tem que ser de 58mm |
| com muito papel em branco no fim | No RawBT, o tamanho do papel. Não ponha `size` no CSS |
| com a última linha presa na impressora | No RawBT, o avanço de papel no fim. Se não houver, um `padding-bottom` em `#recibo` |
| em branco | Veja se a `<section id="recibo">` continua filha direta do `<body>` |

### JavaScript

**"Este aparelho imprime" mora no `localStorage`.** É uma gaveta que o navegador guarda em cada aparelho, com pares de nome e texto. Ela continua lá depois de fechar o Chrome, e não vai para o servidor. Serve aqui porque quem tem a impressora é o celular, e não a pessoa: troca o turno, entra outro login, e a opção continua ligada.

Só aparelho ligado mostra os botões. Se aparecessem em todos, alguém tocaria em "Via da cozinha" num celular sem impressora, os itens ficariam marcados como enviados, e a cozinha nunca saberia do pedido.

**O papel sai da resposta do servidor, e não da tela.** Entre o toque e a resposta, um garçom pode ter lançado outro item. O servidor marcou um conjunto exato, e é esse que precisa estar no papel.

**O navegador não conta se o papel saiu.** Ele só abre a janela de impressão. Cancelar, acabar o papel ou desligar a impressora dá no mesmo para ele. Por isso vale o combinado da Etapa 3, primeiro marcar e depois imprimir, e existe o "Reimprimir":

| O que aconteceu | O que fazer |
| --- | --- |
| Cancelou, ou a impressora estava desligada | "Reimprimir" |
| "Sem resposta do servidor" | Espere a tela atualizar. Se os itens aparecem como enviados, "Reimprimir". Se não, "Via da cozinha" de novo |
| "Nenhum item está esperando" | Outro aparelho enviou antes, ou foi este, num toque que perdeu a resposta. Se o papel não saiu, "Reimprimir" |

O papel da reimpressão diz "REIMPRESSÃO" e traz o número da via. **Combine com a cozinha:** quem recebe uma reimpressão confere se já tem aquela via. Se não tem, prepara. Se tem, joga fora.

**O recibo não é apagado depois de imprimir.** No Android, o papel é montado com a janela de impressão já aberta. Se o JavaScript limpasse a `<section>` logo depois do `window.print()`, poderia sair em branco. Ele fica lá, invisível, até o próximo.

**A página que volta congelada.** Quem liga a opção em Gerenciar e usa o "voltar" do celular recebe a comanda como ela estava antes, porque o navegador guarda a página pronta. O evento `pageshow`, com `persisted` verdadeiro, avisa que foi isso, e a tela se desenha de novo.

**Emoji não sai.** O jeito que parece certo de encontrar emoji, `\p{Emoji}`, inclui os números, e "Coca 350ml 🥤" viraria "Coca ml". `semEmoji()` usa `\p{Extended_Pictographic}`.

**Para manter:**

- O `localStorage` vale para um navegador **e um endereço**. Quando o sistema for para o EasyPanel, o endereço muda, e é preciso ligar a opção de novo. Limpar os dados do Chrome também desliga.
- A opção não é segurança. Qualquer pessoa logada pode ligá-la.
- "Reimprimir" tira só a última via. Se duas saírem em branco seguidas, a primeira está na tela: os itens com o horário dela.
- Para mudar o que está escrito no papel, o lugar é `recibo.js`. Para mudar o tamanho, `impressao.css`.
- Os testes de `recibo.test.js` conferem o texto dos papéis, e não a aparência. Depois de mexer no CSS, confira num PDF.

### Para aprender mexendo

Dá para ver o papel na tela, sem gastar nada:

1. No notebook, ligue "Este aparelho imprime", abra uma comanda e toque em "Comanda do caixa". Cancele a janela de impressão.
2. Aperte F12, depois Ctrl+Shift+P, escreva `print` e escolha "Emulate CSS print media type".
3. A página vira o papel. Em Elements, clique no `<body>` e mude a largura de 48mm para 30mm. Veja os nomes quebrarem e os valores continuarem alinhados.
4. Para voltar, Ctrl+Shift+P de novo e "Do not emulate CSS media type".
