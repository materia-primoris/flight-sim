# Flight Sim: Architecture Design (Phase 1)

Status: draft v1. Decisions marked DECISION can be changed before phase 2 starts.

## 1. Goal

A browser-based first-person flight game: take off from a runway, fly, and land. Ground is a grid. Controls: Space = throttle, Up/Down = pitch, Left/Right = roll + yaw. Scores are saved to a small backend and shown on a leaderboard. The whole stack runs in minikube and is built and deployed through CI/CD (GitHub Actions + Argo CD).

The backend exists mainly so the Kubernetes and CI/CD phases cover a real stateful service, config, secrets and service-to-service routing.

## 2. System overview

```mermaid
flowchart LR
  user([Browser]) -->|HTTP| ing[Ingress nginx<br/>flightsim.local]
  ing -->|/| web[game-web<br/>nginx + static bundle]
  ing -->|/api| api[scores-api<br/>Go REST]
  api -->|SQL| pg[(Postgres<br/>StatefulSet + PVC)]
  subgraph minikube namespace: flightsim
    ing
    web
    api
    pg
  end
  gh[GitHub Actions] -->|push image| ghcr[(GHCR)]
  gh -->|commit new tag| gitops[(gitops repo)]
  argo[Argo CD in minikube] -->|watch + sync| gitops
  argo -->|apply| ing
  ghcr -->|pull| web
  ghcr -->|pull| api
```

The game runs entirely in the browser. nginx only serves static files. The only runtime call to the backend is posting a score at the end of a flight and fetching the leaderboard. Ingress serves both from one origin, so there is no CORS to configure.

## 3. Components

### 3.1 game-web
- TypeScript, Three.js, built with Vite. Output is a static bundle served by unprivileged nginx.
- Code split into two layers:
  - sim: pure TypeScript, no DOM or Three.js imports. Holds the flight model and game state machine. Fully unit-testable in CI.
  - render and input: Three.js scene (grid ground, runway, horizon, camera), HUD, keyboard handling. Reads sim state each frame.
- Fixed-timestep simulation (60 Hz) decoupled from render frame rate, so physics is deterministic and testable.

### 3.2 scores-api
- Go, standard library router plus pgx for Postgres.
- Stateless, so it can scale horizontally.
- Runs schema migrations at startup (embedded SQL, guarded by a Postgres advisory lock). DECISION: simple for a training project; a Kubernetes Job is the production-style alternative.
- 12-factor config from env vars: DATABASE_URL, PORT, LOG_LEVEL.
- Endpoints: see section 5.

### 3.3 Postgres
- Official image, single replica StatefulSet with a PersistentVolumeClaim (minikube default storage class).
- Credentials in a Kubernetes Secret created locally, never committed.

### 3.4 Deferred: telemetry worker
Not in v1. A Redis queue plus a worker that aggregates flight stats is a good extension once phases 2 and 3 are done.

## 4. Flight model and game states

### 4.1 Simplified physics (arcade, not realistic)
State: position (x, y, z), speed along the nose, pitch, roll, yaw (heading), vertical speed.

Per fixed step dt:
- Throttle: while Space is held, thrust accelerates the plane. Otherwise drag slows it (drag grows with speed squared).
- Pitch: Up/Down arrows change pitch rate toward a target, with smoothing, clamped to about +/-60 degrees.
- Roll + yaw: Left/Right set a roll target (clamped to about +/-60 degrees). Heading changes in proportion to sin(roll), so banking turns the plane. Roll returns to level when the key is released.
- Lift: proportional to speed squared. Below stall speed lift collapses and the nose drops.
- Gravity: constant downward acceleration, offset by lift. Above rotation speed, pulling up climbs.
- Ground: when altitude is 0 and not airborne, the plane rolls on the runway (pitch locked near 0, no roll or yaw until rotation speed).
- Velocity is derived from speed and orientation, so nose-up climbs and nose-down dives.

All constants (thrust, drag, stall speed, rotation speed, max rates) live in one config object so they can be tuned without code changes.

### 4.2 Game state machine

PARKED -> TAKEOFF_ROLL -> AIRBORNE -> APPROACH -> TOUCHDOWN -> LANDED
Any airborne state -> CRASHED (see conditions below).

- PARKED: on runway at speed 0. Space starts the roll.
- TAKEOFF_ROLL: accelerating on the ground. Reaching rotation speed with pitch up lifts off.
- AIRBORNE: free flight. Stall below stall speed.
- APPROACH: airborne and descending toward the runway (below an altitude threshold).
- TOUCHDOWN: altitude reaches 0. Judged once, at this moment.
- LANDED: touchdown was acceptable and the plane slows to a stop. Score computed.
- CRASHED: any of the below.

