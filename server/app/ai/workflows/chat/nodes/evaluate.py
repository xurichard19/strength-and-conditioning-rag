import asyncio
import json
import logging
from time import monotonic

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import ValidationError

from app.ai.services.search import SEARCH_TIMEOUT_SECONDS, format_sources_for_prompt, new_search_query
from app.ai.workflows.chat.models import DECISION_TIMEOUT_SECONDS, decision_model
from app.ai.workflows.chat.prompts import EVALUATE_PROMPT
from app.ai.workflows.chat.state import ChatState, EvidenceReview
from app.observability import capture_failure


logger = logging.getLogger(__name__)


async def evaluate_node(state: ChatState) -> dict:
    """ retry missing evidence with a new query when time permits.
    otherwise return a warning and reserve time for the answer

    - **state**: messages, user context, sources, attempted queries, retries left and research deadline
    - **returns**: retry decision with a new query and reduced retry count, or warnings when stopping with
      incomplete evidence. skip queries already searched and preserve time for answer
      generation """
    deadline = state.get("research_deadline", float("inf"))
    time_warning = "research time budget reached; evidence may be incomplete"
    if monotonic() + DECISION_TIMEOUT_SECONDS + SEARCH_TIMEOUT_SECONDS > deadline:
        return {"retry_search": False, "warnings": [*state.get("warnings", []), time_warning]}

    try:
        review = EvidenceReview.model_validate(await decision_model(EvidenceReview).ainvoke([
            SystemMessage(content=EVALUATE_PROMPT),
            *state.get("history", []), *state["messages"],
            HumanMessage(content=json.dumps({"evidence": format_sources_for_prompt(state.get("sources", [])),
                "user_data": state.get("user_data", {}), "warnings": state.get("warnings", []),
                "attempted_queries": state["searches"]}, ensure_ascii=False)),
        ]))
    except Exception as exc:
        if not isinstance(exc, (TimeoutError, ValidationError)):
            await asyncio.to_thread(capture_failure, exc, "chat.evaluate")
        logger.warning("evidence evaluation failed error_type=%s", type(exc).__name__)
        return {"retry_search": False, "warnings": [*state.get("warnings", []), "evidence adequacy could not be checked"]}

    next_query = new_search_query(review.next_search, state["searches"])
    stop = review.sufficient or not review.gap.strip() or not next_query
    out_of_time = monotonic() + SEARCH_TIMEOUT_SECONDS > deadline

    if stop or out_of_time:
        warnings = state.get("warnings", [])
        if not review.sufficient:
            warnings = [*warnings, time_warning if out_of_time else review.gap or "no useful further search identified"]
        return {"retry_search": False, "warnings": warnings}

    return {"retry_search": True, "search": next_query, "retries_left": state["retries_left"] - 1}
