"""Lifespan startup and optional single-page-app serving from frontend_dist_dir."""

import warnings
from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from hector.app import create_app
from hector.config import Settings


@pytest.fixture
def dist_dir(tmp_path: Path) -> Path:
    """Minimal Vite-style build output."""
    (tmp_path / "index.html").write_text("<!doctype html><div id=app></div>", encoding="utf-8")
    (tmp_path / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app.js").write_text("console.log('hi')", encoding="utf-8")
    return tmp_path


@pytest.fixture
async def spa_client(dist_dir: Path) -> AsyncGenerator[AsyncClient, None]:
    app = create_app(Settings(frontend_dist_dir=str(dist_dir)))
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client


async def test_spa_serves_index_for_client_routes(spa_client: AsyncClient) -> None:
    """Root and deep client-side routes return index.html."""
    for path in ("/", "/owner/dogs", "/clinic/requests/123", "/login"):
        response = await spa_client.get(path)
        assert response.status_code == 200, path
        assert "text/html" in response.headers["content-type"]
        assert "id=app" in response.text


async def test_spa_serves_assets_and_root_files(spa_client: AsyncClient) -> None:
    """Built assets and top-level files are served as files."""
    asset = await spa_client.get("/assets/app.js")
    assert asset.status_code == 200
    assert "console.log" in asset.text

    icon = await spa_client.get("/favicon.svg")
    assert icon.status_code == 200
    assert icon.text == "<svg/>"

    missing_asset = await spa_client.get("/assets/missing.js")
    assert missing_asset.status_code == 404


async def test_spa_never_shadows_api_paths(spa_client: AsyncClient) -> None:
    """API routes keep working and unknown API paths 404 instead of returning HTML."""
    health = await spa_client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    assert (await spa_client.get("/openapi.json")).json()["info"]["title"]

    for path in (
        "/auth/unknown",
        "/dogs/nope/extra",
        "/clinics/x/y/z",
        "/requests/a/b",
        "/admin/unknown",
        "/media/missing.jpg",
        "/docs/extra",
    ):
        response = await spa_client.get(path)
        assert response.status_code == 404, path
        assert "id=app" not in response.text


async def test_spa_blocks_path_traversal(spa_client: AsyncClient, dist_dir: Path) -> None:
    """Encoded ../ cannot read files outside the dist directory."""
    (dist_dir.parent / "secret.txt").write_text("top-secret", encoding="utf-8")
    response = await spa_client.get("/..%2Fsecret.txt")
    assert "top-secret" not in response.text


async def test_spa_disabled_without_index(tmp_path: Path) -> None:
    """Missing dist dir or index.html leaves the API untouched (no catch-all)."""
    for dist in (None, str(tmp_path)):
        app = create_app(Settings(frontend_dist_dir=dist))
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            assert (await client.get("/")).status_code == 404


async def test_lifespan_runs_without_deprecated_hooks() -> None:
    """The app uses a lifespan context (no on_event) and starts/stops cleanly."""
    with warnings.catch_warnings():
        warnings.simplefilter("error", DeprecationWarning)
        app = create_app(Settings())
    assert not getattr(app.router, "on_startup", [])
    async with app.router.lifespan_context(app):
        pass
