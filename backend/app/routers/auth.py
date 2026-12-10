import hashlib
import secrets
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app import mailer
from app.config import settings
from app.deps import DbSession
from app.models import Organization, PasswordResetToken, User
from app.schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    ResetPasswordRequest,
    SignupRequest,
    Token,
    UserCreate,
    UserOut,
)
from app.security import create_access_token, hash_password, verify_password
from app.services.common import utcnow

router = APIRouter(prefix="/auth", tags=["auth"])


def _email_taken(db: Session, email: str) -> bool:
    return db.scalar(select(User.id).where(func.lower(User.email) == email.lower())) is not None


def create_user(db: Session, data: UserCreate, role: str, org_id: int) -> User:
    """Add a staff member to an organization (used by POST /users)."""
    email = data.email.lower()
    if _email_taken(db, email):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")
    user = User(
        org_id=org_id,
        name=data.name.strip(),
        email=email,
        password_hash=hash_password(data.password),
        role=role,
        department=data.department,
        usual_shift=data.usual_shift.value if data.usual_shift else None,
    )
    db.add(user)
    db.commit()
    return user


def _token_for(user: User) -> Token:
    return Token(access_token=create_access_token(user.id), user=UserOut.model_validate(user))


def _authenticate(db: Session, email: str, password: str) -> Token:
    user = db.scalar(select(User).where(func.lower(User.email) == email.lower()))
    if user is None or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return _token_for(user)


@router.post("/signup", response_model=Token, status_code=status.HTTP_201_CREATED)
def signup(data: SignupRequest, db: DbSession):
    """A new customer signs up: creates their organization and its first supervisor, then logs them in.

    Their staff are added afterwards with POST /users. Each organization only ever sees its own data.
    """
    if _email_taken(db, data.email):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists. Try signing in.")
    org = Organization(name=data.organization_name)
    db.add(org)
    db.flush()
    user = User(
        org_id=org.id,
        name=data.name,
        email=data.email.lower(),
        password_hash=hash_password(data.password),
        role="supervisor",
    )
    db.add(user)
    db.commit()
    return _token_for(user)


@router.post("/login", response_model=Token)
def login(data: LoginRequest, db: DbSession):
    """JSON login for the frontend."""
    return _authenticate(db, data.email, data.password)


@router.post("/token", response_model=Token)
def token(form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession):
    """Form login (OAuth2 password flow) used by the Swagger "Authorize" button. Username = email."""
    return _authenticate(db, form.username, form.password)


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
def forgot_password(data: ForgotPasswordRequest, db: DbSession, background: BackgroundTasks):
    """Email a one-time link to reset the password.

    Always answers the same way, whether or not the email has an account, so nobody can use
    this to find out who works where.
    """
    user = db.scalar(select(User).where(func.lower(User.email) == data.email.lower()))
    if user is not None:
        raw = secrets.token_urlsafe(32)
        db.add(PasswordResetToken(
            user_id=user.id,
            token_hash=_hash_token(raw),
            expires_at=utcnow() + timedelta(minutes=settings.password_reset_minutes),
        ))
        db.commit()
        link = f"{settings.app_url.rstrip('/')}/#/reset-password?token={raw}"
        background.add_task(
            mailer.send_email,
            user.email,
            "Reset your Shift Handoff password",
            f"Hi {user.name.split()[0]},\n\n"
            f"Someone asked to reset the password for your Shift Handoff account at {user.organization_name}.\n"
            f"To choose a new password, open this link within {settings.password_reset_minutes} minutes:\n\n"
            f"{link}\n\n"
            "If you didn't ask for this, you can ignore this email. Your password won't change.\n",
        )
    return {"detail": "If that email has an account, we've sent a link to reset the password."}


@router.post("/reset-password", response_model=Token)
def reset_password(data: ResetPasswordRequest, db: DbSession):
    """Set a new password with the link from the email, then log in. Each link works once."""
    record = db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == _hash_token(data.token)).with_for_update()
    )
    now = utcnow()
    expires = record.expires_at if record else None
    if expires is not None and expires.tzinfo is None:  # SQLite (tests) drops the time zone
        expires = expires.replace(tzinfo=now.tzinfo)
    if record is None or record.used_at is not None or expires <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This reset link is invalid or has expired. Ask for a new one.",
        )
    user = record.user
    user.password_hash = hash_password(data.new_password)
    # Use up this link and any other open links for the same person.
    db.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
        .values(used_at=now)
    )
    db.commit()
    return _token_for(user)
