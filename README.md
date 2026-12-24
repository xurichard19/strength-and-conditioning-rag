# Arcel: Strength & Conditioning Assistant

**React Native • Expo • FastAPI • LangGraph • OpenAI • Supabase • pgvector • Cloud Run**

Arcel builds a three-week strength and conditioning plan around your sport. Your onboarding answers and practice schedule shape each workout, down to sets, reps, weight, and rest.

Weekly refreshes add seven days of training. When your goals, equipment, or schedule change, Arcel reviews upcoming workouts and preserves completed sessions. Plan history shows what changed and why.

Ask training questions in Quick chat or Deep research. Answers can draw on your training history, 300 research papers, and live web results.

#### Table of Contents

- [Mobile App Demo](#mobile-app-demo)
- [App Infrastructure](#app-infrastructure)
- [Workout Programming Infrastructure](#workout-programming-infrastructure)
- [Chat LangGraph Workflow](#chat-langgraph-workflow)
- [Workout Programming LangGraph Workflow](#workout-programming-langgraph-workflow)
- [Database Infrastructure](#database-infrastructure)
- [Local Development Services](#local-development-services)
- [Mobile setup](mobile/README.md)
- [RevenueCat billing setup](docs/REVENUECAT.md)

---

#### Mobile App Demo

https://github.com/user-attachments/assets/ab2527a8-cb4b-4c80-9c36-a42bb7afa7e1

#### App Infrastructure

Chat streams to the app while planning runs in the background.

```mermaid
flowchart TB
    User(["Athlete"]) --> FE["React Native · Expo"]
    FE --> Edge["`Google Cloud Load Balancer
Cloud Armor`"]
    Edge --> API["`FastAPI
Cloud Run`"]
    FE -->|Sign in| Supabase[("`Supabase
Auth and Postgres`")]
    FE -->|Buy or restore| RC["RevenueCat"]
    RC -->|Webhooks| API
    API -->|Verify entitlement| RC

    Clock["Cloud Scheduler"] --> Dispatcher["`Planning dispatcher
Cloud Run`"]
    Dispatcher --> Queue["Cloud Tasks"]
    API -.->|After job commit| Queue
    Queue --> Worker["`Planning worker
Cloud Run`"]

    API -->|Chat| Workflows["`LangGraph
Chat and planning`"]
    Worker -->|Plan| Workflows
    Workflows --> OpenAI["OpenAI"]
    Workflows --> SearchServices["`Tavily
Web search`"]
    Workflows --> LangSmith["`LangSmith
Tracing`"]

    API --> Supabase
    Worker -->|Claim and publish| Supabase
    Workflows -->|pgvector search| Supabase
    Docs[("GCS documents")] --> Index["Offline indexing"]
    Index -->|pgvector| Supabase

    API --> Sentry["`Sentry
Monitoring`"]
    ci["`GitHub Actions
Deployment`"] -.- API
```

##### Workout Programming Infrastructure

Cloud Tasks delivers schedule changes and weekly refreshes to a private worker.

```mermaid
flowchart TB
    Inputs["`Onboarding and edits
Sports schedule changes`"] --> API["`FastAPI
Cloud Run`"]
    Clock["`Cloud Scheduler
Every minute`"] -->|OIDC POST /dispatch| Dispatcher["`Private dispatcher
Cloud Run`"]

    API -->|Save inputs and schedule| DB[("`Supabase
21-day plan · 7-day refresh
Jobs, calendar and history`")]
    DB -->|Calendar, status and history| API
    Dispatcher <-->|Refreshes, billing checks and recovery| DB

    API -.->|Adjust or retry after commit| Queue["`Cloud Tasks
Deduplication and retries`"]
    Dispatcher --> Queue
    Queue -->|OIDC POST /run| Access

    subgraph Worker["Private planning worker"]
        Access{"`Billing enabled and
access deferred?`"} -->|Yes| Pause["Pause schedule for billing"]
        Access -->|No| Claim["`Claim lease
Load athlete context`"]
        Claim --> Graph["Planning LangGraph"]
        Graph --> Publish["`Check lease and revision
Publish atomically`"]
    end

    Pause -->|Reason and recheck time| DB
    Claim <-->|Job and athlete context| DB
    Publish -->|Workouts, history and job status| DB
```

#### Chat LangGraph Workflow

Quick chat can refine a search once. Deep research can refine it up to three times.

```mermaid
flowchart TB
    Request["Chat request"] --> History["`Load history
Supabase`"]
    History --> Route["`GPT-6 Luna router
Reasoning off`"]

    subgraph Retrieval["Optional parallel retrieval"]
        Context["`Athlete context
Supabase`"]
        Search["`Search
pgvector or Tavily`"]
    end

    Route -->|Evidence| Search
    Route -->|Athlete data| Context
    Route -->|Neither| Generate
    Search --> Ready{"`Searched and
retries left?`"}
    Context --> Ready
    Ready -->|Yes| Evaluate["`GPT-6 Luna evidence review
Low reasoning`"]
    Evaluate -->|Refine query| Search
    Evaluate -->|Finish| Generate
    Ready -->|No| Generate
    Generate["`GPT-6 Luna streamed answer
Quick · low
Deep · medium`"]
```

#### Workout Programming LangGraph Workflow

Planning allows one follow-up search and one revision before publication.

```mermaid
flowchart TB
    Request["`Claimed job and athlete context
Initial plan, extension or adjustment`"] --> Context["`Prepare athlete inputs
Identify fixed dates and editable workouts`"]
    Context --> Prepare["`GPT-6 Luna · low reasoning
Choose query and providers`"]
    Prepare --> Search["`Search pgvector or Tavily
Run both in parallel if selected`"]
    Search --> Evaluate["`GPT-6 Luna · low reasoning
Enough evidence?`"]
    Evaluate -->|One search retry| Search
    Evaluate -->|Yes| Generate["`GPT-6 Luna · low reasoning
Draft structured proposal`"]
    Generate --> Validate["`Check dates and coverage
Validate prescriptions
Preserve protected workouts`"]
    Validate -->|One repair with feedback| Generate
    Validate -->|Valid| Plan["`Return validated proposal
Worker publishes outside the graph`"]
    Evaluate -->|Insufficient evidence or timeout| Fail["`Raise error
No publication`"]
    Validate -->|Invalid proposal or timeout| Fail
```

#### Database Infrastructure

Supabase stores training data and powers hybrid search with pgvector and BM25.[^chroma]

```mermaid
erDiagram
    direction LR

    AUTH_USERS ||--|| PROFILES : owns
    PROFILES ||--o| ONBOARDING_RESPONSES : fills
    BILLING_ENTITLEMENTS }o--|| PROFILES : cover
    PROFILES ||--o| PLANNING_SCHEDULES : sets

    CONVERSATIONS }o--|| PROFILES : "owned by"
    PROFILES ||--o{ MESSAGES : owns
    CONVERSATIONS ||--o{ MESSAGES : contains

    REPLAN_JOBS }o--|| PROFILES : "run for"
    REPLAN_JOBS }o--o| PLANNING_CHANGES : publish
    PROFILES ||--o{ PLANNING_CHANGES : records
    PLANNING_CHANGES ||--o{ PLANNING_CHANGE_WORKOUTS : lists
    PROFILES ||--o{ PLANNING_CHANGE_WORKOUTS : owns

    PROFILES ||--o{ SPORTS_WORKOUTS : schedules
    WORKOUTS }o--|| PROFILES : "planned for"
    WORKOUTS }o--|| PLANNING_CHANGES : "created by"
    WORKOUTS ||--o{ PLANNING_CHANGE_WORKOUTS : "appear in"
    WORKOUTS ||--o{ EXERCISES : contains
    EXERCISES ||--o{ EXERCISE_SETS : contains

    RESEARCH_COLLECTIONS ||--o{ RESEARCH_CHUNKS : contains

    AUTH_USERS {
        uuid id PK
    }

    PROFILES {
        uuid id PK,FK
        text email
        text display_name
        text timezone
        timestamptz last_active_at
        timestamptz created_at
        timestamptz updated_at
    }

    BILLING_ENTITLEMENTS {
        uuid user_id PK,FK
        text environment PK
        text entitlement_key PK
        text product_id
        text store
        text period_type
        boolean active
        timestamptz expires_at
        timestamptz grace_expires_at
        boolean will_renew
        timestamptz verified_at
        bigint sync_revision
        timestamptz outage_access_until
        timestamptz verification_retry_at
        timestamptz updated_at
    }

    ONBOARDING_RESPONSES {
        uuid user_id PK,FK
        jsonb answers
        timestamptz completed_at
        timestamptz created_at
        timestamptz updated_at
    }

    PLANNING_SCHEDULES {
        uuid user_id PK,FK
        integer horizon_days
        integer refresh_interval_days
        date horizon_end
        timestamptz next_refresh_at
        text billing_pause_reason
        timestamptz billing_recheck_at
        uuid billing_wake_token
        bigint revision
        timestamptz created_at
        timestamptz updated_at
    }

    PLANNING_CHANGES {
        uuid id PK
        uuid user_id FK
        bigint revision
        text kind
        text status
        text reason
        date effective_from
        date effective_through
        date horizon_end_before
        date horizon_end_after
        timestamptz created_at
    }

    WORKOUTS {
        uuid id PK
        uuid user_id FK
        uuid created_by_change_id FK
        date scheduled_date
        text name
        text status
        text notes
        timestamptz started_at
        timestamptz completed_at
        timestamptz skipped_at
        timestamptz superseded_at
        timestamptz created_at
        timestamptz updated_at
    }

    EXERCISES {
        uuid id PK
        uuid workout_id FK
        integer order_index
        text name
        boolean reps_per_side
        text weight_unit
        text distance_unit
        text notes
        timestamptz created_at
        timestamptz updated_at
    }

    EXERCISE_SETS {
        uuid id PK
        uuid exercise_id FK
        integer order_index
        integer planned_reps
        numeric planned_weight
        numeric planned_distance
        integer planned_duration_seconds
        numeric planned_rpe
        integer planned_rest_seconds
        text planned_notes
        integer actual_reps
        numeric actual_weight
        numeric actual_distance
        integer actual_duration_seconds
        numeric actual_rpe
        text result_status
        text result_notes
        timestamptz completed_at
        timestamptz created_at
        timestamptz updated_at
    }

    PLANNING_CHANGE_WORKOUTS {
        uuid change_id PK,FK
        uuid workout_id PK,FK
        uuid user_id FK
        text side
    }

    REPLAN_JOBS {
        uuid id PK
        uuid user_id FK
        text kind
        text status
        text reason
        text deduplication_key
        date effective_from
        date effective_through
        timestamptz scheduled_for
        timestamptz available_at
        integer attempts
        bigint expected_revision
        uuid delivery_token
        timestamptz dispatched_at
        smallint dispatch_recoveries
        date claimed_on
        uuid lease_token
        timestamptz lease_expires_at
        uuid change_id FK
        text error
        timestamptz completed_at
        timestamptz created_at
        timestamptz updated_at
    }

    SPORTS_WORKOUTS {
        uuid id PK
        uuid user_id FK
        text sport
        date scheduled_date
        time start_time
        integer planned_duration_minutes
        text intensity
        text status
        text notes
        timestamptz completed_at
        timestamptz cancelled_at
        timestamptz created_at
        timestamptz updated_at
    }

    CONVERSATIONS {
        uuid id PK
        uuid user_id FK
        text title
        timestamptz created_at
    }

    MESSAGES {
        uuid id PK
        uuid user_id FK
        uuid conversation_id FK
        text role
        text content
        timestamptz created_at
    }

    RESEARCH_COLLECTIONS {
        text name PK
        text embedding_model
        text embedding_revision
    }

    RESEARCH_CHUNKS {
        text collection PK,FK
        uuid id PK
        text content
        jsonb metadata
        vector(384) embedding
        jsonb sparse
    }
```

---

### Local development services

build api image from /
>> docker build -f server/Dockerfile -t arcel-backend .

run api server from /
>> docker compose up --build api

index new or updated research passages from /
>> docker compose run --build --rm index

install mobile dependencies from /mobile
>> npm ci

run mobile dev client from /mobile
>> npx expo start --dev-client --port 8081

build and install ios release on a device from /mobile
>> npx expo run:ios --configuration Release --device

run web client from /client
>> npm run dev

[^chroma]: Arcel's Chroma Cloud integration was sunsetted on December 22, 2026.
