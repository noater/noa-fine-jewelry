
# NOA Fine Jewelry

A full-stack jewelry storefront and shop-management application.

## Project status

Under development as a final full-stack course project.

## Technologies

- Frontend: React, Vite, React Router
- Backend: Node.js, Express
- Testing: Node.js built-in test runner
- Database: PostgreSQL with Prisma 

## Project structure

- `src/` — React frontend
- `public/` — Product images and public assets
- `server/` — Express backend
- `server/tests/` — Automated backend tests

## Running the frontend

From the project root:

```powershell
npm.cmd install
npm.cmd run dev
```

The React frontend runs at `http://localhost:5173`.

## Running the backend

Open a second terminal:

```powershell
cd server
npm.cmd install
npm.cmd start
```

The Express backend runs at `http://localhost:3000`.

## Current API endpoints

### GET /api/health

Returns:

```json
{
  "status": "ok",
  "message": "NOA Fine Jewelry API is running"
}
```

### GET /api/products

Retrieves the jewelry product catalog from Neon PostgreSQL
using Prisma.

Returns a JSON array of products containing:
- id
- name
- price
- category
- image
- description
- requiresSize

Products are returned in ascending ID order.

### CORS

During local development, the Express API allows requests
from http://localhost:5173 (React/Vite).

## Database setup

The backend uses Neon PostgreSQL and Prisma 7.

From the server directory:

1. Install dependencies: `npm.cmd install`
2. Configure `DATABASE_URL` in `server/.env`
3. Generate Prisma Client: `npx.cmd prisma generate`
4. Apply migrations: `npx.cmd prisma migrate deploy`
5. Import initial products: `npx.cmd prisma db seed`

Never commit `.env` or database credentials.


## Running backend tests

From the `server` directory:

```powershell
npm.cmd test
```

## Planned features

- PostgreSQL product database
- Product API
- Admin authentication
- Product-management dashboard
- Customer order storage

## Development workflow

Development is organized using GitHub Issues, a Kanban board,
feature branches, pull requests, and peer code reviews.
