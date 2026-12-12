"""Clinic approval gating and request listing visibility (adversarial review fixes)."""

from datetime import UTC, date, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from factories import bearer, make_clinic, make_user
from hector.models.clinic import Clinic
from hector.models.dog_profile import BloodType, DogProfile, DogSex
from hector.models.donation_request import BloodDonationRequest
from hector.models.user import User, UserRole
from hector.services.geo import bounding_box, distance_km

BERLIN = (52.5200, 13.4050)


def _clinic_payload(name: str) -> dict[str, object]:
    return {
        "name": name,
        "address": "1 Main St",
        "city": "Berlin",
        "postal_code": "10115",
        "phone": "+49 30 1234567",
        "email": f"{name.lower().replace(' ', '-')}@clinic.com",
    }


def _request_payload() -> dict[str, object]:
    return {
        "blood_type_needed": "DEA_1_1_NEGATIVE",
        "volume_ml": 450,
        "urgency": "URGENT",
        "patient_info": "Gating test patient",
        "needed_by_date": (datetime.now(UTC) + timedelta(days=3)).isoformat(),
    }


async def _add_request(db: AsyncSession, clinic: Clinic, staff: User, info: str) -> None:
    db.add(
        BloodDonationRequest(
            clinic_id=clinic.id,
            created_by_user_id=staff.id,
            blood_type_needed=None,
            volume_ml=250,
            urgency="URGENT",
            status="OPEN",
            patient_info=info,
            needed_by_date=datetime.now(UTC) + timedelta(days=2),
        )
    )
    await db.commit()


def _infos(response_json: list[dict]) -> list[str]:
    return sorted(item["patient_info"] for item in response_json)


# --- POST /clinics: one active clinic per staff member ---------------------------------


