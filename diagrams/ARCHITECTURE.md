# MedSync architecture

These diagrams are written in Mermaid, so GitHub renders them directly. Put this file at `docs/ARCHITECTURE.md`.

> These diagrams were drawn from the README, the seed files and the project docs, not from the live schema or code. Anything marked "assumed" needs checking against the code before you rely on it.

## Contents

1. [System architecture](#system-architecture)
2. [Database (ER diagram)](#database-er-diagram)
3. [Writing a prescription](#key-flow-writing-a-prescription)
4. [Dispensing a prescription](#key-flow-dispensing-a-prescription)
5. [Sign-up and login](#key-flow-sign-up-and-login)
6. [Adherence-risk pipeline](#adherence-risk-pipeline)
7. [Lifecycles (state diagrams)](#lifecycles-state-diagrams)
8. [Trust boundaries and threats](#trust-boundaries-and-threats)
9. [Deployment](#deployment)

## System architecture

```mermaid
flowchart TB
  U["Browser<br/>patient, doctor, pharmacy, admin"] <--> FE["React + Vite frontend<br/>hosted on Vercel"]
  FE <-->|"REST /api, JWT"| API

  subgraph API["Express 5 API (Node.js)"]
    direction LR
    R["Routes +<br/>controllers"] --> A["Auth +<br/>role checks"] --> S["Services<br/>business rules"]
    J["Jobs and ML<br/>reminders, adherence risk"]
  end

  S <--> DB[("MySQL 8<br/>Azure Database")]
  S <--> BLOB["Azure Blob Storage<br/>attachments"]
  J --> DB
  J --> MAIL["SMTP email<br/>nodemailer"]
  J --> SMS["Twilio SMS<br/>optional"]
```

Notes:
- Attachments fall back to a local folder when Azure Blob Storage is not configured.
- Email and SMS are optional. Reminders and notices always appear inside the app.

## Database (ER diagram)

```mermaid
erDiagram
  USERS ||--o| DOCTORS : has
  USERS ||--o| PATIENTS : has
  USERS ||--o{ PHARMACY_STAFF : is
  PHARMACIES ||--o{ PHARMACY_STAFF : employs
  PHARMACIES ||--o{ MEDICINE_BATCHES : stocks
  MEDICINES ||--o{ MEDICINE_BATCHES : in
  MEDICINES ||--o{ MEDICINE_INTERACTIONS : pairs
  DOCTORS ||--o{ PRESCRIPTIONS : writes
  PATIENTS ||--o{ PRESCRIPTIONS : receives
  PRESCRIPTIONS ||--o{ PRESCRIPTION_ITEMS : contains
  MEDICINES ||--o{ PRESCRIPTION_ITEMS : prescribed
  PRESCRIPTION_ITEMS ||--o{ REMINDERS : generates
  DOCTORS ||--o{ APPOINTMENTS : attends
  PATIENTS ||--o{ APPOINTMENTS : books
  PRESCRIPTIONS ||--o{ REFILL_REQUESTS : renewed_by
  PATIENTS ||--o{ REFILL_REQUESTS : requests
  USERS ||--o{ NOTIFICATIONS : gets
  USERS ||--o{ AUDIT_LOGS : performs
  PATIENTS ||--o{ PATIENT_RISK : scored
  RISK_MODELS ||--o{ PATIENT_RISK : produces

  USERS {
    int id PK
    string name
    string email
    string role
    bool is_active
  }
  DOCTORS {
    int id PK
    int user_id FK
    string license_number
    string specialization
  }
  PATIENTS {
    int id PK
    int user_id FK
    date date_of_birth
    string gender
    string address
  }
  PHARMACIES {
    int id PK
    string name
    string address
    string phone
    string email
  }
  PHARMACY_STAFF {
    int id PK
    int user_id FK
    int pharmacy_id FK
  }
  MEDICINES {
    int id PK
    string name
  }
  MEDICINE_INTERACTIONS {
    int id PK
    int medicine_a_id FK
    int medicine_b_id FK
    string severity
  }
  MEDICINE_BATCHES {
    int id PK
    int pharmacy_id FK
    int medicine_id FK
    int quantity
    date expiry_date
  }
  PRESCRIPTIONS {
    int id PK
    int doctor_id FK
    int patient_id FK
    string status
  }
  PRESCRIPTION_ITEMS {
    int id PK
    int prescription_id FK
    int medicine_id FK
    string dosage
    string frequency
  }
  REMINDERS {
    int id PK
    int item_id FK
    datetime scheduled_at
    string status
  }
  APPOINTMENTS {
    int id PK
    int doctor_id FK
    int patient_id FK
    datetime scheduled_at
    string status
  }
  REFILL_REQUESTS {
    int id PK
    int prescription_id FK
    int patient_id FK
    string status
  }
  NOTIFICATIONS {
    int id PK
    int user_id FK
    string message
  }
  AUDIT_LOGS {
    int id PK
    int user_id FK
    string action
  }
  RISK_MODELS {
    int id PK
    datetime trained_at
  }
  PATIENT_RISK {
    int id PK
    int patient_id FK
    int model_id FK
    float score
  }
```

Tables confirmed from the seed files: `users`, `doctors`, `patients`, `pharmacies`, `medicines`, `medicine_interactions`, `medicine_batches`, `prescriptions`, `prescription_items`, `reminders`.
Tables inferred from the README features: `pharmacy_staff`, `appointments`, `refill_requests`, `notifications`, `audit_logs`, `risk_models`, `patient_risk`.
Not shown yet: prescription templates, attachments, dispense records, verification tokens, refresh tokens.

## Key flow: writing a prescription

```mermaid
sequenceDiagram
  actor D as Doctor
  participant FE as Frontend
  participant API as Express API
  participant DB as MySQL

  D->>FE: Choose patient, medicines, doses
  FE->>API: Create prescription (JWT)
  API->>API: Check doctor role, validate input
  API->>DB: Read interaction rules and patient's active prescriptions
  DB-->>API: Matches
  API-->>FE: Interaction warnings, if any
  D->>FE: Confirm
  API->>DB: Save prescription and items
  API->>DB: Generate dose reminders
  API->>DB: Write audit entry
  API-->>FE: Created
```

## Key flow: dispensing a prescription

Stock is checked and deducted in one database transaction, so stock never goes out of sync.

```mermaid
sequenceDiagram
  actor P as Pharmacy staff
  participant FE as Frontend
  participant API as Express API
  participant DB as MySQL

  P->>FE: Choose a prescription to dispense
  FE->>API: Dispense request (JWT)
  API->>API: Check pharmacy-staff role
  API->>DB: Load prescription items
  API->>DB: Begin transaction
  API->>DB: Check stock for every item (batches, expiry)
  alt Enough stock for all items
    API->>DB: Deduct quantities from batches
    API->>DB: Record the dispense and an audit entry
    API->>DB: Commit
    API-->>FE: Dispensed
  else Not enough stock
    API->>DB: Roll back
    API-->>FE: Error: insufficient stock
  end
```

Assumed: which batch is used first (for example earliest expiry) is not shown. Add it once you confirm it in the dispensing service.

## Key flow: sign-up and login

```mermaid
sequenceDiagram
  actor U as User
  participant FE as Frontend
  participant API as Express API
  participant DB as MySQL
  participant MAIL as Email service

  U->>FE: Sign up
  FE->>API: Register (creates a patient account only)
  API->>DB: Save user (unverified) with bcrypt password hash
  API->>MAIL: Send verification email
  U->>FE: Open the verification link
  FE->>API: Verify token
  API->>DB: Mark email as verified

  U->>FE: Log in
  FE->>API: Email and password
  API->>API: Login throttle check
  API->>DB: Load user, compare password hash
  API-->>FE: Access token and refresh token

  FE->>API: Request with access token
  API->>API: Check token, role and ownership
  FE->>API: Refresh when the access token expires
  API-->>FE: New access token
```

Doctor, pharmacy and admin accounts are not created by sign-up. An admin creates them.

## Adherence-risk pipeline

```mermaid
flowchart LR
  DEMO["Demo data<br/>npm run ml:seed-demo<br/>(synthetic)"] --> L

  subgraph Train["Training: admin retrain panel or npm run ml:train"]
    direction LR
    L["Dose history<br/>(reminders)"] --> F1["Build features<br/>and next-week label"]
    F1 --> T["Train logistic regression<br/>(plain JavaScript)"]
    T --> M[("risk_models")]
  end

  subgraph Score["Scoring"]
    direction LR
    L2["Recent dose history"] --> F2["Build features"]
    F2 --> P["Score and reasons<br/>(riskService)"]
    P --> PR[("patient_risk")]
    PR --> UI["Doctor Adherence risk tab<br/>ranked list, advisory only"]
  end

  M --> P
```

Notes:
- On the synthetic demo data the model scores about 0.87 AUC, the same as the simple "last week's misses" rule. See `docs/ADHERENCE_RISK.md`.
- Assumed: scoring reads recent dose history and saves to `patient_risk`. Confirm whether it runs on demand or on a schedule.
- Add the real feature names from `backend/src/ml/` to the "Build features" boxes.

## Lifecycles (state diagrams)

Use these to check that the allowed status changes in the code match the design. All statuses are assumed from the README features.

### Prescription

```mermaid
stateDiagram-v2
  [*] --> Active : doctor saves
  Active --> Cancelled : doctor cancels
  Active --> Completed : course ends
  Cancelled --> [*]
  Completed --> [*]
```

### Appointment

```mermaid
stateDiagram-v2
  [*] --> Requested : patient books
  Requested --> Confirmed : doctor confirms
  Requested --> Declined : doctor declines with a reason
  Requested --> Cancelled : patient cancels
  Confirmed --> Confirmed : doctor reschedules
  Confirmed --> Completed : doctor marks completed
  Confirmed --> Cancelled : cancelled
  Declined --> [*]
  Completed --> [*]
  Cancelled --> [*]
```

### Refill request

```mermaid
stateDiagram-v2
  [*] --> Requested : patient requests
  Requested --> Approved : doctor approves (new prescription created)
  Requested --> Declined : doctor declines with a reason
  Approved --> [*]
  Declined --> [*]
```

## Trust boundaries and threats

```mermaid
flowchart LR
  subgraph Untrusted["Untrusted: user device"]
    B["Browser<br/>token kept in sessionStorage"]
  end

  subgraph Front["Frontend host"]
    FE["React app on Vercel"]
  end

  subgraph App["Trusted: API"]
    API["Express API<br/>JWT, role and ownership checks<br/>input validation, security headers<br/>login throttle, audit log"]
  end

  subgraph Data["Trusted: data services"]
    DB[("MySQL on Azure<br/>bcrypt hashes<br/>parameterised queries")]
    BLOB["Azure Blob Storage<br/>attachments"]
  end

  subgraph Third["Third parties"]
    MAIL["SMTP email"]
    SMS["Twilio SMS"]
  end

  B -->|HTTPS| FE
  B -->|"HTTPS + JWT"| API
  API --> DB
  API --> BLOB
  API --> MAIL
  API --> SMS
```

Known limitations, from `docs/SECURITY_CHECKLIST.md`:

| Area | Limitation | Why it matters |
|---|---|---|
| Browser | Token is kept in `sessionStorage` | A cross-site scripting bug could read it |
| Login throttle | Held in memory | Resets on restart, not shared between server instances |
| Pharmacy catalog | Any pharmacy staff member can edit the shared catalog | One account can change data for every pharmacy |
| Doctor history | Single-doctor only | A patient's history from other doctors is not visible |
| Secrets | Kept in `.env` files and the host's settings | Never commit them. Rotate any secret that has appeared in a screenshot or log |

## Deployment

```mermaid
flowchart TB
  subgraph Dev["Local development"]
    VD["Vite dev server<br/>proxies /api"] --> AD["Express API on port 5001<br/>uses .env.local"]
    AD --> LDB[("Local MySQL 8")]
    TST["Tests<br/>npm test"] --> TDB[("DB_NAME_test<br/>dropped and recreated")]
  end

  subgraph Cloud["Cloud"]
    V["Vercel<br/>React build"] --> API2["Express API<br/>(host not documented)"]
    API2 --> AZ[("Azure Database for MySQL")]
    API2 --> BL["Azure Blob Storage"]
  end
```

Notes:
- `backend/.env` points at Azure. `.env.local` points at the local database.
- Never run the tests against Azure, because they drop and recreate the `<DB_NAME>_test` database.
- Assumed: where the API is hosted is not recorded in the docs, so it is left as "host not documented". Fill it in.
- Stop or delete the Azure server after the final review. Charges for MySQL 8.0 extended support start on 2027-01-01.
