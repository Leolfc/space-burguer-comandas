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

## Abrir no celular

Serve para testar com o sistema rodando neste computador.

1. Ligue o sistema com `npm run dev`.
2. Conecte o celular no Wi-Fi do mesmo roteador. Não funciona no 4G nem na rede de convidados.
3. Descubra o endereço deste computador com `ipconfig`: é o "Endereço IPv4" do "Adaptador Ethernet Ethernet". Ignore os que têm "vEthernet" no nome.
4. No celular, abra `http://` + endereço + `:3001`, como `http://192.168.18.51:3001`. Digite o `http://`, senão alguns navegadores tentam HTTPS, que aqui não existe.

O 3001 é a porta, que vem do `PORT` no `.env`. Se você mudar lá, troque também nos endereços e comandos desta página.

## Problemas comuns

**O celular não abre o endereço.** Abra o mesmo endereço no navegador deste computador. Se aqui também não abrir, o endereço está errado ou o sistema está desligado. Se aqui abrir, confira se o celular está no Wi-Fi certo. Só então pense no firewall: no Windows deste computador já existe uma regra, "Node.js JavaScript Runtime", que libera o Node em rede marcada como "Pública". **Não mude a rede para "Particular"**, porque essa regra não vale lá. Se a regra tiver sumido, crie outra no PowerShell aberto como administrador:

```powershell
New-NetFirewallRule -DisplayName "Comandas (teste)" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3001 -RemoteAddress LocalSubnet -Profile Any
```

Ela libera só a porta 3001 e só para a sua rede. Para desfazer: `Remove-NetFirewallRule -DisplayName "Comandas (teste)"`.

**"Não consegui falar com o banco de dados".** Quase sempre é o Atlas bloqueando a sua internet, porque o endereço dela mudou. No site do Atlas, em "Network Access", libere o endereço atual.

**O cardápio não aparece, ou está diferente do site.** Rode `npm run ver-cardapio`. Ele diz se o site respondeu e por que um item está escondido. Uma mudança feita no painel do site leva até 1 minuto para chegar aqui.

**O Prisma mostra uma caixa sugerindo `prisma@latest`.** Ignore. Essa versão não funciona com este projeto (o motivo está no COMO-FUNCIONA).

**"A porta 3001 já está em uso".** O sistema está aberto em outro terminal. Feche o outro ou mude `PORT` no `.env`.

**Alguém esqueceu a senha.** Rode `npm run criar-usuario` com o mesmo login.
