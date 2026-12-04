# Comandas presenciais da Space Burguer

## Contexto

A Space Burguer precisa anotar pedidos por mesa no salão: 15 mesas, várias abertas ao mesmo tempo, garçons no celular, um notebook no caixa e um celular com a impressora. O site de delivery está em produção e não pode ser afetado. Por isso este projeto é separado, tem banco próprio e só lê o cardápio do site por três rotas públicas GET.

**Situação:** plano aprovado em 02/12/2026, com a via da cozinha, a impressora de 58mm e a hospedagem no EasyPanel já incluídas. As etapas são liberadas uma de cada vez. Em 03/12/2026 a impressora mudou: é Bluetooth e imprime de um celular Android, pelo app RawBT. As Etapas 1 a 4 estão prontas e testadas. A 5 está pronta no código e espera o teste na impressora real.

## Pontos de atenção

**1. O Prisma fica fixo na versão 6.19.3.** O Prisma 7 não tem suporte a MongoDB. O 8 volta a ter, mas ainda é versão candidata (rc), com MongoDB em acesso antecipado. Hoje um `npm install prisma @prisma/client` comum traz 8.0.0-rc.36 de um e 7.10.1 do outro, que nem combinam entre si. A 6.19.3 é a última estável que funciona com MongoDB e usa o mesmo formato de schema do site principal.

**2. Dois comportamentos do site que afetam o salão:**

- **Categoria nova vira hambúrguer.** Tudo que não é porção, pastel, combo ou bebida é tratado como hambúrguer (linhas 2052-2056). Se existir uma categoria "Sucos" ou "Sobremesas", ela vai exigir ponto da carne. Mantenho a regra, como você pediu, e na Etapa 2 um script lista as categorias reais com o tipo de cada uma para você conferir.
- **As cinco categorias principais parecem não vir em `/categorias`.** O site as tem fixas no código e usa a rota só para as extras (linhas 2116-2126). O nosso filtro junta as duas fontes, sem repetir.

A maionese verde do site (linhas 162-163) não é cobrada no salão, então fica fora do sistema.

**3. O que acrescentei ao pedido original (tudo aceito):**

- **Cancelar comanda vazia.** Sem isso, quem abre a mesa errada só consegue liberá-la registrando uma venda de R$ 0.
- **Login já na Etapa 1.** Ele não estava em nenhuma das suas etapas. Assim, toda rota já nasce protegida.
- **Dependências fora da stack:** `connect-mongo` e `mongodb` (guardam as sessões no banco), `express-rate-limit` (limita tentativas de senha) e `mongodb-memory-server` (só para testes).
- **`COMO-FUNCIONA.md`:** guarda a explicação simples das decisões de cada etapa, para consulta depois.

## Estrutura de pastas

```text
├─ .env                     seu; só o servidor lê, quando roda
├─ .env.example             nomes das variáveis, sem valores reais
├─ package.json             versões exatas e comandos (dev, seed, test...)
├─ README.md                como instalar e rodar
├─ COMO-FUNCIONA.md         as decisões de cada etapa, em linguagem simples
├─ referencia/              só leitura; nada daqui é importado
├─ prisma/schema.prisma
├─ scripts/
│  ├─ seed-mesas.js         cadastra as mesas 1 a 15 sem duplicar
│  ├─ criar-usuario.js      pergunta nome, login e senha no terminal
│  └─ ver-cardapio.js       mostra o cardápio real já tratado (Etapa 2)
├─ compartilhado/regras.js  regras e contas usadas pelo servidor E pelo navegador
├─ src/
│  ├─ server.js             confere configuração e índice, e abre a porta
│  ├─ app.js                monta o Express: sessão, páginas, rotas, erros
│  ├─ config.js             lê as variáveis; se faltar uma, mostra só o nome dela
│  ├─ prisma.js             uma única conexão com o banco
│  ├─ erros.js              erro com status HTTP e resposta padrão
│  ├─ middlewares/exigir-login.js
│  ├─ rotas/                autenticacao.js  cardapio.js  mesas.js  comandas.js
│  └─ servicos/
│     ├─ usuarios.js        criar usuário, trocar senha, conferir login
│     ├─ cardapio.js        busca na API, cache, limpeza de HTML, tipo do item
│     ├─ mesas.js           listar com o resumo da comanda, criar, renomear, desativar
│     └─ comandas.js        abrir, alterar, fechar, cancelar, enviar à cozinha
├─ public/
│  ├─ login.html  index.html  comanda.html  historico.html  gerenciar-mesas.html
│  ├─ css/                  base.css  telas.css  impressao.css
│  └─ js/
│     ├─ api.js             fetch, mensagens de erro e sessão vencida
│     ├─ atualizar.js       polling
│     ├─ dom.js             cria elementos só com textContent
│     ├─ formatar.js        dinheiro e horário
│     ├─ recibo.js          monta os dois papéis: via da cozinha e comanda do caixa
│     ├─ impressao.js       "Este aparelho imprime" e o envio para a impressora
│     └─ um arquivo por tela (mesas.js, comanda.js, cardapio.js...)
└─ testes/
```

**Por que separar `rotas/` de `servicos/`:** a rota só recebe e responde; quem decide é o serviço. Assim dá para testar as regras sem abrir o navegador.

