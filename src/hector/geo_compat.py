"""Geo-aware listing helpers for donation requests (T-1004)."""

from hector.models.donation_request import BloodDonationRequest
from hector.schemas.donation_request import DonationRequestWithDistance
from hector.services.geo import distance_km

GEO_WINDOW_LIMIT = 500


def build_geo_page(
    requests: list[BloodDonationRequest],
    lat: float,
    lng: float,
    limit: int,
    offset: int,
    *,
    max_distance_km: float | None = None,
    sort_by_distance: bool = True,
) -> list[DonationRequestWithDistance]:
    """Attach distances, apply the exact radius, optionally sort nearest-first, and paginate.

    Requests whose clinic has no coordinates are dropped when sorting by distance or
    filtering by radius (their distance is unknown); otherwise they keep a null distance.
    Input order is preserved when sort_by_distance is False.
    """
    scored: list[tuple[float, DonationRequestWithDistance]] = []
    for req in requests:
        clinic = req.clinic
        assert clinic is not None, "request must carry its clinic"
        item = DonationRequestWithDistance.model_validate(req)

        if clinic.latitude is None or clinic.longitude is None:
            if sort_by_distance or max_distance_km is not None:
                continue
            scored.append((float("inf"), item))
            continue

        exact = distance_km(lat, lng, clinic.latitude, clinic.longitude)
        if max_distance_km is not None and exact > max_distance_km:
            continue
        item.distance_km = round(exact, 1)
        scored.append((exact, item))

    if sort_by_distance:
        scored.sort(key=lambda pair: pair[0])  # stable: SQL order breaks ties
    return [item for _, item in scored[offset : offset + limit]]
