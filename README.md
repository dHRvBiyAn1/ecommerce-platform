# Ecommerce Platform

A Spring Boot microservices ecommerce platform with authentication, catalog,
inventory, cart, orders, payments, notifications, and coupons. The gateway
forwards the eight implemented feature-service prefixes listed below.

## Quick start

```bash
git clone <repo> && cd ecommerce-platform

# 1. Bootstrap local configuration and RSA keys (both gitignored)
make env
make keys

# Generate three distinct machine-client secrets and set them in .env (see below)
# Run separately for ORDER_SERVICE_CLIENT_SECRET, PAYMENT_SERVICE_CLIENT_SECRET,
# and CART_SERVICE_CLIENT_SECRET:
openssl rand -hex 32

# 2. Build and verify the Maven reactor
make build

# 3. Build missing container images and bring up the local stack
make up

# 4. Tail logs
make logs
```

Compose-published host ports (left side of each mapping):

| Service              | Host → container | Health / purpose |
|----------------------|------------------|------------------|
| api-gateway          | `8080:8080` | `GET /actuator/health`; edge routes below |
| auth-service         | `8081:8081` | `GET /actuator/health`; auth, users, JWKS |
| product-service      | `8082:8082` | `GET /actuator/health`; products and categories |
| inventory-service    | `8083:8083` | `GET /actuator/health`; inventory |
| order-service        | `8084:8084` | `GET /actuator/health`; orders |
| payment-service      | `8085:8085` | `GET /actuator/health`; payments |
| notification-service | `8086:8086` | `GET /actuator/health`; notifications |
| cart-service         | `8087:8087` | `GET /actuator/health`; cart |
| coupon-service       | `8088:8088` | `GET /actuator/health`; coupons |
| discovery-server     | `8761:8761` | Eureka; `GET /actuator/health` |
| config-server        | `8888:8888` | Spring Cloud Config; `GET /actuator/health` |
| frontend             | `5173:8080` | Production SPA; container health path `/health` |
| PostgreSQL           | `5433:5432` | Database |
| MongoDB              | `27017:27017` | Database |
| Redis                | `6379:6379` | Cache and rate-limit store |
| Kafka                | `29092:29092` | Host listener; services use `kafka:9092` |

Spring-service health checks use `/actuator/health`; Compose polls them every
30 seconds after a startup allowance of 120 seconds (45 for discovery-server and
config-server; data services have their own health checks). Set
`NEW_RELIC_LICENSE_KEY` in `.env` to send traces, errors and logs of the business
services to New Relic; leave it empty to turn that off. The frontend image exposes `/health`. Configured gateway routes
forward these deployed API prefixes without rewriting them:

| Gateway path | Service |
|--------------|---------|
| `/api/auth/**`, `/api/user/**`, `/api/admin/**`, `/oauth2/**`, `/login/oauth2/**`, `/.well-known/**` | auth-service |
| `/api/v1/products/**`, `/api/v1/categories/**` | product-service |
| `/api/v1/inventory/**` | inventory-service |
| `/api/v1/orders/**` | order-service |
| `/api/v1/payments/**` | payment-service |
| `/api/v1/notifications/**` | notification-service |
| `/api/v1/cart/**` | cart-service |
| `/api/v1/coupons/**` | coupon-service |

`GET /v3/api-docs/swagger-config` is the gateway OpenAPI discovery endpoint;
it returns discovered service `/v3/api-docs` URLs. The gateway authorization
interceptor requires a nonblank `Authorization` header for this path and even
for gateway `/actuator/health`. Compose's gateway health check supplies a
non-secret header; external smoke checks can use `SMOKE_BEARER_TOKEN` below.

