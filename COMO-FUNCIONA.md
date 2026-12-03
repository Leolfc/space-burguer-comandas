# Como funciona, e por quê

As decisões técnicas do sistema em linguagem simples, etapa por etapa. Cada uma começa pelo problema que resolve e termina com o que você precisa saber para manter. A lista completa está no [plano.md](plano.md).

## Etapa 1: banco, login e mesas

### `travaMesa`: impede duas comandas abertas na mesma mesa

Dois garçons tocam na Mesa 2 no mesmo segundo. Os dois celulares perguntam "a mesa está livre?", os dois ouvem "sim", porque nada foi gravado ainda, e os dois criam uma comanda. Um `if` no código não resolve: sempre existe um instante entre perguntar e gravar.

Quem resolve é o banco. `travaMesa` tem `@unique`, então o MongoDB não aceita dois documentos com o mesmo valor. Toda comanda aberta na Mesa 2 grava ali o mesmo texto, `aberta:<id da mesa>`. O primeiro garçom consegue, o segundo é recusado, e a tela dele vai para a comanda que já existe. Ao fechar, o texto vira `encerrada:<id da comanda>`, que nunca se repete, e a mesa fica livre.

**Para manter:** só abrir, fechar e cancelar mexem nesse campo. Se alguém tirar o `@unique`, nada dá erro, mas a proteção some. Por isso o servidor confere ao ligar e não sobe sem ela.

### `versao`: percebe que a comanda mudou enquanto alguém olhava a tela

É um número que começa em 1 e sobe 1 a cada mudança. Imagine que o caixa vê R$ 50,00 e cobra R$ 50,00. No mesmo segundo, um garçom lança uma Coca de R$ 7,00. Sem a versão, o sistema gravaria uma venda de R$ 57,00 para um pagamento de R$ 50,00. Com ela, a tela do caixa diz "quero fechar a versão 7", o servidor responde "já está na 8", não fecha, e mostra o valor novo para conferir.

**Para manter:** toda mudança passa pela função `alterarComanda()` (chega na Etapa 3), que já soma 1. Se um dia você criar algo como "trocar de mesa", use essa função também. Gravar direto no banco fura a proteção.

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
