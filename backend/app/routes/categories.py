from fastapi import APIRouter, Depends, status

from app.core.api_responses import (
    CONFLICT,
    FORBIDDEN,
    NOT_FOUND,
    RATE_LIMITED,
    UNAUTHORIZED,
    VALIDATION,
    merge,
)
from app.core.dependencies import AdminUser, DatabaseSession, OptionalUser
from app.core.rate_limit import rate_limit_api
from app.models.user import UserRole
from app.schemas.category import (
    CategoryCreate,
    CategoryResponse,
    CategoryUpdate,
)
from app.services import category_service
from app.services.common import forbidden, not_found

router = APIRouter(prefix="/categories", tags=["Categories"])


def _is_admin(user) -> bool:
    return user is not None and user.role == UserRole.ADMIN.value


@router.get(
    "",
    response_model=list[CategoryResponse],
    summary="List event categories",
    description="Public callers only see active categories.",
)
def list_categories(
    db: DatabaseSession,
    user: OptionalUser,
    include_inactive: bool = False,
):
    if include_inactive and not _is_admin(user):
        raise forbidden("Only administrators can list inactive categories")

    return category_service.list_categories(
        db,
        include_inactive=include_inactive,
    )


@router.get(
    "/{category_id}",
    response_model=CategoryResponse,
    summary="Get a category",
    responses=merge(NOT_FOUND),
)
def get_category(
    category_id: int,
    db: DatabaseSession,
    user: OptionalUser,
):
    category = category_service.get_category(db, category_id)

    if not category.is_active and not _is_admin(user):
        raise not_found("Category")

    return category


@router.post(
    "",
    response_model=CategoryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a category",
    dependencies=[Depends(rate_limit_api)],
    description="Administrators manage the category catalogue.",
    responses=merge(
        UNAUTHORIZED,
        FORBIDDEN,
        CONFLICT,
        VALIDATION,
        RATE_LIMITED,
    ),
)
def create_category(
    data: CategoryCreate,
    db: DatabaseSession,
    user: AdminUser,
):
    return category_service.create_category(db, data)


@router.patch(
    "/{category_id}",
    response_model=CategoryResponse,
    summary="Update a category",
    dependencies=[Depends(rate_limit_api)],
    responses=merge(
        UNAUTHORIZED,
        FORBIDDEN,
        NOT_FOUND,
        CONFLICT,
        VALIDATION,
        RATE_LIMITED,
    ),
)
def update_category(
    category_id: int,
    data: CategoryUpdate,
    db: DatabaseSession,
    user: AdminUser,
):
    return category_service.update_category(db, category_id, data)


@router.delete(
    "/{category_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete or deactivate a category",
    dependencies=[Depends(rate_limit_api)],
    description=(
        "Unused categories are deleted. Categories referenced by events are "
        "deactivated so historical events keep their category."
    ),
    responses=merge(
        UNAUTHORIZED,
        FORBIDDEN,
        NOT_FOUND,
        CONFLICT,
        RATE_LIMITED,
    ),
)
def delete_category(
    category_id: int,
    db: DatabaseSession,
    user: AdminUser,
):
    category_service.delete_category(db, category_id)