Checked-in OpenAPI 3.0.1 contracts live in each business service's
`src/main/openapi/swagger.yaml`:
[auth](services/auth-service/src/main/openapi/swagger.yaml),
[product](services/product-service/src/main/openapi/swagger.yaml),
[inventory](services/inventory-service/src/main/openapi/swagger.yaml),
[order](services/order-service/src/main/openapi/swagger.yaml),
[payment](services/payment-service/src/main/openapi/swagger.yaml),
[notification](services/notification-service/src/main/openapi/swagger.yaml),
[cart](services/cart-service/src/main/openapi/swagger.yaml), and
[coupon](services/coupon-service/src/main/openapi/swagger.yaml).
The root [swagger.yaml](swagger.yaml) combines these contracts for documentation;
edit the owning service file rather than the combined copy. The
`/v3/api-docs` endpoints derive their output from implemented controllers and
generated interface annotations; payment's endpoint requires authentication.
Maven generates Spring interfaces and service request/response models at `generate-sources`,
and separate Java clients at `generate-test-sources`. Both ordinary `./mvnw test`
and `./mvnw verify` generate and compile the required code. Generated Java stays
under `target/` and must not be committed. See the
[code-generation plan](docs/openapi-code-generation-plan.md) for compatibility
exceptions and verification requirements. Local date-time fields use `local-date-time` to distinguish their
offset-free JSON representation from RFC3339 `date-time` fields.

After changing a service contract, regenerate the root documentation with a local
Python environment, then check bundling, drift and strict Spectral linting:

```bash
python3 -m venv .openapi-venv
.openapi-venv/bin/python -m pip install -r scripts/requirements-openapi.txt
.openapi-venv/bin/python scripts/bundle-openapi.py
.openapi-venv/bin/python scripts/bundle-openapi.py --check
bash scripts/test-openapi-contracts.sh
```

The regression script creates and removes its own temporary Python environment.
It keeps raw lint output and normalized JSON diagnostics in `OPENAPI_REPORT_DIR`
when that variable is set. Node/npm is required; no global CLI installation or
standalone generator download is needed. The direct lint command is:

```bash
npx --yes @stoplight/spectral-cli@6.17.0 lint swagger.yaml 'services/*/src/main/openapi/swagger.yaml' -f json --fail-severity warn
```

Java formatting uses Spotless with Google Java Format in Google style, plus
unused-import removal and import ordering. It also trims trailing whitespace
and enforces a final newline in YAML resources and root-level Markdown files.
`./mvnw compile` checks formatting as part of the Maven lifecycle, including in
CI. Apply formatting after Java, YAML, or Markdown changes with:

```bash
./mvnw spotless:apply
```

To check formatting without compiling the project:

```bash
./mvnw spotless:check
```

The service Dockerfiles compile their own JARs in multi-stage builds, so a
clean checkout can build images without host `target/` directories. `make
build` remains the fast host-side reactor check; Compose builds images when
they are missing. The Dockerfiles use the official Maven image instead of the
wrapper, so change the Maven version in both places.

Maven wrappers and distribution settings live only at the repository root:
use `./mvnw` on Unix/macOS or `mvnw.cmd` on Windows. To verify one service and its
reactor dependencies from the root, use
`./mvnw -pl services/product-service -am verify` (or the same arguments with
`mvnw.cmd` on Windows). Service directories no longer contain wrapper copies.

## Architecture and operating decisions

Project principles are in [constitution.md](constitution.md); contribution and
verification instructions are in [Agents.md](Agents.md).

- The backend is a Java 21 Maven reactor using Spring Boot 4.1.1 and Spring Cloud
  2025.1.3. Config Server supplies service configuration; Eureka handles service
  discovery. The migration and rollout guide is in
  [Java 21 migration](docs/java21-migration.md) and
  [Spring Boot 4 dependency migration](docs/spring-boot4-migration.md).
- PostgreSQL with Flyway owns authentication, coupon, inventory, order and
  payment records. MongoDB stores catalog, cart and notification documents; product
  search uses a MongoDB text index. Redis supports token
  revocation and caching; Kafka carries domain events. Order/payment idempotency
  is persisted with their durable workflows.
- Services own authorization and validate RS256 bearer tokens against auth-service
  JWKS. The gateway forwards bearer tokens and strips caller-provided identity
  headers; it is not the authorization boundary.
- Order creation reads authoritative product prices, reserves inventory and
  coupon capacity, then completes or compensates from payment events. The flow is
  asynchronous across services rather than a cross-database transaction. Use a
  stable idempotency key only to retry the same order, payment, or refund attempt.