**Por que `compartilhado/regras.js`:** o servidor e a tela importam o mesmo arquivo, então o valor que a tela mostra é calculado pela mesma função que o servidor usa. Isso funciona porque o projeto usa módulos ES (`import`) dos dois lados.

## schema.prisma completo

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "mongodb"
  url      = env("DATABASE_URL")
}

// ---------- Listas fechadas ----------

enum StatusComanda {
  ABERTA
  FECHADA
  CANCELADA // aberta por engano e encerrada sem nenhum item
}

enum FormaPagamento {
  DINHEIRO
  PIX
  CARTAO_DEBITO
  CARTAO_CREDITO
}

// Mesma classificação do site. Só HAMBURGUER e COMBO aceitam adicionais
// e exigem ponto da carne. Observação, opcional, vale para todos.
enum TipoItem {
  HAMBURGUER
  COMBO
  PORCAO
  PASTEL
  BEBIDA
}

enum PontoCarne {
  MAL_PASSADO
  AO_PONTO
  BEM_PASSADO
}

// ---------- Coleções ----------

model Usuario {
  id        String   @id @default(auto()) @map("_id") @db.ObjectId
  nome      String // aparece na comanda: "aberta por Ana"
  login     String   @unique // sempre em minúsculas
  senhaHash String // resultado do bcrypt, nunca a senha
  ativo     Boolean  @default(true)
  criadoEm  DateTime @default(now())
}

model Mesa {
  id       String    @id @default(auto()) @map("_id") @db.ObjectId
  numero   Int       @unique
  nome     String?
  ativa    Boolean   @default(true) // desativar, nunca apagar
  criadaEm DateTime  @default(now())
  comandas Comanda[]
}

model Comanda {
  id     String        @id @default(auto()) @map("_id") @db.ObjectId
  mesaId String        @db.ObjectId
  mesa   Mesa          @relation(fields: [mesaId], references: [id])
  status StatusComanda @default(ABERTA)

  // Garante UMA comanda aberta por mesa (decisão 1).
  // Aberta:    "aberta:<id da mesa>"
  // Encerrada: "encerrada:<id da comanda>"
  travaMesa String @unique

  // Sobe 1 a cada alteração (decisões 2 e 3).
  versao Int @default(1)

  itens ItemComanda[]

  abertaEm  DateTime @default(now())
  abertaPor String // nome do usuário naquele momento

  // Preenchidos só ao fechar ou cancelar.
  encerradaEm    DateTime?
  encerradaPor   String?
  formaPagamento FormaPagamento?
  totalCentavos  Int? // gravado no fechamento e nunca mais alterado

  @@index([status, encerradaEm])
}

// ---------- Partes da comanda (ficam dentro do documento dela) ----------

// Uma linha da comanda: a foto do item no momento do pedido.
type ItemComanda {
  linhaId       String // gerado pela tela; reenvio não duplica (decisão 7)
  itemId        String // id no site principal, só como referência
  nome          String
  tipo          TipoItem
  precoCentavos Int // preço unitário, sem adicionais
  quantidade    Int
  adicionais    AdicionalComanda[]
  pontoCarne    PontoCarne?
  observacao    String?
  lancadoEm     DateTime
  lancadoPor    String

  // Preenchidos juntos quando o item sai na via da cozinha (decisão 13).
  // Os três vazios = a cozinha ainda não recebeu este item.
  viaCozinha Int? // número da via dentro da comanda: 1, 2, 3...
  enviadoEm  DateTime?
  enviadoPor String?

  removidoEm  DateTime? // remover é marcar, não apagar
  removidoPor String?
}

