# NexoFlow — Orquestador Visual de Flujos de Trabajo con IA

**NexoFlow** es una plataforma web colaborativa 100% Open Source y gratuita para diseñar, versionar, ejecutar y auditar flujos de trabajo visuales de IA (grafos DAG) sobre **Next.js**, **React Flow (`@xyflow/react`)**, **Drizzle ORM**, **Neon PostgreSQL Serverless** y **Vercel**.

## Características Principales
- **Catálogo completo de 13 nodos:**
  - *Disparadores:* Manual, Entrada de Formulario, Webhook autenticado (token SHA-256).
  - *Nodos de IA:* LLM / Chat, Extractor JSON estructurado (validado con Zod), Clasificador / Router, Resumidor.
  - *Lógica y Datos:* Condicional `IF/Switch` declarativo (anti-RCE), Plantilla de texto/JSON, Transformación segura, Fusión (*Merge*).
  - *Acciones:* Petición HTTP externa (protección anti-SSRF), Salida formateada / Markdown sanitizado (anti-XSS).
- **Motor DAG puro y determinista:** Validación previa con Zod + algoritmo de Kahn (rechazo obligatorio de ciclos), límites anti-DoS (máx. 25 nodos / profundidad 15), streaming de estado en vivo por **SSE**, interpolación segura `{{nodeId.output}}`, prueba de nodo individual y manejo de reintentos/errores.
- **Google Gemini API (BYOK) + Mock Provider gratuito:** Cada usuario gestiona sus propias API Keys cifradas en reposo (**AES-256-GCM**) en Neon, y puede ejecutar cualquier flujo o plantilla en **Modo Mock** sin consumir cuotas.
- **Colaboración y RBAC (4 roles):** `ADMIN`, `EDITOR`, `OPERATOR` y `VIEWER`, con flujos privados o compartidos por equipo y bitácora de auditoría.
- **UI/UX Temática:** Light / Dark Mode persistente, multi-idioma **ES / EN**, auto-layout con Dagre, *Run Inspector* por nodo y **Vista Paso a Paso** optimizada para móviles.

## Desarrollo Local
```bash
cp .env.example .env
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Cuenta demo tras ejecutar `db:seed`:
- `admin@nexoflow.dev` / `NexoFlow2026!` (`ADMIN`)
- `editor@nexoflow.dev` / `NexoFlow2026!` (`EDITOR`)
- `operator@nexoflow.dev` / `NexoFlow2026!` (`OPERATOR`)
- `viewer@nexoflow.dev` / `NexoFlow2026!` (`VIEWER`)

## Pruebas y Seguridad
```bash
npm run type-check
npm run lint
npm test
npm run test:security
npm run test:e2e
```