- Public registration assigns `ROLE_CUSTOMER`; seller access follows the seller
  application or admin promotion flows. Bootstrap admin creation requires both
  `ADMIN_EMAIL` and `ADMIN_PASSWORD`; no default admin credential is shipped.
- User and machine-identity contracts are documented in
  [Authentication](docs/authentication.md); payment/webhook contracts are below.
  Frontend design tokens and usage notes are
  in the [design system](docs/design-system.md).

For frontend hot reload, run the Angular dev server on the host while the backend stack is up:

```bash
cd frontend/ecommerce-app
npm ci
VITE_API_PROXY_TARGET=http://localhost:8080 npm run dev
```

It opens on <http://localhost:5174>, next to the Compose frontend on 5173. The
gateway accepts browser requests from these two addresses only.

The Compose frontend is intentionally the production static-server image. It
keeps the familiar <http://localhost:5173> URL, serves SPA routes through
`index.html`, and proxies API and OAuth paths to `api-gateway` inside the
Compose network.

## Security model (after the resource-server migration)

- Auth-service signs JWTs with RS256 using a keypair loaded from `.secrets/keys/`
  (mounted as Docker secrets in compose). The committed `private.pem` was deleted
  and the broken classpath-binding logic in `RsaKeyConfig` was replaced with
  `KeyManager` which reads PEMs from a configurable `Resource` URI.
- The JWT carries `sub` (user id), `email`, `roles` (already prefixed `ROLE_`),
  and `permissions` (fine-grained authorities like `orders:create`). The JWT
  header includes `kid` for rotation.
- Backend services are OAuth2 resource servers (`spring-boot-starter-oauth2-resource-server`).
  They fetch auth-service's JWKS at `${JWK_SET_URI}` and verify every request.
  The previous `X-User-Id` / `HeaderAuthenticationFilter` trust model is gone.
- The api-gateway no longer authenticates: it strips client-supplied `X-User-*`
  headers (defence-in-depth) and forwards the `Authorization: Bearer <jwt>` header
  unchanged. Rate limiting is per-IP via Bucket4j.
- Order, payment, and cart use scoped client-credentials tokens for internal
  Feign calls, including when a user is logged in. These configured services
  must fail closed on invalid configuration or token exchange failure, never
  fall back to forwarding the user's JWT.
- Refresh tokens are stored as SHA-256 hashes (`TokenHasher`) — never raw — with
  family-based reuse detection.

### Service authentication setup

| Client | Scopes | Secret environment variable |
| --- | --- | --- |
| order-service | `inventory.write coupons.read coupons.write` | `ORDER_SERVICE_CLIENT_SECRET` |
| payment-service | `orders.read` | `PAYMENT_SERVICE_CLIENT_SECRET` |
| cart-service | `coupons.read` | `CART_SERVICE_CLIENT_SECRET` |

Generate each secret independently with `openssl rand -hex 32` and populate the
blank entries in your gitignored `.env` before running Compose. Compose rejects
unset or empty client secrets; required callers also rely on application
validation to reject blank secrets and disabled or incomplete `service.auth`
configuration when launched outside Compose.

Each caller receives only its own client secret; auth-service receives all three
for its allowlist. Keep secrets out of `config-repo`, config-server's environment,
and the shared Compose environment anchor: the config endpoint is unauthenticated.
Checked-in configuration contains environment placeholders, not client secrets.

The callers set `service.auth.enabled: true`, `token-uri`, `client-id`,
`client-secret`, and space-delimited `scope`. `SERVICE_AUTH_TOKEN_URI` overrides
the local default `http://auth-service:8081/api/auth/token`. HTTP is only suitable
for an isolated local network; production requires TLS (HTTPS) for token exchange
and protected internal traffic, plus restricted access to the config endpoint.

## API and payment safety

The API is served through <http://localhost:8080>. Order creation is
`POST /api/v1/orders`; payment initiation is `POST /api/v1/payments`. Both accept
`X-Idempotency-Key` (the exact implemented header). Reuse the same stable key
only when retrying the same logical operation; generate a new key for a new
order/payment attempt.

