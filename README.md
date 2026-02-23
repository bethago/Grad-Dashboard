# grad-dashboard

로컬에서 동작하는 수강 내역 대시보드입니다.  
입력/수정한 데이터는 `private/dashboard_state.json`에 저장됩니다.

## 실행 방법
### 1) Source 실행 (권장 기본)
#### macOS/Linux
```bash
chmod +x run.sh
./run.sh
```

기본 포트는 `8787`이며, 충돌 시 `8788`, `8789`...로 자동 재시도합니다.
Windows는 source one-click을 지원하지 않으며 Docker 경로를 사용합니다.

### 2) Docker 실행
```bash
docker compose up --build
```

접속:
- `http://127.0.0.1:8787/dashboard.html`

컨테이너는 `./private`를 `/app/private`로 마운트하여 상태를 유지합니다.

## 서버 CLI
```bash
python -m src.dashboard_server --workspace private --port 8787
```

옵션:
- `--host` (기본 `127.0.0.1`)
- `--no-browser` (브라우저 자동 오픈 비활성)
- `--max-port-tries` (기본 `20`)
- `--purge` (`private/dashboard_state.json` 삭제)

## 구조
```text
grad-dashboard/
  run.sh
  src/
    dashboard_server.py
    dashboard_http.py
    dashboard_state.py
  web/
    dashboard.html
    dashboard_state.js
    dashboard_render.js
    dashboard_course_manage.js
    dashboard.js
    styles.css
  Dockerfile
  docker-compose.yml
```
