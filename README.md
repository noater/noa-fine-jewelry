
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

```bash
npm install
npm run dev
```

The React frontend runs at http://localhost:5173.

## Running the backend

First, complete the database setup described below.

Open a second terminal and run:

```bash
cd server
npm install
npm start
```

The Express backend runs at http://localhost:3000.

### Windows PowerShell note

On Windows PowerShell, npm commands may be blocked by the script execution policy.

If this happens, use `npm.cmd` instead of `npm`, and `npx.cmd` instead of `npx`.

For example:

```powershell
npm.cmd install
npm.cmd run dev
npx.cmd prisma generate
```

On macOS and Linux, use the standard `npm` and `npx` commands shown in this README.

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

Retrieves the jewelry product catalog from Neon PostgreSQL using Prisma.

Returns a JSON array of products containing:

- id
- name
- price
- category
- image
- description
- requiresSize

Products are returned in ascending ID order.

An empty database returns an empty array.


### CORS

The Express backend allows requests from the React frontend.

By default, the allowed origin is `http://localhost:5173`.

For deployment, configure the optional `FRONTEND_URL` environment variable in `server/.env`:

```dotenv
FRONTEND_URL=https://www.example.com
```

Replace the example URL with the actual frontend address.

If `FRONTEND_URL` is not configured, the backend uses
`http://localhost:5173` for local development.


## Database setup

The backend uses Neon PostgreSQL and Prisma 7.

From the `server` directory:

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create or configure `server/.env` with your own Neon PostgreSQL `DATABASE_URL`.

3. Generate Prisma Client:

   ```bash
   npx prisma generate
   ```

4. Apply database migrations:

   ```bash
   npx prisma migrate deploy
   ```

5. Import initial products:

   ```bash
   npx prisma db seed
   ```

Never commit `.env` or database credentials.

Use the Windows PowerShell command variants described above when needed.

## Running backend tests

From the `server` directory:

```bash
npm test
```

The tests check the health endpoint and Products API.


## Backend logging

The Express backend records completed HTTP requests and server errors.

Request logs include:
- Date and time
- HTTP method
- Matched API route
- HTTP status code
- Request duration

Logs are written to `server/logs/server.log`.

The log directory is created automatically when a request is logged.

For privacy, request query parameters, passwords, and database credentials are not included in log entries. Error logging records the error type rather than the complete error message.

The `logs/` directory is ignored by Git, so generated log files are not committed.

### Testing the logger

From the `server` directory, run:

```bash
npm test
```

The logging test verifies that requests are recorded without exposing query parameters.


## Planned features

- PostgreSQL product database
- Product API
- Admin authentication
- Product-management dashboard
- Customer order storage

## Development workflow

Development is organized using GitHub Issues, a Kanban board,
feature branches, pull requests, and peer code reviews.
