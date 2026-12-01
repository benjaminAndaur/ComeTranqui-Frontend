# Come Tranqui — Frontend

Interfaz web de **Come Tranqui** (DSY1107 — Desarrollo Cloud Native I, Duoc UC): ofertas de productos aptos, mapa de
locales seguros, dashboard en tiempo real y panel de ingeniería para personas con restricciones alimentarias.

- Producción: https://cometranqui.vercel.app (y EC2 + Nginx con IP elástica; la crea `infra/00-base.sh --con-frontend` del backend)
- Backend: [cometranqui_back](https://github.com/benjaminAndaur/cometranqui_back)

## Funcionalidades

| Vista | Archivos | Detalle |
|---|---|---|
| Inicio, ofertas y mapa | `src/app/page.tsx`, `src/app/components/OfertasSection.tsx`, `MapaSection.tsx` | Ofertas con filtros, mapa Leaflet de locales por nivel de seguridad |
| Login con Google | `src/lib/auth.ts`, `src/lib/sesion.ts`, `src/app/callback/page.tsx` | Cognito Hosted UI (código de autorización); token en `sessionStorage` |
| Notificaciones | `src/app/components/Notificaciones.tsx`, `src/lib/notificaciones.ts` | Campana con bajas de precio y suscripción por restricción |
| **Versiones por rol** | `src/lib/versiones.ts`, `src/app/page.tsx` | Sin grupo / `user1` → v1 (login); `user2` → v2 (+ ofertas, mapa, notificaciones); `admin` → v3 (+ paneles) |
| **Dashboard en tiempo real** | `src/app/admin/**`, `src/lib/dashboard.ts` | Solo `admin`: KPIs, eventos/min, rankings, feed, alertas y salud del pipeline Kinesis/SQS (consulta cada 3 s) |
| **Panel de ingeniería** | `src/app/ingenieria/**`, `src/lib/ingenieria.ts` | Solo `admin`: colas SQS y DLQ (reprocesar, redrive), streams Kinesis (shards, retención), reglas, pruebas |
| Registro de actividad | `src/lib/actividad.ts` | Page views, búsquedas, filtros, clics y login en lotes cada 3 s → `POST /public/actividad` → Kinesis |

Las solicitudes protegidas usan `apiFetch` (`src/lib/api.ts`), que adjunta el token de Cognito. La API de
administración responde errores Problem Details; `src/lib/ingenieria.ts` los convierte en mensajes por campo.

**Modo respaldo:** si el backend (AWS Learner Lab) está apagado, la web muestra los últimos datos publicados
(`public/datos/respaldo.json`, generado por `npm run respaldo` al desplegar; no se versiona).

## Desarrollo

```bash
cp .env.example .env.local    # NEXT_PUBLIC_API_URL, NEXT_PUBLIC_COGNITO_DOMAIN, NEXT_PUBLIC_COGNITO_CLIENT_ID
npm install
npm run dev                   # http://localhost:3000
npm run lint && npm run build
```

## Despliegue

```bash
npm run respaldo && vercel deploy --prod      # Vercel
bash scripts/deploy-ec2.sh                     # EC2 (compila allá y reinicia el servicio)
```