type AdicionalComanda {
  adicionalId   String // id no site principal, só como referência
  nome          String
  precoCentavos Int
  quantidade    Int // por unidade do item, de 1 a 4
}
```

Remover um item segue o seu "nada é apagado": a linha some da tela, do total e da impressão, mas fica no banco com quem removeu e quando. As sessões de login ficam numa coleção `sessoes`, criada pelo `connect-mongo` no mesmo banco. Conferi no código do Prisma que o `db push` não mexe em coleções fora do schema.

A "última via" é o maior `viaCozinha` entre os itens, então não precisa de outra coleção. A via nova é sempre o maior número já usado na comanda mais 1, contando também os itens removidos. O número sai no papel: se a cozinha recebe a via 3 sem ter visto a 2, sabe que um papel se perdeu.

## Regras do site que vou reproduzir

Reescritas no nosso código, sem importar o arquivo. Só a observação é diferente do site, de propósito.

| Regra | No site | Aqui |
| --- | --- | --- |
| Tipo do item | 2052-2056, 232-234 | Mesma ordem: porção, pastel, combo, bebida; o resto é hambúrguer |
| Quem tem adicionais | 190-195 | Só hambúrguer e combo |
| Limite por adicional | 686 | Até 4 de cada, por unidade do item |
| Adicionais visíveis | 66 | Só os que não estão com `ativo: false` |
| Ponto da carne | 225-227, 1140-1144 | Obrigatório em hambúrguer e combo |
| Observação | 190-195, 759-766 | Todos os tipos aceitam, sempre opcional (no site, só hambúrguer e combo). Texto livre de até 200 letras. Os 6 atalhos ("Sem tomate", "Sem queijo"...) são de lanche e aparecem só em hambúrguer e combo |
| Preço da linha | 1371-1375 | (preço + adicionais) × quantidade; no site a quantidade é sempre 1 |

**Por que a observação mudou (decidido em 03/12/2026):** no salão ela vai para o papel da cozinha. É onde se anota o ponto diferente de cada hambúrguer de um combo ("1 ao ponto, 1 bem passado") e os acompanhamentos de uma porção.

O preço no salão é o mesmo do delivery, lido da API do site.

## Rotas

- Tudo é JSON. Dinheiro em centavos (3200 é R$ 32,00). Datas em UTC; a tela mostra no horário de Brasília.
- Erro sempre no formato `{ "erro": "texto para a tela", "codigo": "COMANDA_MUDOU" }`.
- Fora o login, tudo em `/api` exige sessão. Sem ela a resposta é 401 e a tela volta para o login.
- Toda rota que altera uma comanda devolve a comanda inteira, então a tela não precisa buscar de novo.

### Login

| Rota | Corpo | Sucesso | Erros |
| --- | --- | --- | --- |
| `POST /api/login` | `{ login, senha }` | 200 `{ usuario: { id, nome } }` | 401 dados errados; 429 tentativas demais |
| `POST /api/logout` | vazio | 204 | |
| `GET /api/eu` | | 200 `{ usuario: { id, nome } }` | |

### Cardápio e mesas

| Rota | Corpo | Sucesso | Erros |
| --- | --- | --- | --- |
| `GET /api/cardapio` | | 200 cardápio (exemplo abaixo) | 503 API fora do ar e nenhum cardápio em cache |
| `GET /api/mesas` | | 200 `[{ id, numero, nome, ativa, comanda }]`; `comanda` é `null` ou `{ id, abertaEm, quantidadeItens, itensParaCozinha, totalCentavos }`. As quantidades são em unidades: "2x Space Bacon" conta 2. Vêm também as desativadas | |
| `POST /api/mesas` | `{ numero, nome? }` | 201 mesa | 409 `MESA_JA_EXISTE` |
| `PATCH /api/mesas/:id` | `{ nome?, ativa? }` | 200 mesa | 409 `MESA_OCUPADA`, se tentar desativar com comanda aberta |

### Comandas

| Rota | Corpo | Sucesso | Erros |
| --- | --- | --- | --- |
| `POST /api/comandas` | `{ mesaId }` | 201 comanda | 409 `MESA_OCUPADA` (traz o `comandaId` existente); 409 `MESA_DESATIVADA` |
| `GET /api/comandas/:id` | | 200 comanda | 404 |
| `GET /api/comandas?dia=2026-12-02` | | 200 `{ dia, totalCentavos, totalPorPagamento: { DINHEIRO, PIX, CARTAO_DEBITO, CARTAO_CREDITO }, comandas: [{ id, mesa, status, abertaEm, encerradaEm, formaPagamento, totalCentavos }] }` | 400 data inválida |
| `POST /api/comandas/:id/itens` | `{ linhaId, itemId, quantidade, adicionais: [{ adicionalId, quantidade }], pontoCarne, observacao }` | 201 comanda | 400 fere uma regra; 409 `ITEM_INDISPONIVEL`; 409 `COMANDA_ENCERRADA` |
| `PUT /api/comandas/:id/itens/:linhaId` | `{ quantidade, adicionais, pontoCarne, observacao }` | 200 comanda | os mesmos do POST; 404 linha já removida; 409 `ITEM_JA_ENVIADO`, se o item já foi para a cozinha e o pedido não é só diminuir a quantidade |
| `DELETE /api/comandas/:id/itens/:linhaId` | | 200 comanda, também se o item já estava removido | 409 `COMANDA_ENCERRADA`; 404 o item nunca existiu |
| `POST /api/comandas/:id/enviar-cozinha` | vazio | 200 comanda, com todos os itens pendentes marcados com o próximo número de via, quem e quando | 409 `NADA_PARA_ENVIAR`; 409 `COMANDA_ENCERRADA` |
| `POST /api/comandas/:id/fechar` | `{ versao, formaPagamento }` | 200 comanda | 409 `COMANDA_MUDOU` (traz a comanda atual); 409 `COMANDA_ENCERRADA`; 400 sem itens |
| `POST /api/comandas/:id/cancelar` | vazio | 200 comanda | 409 `COMANDA_COM_ITENS` |

Pedido que fere uma regra ou vem errado responde 400 `PEDIDO_INVALIDO`, com a explicação no texto. Se muitos aparelhos disputarem a mesma comanda e a gravação não passar em 10 tentativas, a resposta é 503 `COMANDA_DISPUTADA`, e é só tentar de novo.

Reimprimir a via da cozinha não tem rota. A comanda já traz o número da via de cada item, e a tela imprime de novo a maior, sem gravar nada. Com a comanda já aberta na tela, funciona até sem internet.

Formato da comanda (valores de exemplo):

```json
{
  "id": "665f...", "versao": 4, "status": "ABERTA",
  "mesa": { "id": "665a...", "numero": 2, "nome": null },
  "abertaEm": "2026-12-02T22:10:00.000Z", "abertaPor": "Ana",
  "itens": [{
    "linhaId": "9f1c...", "itemId": "64b2...", "nome": "Space Bacon 🥓", "tipo": "HAMBURGUER",
    "precoCentavos": 3200, "quantidade": 1,
    "adicionais": [{ "adicionalId": "64c7...", "nome": "Bacon 🥓", "precoCentavos": 900, "quantidade": 1 }],
    "pontoCarne": "AO_PONTO", "observacao": "Sem cebola",
    "subtotalCentavos": 4100, "lancadoEm": "2026-12-02T22:12:00.000Z", "lancadoPor": "Ana",
    "viaCozinha": 1, "enviadoEm": "2026-12-02T22:13:00.000Z", "enviadoPor": "Caixa"
  }],
  "totalCentavos": 4100,
  "encerradaEm": null, "encerradaPor": null, "formaPagamento": null
}
```

Enquanto o item não foi para a cozinha, `viaCozinha`, `enviadoEm` e `enviadoPor` são `null`.

Formato do cardápio:

```json
{
  "atualizadoEm": "2026-12-02T22:09:40.000Z", "desatualizado": false,
  "categorias": [{ "valor": "space", "label": "Space" }],
  "itens": [{
    "id": "64b2...", "nome": "Space Bacon 🥓", "descricao": "texto já sem tags HTML",
    "categorias": ["space"], "tipo": "HAMBURGUER", "precoCentavos": 3200,
    "indisponivel": false, "imagemUrl": "https://<site principal>/uploads/arquivo.jpg"
  }],
  "adicionais": [{ "id": "64c7...", "nome": "Bacon 🥓", "precoCentavos": 900 }]
}
```

## Telas

- **Login** (`login.html`).
- **Mesas** (`index.html`). Grade com 3 colunas no celular e mais no notebook. As 15 mesas cabem no celular sem rolar. A livre é neutra e diz "Livre". A aberta tem fundo laranja e mostra o total parcial e há quanto tempo está aberta. Mesa com item pendente mostra também "2 p/ cozinha": é o que avisa quem está com o celular da impressora que há pedido esperando papel. Tocar numa livre pergunta se quer abrir a comanda; tocar numa aberta entra nela. A grade mostra as mesas ativas e também qualquer desativada que ainda tenha comanda aberta, para nenhuma comanda sumir de vista.
- **Comanda** (`comanda.html`). No celular, a comanda ocupa a tela e o cardápio abre por cima. No notebook, os dois ficam lado a lado. O cardápio é agrupado por categoria, por preço dentro de cada grupo, com os indisponíveis no fim.
- **Histórico** (`historico.html`). Começa no dia de hoje, lista as comandas encerradas, o total do dia e o total de cada forma de pagamento, para conferir o caixa. Tocar abre a comanda só para leitura. No aparelho que imprime, ela tem o botão "Comanda do caixa".
- **Gerenciar mesas** (`gerenciar-mesas.html`). Adicionar, mudar o nome (salvo ao sair do campo ou no Enter), desativar (com confirmação) e reativar. No fim, a opção "Este aparelho imprime".

```text
CELULAR                          NOTEBOOK (a partir de 900px)
┌────────────────────────────┐   ┌───────────────────────────────┬──────────────────────────────┐
│ < Mesas        Mesa 2      │   │ [ Buscar no cardápio        ] │ Mesa 2                       │
│ aberta às 19:10 por Ana    │   │ (Todos)(Space)(Smash)(Combos) │ aberta às 19:10 por Ana      │
├────────────────────────────┤   │ (Porções)(Bebidas)            ├──────────────────────────────┤
│ 1x Space Bacon       41,00 │   │ ┌───────┐ ┌───────┐ ┌───────┐ │ 1x Space Bacon         41,00 │
│    + 1x Bacon              │   │ │ nome  │ │ nome  │ │ nome  │ │    + 1x Bacon                │
│    Ao ponto. Sem cebola    │   │ │ preço │ │ preço │ │ preço │ │    Ao ponto. Sem cebola      │
│    cozinha 19:12           │   │ └───────┘ └───────┘ └───────┘ │    cozinha 19:12             │
│ 1x Batata            22,00 │   │                               │ 1x Batata              22,00 │
│    cozinha 19:12           │   │                               │    cozinha 19:12             │
│ 1x Coca 350ml         7,00 │   │                               │ 1x Coca 350ml           7,00 │
│    falta enviar            │   │                               │    falta enviar              │
├────────────────────────────┤   │                               ├──────────────────────────────┤
│ Total             R$ 70,00 │   │                               │ Total               R$ 70,00 │
│ 1 item falta ir à cozinha. │   │                               │ 1 item falta ir à cozinha.   │
│ Imprima no celular da      │   │                               │ Imprima no celular da        │
│ impressora.                │   │                               │ impressora.                  │
│ [    + Adicionar item    ] │   │                               │ [          Fechar          ] │
│ [         Fechar         ] │   │                               │                              │
└────────────────────────────┘   └───────────────────────────────┴──────────────────────────────┘