Payment initiation is customer-only, never a service-client flow. The
authenticated customer must own the order before the backend creates a payment
at Razorpay. The browser opens Razorpay's window with
`data.payment.transactionId`, and the customer pays there by UPI, card, net
banking or wallet. Afterwards the browser sends the signed result to
`POST /api/v1/payments/{paymentId}/verify`.

A payment counts as paid only when Razorpay's API says that it captured the
money. The payment service asks when the signed result arrives, when a waiting
payment is read (`GET /api/v1/payments/{paymentId}`), when the order is
cancelled, and every five minutes for open payments of the last day. So no
public webhook is needed.

Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `.env`. Keys that start with
`rzp_test_` never move real money; in the window, pay with
a Razorpay test card such as `4100 2800 0000 1007`. Compose builds only the public key
ID into the frontend. Never give the key secret to frontend build args or
browser code. Without a key, `SandboxGateway` answers and the browser cannot pay.

Razorpay keeps its fee, also in test mode, so one test payment does not cover its
own full refund. Razorpay then answers "invalid request sent". Make another test
payment: the refund is tried again every five minutes.

The internal HMAC webhook is `POST /api/v1/payments/webhook`, signed with
`PAYMENT_WEBHOOK_SECRET` and `X-Webhook-Signature: t=<unix>,v1=<hex>`.

## Release checks

`bash scripts/smoke-release.sh` only performs bounded GET requests; it never
starts, stops, or changes services. Set `SMOKE_BASE_URL` to an absolute HTTP(S)
base URL. Defaults are `/actuator/health` and
`/v3/api-docs/swagger-config`; set `SMOKE_HEALTH_URL` and
`SMOKE_OPENAPI_URL` to override either endpoint. Both probes require HTTP 2xx.
When a gateway endpoint requires Authorization, set `SMOKE_BEARER_TOKEN`; the
smoke script sends `Authorization: Bearer …` to both probes, rejects CR/LF, and
passes the header through curl stdin rather than its argument list. It does not
print or persist the token or log configured URLs. The gateway currently checks
for a nonblank Authorization header on both default paths. The upstream API
services perform actual JWT validation for protected APIs.

```bash
make smoke-test
bash scripts/test-active-service-routes.sh
SMOKE_BASE_URL=https://your-gateway.example \
SMOKE_BEARER_TOKEN="${SMOKE_BEARER_TOKEN:?set it from your local secret source}" \
  make smoke
```

Release validation requires successful CI tests, coverage baselines, image builds,
and configured live health/OpenAPI probes. A smoke unit test verifies the probe
script; it does not establish a successful deployed smoke result. Record which
checks ran and distinguish local validation from production readiness.

### Java 21 development

Use Oracle JDK 21.0.8 and Maven 3.9.12, matching the migration's recorded local
toolchain. On macOS with multiple JDKs installed, select the JDK 21 installation
before building:

```bash
export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
export PATH="$JAVA_HOME/bin:$PATH"
java -version
./mvnw -version
```

The root Maven reactor compiles for Java 21. CI uses Temurin 21; service Docker
images compile and run on Java 21. The common library is compiled for Java 21,
so consumers must use a Java 21 runtime. Virtual threads are opt-in: the global
default is `SPRING_THREADS_VIRTUAL_ENABLED=false`; see the migration guide for
per-service controls, validation, and rollback.

### Obtaining a smoke bearer token

Smoke does not require a separate API key. On an already-running environment,
register/sign in through the frontend. The implemented login endpoint is
`POST /api/auth/token`, with an `application/x-www-form-urlencoded` body:

| Field | Value |
| --- | --- |
| `grant_type` | `password` |
| `email` | Your registered account's email |
| `password` | Your account password |

The response's `data.accessToken` is the bearer value; use the token only, without
the `Bearer ` prefix. Paste it into an interactive Bash or zsh prompt without
placing it in shell history:

```bash
# Paste data.accessToken at the hidden-input prompt, then press Enter.
read -r -s SMOKE_BEARER_TOKEN
export SMOKE_BEARER_TOKEN
SMOKE_BASE_URL=http://localhost:8080 bash scripts/smoke-release.sh
unset SMOKE_BEARER_TOKEN
```

