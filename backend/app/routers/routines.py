from fastapi import APIRouter, Response, status

from app.deps import CurrentUser, DbSession, Supervisor
from app.schemas import RoutineCreate, RoutineOut, RoutineUpdate
from app.services import routines as svc

router = APIRouter(prefix="/routines", tags=["routines"])


@router.get("", response_model=list[RoutineOut])
def list_routines(db: DbSession, user: CurrentUser):
    """Repeating tasks, grouped by shift (Morning, Evening, Night, then any others)."""
    return [RoutineOut.model_validate(r) for r in svc.list_routines(db, user.org_id)]


@router.post("", response_model=RoutineOut, status_code=status.HTTP_201_CREATED)
def create_routine(data: RoutineCreate, db: DbSession, user: Supervisor):
    """Supervisor only. From the next matching shift on, a task is created each time it starts."""
    return RoutineOut.model_validate(svc.create_routine(db, data, user))


@router.patch("/{routine_id}", response_model=RoutineOut)
def update_routine(routine_id: int, data: RoutineUpdate, db: DbSession, user: Supervisor):
    """Supervisor only. Send `active: false` to pause a routine without deleting it."""
    return RoutineOut.model_validate(svc.update_routine(db, routine_id, data, user))


@router.delete("/{routine_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_routine(routine_id: int, db: DbSession, user: Supervisor):
    """Supervisor only. Tasks it already created are kept."""
    svc.delete_routine(db, user.org_id, routine_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
