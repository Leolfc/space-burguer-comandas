# Receita que o EasyPanel segue para montar o sistema.

# 1. Parte de uma máquina com Node 24 (o package.json exige Node 24).
FROM node:24-slim

# 2. O Prisma precisa do OpenSSL para falar com o banco; os certificados permitem HTTPS (Atlas e site principal).
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 3. Primeiro só a lista de pacotes e o schema: se eles não mudarem, o EasyPanel reaproveita esta etapa e o deploy fica mais rápido.
COPY package.json package-lock.json ./
COPY prisma ./prisma

# 4. Instala só o que roda em produção (sem as ferramentas de teste) e gera o cliente do Prisma.
RUN npm ci --omit=dev && npx prisma generate

# 5. Agora o resto do código.
COPY . .

# 6. Liga o modo produção: confia no proxy do EasyPanel e o cookie de login só viaja por HTTPS.
ENV NODE_ENV=production
EXPOSE 3001

# 7. Liga o servidor. "node" direto (e não "npm start") recebe certinho o aviso de desligar quando o EasyPanel atualiza.
CMD ["node", "src/server.js"]
