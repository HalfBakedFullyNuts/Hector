"""Small data builders shared by endpoint tests (users, clinics, tokens)."""

from sqlalchemy.ext.asyncio import AsyncSession

from hector.auth.jwt import create_access_token
from hector.models.clinic import Clinic
from hector.models.clinic_staff import clinic_staff_association
from hector.models.user import User, UserRole

# Token-only users never log in, so skip slow bcrypt hashing.
UNUSABLE_PASSWORD_HASH = "!unusable"


async def make_user(db: AsyncSession, email: str, role: UserRole, **fields: object) -> User:
    """Persist and return a user that authenticates via minted tokens."""
    user = User(email=email, hashed_password=UNUSABLE_PASSWORD_HASH, role=role, **fields)
    db.add(user)
    await db.commit()
    return user


async def make_clinic(
    db: AsyncSession,
    name: str,
    *,
    staff: list[User] | None = None,
    **fields: object,
) -> Clinic:
    """Persist a clinic (approved by default) and link optional staff users."""
    values: dict[str, object] = {
        "address": "1 Test St",
        "city": "Berlin",
        "postal_code": "10115",
        "phone": "+49 30 0000000",
        "email": f"{name.lower().replace(' ', '-')}@clinic.test",
        "is_approved": True,
    }
    values.update(fields)
    clinic = Clinic(name=name, **values)
    db.add(clinic)
    await db.commit()
    for member in staff or []:
        await db.execute(
            clinic_staff_association.insert().values(user_id=member.id, clinic_id=clinic.id)
        )
    await db.commit()
    return clinic


def bearer(user: User) -> dict[str, str]:
    """Authorization header with a freshly minted access token for the user."""
    token = create_access_token(user.id, user.email, user.role.value)
    return {"Authorization": f"Bearer {token}"}
