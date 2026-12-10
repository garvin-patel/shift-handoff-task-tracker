from fastapi import APIRouter

from app.deps import CurrentUser, DbSession
from app.schemas import Insights
from app.services import reports as svc

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/insights", response_model=Insights)
def insights(db: DbSession, user: CurrentUser):
    """Live numbers for the Insights page: open work, tasks stuck across shifts, and handoff speed."""
    return svc.insights(db, user.org_id)
