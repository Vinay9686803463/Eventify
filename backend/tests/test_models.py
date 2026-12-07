import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.models.user import User, UserRole


def _user(**overrides) -> User:
    values = {
        "full_name": "Constraint User",
        "email": "constraint@example.com",
        "password_hash": "scrypt:fake-hash",
    }
    values.update(overrides)

    return User(**values)


def test_user_defaults_to_customer_role_and_uuid(db_session):
    user = _user()
    db_session.add(user)
    db_session.commit()

    assert user.role == UserRole.CUSTOMER.value
    assert user.is_active is True
    assert user.id is not None
    assert user.created_at is not None
    assert user.updated_at is not None


def test_database_rejects_invalid_role(db_session):
    db_session.add(_user(role="attendee"))

    with pytest.raises(IntegrityError):
        db_session.commit()

    db_session.rollback()


def test_database_rejects_non_normalized_email(db_session):
    db_session.add(_user(email="NotNormalized@Example.com"))

    with pytest.raises(IntegrityError):
        db_session.commit()

    db_session.rollback()


def test_database_rejects_duplicate_email(db_session):
    db_session.add(_user(email="duplicate@example.com"))
    db_session.commit()

    db_session.add(
        _user(
            email="duplicate@example.com",
            full_name="Another User",
        )
    )

    with pytest.raises(IntegrityError):
        db_session.commit()

    db_session.rollback()


def test_timestamp_columns_are_timezone_aware():
    assert User.__table__.c.created_at.type.timezone is True
    assert User.__table__.c.updated_at.type.timezone is True


def test_user_can_be_loaded_by_normalized_email(db_session):
    db_session.add(_user(email="lookup@example.com"))
    db_session.commit()

    user = db_session.scalar(select(User).where(User.email == "lookup@example.com"))

    assert user is not None
    assert user.email == "lookup@example.com"
