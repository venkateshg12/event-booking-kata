# Documentation

Start with the architecture, then the decisions.

| File                               | What is in it                                              |
| ---------------------------------- | ---------------------------------------------------------- |
| [architecture.md](architecture.md) | How the code is organised and the rules each layer follows |
| [decisions.md](decisions.md)       | Design decisions and business rules                        |
| [design.md](design.md)             | Look, layout, screens, popups and toasts                   |
| [tracker.md](tracker.md)           | What is built and what is next                             |
| [test-report.md](test-report.md)   | Test and coverage numbers, and what is not covered         |
| [adr/](adr/)                       | One record per major engineering decision                  |

## Backend

| File                                                     | What is in it                                               |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| [backend/overview.md](backend/overview.md)               | How rate limiting, caching and background jobs fit together |
| [backend/authentication.md](backend/authentication.md)   | Sign-up, login, sessions, password reset, Google            |
| [backend/rate-limiting.md](backend/rate-limiting.md)     | Limits and the algorithm                                    |
| [backend/caching.md](backend/caching.md)                 | What is cached and how it is invalidated                    |
| [backend/background-jobs.md](backend/background-jobs.md) | Outbox, queues and email                                    |
| [backend/notifications.md](backend/notifications.md)     | The in-app bell                                             |

## Frontend

| File                                                                 | What is in it                              |
| -------------------------------------------------------------------- | ------------------------------------------ |
| [frontend/architecture.md](frontend/architecture.md)                 | Stack, folders, naming and import rules    |
| [frontend/routing-and-auth.md](frontend/routing-and-auth.md)         | Routes, guards and the session             |
| [frontend/data-layer.md](frontend/data-layer.md)                     | API client, queries, errors and pagination |
| [frontend/pages-and-components.md](frontend/pages-and-components.md) | What each screen is made of                |
| [frontend/build-plan.md](frontend/build-plan.md)                     | Build order and testing                    |
