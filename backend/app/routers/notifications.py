from fastapi import APIRouter, Response, status

from app.deps import CurrentUser, DbSession
from app.schemas import NotificationList, NotificationOut, NotificationSettings, UserOut
from app.services import notifications as svc

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("", response_model=NotificationList)
def list_notifications(db: DbSession, user: CurrentUser):
    """Your 30 most recent notifications, newest first, and how many are unread."""
    unread, items = svc.list_for(db, user)
    return NotificationList(unread=unread, items=[NotificationOut.model_validate(n) for n in items])


@router.post("/{notification_id}/read", response_model=NotificationOut)
def mark_read(notification_id: int, db: DbSession, user: CurrentUser):
    return NotificationOut.model_validate(svc.mark_read(db, user, notification_id))


@router.post("/read-all", status_code=status.HTTP_204_NO_CONTENT)
def mark_all_read(db: DbSession, user: CurrentUser):
    svc.mark_all_read(db, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/settings", response_model=UserOut)
def update_settings(data: NotificationSettings, db: DbSession, user: CurrentUser):
    """Turn notification emails on or off for yourself."""
    user.email_notifications = data.email_notifications
    db.commit()
    return UserOut.model_validate(user)
