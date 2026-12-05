# RAG Q&A System

A production-ready **Retrieval-Augmented Generation (RAG)** question-answering application built with **FastAPI**, **LangChain**, **Qdrant Cloud**, **OpenAI**, and **RAGAS**, complete with a web UI, Docker containerization, and CI/CD deployment to **Amazon ECS Express Mode**.

---

## Features

- **Document Ingestion:** Upload `.pdf`, `.txt`, and `.csv` files; automatically parsed, split into overlapping chunks, embedded with OpenAI (`text-embedding-3-small`), and indexed in Qdrant Cloud.
- **Grounded Q&A:** Retrieves the top matching document chunks and generates answers strictly from retrieved context.
- **Source Transparency:** Optionally returns retrieved context excerpts and document metadata with every answer.
- **Real-Time Streaming:** Token-by-token streaming responses via `POST /query/stream`.
- **RAGAS Evaluation:** Optional on-demand evaluation measuring **faithfulness** and **answer relevancy**.
- **LangSmith Tracing:** Built-in observability support via environment variables.
- **Built-in Web UI & API Docs:** Clean browser interface at `/` plus interactive Swagger UI at `/docs`.
- **CI/CD Ready:** Automated Docker build/smoke-test CI (`ci.yml`) and AWS ECR + ECS Express Mode deployment (`deploy.yml`).

---

## Architecture

```text
Upload:  File (PDF/TXT/CSV) ──► DocumentProcessor (load + chunk) ──► OpenAI Embeddings ──► Qdrant Cloud

Query:   Question ──► Qdrant Retriever (top-k chunks)
                           │
                           ▼
         RAG Prompt (context + question) ──► OpenAI LLM ──► Answer (+ Sources)
                           │
                           ▼  (optional: enable_evaluation=true)
         RAGAS Evaluator ──► Faithfulness & Answer Relevancy scores
```

---

## Project Structure

```text
.
├── app/
│   ├── main.py                    # FastAPI app entry point, CORS, static UI mount
│   ├── config.py                  # Pydantic settings loaded from .env
│   ├── api/
│   │   ├── schemas.py             # Request/response Pydantic models
│   │   └── routes/
│   │       ├── health.py          # /health and /health/ready endpoints
│   │       ├── documents.py       # /documents/upload, /info, /collection endpoints
│   │       └── query.py           # /query and /query/stream endpoints
│   ├── core/
│   │   ├── document_processor.py  # PDF/TXT/CSV loaders & RecursiveCharacterTextSplitter
│   │   ├── embeddings.py          # OpenAIEmbeddings wrapper
│   │   ├── vector_store.py        # Qdrant Cloud client & retriever service
│   │   ├── rag_chain.py           # LangChain LCEL RAG pipeline
│   │   └── ragas_evaluator.py     # RAGAS faithfulness & answer relevancy evaluator
│   └── utils/
│       └── logger.py              # Application logging configuration
├── static/
│   ├── index.html                 # Web UI
│   ├── styles.css                 # UI styling
│   └── app.js                     # Frontend API integration
├── .github/workflows/
│   ├── ci.yml                     # Docker build & smoke-test pipeline
│   └── deploy.yml                 # Build, push to ECR & deploy to ECS Express Mode
├── Dockerfile                     # Multi-stage production Python 3.13 container
└── requirement.txt                # Python dependencies
```

---

## Local Setup

### 1. Prerequisites
- Python 3.12+ (or 3.13)
- An **OpenAI API key**
- A **Qdrant Cloud** cluster URL and API key
- *(Optional)* A **LangSmith** API key for tracing

### 2. Create virtual environment & install dependencies

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirement.txt
```

### 3. Configure environment variables

Create a `.env` file in the project root:

```env
# Required
OPENAI_API_KEY=your-openai-api-key
QDRANT_URL=https://your-cluster-url.qdrant.io
QDRANT_API_KEY=your-qdrant-api-key

# Optional overrides (defaults shown)
COLLECTION_NAME=rag_documents
EMBEDDING_MODEL=text-embedding-3-small
LLM_MODEL=gpt-6.1-terra
LLM_TEMPERATURE=1.0
CHUNK_SIZE=1000
CHUNK_OVERLAP=200
RETRIEVAL_K=4
LOG_LEVEL=INFO

# Optional LangSmith tracing
LANGSMITH_TRACING=false
LANGSMITH_API_KEY=your-langsmith-api-key
LANGSMITH_PROJECT=rag-qa-production
LANGSMITH_ENDPOINT=https://api.smith.langchain.com
```

### 4. Run the application

```powershell
uvicorn app.main:app --reload
```

- **Web UI:** http://127.0.0.1:8000
- **Swagger API Docs:** http://127.0.0.1:8000/docs
- **ReDoc:** http://127.0.0.1:8000/redoc

---

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/` | Serves the Web UI |
| `GET` | `/health` | Basic liveness check |
| `GET` | `/health/ready` | Readiness check (verifies Qdrant connectivity) |
| `POST` | `/documents/upload` | Upload and index a `.pdf`, `.txt`, or `.csv` file (`multipart/form-data`) |
| `GET` | `/documents/info` | Get Qdrant collection name, chunk count, and status |
| `DELETE` | `/documents/collection` | Delete all indexed documents in the collection |
| `POST` | `/query` | Ask a question (supports `include_sources` and `enable_evaluation`) |
| `POST` | `/query/stream` | Stream an answer token by token |

### Example Query Request (`POST /query`)

```json
{
  "question": "What is this document about?",
  "include_sources": true,
  "enable_evaluation": true
}
```

---

## Running with Docker

```bash
docker build -t rag-qa-system .
docker run -p 8000:8000 --env-file .env rag-qa-system
```

---

## CI/CD & AWS Deployment

Two GitHub Actions workflows are included in `.github/workflows/`:

1. **`ci.yml`** — Runs on pushes and pull requests to `main`. Builds the Docker image with Buildx caching and runs a container smoke test verifying `app.main:app` loads cleanly.
2. **`deploy.yml`** — Runs on pushes to `main` (or manual `workflow_dispatch`). Builds and pushes the image to **Amazon ECR**, then deploys it to **Amazon ECS Express Mode** (`ap-southeast-2`) on port `8000` with `/health` checks.

### Required GitHub Repository Secrets

| Secret | Description |
| --- | --- |
| `AWS_ACCESS_KEY_ID` | IAM access key with ECR & ECS Express Mode permissions |
| `AWS_SECRET_ACCESS_KEY` | IAM secret access key |
| `ECS_EXECUTION_ROLE_ARN` | ARN for `ecsTaskExecutionRole` |
| `ECS_INFRASTRUCTURE_ROLE_ARN` | ARN for `ecsInfrastructureRoleForExpressServices` |
| `OPENAI_API_KEY` | OpenAI API key |
| `QDRANT_URL` | Qdrant Cloud cluster URL |
| `QDRANT_API_KEY` | Qdrant Cloud API key |
| `LANGSMITH_API_KEY` | LangSmith API key |
