# 悦读英语 · 通用容器镜像
# 适用于任何支持 Dockerfile 的托管平台（ClawCloud Run / Koyeb / HF Spaces / 自建服务器）
FROM node:22-slim

WORKDIR /app

# 先拷依赖清单，利用层缓存：源码变了不必重装依赖
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# 再拷其余源码（前端单文件 HTML、assets、server/）
COPY . .

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

# server.js 读取 process.env.PORT，平台会注入自己的端口
CMD ["npm", "start"]
