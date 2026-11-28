# NOA Fine Jewelry

A full-stack jewelry e-commerce application with a customer storefront and an administrative shop-management dashboard.

Developed as a final full-stack course project.

## Project Overview

NOA Fine Jewelry transforms an existing React jewelry storefront into a database-driven application using Express, PostgreSQL, and Prisma.

Customers can browse jewelry, personalize items, manage their accounts, and place orders. Administrators can manage products, upload photographs, and process customer orders.

## Main Features

### Customer Storefront

- Browse jewelry products with multiple photographs.
- View product information and available options.
- Select gold color and ring size where applicable.
- Register, log in, and log out.
- Save favorite products.
- Add, update, and remove shopping-cart items.
- Transfer a guest cart into an authenticated customer account.
- Submit orders through checkout.
- View previous orders through My Orders.
- Access responsive storefront pages.

Checkout saves orders in the database. No external payment-processing integration is claimed.

### Administration Dashboard

- Secure administrator authentication.
- Create and edit jewelry products.
- Upload photographs to Cloudinary.
- Manage multiple images and select the primary product image.
- Archive and restore products.
- View customer orders and delivery details.
- Filter orders by status.
- Update order statuses: Received, In Progress, Completed, and Cancelled.

Archived products are hidden from the customer storefront.

## Technology Stack

| Layer           | Technology                      |
| --------------- | ------------------------------- |
| Frontend        | React 19, Vite 8, React Router  |
| Backend         | Node.js 24, Express 5           |
| Database        | Neon PostgreSQL                 |
| Database ORM    | Prisma 7                        |
| Image hosting   | Cloudinary                      |
| Authentication  | JWT, HttpOnly cookies, bcryptjs |
| Testing         | Node.js test runner, Supertest  |
| CI              | GitHub Actions                  |
| Containers      | Docker                          |
| Version control | Git and GitHub                  |

## Application Architecture

The application consists of a React frontend, an Express backend, and a PostgreSQL database.

**Frontend:** React manages the user interface, navigation, shopping experience, and administration pages.

**Backend:** Express handles API requests, authentication, product management, cart operations, checkout, and order management.

**Database:** Prisma connects the backend to Neon PostgreSQL, where product, customer, cart, favorite, and order information is stored.

**Images:** Product photographs are hosted on Cloudinary, and their URLs are stored in PostgreSQL.

For the integrated application, Vite builds React into the `dist/` directory. Express serves those files and the API through port 3000.

Express also supports direct navigation to client-side React Router pages.

## Project Structure

```text
ecommerce-website/
├── src/                  React frontend
├── public/               Public and legacy static assets
├── server/
│   ├── prisma/           Database schema and migrations
│   ├── tests/            Automated backend tests
│   ├── scripts/          Database and maintenance scripts
│   ├── app.js            Express application
│   └── server.js         Server entry point
├── .github/workflows/    GitHub Actions
├── Dockerfile            Container configuration
└── README.md             Project documentation
```

## Installation and Running

### Requirements

- Node.js 24
- npm
- A configured Neon PostgreSQL database
- Required authentication secrets
- Cloudinary credentials for image uploads

### Install Dependencies

From the project root:

```bash
npm ci
cd server
npm ci
```

Return to the project root before building the frontend.

### Configure the Backend

Create a `server/.env` file with your own credentials and configuration.

The backend references these environment variables:

| Variable                | Purpose                               |
| ----------------------- | ------------------------------------- |
| `DATABASE_URL`          | PostgreSQL connection string          |
| `ADMIN_JWT_SECRET`      | Administrator authentication secret   |
| `CUSTOMER_JWT_SECRET`   | Customer authentication secret        |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary account identifier         |
| `CLOUDINARY_API_KEY`    | Cloudinary API key                    |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret                 |
| `FRONTEND_URL`          | Allowed frontend origin configuration |
| `PORT`                  | Express server port; defaults to 3000 |
| `NODE_ENV`              | Runtime environment                   |
| `LOG_FILE`              | Optional log-file path                |

Never commit `.env` files, API keys, tokens, database credentials, or JWT secrets.

### Database Setup

The backend uses Prisma 7 with Neon PostgreSQL.

From the `server` directory, generate Prisma Client:

```bash
npx prisma generate
```

Database migrations are maintained in `server/prisma/migrations`.

For an appropriately configured target database, committed migrations can be applied using:

```bash
npx prisma migrate deploy
```

**Important:** Verify the target database connection before executing migrations. Do not apply migrations or seed data to a production database without reviewing their effects.

### Neon Database Environments

The project uses separate Neon development and production database branches, each with its own connection string.

