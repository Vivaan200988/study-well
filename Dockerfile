FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build
FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HOST=0.0.0.0 PORT=8000 STUDYWELL_DB=/var/lib/studywell/studywell.sqlite3
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && useradd --system --uid 10001 studywell && install -o studywell -g studywell -d /var/lib/studywell
COPY --from=frontend /usr/local/bin/node /usr/local/bin/node
COPY edge ./edge
COPY backend ./backend
COPY shared ./shared
COPY scripts/serve.py ./scripts/serve.py
COPY --from=frontend /build/dist/client ./dist/client
USER studywell
EXPOSE 8000
VOLUME ["/var/lib/studywell"]
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=3)"
CMD ["python","scripts/serve.py"]
