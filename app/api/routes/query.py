"""Query endpoints for RAG Q&A."""

import time

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app.api.schemas import (
    ErrorResponse,
    EvaluationScores,
    QueryRequest,
    QueryResponse,
    SourceDocument,
)
from app.core.rag_chain import RAGChain
from app.utils.logger import get_logger

logger = get_logger(__name__)
router = APIRouter(prefix="/query", tags=["Query"])


@router.post(
    "",
    response_model=QueryResponse,
    responses={
        500: {"model": ErrorResponse, "description": "Query processing error"},
    },
    summary="Ask a question",
    description="Execute a RAG query against the indexed documents with optional sources and RAGAS evaluation.",
)
async def query_documents(request: QueryRequest) -> QueryResponse:
    """Execute a RAG query."""
    start_time = time.perf_counter()
    logger.info(f"Received query: {request.question[:100]}...")

    try:
        rag_chain = RAGChain()
        sources = None
        evaluation = None

        if request.enable_evaluation:
            result = await rag_chain.aquery_with_evaluation(
                question=request.question,
                include_sources=request.include_sources,
            )
            answer = result["answer"]
            if request.include_sources:
                sources = [SourceDocument(**s) for s in result["sources"]]
            evaluation = EvaluationScores(**result["evaluation"])
        elif request.include_sources:
            result = await rag_chain.aquery_with_sources(request.question)
            answer = result["answer"]
            sources = [SourceDocument(**s) for s in result["sources"]]
        else:
            answer = await rag_chain.aquery(request.question)

        processing_time_ms = (time.perf_counter() - start_time) * 1000

        return QueryResponse(
            question=request.question,
            answer=answer,
            sources=sources,
            processing_time_ms=round(processing_time_ms, 2),
            evaluation=evaluation,
        )
    except Exception as e:
        logger.error(f"Error processing query: {e}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"Error processing query: {str(e)}",
        )


@router.post(
    "/stream",
    summary="Stream an answer",
    description="Stream the generated RAG answer token by token.",
)
async def stream_query(request: QueryRequest) -> StreamingResponse:
    """Stream a RAG query response."""
    logger.info(f"Received streaming query: {request.question[:100]}...")

    try:
        rag_chain = RAGChain()
        return StreamingResponse(
            rag_chain.stream(request.question),
            media_type="text/plain",
        )
    except Exception as e:
        logger.error(f"Error streaming query: {e}", exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"Error streaming query: {str(e)}",
        )