RODAPÉ NO APARELHO QUE IMPRIME
├────────────────────────────┤
│ Total             R$ 70,00 │
│ [   Via da cozinha (1)   ] │   só com item pendente
│ [Reimprimir ][Comanda    ] │   "Reimprimir" só depois da primeira via
│ [via 1 19:12][do caixa   ] │
│ [+ Adicionar][  Fechar   ] │
└────────────────────────────┘
```

**Botões de imprimir só em quem tem "Este aparelho imprime" ligado.** Num aparelho sem impressora, tocar em "Via da cozinha" marcaria os itens como enviados sem sair papel, e o pedido se perderia. A opção é uma caixa no fim da tela Gerenciar, ligada uma vez no celular que tem o RawBT e guardada só nele (`localStorage`). Comanda fechada mostra só "Comanda do caixa", e a cancelada, nenhum.

**Fechar com item pendente:** se algum item não foi para a cozinha, a tela avisa antes, mas deixa fechar (pode ser uma Coca entregue na hora).

**Lançar item:** tocar no item abre uma janela com quantidade, ponto da carne, adicionais com − e +, atalhos e observação. O botão já mostra o valor calculado. Bebida, porção e pastel mostram só a quantidade e a observação, sem os atalhos. Item indisponível aparece apagado e não abre.

**Atualização automática** (mesas e comanda):

- A próxima busca começa 5 segundos depois de a anterior terminar, para não empilhar requisições em rede lenta.
- Com a aba escondida ela pausa. Ao voltar o foco, a internet ou a página pelo botão "voltar", atualiza na hora.
- A lista só é redesenhada se algo mudou, e o polling não mexe numa janela de item aberta.
- Sem conexão, uma faixa mostra "Sem conexão. Dados das 20:31".
- Se outro aparelho fechar a comanda, a tela vira só leitura e diz quem fechou.

**Segurança da renderização:** as telas criam elementos só com `textContent`, e um teste automático falha se aparecer `innerHTML` em `public/js`. Um cabeçalho CSP proíbe script embutido, como segunda barreira.

## Impressão (térmica de 58mm, pelo celular)

A impressora é uma mini térmica Bluetooth de 58mm, genérica ("MobilePrinter"). Ela imprime de um celular Android com o app RawBT instalado como serviço de impressão. A tela chama `window.print()`, o Android abre a janela de impressão dele e entrega o papel ao RawBT. É o caminho que o anotador antigo da loja já usava nessa mesma impressora.

São dois papéis. A via da cozinha leva só os itens ainda não enviados, sem preço. A comanda do caixa é completa, com preços e total. A comanda aberta também imprime a do caixa, com o aviso "Para conferência".

```text
VIA DA COZINHA                    COMANDA DO CAIXA

       REIMPRESSÃO (se for)              SPACE BURGUER
         MESA 2                              MESA 2
