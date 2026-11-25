"""REST endpoints for owner-scoped recurring tasks."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_current_user_id, require_csrf
from app.database.connection import get_db
from app.exceptions.recurrence_exceptions import (
    RecurrenceConflictError,
    RecurrenceNotFoundError,
    RecurrenceValidationError,
)
from app.exceptions.task_exceptions import TaskNotFoundError
from app.schemas.recurrence import (
    RecurrenceCreate,
    RecurrenceOccurrenceResponse,
    RecurrenceResponse,
    RecurrenceUpdate,
)
from app.services.recurrence_service import recurrence_service


logger = logging.getLogger(__name__)


router = APIRouter(
    tags=["Recurrences"],
    dependencies=[Depends(require_csrf)],
)


@router.post("/api/recurrences/generate-due")
async def generate_due_now(
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    """Manually run due rules for the current owner (idempotent)."""
    rules = await recurrence_service.list_recurrences(
        session=session, user_id=user_id, include_inactive=False, limit=100
    )
    generated = 0
    for rule in rules:
        if rule.pause_until and rule.pause_until > datetime.now(timezone.utc):
            continue
        if rule.next_generation_at and rule.next_generation_at > datetime.now(timezone.utc):
            continue
        generated += len(await recurrence_service.generate_due(session, rule))
    return {"generated": generated}


@router.post("/api/recurrences/{recurrence_id}/generate")
async def generate_rule_now(
    recurrence_id: int,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    rule = await recurrence_service.get_recurrence(session, user_id, recurrence_id)
    tasks = await recurrence_service.generate_due(session, rule)
    return {"generated": len(tasks)}


@router.post("/api/recurrences/{recurrence_id}/pause")
async def pause_recurrence(
    recurrence_id: int,
    pause_until: datetime | None = None,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    rule = await recurrence_service.get_recurrence(session, user_id, recurrence_id)
    rule.is_active = False
    rule.pause_until = pause_until
    rule.next_generation_at = None
    await session.commit()
    await session.refresh(rule)
    return RecurrenceResponse.model_validate(rule)


@router.post("/api/recurrences/{recurrence_id}/resume", response_model=RecurrenceResponse)
async def resume_recurrence(
    recurrence_id: int,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    rule = await recurrence_service.get_recurrence(session, user_id, recurrence_id)
    rule.is_active = True
    rule.pause_until = None
    rule.next_generation_at = datetime.now(timezone.utc)
    await session.commit()
    await session.refresh(rule)
    return rule


@router.post("/api/recurrences/{recurrence_id}/skip")
async def skip_next_occurrence(
    recurrence_id: int,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    from datetime import timedelta
    from app.services.recurrence_service import iter_occurrence_dates
    rule = await recurrence_service.get_recurrence(session, user_id, recurrence_id)
    next_date = next(iter_occurrence_dates(rule, rule.last_generated_date, rule.start_date + timedelta(days=3660), limit=1), None)
    if next_date is None:
        raise _validation_error(ValueError("No upcoming occurrence can be skipped."))
    rule.last_generated_date = next_date
    rule.next_generation_at = datetime.now(timezone.utc)
    await session.commit()
    return {"skipped_date": next_date}


@router.post("/api/recurrences/{recurrence_id}/duplicate", response_model=RecurrenceResponse, status_code=status.HTTP_201_CREATED)
async def duplicate_recurrence(
    recurrence_id: int,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    source = await recurrence_service.get_recurrence(session, user_id, recurrence_id)
    return await recurrence_service.create_standalone(session, user_id, {
        "title": source.title or "Recurring task copy", "notes": source.notes,
        "priority": source.priority, "frequency": source.frequency,
        "interval": source.interval, "weekdays": source.weekdays,
        "start_date": source.start_date, "end_date": source.end_date,
        "timezone": source.timezone, "anchor_time": source.anchor_time,
        "end_after": source.end_after,
        "reminder_offset_minutes": source.reminder_offset_minutes,
    })


@router.post(
    "/api/recurrences",
    response_model=RecurrenceResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_standalone_recurrence(
    payload: RecurrenceCreate,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    """Create a recurrence template without requiring an existing task."""
    try:
        return await recurrence_service.create_standalone(
            session=session,
            user_id=user_id,
            values=payload.model_dump(),
        )
    except RecurrenceValidationError as error:
        raise _validation_error(error) from error
    except Exception as error:
        logger.exception("Unexpected error while creating a recurrence template.")
        raise HTTPException(status_code=500, detail="Unable to create recurrence.") from error


def _task_not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Task not found.",
    )


def _recurrence_not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Recurrence not found.",
    )


def _validation_error(error: Exception) -> HTTPException:
    logger.warning("Invalid recurrence request: %s", error)

    return HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=str(error),
    )


def _conflict(error: Exception) -> HTTPException:
    logger.warning("Recurrence conflict: %s", error)

    return HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail=str(error),
    )


@router.post(
    "/api/tasks/{task_id}/recurrence",
    response_model=RecurrenceResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_recurrence(
    task_id: int,
    payload: RecurrenceCreate,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    """Create a recurrence rule for an owned, open task."""

    try:
        return await recurrence_service.create_recurrence(
            session=session,
            user_id=user_id,
            task_id=task_id,
            frequency=payload.frequency,
            interval=payload.interval,
            weekdays=payload.weekdays,
            start_date=payload.start_date,
            end_date=payload.end_date,
            timezone_name=payload.timezone,
        )

    except TaskNotFoundError as error:
        raise _task_not_found() from error

    except RecurrenceValidationError as error:
        raise _validation_error(error) from error

    except RecurrenceConflictError as error:
        raise _conflict(error) from error

    except Exception as error:
        logger.exception("Unexpected error while creating a recurrence.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to create recurrence.",
        ) from error


@router.get(
    "/api/tasks/{task_id}/recurrence",
    response_model=RecurrenceResponse,
)
async def get_task_recurrence(
    task_id: int,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    """Return the recurrence rule for one owned task."""

    try:
        rule = await recurrence_service.get_for_task(
            session=session,
            user_id=user_id,
            task_id=task_id,
        )

        if rule is None:
            raise _recurrence_not_found()

        return rule

    except HTTPException:
        raise

    except TaskNotFoundError as error:
        raise _task_not_found() from error

    except Exception as error:
        logger.exception("Unexpected error while reading a recurrence.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to retrieve recurrence.",
        ) from error


@router.get(
    "/api/recurrences",
    response_model=list[RecurrenceResponse],
)
async def list_recurrences(
    task_id: int | None = Query(default=None, ge=1),
    include_inactive: bool = Query(default=True),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    """List the owner's recurrence rules."""

    try:
        return await recurrence_service.list_recurrences(
            session=session,
            user_id=user_id,
            task_id=task_id,
            include_inactive=include_inactive,
            limit=limit,
            offset=offset,
        )

    except TaskNotFoundError as error:
        raise _task_not_found() from error

    except RecurrenceValidationError as error:
        raise _validation_error(error) from error

    except Exception as error:
        logger.exception("Unexpected error while listing recurrences.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to retrieve recurrences.",
        ) from error