Use `http://localhost:8080` only when your gateway is already running locally;
otherwise supply your existing deployment URL. Login is a separate manual step;
the smoke script itself remains GET-only. If the token expires, sign in again.

For deployment smoke, record the command, exit status, timestamp, and HTTP status
of both probes. Use URLs without credentials and never include the bearer token
in recorded output. A source script, mocked test, or unit-test output cannot
establish a successful live smoke result.

## What works today

- Auth: register (always `ROLE_CUSTOMER`), login (password & refresh), logout,
  change-password (authenticated), two-step login with an authenticator app and
  backup codes (offered when `LOGIN_CODE_KEY` is set), list and end logins, one mobile number per
  account, JWKS, social login (Google/GitHub when
  configured), bootstrap admin from env vars.
- Products: full catalog CRUD with seller-scoped writes; MongoDB text
  search; price-range filter; category browse.
- Inventory: order-owned, idempotent reserve/commit/release lifecycle via
  PostgreSQL row locks; low-stock detection; stock adjustments; events.
  It owns the stock: product-service copies the available units from its events,
  so the shop shows what can be sold. Sellers can only see and change their own.
- Orders: real saga — fetches authoritative price from product-service, reserves
  stock and coupon capacity, persists, emits `OrderEvent.CREATED`, listens for
  `PaymentEvent`, and commits or compensates reservations.
  An order that is not paid within 30 minutes is cancelled. Every cancel gives
  the stock and the coupon back.
  A paid order gets an invoice number (`INV-2026-000001`, new count each year in
  India time) from a database trigger. The shop prints it at `/invoice/{orderId}`.
  The shop details on it are examples in `src/pages/account/invoice.ts`; it is not
  a valid tax invoice.
  A customer can ask to return whole items for 7 days after delivery, and an admin
  accepts or refuses. Accepting refunds the item with its tax, less its part of the
  coupon, without the delivery cost. It does not change the stock.
  Each role has its own addresses: `/api/v1/orders` holds the caller's own orders,
  `/api/v1/orders/admin/**` is for admins and `/api/v1/orders/seller` shows a seller
  their own items of paid orders only. Items ordered before sellers were stored do not
  show there.
  Sellers get the item price less the shop's share (10%, stored with each item),
  payable 8 days after delivery. At `/admin/payouts` an admin starts a payout, which
  reserves the amount, sends the money at the bank and saves the reference, or cancels.
  The shop sends no money itself. Taxes on it are not covered.
- Activity log: roles and permissions, blocked accounts, seller and product approvals,
  prices, coupons, payouts, returns and refunds leave an entry with who did it. Each
  service saves it together with the change and shows it at `…/admin/activity` with the
  permission `audit:read`. The page `/admin/activity` puts them together. No address
  changes or deletes an entry.
- Payments: Razorpay (when `RAZORPAY_KEY_ID` is set) or `SandboxGateway`
  (deterministic dev). HMAC-signed in-house webhook (`X-Webhook-Signature`).
  Idempotency keys for create + refund; amount and currency are sourced from the
  authoritative order rather than trusted from the browser.
  When an order is cancelled, its open payment is cancelled too, or its
  money is refunded. Interrupted cancels and refunds are tried again.
- Notifications: Mongo-persisted; consumer for user/order/payment/inventory
  events; DLT for poison pills; owner-scoped REST API for listing and marking
  notifications read; configurable SMTP delivery.

## Repo layout

```
ecommerce-platform/
├── pom.xml                      # Java 21 Maven reactor
├── mvnw / mvnw.cmd / .mvn/       # shared Unix/Windows Maven wrapper
├── Makefile                     # one-command bring-up
├── .env.example
├── scripts/
│   └── gen-keys.sh
├── config-repo/                 # Spring Cloud Config
├── docker-compose.yml
└── services/
    ├── common/                  # shared security, generated response models, events, and Kafka utilities
    ├── api-gateway/
    ├── config-server/ and discovery-server/
    ├── auth-service/
    ├── product-service/
    ├── inventory-service/
    ├── order-service/
    ├── payment-service/
    ├── notification-service/
    ├── cart-service/
    └── coupon-service/
```