Via 1              19:12          Para conferência (se aberta)
------------------------          Aberta 02/12/2026 às 19:10, Ana
2x Space Bacon                    Fechada 02/12/2026 às 20:45, Caixa
   AO PONTO                       --------------------------------
   + 1X BACON EM CADA             2x Space Bacon             64,00
   +-------------------+             + 1x Bacon (cada)       18,00
   | SEM CEBOLA        |             Ao ponto. Sem cebola
   +-------------------+          --------------------------------
------------------------          1x Coca 350ml               7,00
1x Coca 350ml                     --------------------------------
                                  TOTAL                   R$ 89,00
                                  Pagamento: PIX
                                       Não é documento fiscal
```

- **O papel fica dentro da própria `comanda.html`**, invisível na tela. Na impressão, o CSS esconde todo o resto e mostra só ele. Abrir outra janela, como o anotador fazia, esbarra no bloqueador de pop-up.
- **Medidas:** `@page { margin: 1mm 1.5mm }` e 48mm de conteúdo, as que já funcionaram. Ficam no começo de `impressao.css`, para ajustar com o papel na mão.
- **Letras:** na cozinha, mesa em 28pt, item em 14pt e detalhes em 12pt, tudo em negrito. No anotador eram 7pt, difíceis de ler de longe. Na do caixa, 9pt, com o total em 13pt.
- **Fonte:** a sem serifa do aparelho. O Android não tem Consolas, e quem alinha os valores é o `grid`, não a largura das letras.
- **Nome comprido** quebra dentro da coluna dele, e o valor fica na primeira linha. Palavra maior que a linha é partida. Se algo passasse da largura, o Chrome encolheria a página inteira.
- **Comanda que passa de uma página** quebra entre dois itens, e nunca no meio de um.
- **Destaque** com negrito, maiúsculas e moldura, só em preto. Sem fundo preto, porque ele só é impresso se uma opção do navegador estiver ligada.
- **Mais de uma unidade:** o adicional diz "em cada", para a cozinha não pôr um só. Na comanda do caixa, o valor dele já vem multiplicado, e a coluna da direita sempre soma o total.
- **Reimpressão** sai igual, com "REIMPRESSÃO" no topo e o número da via, para a cozinha conferir se já tem aquele papel. Se um item foi removido ou diminuído depois, sai como está agora.

Três detalhes que conferi:

- A forma óbvia de tirar emoji, `\p{Emoji}`, também apaga números: "Coca 350ml" vira "Coca ml". Uso `\p{Extended_Pictographic}`.
- O anotador tinha `@page { size: 58mm auto }`, que não é CSS válido. Testei no Chrome: ele descarta o `size` e obedece à margem. A largura do papel sempre veio do RawBT.
- Por isso não há `size` nenhum, e desisti da ideia antiga de o JavaScript medir o recibo e fixar a altura da página. Pelo código-fonte do Chrome, no Android uma página de tamanho fixo é centralizada no papel e encolhida se não couber: podia sair papel em branco antes do pedido, ou letra menor justamente na comanda grande.

**Por que não ESC/POS direto ao RawBT:** são os comandos próprios da impressora. Pulariam a janela do Android, mas o papel deixaria de ser feito em CSS e não daria para testar em PDF. Só vale reabrir o assunto se a letra sair borrada ou se o toque a mais atrapalhar no movimento.

## Decisões e o porquê

**1. Uma comanda aberta por mesa: quem garante é o banco.** Se dois garçons tocam na Mesa 2 no mesmo instante, os dois passam por um `if (já existe comanda?)`, porque os dois perguntam antes de qualquer um gravar. Um índice único não tem essa brecha: o MongoDB aceita o primeiro e recusa o segundo. Por isso `travaMesa` vale `aberta:<id da mesa>` enquanto a comanda está aberta, e muda para um valor que nunca se repete quando ela é encerrada, o que libera a mesa. Um índice único só para as abertas (parcial) seria mais direto, mas o Prisma 6 não sabe declará-lo no MongoDB, e o `db push` apaga índices que não estão no schema. Como tudo depende desse índice, o servidor não sobe se ele não existir.

**2. Toda alteração passa por uma função só, `alterarComanda()`.** Ela lê a comanda, confere se está aberta, aplica a mudança, soma 1 em `versao` e grava, tudo numa transação. Se outro aparelho gravou no meio, o MongoDB recusa (erro P2034 do Prisma) e a função tenta de novo com os dados novos. Sem isso, dois garçons poderiam apagar o item um do outro, ou um item poderia entrar numa comanda recém-fechada. Pôr a condição no `where` do `update` não basta: no MongoDB, o Prisma busca os ids primeiro e só depois grava.

**3. Fechar exige a versão que o caixa está vendo.** O backend recalcula o total a partir do banco, como você pediu. Só que, se o caixa cobra R$ 50 e um garçom lança uma Coca naquele segundo, o sistema fecharia com R$ 57 sem ninguém perceber. Por isso a tela envia a `versao` que está mostrando, e nunca o total. Se a comanda mudou, o servidor não fecha, e a tela pede para conferir o novo valor.

**4. A tela manda só ids e quantidades.** Nome, preço e disponibilidade saem do cardápio que está no servidor. Se o preço viesse da tela, qualquer pessoa com as ferramentas do navegador poderia lançar um lanche por R$ 1.

**5. Itens dentro da comanda, não em outra coleção.** No MongoDB, o que é sempre lido junto costuma ficar junto. É uma leitura só, e combina com o snapshot: a comanda fechada é uma foto completa, que não depende de mais nada.

**6. Dinheiro em centavos inteiros.** Em JavaScript, `3 * 2.30` dá `6.8999999999999995`. Com inteiros a soma é exata. A conversão acontece uma vez, quando o cardápio chega da API.

**7. O id da linha nasce na tela.** Se o Wi-Fi cair depois que o servidor gravou, mas antes de a resposta chegar, o garçom vai tocar em "Adicionar" de novo. Como o `linhaId` é o mesmo, o servidor percebe e não duplica o item.

**8. Não gravar o que dá para calcular.** Mesa não tem campo "ocupada": ela está ocupada se existir comanda aberta. Comanda aberta não tem total gravado: ele é somado a cada leitura. Assim os dois lados nunca discordam. O total só é gravado no fechamento.

**9. Editar mantém o preço com que a linha nasceu.** Adicional novo entra com o preço de hoje. Aumentar a quantidade ou incluir adicional exige que ele ainda esteja disponível. Diminuir, trocar o ponto ou mudar a observação funciona até com o site principal fora do ar.

**10. Cardápio: uma busca por vez.** Se o cache de 60 segundos vencer e cinco celulares pedirem juntos, todos esperam a mesma busca. Em uso normal, o servidor faz no máximo 3 GETs por minuto ao site principal, com 1 ou 20 aparelhos. Se a API falhar, uso o último cardápio, aviso na tela e espero 15 segundos para tentar de novo. O custo do cache é que preço e disponibilidade podem chegar com até 60 segundos de atraso. O cardápio do salão não mostra fotos (decidido em 03/12/2026), porque as do site chegam a 7,6 MB.

**11. Sessão guardada no banco.** O padrão do `express-session` guarda os logins na memória: cada reinício do servidor desloga todo mundo, e a própria documentação avisa que não serve para produção. No EasyPanel, toda atualização do sistema reinicia o servidor. O login vale 12 horas, um turno.

**12. Histórico no fuso de Brasília.** Uma comanda fechada às 21h30 fica gravada como 00h30 do dia seguinte, porque o banco usa UTC. Se o filtro ignorasse isso, as vendas depois das 21h apareceriam no dia errado.

**13. Via da cozinha: primeiro marcar, depois imprimir.** O navegador não sabe se o papel saiu. Ele só avisa que a janela de impressão fechou, tendo impresso ou não. Por isso o servidor marca os itens, devolve a comanda, e a tela imprime exatamente o que foi marcado. Se dois aparelhos pedirem a via juntos, só um recebe os itens, e a cozinha não prepara em dobro. Se o papel falhar, "Reimprimir" tira a mesma via de novo. Com Bluetooth isso é mais provável: a impressora pode estar desligada, sem papel ou longe.

**14. Item que já foi para a cozinha só pode ser diminuído ou removido.** O papel que está lá não muda sozinho. Se o cliente trocar "ao ponto" por "bem passado", o garçom remove o item e lança de novo, e o novo sai na próxima via. Para aumentar, lança outra linha. Ao diminuir ou remover, a tela lembra de avisar a cozinha. Vale também se o garçom já estava com a janela de edição aberta quando o outro aparelho imprimiu: quem recusa é o servidor.

**15. "Este aparelho imprime" é do aparelho, e não da pessoa.** Quem tem a impressora é o celular, e os garçons trocam de turno. Por isso a opção fica no `localStorage` do navegador, e não no cadastro do usuário. Ela vale para um navegador e um endereço: no deploy o endereço muda, e é preciso ligar de novo. Não é segurança, é só para não aparecer botão onde não há impressora.

## Hospedagem no EasyPanel

O sistema vai rodar no EasyPanel, como o site principal, com o servidor sempre ligado. O deploy fica para depois da Etapa 5, mas quatro coisas já ficam definidas na Etapa 1:

- **Proxy.** No EasyPanel, um programa intermediário (proxy) recebe o acesso e repassa ao nosso servidor. Com `NODE_ENV=production`, o Express confia nele e o cookie só viaja por HTTPS. No computador de desenvolvimento isso fica desligado, senão o celular não conseguiria entrar no teste da Etapa 4.
- **Limite de senhas erradas por login + endereço.** Todos os aparelhos da loja saem para a internet com o mesmo endereço. Contando só por ele, um garçom errando a senha travaria os outros.
- **Senha com pelo menos 8 caracteres**, porque a tela de login vai ficar aberta na internet.
- **Um servidor só** (uma réplica), porque o cache do cardápio fica na memória dele.

Se a internet da loja cair, os celulares continuam pelo 4G, e o da impressora também, porque a ligação com ela é por Bluetooth. Só o notebook precisa da internet de um celular. Vale avisar o cliente.

## Etapas

**Em todas:** no fim da etapa eu paro para você testar e, na mesma mensagem, explico as decisões da próxima em linguagem simples. Com o seu ok, faço o commit e só então começo a seguinte. Assim cada commit é uma etapa que você testou.

**Etapa 1: projeto, schema, login e seed.**

- Começa com `git init`, e confiro que o `.env` ficou fora do Git.
- Entrego a base do servidor, o login com uma página mínima e os scripts de mesas e de usuário. Rodo `prisma validate` e `prisma generate`, que não tocam no banco.
- O banco temporário de testes (cerca de 750 MB, uma vez só) já entra aqui. É nele que confiro login e seed antes de te entregar.
- Paro e mostro o schema final. Quem roda `npx prisma db push` é você. Ele imprime o nome do banco e o endereço do servidor, nunca usuário e senha, e o nome tem que ser `comandas`.
- **Você testa:** `npm run seed` duas vezes e continuar com 15 mesas; `npm run criar-usuario` (a senha é digitada no seu terminal, eu não vejo); entrar com a senha errada e depois com a certa.

**Etapa 2: cardápio do site principal.**

- Entrego `src/servicos/cardapio.js`, `compartilhado/regras.js`, `GET /api/cardapio` e `npm run ver-cardapio`.
- Confiro se as fotos abrem a partir de outro domínio, porque alguns servidores bloqueiam. Se for o caso, trago uma alternativa antes de seguir.
- **Você testa:** comparar a saída do `ver-cardapio` com o site (preços, indisponíveis e tipo de cada categoria).

**Etapa 3: rotas de mesas e comandas.**

- Entrego as rotas, incluindo `enviar-cozinha`, e os testes automáticos delas.
- **Você testa:** `npm test` e a leitura dos cenários, com nomes em português.

**Etapa 4: telas.**

- Entram os avisos "falta enviar". Os botões de imprimir ficam para a Etapa 5, junto com o papel, senão marcariam itens sem imprimir.
- **Você testa:** notebook e celular na mesma rede, lançando em um e vendo no outro em cerca de 5 segundos. A rede deste computador está marcada como "Pública" no Windows, e nesse modo o firewall costuma bloquear o celular. Na hora eu explico como liberar.

**Etapa 5: impressão.**

- Entrego a via da cozinha e a comanda do caixa em 58mm, a opção "Este aparelho imprime" e os três botões. Nada muda no servidor nem no banco.
- **Você testa:** "Salvar como PDF" no notebook primeiro. Depois, no celular com o RawBT e a impressora real: largura, tamanho da letra visto da cozinha, papel sobrando, cancelar e reimprimir.

**Depois da Etapa 5: deploy no EasyPanel**, com um plano próprio. Vai precisar de repositório privado, variáveis no painel, liberar o endereço do servidor no Atlas e um banco limpo para a loja, porque o `comandas` vai estar cheio de comandas de teste.

## Verificação

`npm test` não usa o seu `.env`, o banco `comandas` nem o site real. Ele sobe um MongoDB temporário neste computador e um site principal de mentira, e se recusa a rodar se o endereço do banco não for 127.0.0.1. Os testes rodam um `db push` próprio, só nesse banco temporário. Na primeira vez, baixa cerca de 750 MB (o MongoDB completo para Windows), uma vez só. Os testes rodam no horário UTC, como no servidor, para um erro de fuso aparecer aqui e não na loja.

Cenários cobertos:

- 10 aparelhos abrem a mesma mesa juntos: 1 consegue e 9 recebem 409.
- Vários itens lançados ao mesmo tempo: todos aparecem na comanda.
- Fechar com versão antiga: 409, e a comanda continua aberta.
- O mesmo `linhaId` enviado duas vezes: um item só.
- O preço muda no cardápio: a comanda já lançada não muda.
- Recusados: item indisponível, 5 unidades do mesmo adicional, hambúrguer sem ponto, adicional em bebida.
- Observação aceita nos cinco tipos de item, e nunca obrigatória.
- API fora do ar: devolve o último cardápio com `desatualizado: true`, ou 503 se não houver cache.
- Cache: 20 pedidos juntos geram uma busca só, e o site de mentira confirma que só recebeu GET.
- Histórico: as quatro formas de pagamento somam o total do dia, e a cancelada não entra.
- Cardápio em grupos: ordem das categorias, por preço, com os indisponíveis no fim.
- "Coca 350ml 🥤" é impresso como "Coca 350ml".
- Na comanda do caixa, a coluna da direita soma o total, com adicionais e mais de uma unidade.
- "Para conferência" só na comanda aberta, e a forma de pagamento só na fechada.

Cenários da via da cozinha:

- Lança 2 itens e envia: os dois ficam na via 1, com quem e quando. Lança mais 1 e envia: só ele sai na via 2.
- Dois aparelhos pedem a via ao mesmo tempo: um recebe os itens, o outro recebe `NADA_PARA_ENVIAR`.
- Um item lançado junto com o envio ou sai nessa via ou continua pendente. Nunca fica marcado sem ter saído.
- Item enviado: trocar o ponto ou aumentar dá `ITEM_JA_ENVIADO`; diminuir e remover funcionam.
- Item removido antes do envio não sai na via. Comanda encerrada não envia.
- A via da cozinha não tem nenhum preço e leva só os itens dela.
- Reimprimir tira a maior via, com os itens como estão agora e "REIMPRESSÃO" no topo.

Nas Etapas 4 e 5, abro as telas em 390px e 1366px, com duas janelas ao mesmo tempo e com a rede caindo no meio, e confiro o PDF de 58mm, com um nome de 60 letras e uma palavra maior que a linha.

## Perguntas em aberto para o cliente

Já respondidas: preço igual ao do delivery; sem 10%, couvert ou desconto por enquanto; uma forma de pagamento por comanda; a loja fecha às 23h, então a comanda conta no dia em que foi fechada; observação em todos os itens; maionese não é cobrada e não há item avulso; a cozinha recebe papel; impressora térmica de 58mm, Bluetooth, usada por um celular Android com o RawBT; hospedagem no EasyPanel.

Nenhuma das que faltam trava a Etapa 1: no MongoDB, campo opcional novo não exige migração.

| Pergunta | O que assumi | Se for diferente |
| --- | --- | --- |
| Quem fica com o celular da impressora? | Alguém que acompanha a tela de mesas | Só ele manda pedido à cozinha, e nada apita. Pode precisar de um aviso sonoro |
| Onde fica a impressora? | Perto de quem está com o celular, e alguém leva o papel à cozinha | O Bluetooth costuma alcançar uns 10 metros, e menos com parede no meio |
| A bebida deve sair na via da cozinha? | Sim, sai tudo | Muda uma função em `regras.js` |
| Se o cliente desiste de um item já enviado, basta o garçom avisar a cozinha? | Sim | A próxima via pode trazer "CANCELADO: 1x Space Bacon" |
| O Space Dog (só salsicha) deve pedir ponto da carne? | Sim, porque está na categoria Space, igual ao site | Muda a regra em `regras.js`; preciso saber se é só ele |
| Quais formas de pagamento aceita? | Dinheiro, PIX, débito e crédito | Só muda a lista |
| Precisa trocar de mesa ou juntar mesas? | Não | Rota nova; trocar de mesa já cabe no schema |
| Quem pode fechar, remover item e desativar mesa? | Qualquer usuário logado | Campo de permissão no usuário |
| Comanda fechada por engano pode ser reaberta? | Não | Rota de reabertura, registrando quem fez |
| Atende balcão ou viagem sem mesa? | Não | Mesas chamadas "Balcão" ou comanda sem mesa |
| O que vai no cabeçalho da comanda (endereço, telefone)? | Só o nome da loja | Ajuste de texto |
| A nota fiscal sai por outro sistema? | Sim; a comanda avisa que não é documento fiscal | Fora do escopo deste projeto |
