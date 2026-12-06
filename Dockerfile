# وصلة - صورة Docker. بتشتغل على Hugging Face Spaces (Docker SDK) وأي مكان بيشغّل Docker
# Node 22 لأن السيرفر محتاج 22.13 أو أحدث (node:sqlite احتياطي لو better-sqlite3 ما اتحملش)
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=7860 \
    DATA_DIR=/app/data \
    UPLOAD_DIR=/app/data/uploads

WORKDIR /app

# المكتبات بتيجي جاهزة في الغالب. أدوات البناء (python3, make, g++) بتتركب مؤقت لو احتاجها
# better-sqlite3 وبتتشال في نفس الخطوة عشان الصورة تفضل صغيرة
COPY package.json package-lock.json ./
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && npm ci --omit=dev \
 && npm cache clean --force \
 && apt-get purge -y --auto-remove python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

COPY . .

# قاعدة البيانات والصور لازم تكون مكتوبة للمستخدم node (uid 1000). الكود نفسه للقراءة بس
RUN mkdir -p /app/data /app/uploads \
 && chown -R node:node /app/data /app/uploads

USER node
EXPOSE 7860
CMD ["npm", "start"]
