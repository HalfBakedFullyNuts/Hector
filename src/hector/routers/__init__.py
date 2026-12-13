"""Router registration."""

from fastapi import APIRouter

from . import admin, auth, clinics, dogs, donation_requests, donation_responses, health


def get_router() -> APIRouter:
    """Aggregate sub-routers into a single router."""

    router = APIRouter()
    router.include_router(health.router)
    router.include_router(auth.router)
    router.include_router(dogs.router)
    router.include_router(clinics.router)
    # Register donation_responses before donation_requests so static paths like
    # /requests/my-responses resolve before /requests/{request_id}.
    router.include_router(donation_responses.router)
    router.include_router(donation_requests.router)
    router.include_router(admin.router)
    return router


__all__ = ["get_router"]
