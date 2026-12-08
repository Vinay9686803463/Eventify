from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.event import Event
from app.schemas.category import CategoryCreate, CategoryUpdate
from app.services.common import commit, conflict, not_found
from app.utils.slug import unique_slug


def _ensure_unique_name(
    db: Session,
    name: str,
    *,
    exclude_id: int | None = None,
) -> None:
    statement = select(Category.id).where(func.lower(Category.name) == name.lower())

    if exclude_id is not None:
        statement = statement.where(Category.id != exclude_id)

    if db.scalar(statement) is not None:
        raise conflict("A category with this name already exists")


def list_categories(
    db: Session,
    *,
    include_inactive: bool = False,
) -> list[Category]:
    statement = select(Category).order_by(Category.name.asc())

    if not include_inactive:
        statement = statement.where(Category.is_active.is_(True))

    return list(db.scalars(statement))


def get_category(db: Session, category_id: int) -> Category:
    category = db.get(Category, category_id)

    if category is None:
        raise not_found("Category")

    return category


def create_category(db: Session, data: CategoryCreate) -> Category:
    _ensure_unique_name(db, data.name)

    category = Category(
        name=data.name,
        slug=unique_slug(
            db,
            Category,
            data.slug or data.name,
            fallback="category",
        ),
        description=data.description,
        is_active=data.is_active,
    )

    db.add(category)
    commit(db, conflict_message="A category with this name or slug already exists")
    db.refresh(category)

    return category


def update_category(
    db: Session,
    category_id: int,
    data: CategoryUpdate,
) -> Category:
    category = get_category(db, category_id)
    changes = data.model_dump(exclude_unset=True)

    name = changes.get("name")

    if name is not None:
        _ensure_unique_name(db, name, exclude_id=category.id)
        category.name = name

    if "slug" in changes:
        slug = changes.pop("slug")

        if slug is not None:
            category.slug = unique_slug(
                db,
                Category,
                slug,
                fallback=category.name,
                exclude_id=category.id,
            )

    if "description" in changes:
        category.description = changes["description"]

    if changes.get("is_active") is not None:
        category.is_active = changes["is_active"]

    commit(db, conflict_message="A category with this name or slug already exists")
    db.refresh(category)

    return category


def delete_category(db: Session, category_id: int) -> None:
    category = get_category(db, category_id)

    referenced = db.scalar(
        select(Event.id).where(Event.category_id == category.id).limit(1)
    )

    if referenced is not None:
        # Keep historical events intact: deactivate instead of deleting.
        category.is_active = False
        commit(db, conflict_message="Could not deactivate the category")
        return

    db.delete(category)
    commit(db, conflict_message="Could not delete the category")


__all__ = [
    "create_category",
    "delete_category",
    "get_category",
    "list_categories",
    "update_category",
]
