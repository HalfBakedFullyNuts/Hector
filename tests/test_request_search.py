"""Search, filter, and sort on GET /requests (T-1006)."""

from datetime import UTC, datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from factories import make_clinic, make_user
from hector.models.donation_request import BloodDonationRequest
from hector.models.user import UserRole

NOW = datetime.now(UTC)
BERLIN = (52.5200, 13.4050)
HAMBURG = (53.5511, 9.9937)


@pytest.fixture
async def seeded(db_session: AsyncSession) -> dict[str, datetime]:
    """Two clinics and four OPEN requests with distinct text, types, urgency, and dates."""
    staff = await make_user(db_session, "search-staff@example.com", UserRole.CLINIC_STAFF)
    alpha = await make_clinic(
        db_session, "Alpha Vet", city="Berlin", latitude=BERLIN[0], longitude=BERLIN[1]
    )
    beta = await make_clinic(
        db_session, "Beta Animal Care", city="Hamburg", latitude=HAMBURG[0], longitude=HAMBURG[1]
    )
    dates = {
        "rex": NOW + timedelta(days=4),
        "bella": NOW + timedelta(days=1),
        "max": NOW + timedelta(days=2),
        "luna": NOW + timedelta(days=3),
    }
    rows = [
        ("rex", alpha, "DEA_1_1_NEGATIVE", "ROUTINE", "Rex, 100% surgery case"),
        ("bella", alpha, "DEA_1_1_POSITIVE", "URGENT", "Bella needs transfusion"),
        ("max", beta, "DEA_4_POSITIVE", "CRITICAL", "Max hit by car"),
        ("luna", beta, None, "ROUTINE", None),
    ]
    for key, clinic, blood_type, urgency, info in rows:
        db_session.add(
            BloodDonationRequest(
                clinic_id=clinic.id,
                created_by_user_id=staff.id,
                blood_type_needed=blood_type,
                volume_ml=250,
                urgency=urgency,
                status="OPEN",
                patient_info=info,
                needed_by_date=dates[key],
            )
        )
    await db_session.commit()
    return dates


def _patients(response_json: list[dict]) -> list[str]:
    """Short patient keys in response order ('luna' has no patient info)."""
    return [(r["patient_info"] or "luna").split()[0].strip(",").lower() for r in response_json]


async def _get(client: AsyncClient, **params: object) -> list[str]:
    response = await client.get("/requests", params=params)
    assert response.status_code == 200, response.text
    return _patients(response.json())


@pytest.mark.usefixtures("seeded")
async def test_q_matches_patient_info_clinic_name_and_city(async_client: AsyncClient) -> None:
    """q is a case-insensitive substring match across three fields."""
    assert await _get(async_client, q="TRANSFUSION") == ["bella"]
    assert sorted(await _get(async_client, q="beta animal")) == ["luna", "max"]
    assert sorted(await _get(async_client, q="berl")) == ["bella", "rex"]
    assert await _get(async_client, q="nothing-matches") == []


@pytest.mark.usefixtures("seeded")
async def test_q_treats_wildcards_literally(async_client: AsyncClient) -> None:
    """% and _ in the search text are not SQL wildcards."""
    assert await _get(async_client, q="100%") == ["rex"]
    assert await _get(async_client, q="%") == ["rex"]
    assert await _get(async_client, q="_") == []


@pytest.mark.usefixtures("seeded")
async def test_blood_type_single_and_multiple(async_client: AsyncClient) -> None:
    """blood_type accepts one value or a comma-separated list."""
    assert await _get(async_client, blood_type="DEA_1_1_NEGATIVE") == ["rex"]
    multi = await _get(async_client, blood_type="DEA_1_1_NEGATIVE, dea_4_positive")
    assert sorted(multi) == ["max", "rex"]


@pytest.mark.usefixtures("seeded")
async def test_blood_type_invalid_value_is_422(async_client: AsyncClient) -> None:
    """Any unknown blood type in the list fails validation."""
    response = await async_client.get(
        "/requests", params={"blood_type": "DEA_1_1_NEGATIVE,NOT_A_TYPE"}
    )
    assert response.status_code == 422
    assert "NOT_A_TYPE" in response.json()["detail"]


async def test_needed_before_and_after(
    async_client: AsyncClient, seeded: dict[str, datetime]
) -> None:
    """Date bounds are inclusive and combinable."""
    cutoff = seeded["max"].isoformat()
    assert sorted(await _get(async_client, needed_before=cutoff)) == ["bella", "max"]
    assert sorted(await _get(async_client, needed_after=cutoff)) == ["luna", "max", "rex"]
    window = await _get(
        async_client,
        needed_after=seeded["max"].isoformat(),
        needed_before=seeded["luna"].isoformat(),
    )
    assert sorted(window) == ["luna", "max"]


async def test_needed_before_accepts_naive_datetime(
    async_client: AsyncClient, seeded: dict[str, datetime]
) -> None:
    """Naive datetimes are read as UTC instead of erroring."""
    naive = (seeded["bella"] + timedelta(hours=1)).replace(tzinfo=None).isoformat()
    assert await _get(async_client, needed_before=naive) == ["bella"]


@pytest.mark.usefixtures("seeded")
async def test_sort_orders(async_client: AsyncClient) -> None:
    """Default and urgency sorts rank by urgency then date; date sort is soonest first."""
    by_urgency = ["max", "bella", "luna", "rex"]
    assert await _get(async_client) == by_urgency
    assert await _get(async_client, sort="urgency") == by_urgency
    assert await _get(async_client, sort="date") == ["bella", "max", "luna", "rex"]
    # Distance without coordinates falls back to the default order
    assert await _get(async_client, sort="distance") == by_urgency


@pytest.mark.usefixtures("seeded")
async def test_sort_with_coordinates(async_client: AsyncClient) -> None:
    """With lat/lng, distance is the default; other sorts still attach distance."""
    near_hamburg = {"lat": HAMBURG[0], "lng": HAMBURG[1]}

    default = (await async_client.get("/requests", params=near_hamburg)).json()
    assert _patients(default)[:2] == ["max", "luna"]
    assert [r["distance_km"] for r in default] == sorted(r["distance_km"] for r in default)

    by_date = (await async_client.get("/requests", params={**near_hamburg, "sort": "date"})).json()
    assert _patients(by_date) == ["bella", "max", "luna", "rex"]
    assert all(r["distance_km"] is not None for r in by_date)


async def test_invalid_sort_is_422(async_client: AsyncClient, db_session: AsyncSession) -> None:
    """Only the documented sort keys are accepted."""
    response = await async_client.get("/requests", params={"sort": "popularity"})
    assert response.status_code == 422