@router.get(
    "/api/recurrences/{recurrence_id}",
    response_model=RecurrenceResponse,
)
async def get_recurrence(
    recurrence_id: int,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    """Return one owned recurrence rule."""

    try:
        return await recurrence_service.get_recurrence(
            session=session,
            user_id=user_id,
            recurrence_id=recurrence_id,
        )

    except RecurrenceNotFoundError as error:
        raise _recurrence_not_found() from error

    except Exception as error:
        logger.exception("Unexpected error while reading a recurrence.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to retrieve recurrence.",
        ) from error


@router.patch(
    "/api/recurrences/{recurrence_id}",
    response_model=RecurrenceResponse,
)
async def update_recurrence(
    recurrence_id: int,
    payload: RecurrenceUpdate,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    """Update an owned recurrence rule."""

    changes = payload.model_dump(exclude_unset=True)

    try:
        return await recurrence_service.update_recurrence(
            session=session,
            user_id=user_id,
            recurrence_id=recurrence_id,
            changes=changes,
        )

    except RecurrenceNotFoundError as error:
        raise _recurrence_not_found() from error

    except RecurrenceValidationError as error:
        raise _validation_error(error) from error

    except Exception as error:
        logger.exception("Unexpected error while updating a recurrence.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to update recurrence.",
        ) from error


@router.delete(
    "/api/recurrences/{recurrence_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def deactivate_recurrence(
    recurrence_id: int,
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    """Stop future generation while preserving the rule and history."""

    try:
        await recurrence_service.deactivate_recurrence(
            session=session,
            user_id=user_id,
            recurrence_id=recurrence_id,
        )

    except RecurrenceNotFoundError as error:
        raise _recurrence_not_found() from error

    except Exception as error:
        logger.exception("Unexpected error while deactivating a recurrence.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to deactivate recurrence.",
        ) from error

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/api/recurrences/{recurrence_id}/occurrences",
    response_model=list[RecurrenceOccurrenceResponse],
)
async def list_occurrences(
    recurrence_id: int,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user_id: int = Depends(get_current_user_id),
    session: AsyncSession = Depends(get_db),
):
    """List generated occurrence links for one owned recurrence."""

    try:
        return await recurrence_service.list_occurrences(
            session=session,
            user_id=user_id,
            recurrence_id=recurrence_id,
            limit=limit,
            offset=offset,
        )

    except RecurrenceNotFoundError as error:
        raise _recurrence_not_found() from error

    except RecurrenceValidationError as error:
        raise _validation_error(error) from error

    except Exception as error:
        logger.exception("Unexpected error while listing occurrences.")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to retrieve occurrences.",
        ) from error
