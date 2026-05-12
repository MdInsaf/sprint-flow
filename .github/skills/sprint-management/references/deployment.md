# SprintFlow Deployment Reference

## Infrastructure Overview

| Component | Technology | Config |
|-----------|-----------|--------|
| Frontend hosting | S3 static site + CloudFront CDN | `cf-config.json` |
| Backend hosting | AWS Lambda via Zappa | `zappa_settings.json` |
| Database | PostgreSQL (prod), SQLite (local) | `core/settings.py` |
| File storage | S3 (`whizz-sprint-flow-attachments`) | `core/settings.py` |
| Secrets | AWS Secrets Manager (`dev/SprintFlow`) | `core/settings.py` |
| Email | SMTP (SES) | Secrets Manager |
| Domain | `sprint-flow.tool.whizzc.in` | `cf-config.json` |
| Region | `ap-south-1` (Mumbai) | All configs |
| AWS Profile | `whizzc-dev` | `zappa_settings.json` |

## Local Development

### Backend
```bash
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1          # Windows
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver           # http://127.0.0.1:8000
```

### Frontend
```bash
cd frontend
npm install                          # or: bun install
npm run dev                          # http://localhost:8080
```

Vite dev server proxies `/v1/api` → `http://127.0.0.1:8000` (local backend).

## Production Deployment

### Frontend Build & Deploy
```bash
cd frontend
npm run dev-build      # Vite build (8GB heap, no sourcemaps)
npm run dev-deploy     # aws s3 sync dist/ s3://whizz-sprint-flow-application --profile whizzc-dev
```

CloudFront serves:
- Default: S3 origin (frontend SPA)
- `/v1/api/*`: API origin (`sprint-flow-api.tool.whizzc.in`)
- Custom error responses: 400/403 → `index.html` (SPA routing)

### Backend Deploy
```bash
cd backend
zappa update dev       # Update Lambda function
```

Zappa config (`zappa_settings.json`):
- Python 3.12 runtime
- WSGI: `core.wsgi.application`
- Django settings: `core.settings`
- Keep warm: enabled

### CloudFront Invalidation
After frontend deploy, invalidate CloudFront cache:
```bash
aws cloudfront create-invalidation --distribution-id <ID> --paths "/*" --profile whizzc-dev
```

Use `cf-update.json` for distribution config updates:
```bash
aws cloudfront update-distribution --id <ID> --cli-input-json file://cf-update.json --profile whizzc-dev
```

## Environment & Secrets

**AWS Secrets Manager** (`dev/SprintFlow`) stores:
- Database credentials (host, name, user, password)
- Email SMTP config (host, port, user, password, sender)
- Domain and app URL
- Django secret key

**Local development** falls back to:
- SQLite database (`backend/db.sqlite3`)
- Console email backend (prints to stdout)
- Hardcoded dev values in settings

**Key environment variables:**
- `DJANGO_ENV`: `production` | `development`
- `AWS_REGION`: `ap-south-1`
- `AWS_PROFILE`: `insaf_whizzc` (local dev)
- `EMAIL_NOTIFICATIONS_ENABLED`: `true` | `false`
- `WORKDAY_START_HOUR`, `WORKDAY_END_HOUR`: Working hours config

## CORS & Auth

**Trusted origins** (production):
- `https://sprint-flow.tool.whizzc.in`

**Trusted origins** (development):
- `http://localhost:5173`, `:8080`, `:8000`, `:4173`

**Session cookies**: Secure + SameSite=Lax in production, domain-shared for subdomains.
