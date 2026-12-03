# Comandas Space Burguer

Sistema de pedidos por mesa do salão. É separado do site de delivery: tem banco próprio e só lê o cardápio de lá.

- [COMO-FUNCIONA.md](COMO-FUNCIONA.md): as decisões técnicas em linguagem simples.
- [plano.md](plano.md): o plano completo, com telas, rotas e etapas.

## Primeira vez neste computador

Precisa do [Node.js](https://nodejs.org) 24 ou mais novo.

1. Instale as bibliotecas:

   ```powershell
   npm install
   ```

2. Copie o arquivo `.env.example` com o nome `.env` e preencha os valores.

3. Prepare o banco:

   ```powershell
   npx prisma db push
   ```

   Antes, confira no `.env` se o nome do banco (depois da última barra da `DATABASE_URL`) é `comandas`. O comando age na hora, sem pedir confirmação.

4. Cadastre as mesas 1 a 15 e o primeiro usuário:

   ```powershell
   npm run seed
   npm run criar-usuario
   ```

5. Ligue o sistema e abra o endereço que aparecer no terminal:

   ```powershell
   npm run dev
   ```

   Para desligar, aperte Ctrl+C.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Liga o sistema e reinicia sozinho quando um arquivo do servidor muda |
| `npm start` | Liga o sistema sem reiniciar sozinho (é o que o EasyPanel vai usar) |
| `npm run seed` | Cria as mesas de 1 a 15 que faltarem. Pode repetir à vontade |
| `npm run criar-usuario` | Cria um usuário ou troca a senha de um que já existe |
| `npm run ver-cardapio` | Mostra o cardápio do site como o sistema o enxerga: tipo, preço e o que ficou escondido. Só lê |
| `npm test` | Roda os testes num banco temporário, sem tocar no banco de verdade |
| `npx prisma db push` | Leva para o banco uma mudança feita em `prisma/schema.prisma` |

## Problemas comuns

**"Não consegui falar com o banco de dados".** Quase sempre é o Atlas bloqueando a sua internet, porque o endereço dela mudou. No site do Atlas, em "Network Access", libere o endereço atual.

**O cardápio não aparece, ou está diferente do site.** Rode `npm run ver-cardapio`. Ele diz se o site respondeu e por que um item está escondido. Uma mudança feita no painel do site leva até 1 minuto para chegar aqui.

**O Prisma mostra uma caixa sugerindo `prisma@latest`.** Ignore. Essa versão não funciona com este projeto (o motivo está no COMO-FUNCIONA).

**"A porta 3000 já está em uso".** O sistema está aberto em outro terminal. Feche o outro ou mude `PORT` no `.env`.

**Alguém esqueceu a senha.** Rode `npm run criar-usuario` com o mesmo login.
