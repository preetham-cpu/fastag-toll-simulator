# FASTag Toll Plaza Simulator

A dark-mode operations dashboard and local toll-plaza simulation built with Java 17+, Spring Boot 3, Spring Data JPA, H2, STOMP over WebSocket, and a responsive HTML/CSS/JavaScript frontend. The seeded records and mock wallet are demonstration data only and do not connect to NHAI, NPCI, banks, or payment networks.

## Run

Install Java 17 or newer and Maven, then run from the project directory:

```powershell
mvn spring-boot:run
```

Open [http://localhost:8080](http://localhost:8080). The simulator seeds 60 vehicles on an empty database and starts four toll lanes automatically. H2 data is stored in `./data/fasttag`; the database console is available at `/h2-console` (JDBC URL `jdbc:h2:file:./data/fasttag`, user `sa`, blank password).

## Controls and API

- `GET /api/health`, `/api/dashboard`, `/api/lanes`, `/api/transactions`, `/api/vehicles`
- `POST /api/simulation/toggle` with `{"running":true|false}`; omit the body to toggle
- `POST /api/simulation/speed/1`, `/2`, or `/5`
- `POST /api/simulation/spawn` with optional `{"rfidTag":"FASTAG..."}` (empty object chooses a random vehicle)
- `POST /api/simulation/scenario/rush_hour|blacklisted_truck|network_timeout|vip_convoy`
- `POST /api/lanes/{laneId}/override` with `{"open":true|false}`
- `POST /api/vehicles/{rfidTag}/recharge` with `{"amount":200}`
- STOMP WebSocket endpoint `/ws/simulation`, topic `/topic/simulation`

The **DEMO MODE** switch runs a browser-side fallback when enabled; the fallback also activates automatically if the WebSocket is unavailable. All simulated transactions and wallet adjustments are local mock activity.