Development is intended for testing and continued work. Production is intended for the live application and real customer data.

The correct `DATABASE_URL` must be selected for each environment.

GitHub branch merges do not automatically merge Neon database branches or their data.

### Run the Integrated Application

From the project root, build React:

```bash
npm run build
```

Start Express:

```bash
npm --prefix server start
```

Open:

`http://localhost:3000`

Express serves both the React frontend and the backend API.

### Frontend Development Mode

To run the Vite development server:

```bash
npm run dev
```

The default Vite development address is:

`http://localhost:5173`

The backend must also be available for features that make API requests.

### Windows PowerShell

On Windows, where PowerShell may block npm scripts, use `npm.cmd` and `npx.cmd` instead.

For example:

```powershell
npm.cmd run build
npm.cmd --prefix server start
npm.cmd --prefix server test
```

## API Overview

The backend provides the following verified API routes and groups:

| Route               | Function                            |
| ------------------- | ----------------------------------- |
| `GET /api/health`   | Server health check                 |
| `GET /api/products` | Public product catalog              |
| `/api/auth`         | Customer authentication             |
| `/api/cart`         | Customer cart management            |
| `/api/favorites`    | Customer favorites                  |
| `/api/orders`       | Customer order creation and history |
| `/api/admin`        | Protected administrator operations  |

Administrator operations include product creation and editing, image gallery management, archiving, order retrieval, and order-status updates.

### Example: Health Endpoint

`GET /api/health`

```json
{
  "status": "ok",
  "message": "NOA Fine Jewelry API is running"
}
```

### Example: Products Endpoint

`GET /api/products`

Returns publicly available product information, including gallery image data.

## Authentication and Security

The application uses separate administrator and customer authentication flows.

Security features include:

- Password hashing with bcryptjs.
- JWT authentication using HttpOnly cookies.
- Protected customer and administrator API routes.
- Request-origin validation for sensitive operations.
- Administrator login rate limiting.
- Validation of product, cart, and order inputs.
- Server-side product-price verification during checkout.
- Restrictions preventing customers from accessing other customers' private data.

Authentication secrets are configured through environment variables.

## Automated Tests

The backend test suite covers:

- Health and product endpoints.
- Administrator authentication.
- Product creation, editing, and archiving.
- Product photo galleries.
- Customer registration, login, and sessions.
- Shopping-cart operations and access restrictions.
- Favorites management.
- Checkout and order validation.
- Administrator order management.
- Request logging and error handling.

At the November 28, 2026 verification checkpoint, all **103 backend tests passed**, with zero failures.

Run the tests from the project root:

```bash
npm --prefix server test
```

To check the frontend production build:

```bash
npm run build
```

## Logging

The Express backend records completed HTTP requests and server errors.

Request logs include the timestamp, HTTP method, route, response status, and request duration.

Log levels:

- `INFO` — successful requests.
- `WARN` — HTTP 4xx responses.
- `ERROR` — HTTP 5xx responses and server errors.

Logs are written to `server/logs/server.log` by default.

Sensitive query information, credentials, and stack traces are not intentionally included in request logs.

The log directory is ignored by Git.

Automated logger tests use a separate temporary log file.

## GitHub Actions

Two workflows are configured in `.github/workflows/`.

### Continuous Integration

`ci.yml` runs on pushes and pull requests.

It includes:

- Backend dependency installation and automated testing.
- Frontend dependency installation and production build.

### Docker Build and Smoke Test

`docker.yml` runs on pushes and pull requests.

It builds a Docker image, starts a container, and checks:

- The `/api/health` endpoint.
- The availability of the React application HTML.

The Docker smoke test uses a dummy database URL and does not require the real Neon production database.

## Docker

The project uses a multi-stage Dockerfile based on Node.js 24.

The builder stage installs dependencies, builds the React frontend, and generates Prisma Client.

The runtime stage contains the production application, serves the frontend through Express, and exposes port 3000.

The application requires appropriate runtime environment variables when used with a real database and authentication configuration.

## Development Workflow

Development was organized using:

- GitHub Issues.
- A GitHub Projects Kanban board.
- Feature branches.
- Pull requests.
- Automated CI checks.
- Code reviews when collaborators were available.
- Manual browser verification.

Features were developed and integrated incrementally.

## Project Status

The core full-stack functionality is implemented and working locally.

Completed areas include the customer storefront, PostgreSQL integration, Cloudinary product images, authentication, cart, favorites, checkout, administrative product management, administrative order management, logging, tests, CI, and Docker build verification.

The application is prepared for demonstration as a final full-stack course project.
