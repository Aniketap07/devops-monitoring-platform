import pytest
from app.main import app
from app.dependencies.auth import get_current_user
from app.models.user import User

@pytest.fixture(autouse=True)
def override_auth():
    admin_user = User(
        id=1,
        username="admin",
        email="admin@devopshub.local",
        full_name="System Administrator",
        role="admin",
        is_active=True,
    )
    app.dependency_overrides[get_current_user] = lambda: admin_user
    yield
    app.dependency_overrides.clear()