async def test_second_clinic_submission_is_409(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Staff with an active (even pending) clinic cannot create another one."""
    staff = await make_user(db_session, "dup-staff@example.com", UserRole.CLINIC_STAFF)

    first = await async_client.post(
        "/clinics", json=_clinic_payload("First Vet"), headers=bearer(staff)
    )
    second = await async_client.post(
        "/clinics", json=_clinic_payload("Second Vet"), headers=bearer(staff)
    )

    assert first.status_code == 201
    assert second.status_code == 409
    assert second.json()["detail"] == "You already have an active clinic profile"
    names = (await db_session.scalars(select(Clinic.name))).all()
    assert names == ["First Vet"]


async def test_staff_can_register_again_after_rejection(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """A rejected (inactive) clinic does not block a corrected new registration."""
    staff = await make_user(db_session, "retry-staff@example.com", UserRole.CLINIC_STAFF)
    await make_clinic(db_session, "Rejected Vet", is_approved=False, is_active=False, staff=[staff])

    response = await async_client.post(
        "/clinics", json=_clinic_payload("Corrected Vet"), headers=bearer(staff)
    )

    assert response.status_code == 201


# --- GET /clinics: admin review queue ordering ----------------------------------------


async def test_admin_clinic_list_puts_pending_first(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Pending clinics sort before approved ones for admins, even across pages."""
    for name in ("Alpha Approved", "Beta Approved", "Gamma Approved"):
        await make_clinic(db_session, name, is_approved=True)
    await make_clinic(db_session, "Zulu Pending", is_approved=False)
    admin = await make_user(db_session, "queue-admin@example.com", UserRole.ADMIN)

    page = await async_client.get("/clinics", params={"limit": 2}, headers=bearer(admin))
    public = await async_client.get("/clinics", params={"limit": 2})

    assert [c["name"] for c in page.json()] == ["Zulu Pending", "Alpha Approved"]
    assert [c["name"] for c in public.json()] == ["Alpha Approved", "Beta Approved"]


# --- POST /requests: approved clinics only --------------------------------------------


async def test_pending_clinic_cannot_post_requests(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Staff of an unapproved clinic get a clear 403."""
    staff = await make_user(db_session, "pending-poster@example.com", UserRole.CLINIC_STAFF)
    await make_clinic(db_session, "Waiting Vet", is_approved=False, staff=[staff])

    response = await async_client.post("/requests", json=_request_payload(), headers=bearer(staff))

    assert response.status_code == 403
    assert response.json()["detail"] == (
        "Your clinic must be approved by an administrator before posting requests"
    )


async def test_rejected_clinic_cannot_post_requests(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Approved-then-rejected (inactive) clinics are blocked too."""
    staff = await make_user(db_session, "rejected-poster@example.com", UserRole.CLINIC_STAFF)
    await make_clinic(db_session, "Gone Vet", is_approved=True, is_active=False, staff=[staff])

    response = await async_client.post("/requests", json=_request_payload(), headers=bearer(staff))

    assert response.status_code == 403


async def test_request_uses_the_approved_active_clinic(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """With an old rejected clinic plus a new approved one, the approved one posts."""
    staff = await make_user(db_session, "multi-poster@example.com", UserRole.CLINIC_STAFF)
    await make_clinic(db_session, "Old Vet", is_approved=False, is_active=False, staff=[staff])
    approved = await make_clinic(db_session, "New Vet", is_approved=True, staff=[staff])

    response = await async_client.post("/requests", json=_request_payload(), headers=bearer(staff))

    assert response.status_code == 201, response.text
    assert response.json()["clinic_id"] == str(approved.id)


# --- GET /requests and /requests/compatible: hide unapproved clinics ------------------


async def _seed_visibility(db: AsyncSession) -> User:
    staff = await make_user(db, "vis-staff@example.com", UserRole.CLINIC_STAFF)
    approved = await make_clinic(db, "Shown Vet", is_approved=True)
    pending = await make_clinic(db, "Pending Vet", is_approved=False)
    rejected = await make_clinic(db, "Rejected Vet", is_approved=False, is_active=False)
    await _add_request(db, approved, staff, "visible")
    await _add_request(db, pending, staff, "from-pending")
    await _add_request(db, rejected, staff, "from-rejected")
    return staff


async def test_public_listing_hides_unapproved_and_rejected_clinics(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """GET /requests only returns requests from approved, active clinics."""
    await _seed_visibility(db_session)

    response = await async_client.get("/requests")

    assert response.status_code == 200
    assert _infos(response.json()) == ["visible"]


async def test_compatible_listing_hides_unapproved_and_rejected_clinics(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """GET /requests/compatible applies the same clinic visibility rule."""
    await _seed_visibility(db_session)
    owner = await make_user(db_session, "vis-owner@example.com", UserRole.DOG_OWNER)
    dog = DogProfile(
        owner_id=owner.id,
        name="Donor",
        breed="Labrador",
        date_of_birth=date.today() - timedelta(days=4 * 365),
        weight_kg=30.0,
        sex=DogSex.MALE,
        blood_type=BloodType.DEA_1_1_NEGATIVE,
        is_active=True,
    )
    db_session.add(dog)
    await db_session.commit()

    response = await async_client.get(
        "/requests/compatible", params={"dog_id": str(dog.id)}, headers=bearer(owner)
    )

    assert response.status_code == 200, response.text
    assert _infos(response.json()) == ["visible"]


# --- GET /requests filters: city, radius, blood_type length ---------------------------


async def test_city_filter_is_case_insensitive(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """city=berlin matches a clinic stored as Berlin."""
    staff = await make_user(db_session, "city-staff@example.com", UserRole.CLINIC_STAFF)
    await _add_request(db_session, await make_clinic(db_session, "Cap Vet"), staff, "berlin-req")
    munich = await make_clinic(db_session, "Mun Vet", city="Munich")
    await _add_request(db_session, munich, staff, "munich-req")

    response = await async_client.get("/requests", params={"city": "  bERLIN "})

    assert _infos(response.json()) == ["berlin-req"]


def _corner_point(radius_km: float) -> tuple[float, float]:
    """A point inside the SQL bounding box but outside the exact radius."""
    lat_min, lat_max, lng_min, lng_max = bounding_box(BERLIN[0], BERLIN[1], radius_km)
    lat = BERLIN[0] + 0.95 * (lat_max - BERLIN[0])
    lng = BERLIN[1] + 0.95 * (lng_max - BERLIN[1])
    assert lat_min < lat < lat_max and lng_min < lng < lng_max
    assert distance_km(BERLIN[0], BERLIN[1], lat, lng) > radius_km
    return lat, lng


async def _seed_radius(db: AsyncSession, radius_km: float) -> None:
    staff = await make_user(db, "radius-staff@example.com", UserRole.CLINIC_STAFF)
    near = await make_clinic(db, "Near Vet", latitude=BERLIN[0] + 0.01, longitude=BERLIN[1])
    corner_lat, corner_lng = _corner_point(radius_km)
    corner = await make_clinic(db, "Corner Vet", latitude=corner_lat, longitude=corner_lng)
    far_city = await make_clinic(
        db, "Other City Vet", city="Potsdam", latitude=BERLIN[0], longitude=BERLIN[1] + 0.02
    )
    await _add_request(db, near, staff, "near")
    await _add_request(db, corner, staff, "corner")
    await _add_request(db, far_city, staff, "potsdam")


async def test_max_distance_is_exact_for_every_sort(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """Bounding-box corners outside the radius are dropped in distance, urgency, and date sort."""
    radius = 20.0
    await _seed_radius(db_session, radius)
    base = {"lat": BERLIN[0], "lng": BERLIN[1], "max_distance_km": radius}

    for sort in (None, "distance", "urgency", "date"):
        params = {**base, **({"sort": sort} if sort else {})}
        response = await async_client.get("/requests", params=params)
        assert response.status_code == 200, response.text
        body = response.json()
        assert _infos(body) == ["near", "potsdam"], sort
        assert all(item["distance_km"] <= radius for item in body), sort


async def test_city_and_max_distance_combine(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """city no longer disables the radius filter; both apply together."""
    radius = 20.0
    await _seed_radius(db_session, radius)

    response = await async_client.get(
        "/requests",
        params={"city": "berlin", "lat": BERLIN[0], "lng": BERLIN[1], "max_distance_km": radius},
    )

    assert _infos(response.json()) == ["near"]


async def test_radius_paging_happens_after_exact_filter(
    async_client: AsyncClient, db_session: AsyncSession
) -> None:
    """With urgency sort plus radius, limit/offset count only in-radius rows."""
    radius = 20.0
    await _seed_radius(db_session, radius)
    base = {"lat": BERLIN[0], "lng": BERLIN[1], "max_distance_km": radius, "sort": "urgency"}

    first = (await async_client.get("/requests", params={**base, "limit": 1})).json()
    second = (await async_client.get("/requests", params={**base, "limit": 1, "offset": 1})).json()

    assert len(first) == 1 and len(second) == 1
    assert _infos(first + second) == ["near", "potsdam"]


async def test_blood_type_query_is_length_capped(async_client: AsyncClient) -> None:
    """Oversized blood_type values fail fast with 422."""
    response = await async_client.get("/requests", params={"blood_type": "A" * 201})
    assert response.status_code == 422
