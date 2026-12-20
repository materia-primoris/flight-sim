# flight-sim

A small browser flight game (take-off, in-flight maneuvers, landing) used as a
training project for software development, CI/CD and Kubernetes (minikube).

Design: see `architecture-design.md`.

## Layout

- `game-web/`    TypeScript game. `src/sim` is the pure flight model (no DOM).
- `scores-api/`  Go REST service for the leaderboard (not started yet).

## Game controls

Space = throttle, Down arrow = nose up, Up arrow = nose down (joystick style),
Left/Right = bank + turn.

## Develop (game-web)

    cd game-web
    npm install -D typescript vitest   # first time only
    npm test                           # unit tests for the flight model
    npm run typecheck
