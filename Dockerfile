FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY src /app/src
COPY web /app/web
COPY README.md /app/README.md

EXPOSE 8787

CMD ["python", "-m", "src.dashboard_server", "--host", "0.0.0.0", "--port", "8787", "--workspace", "/app/private", "--no-browser"]