Touchdown acceptance (tunable): vertical speed under 3 m/s, pitch within about 0 to 12 degrees, roll under 5 degrees, forward speed under a max landing speed, and position inside runway bounds. Failing any of these is a crash. Touching ground outside the runway at any speed above a low threshold is also a crash.

Score: based on vertical speed, centerline offset and total flight time. Crashes record outcome = crashed and a score of 0.

## 5. API contract (v1)

Base path: /api/v1. JSON over HTTP.

POST /api/v1/scores
Request: { "player_name": "string (1-16 chars)", "flight_time_s": number, "vertical_speed_mps": number, "landing_score": integer 0-1000, "outcome": "landed" | "crashed" }
Response 201: the created record including id and created_at.
Errors: 400 with { "error": "message" } on validation failure.

GET /api/v1/scores?limit=10
Response 200: array of records ordered by landing_score descending, then created_at. limit is capped (max 100, default 10).

GET /healthz  - liveness, always 200 if the process is up.
GET /readyz   - readiness, 200 only if the database is reachable.

Security note: scores come from the client, so they can be forged. Server-side range validation is included; real anti-cheat (server-side replay validation) is out of scope.

## 6. Data model

Table scores:
- id: bigserial primary key
- player_name: varchar(16) not null
- flight_time_s: real not null, check >= 0
- vertical_speed_mps: real not null
- landing_score: integer not null, check between 0 and 1000
- outcome: text not null, check in ('landed', 'crashed')
- created_at: timestamptz not null default now()

Index on (landing_score desc, created_at) for the leaderboard query.

## 7. Kubernetes mapping

Namespace: flightsim

- game-web: Deployment (2 replicas), Service (ClusterIP :80). Image from GHCR.
- scores-api: Deployment (2 replicas), Service (ClusterIP :8080). Liveness /healthz, readiness /readyz. Env from ConfigMap and Secret.
- postgres: StatefulSet (1 replica) with volumeClaimTemplate, headless Service.
- ConfigMap: non-secret config (PORT, LOG_LEVEL, DB host and name).
- Secret: POSTGRES_PASSWORD and DATABASE_URL, created out-of-band (kubectl create secret) for v1. DECISION: Sealed Secrets or External Secrets is a possible later exercise.
- Ingress (nginx ingress controller): host flightsim.local, path /api to scores-api, path / to game-web.
- NetworkPolicy (later exercise): only scores-api may reach Postgres.
- Hardening applied to every workload: runAsNonRoot, readOnlyRootFilesystem where possible, drop all capabilities, resource requests and limits.

Packaging: DECISION: Kustomize (base plus overlays/local). It is natively supported by Argo CD and CI can bump the image tag with `kustomize edit set image`. Helm can be a later exercise.

## 8. Repositories

1. flight-sim (app repo)
   - game-web/ (Vite app, src/sim for the pure physics module, Dockerfile)
   - scores-api/ (Go module, migrations/, Dockerfile)
   - docker-compose.yml (local dev: web, api, postgres)
   - .github/workflows/ (CI)
2. flight-sim-gitops (deploy repo)
   - base/ (all manifests)
   - overlays/local/ (minikube specifics, image tags)
   - argocd/application.yaml

## 9. CI/CD preview (phase 3)

- On pull request: lint, unit tests (sim module and Go), build images (no push), image vulnerability scan.
- On merge to main: build and push images to GHCR tagged with the git SHA, then commit the new tag to the gitops repo.
- Argo CD (running in minikube) detects the commit and syncs. Rollback is a git revert or an Argo CD rollback.
- CI never talks to the cluster, because GitHub runners cannot reach a local minikube.

## 10. Build order for phase 2

1. Repo skeleton, and sim module with unit tests (no graphics).
2. game-web rendering, input and HUD, playable locally with Vite.
3. scores-api and Postgres, tested with docker compose.
4. Wire the game to the API (submit score, show leaderboard).
5. Dockerfiles (multi-stage, non-root), full docker compose run.
6. Kubernetes manifests, deployed to minikube by hand.
7. Convert manifests to Kustomize base and overlay.

## 11. Open decisions

- Player identity: free-text name only (v1), no authentication.
- Single runway and fixed world, no terrain or obstacles.
- Mobile and touch controls are out of scope.
