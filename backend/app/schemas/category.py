from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.utils.slug import slugify


def _normalise_slug(value: str | None) -> str | None:
    if value is None:
        return None

    slug = slugify(value)

    if not slug:
        raise ValueError("Slug must contain at least one letter or digit")

    return slug


class CategoryCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=100)
    slug: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    is_active: bool = True

    @field_validator("slug")
    @classmethod
    def normalise_slug(cls, value: str | None) -> str | None:
        return _normalise_slug(value)


class CategoryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=2, max_length=100)
    slug: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    is_active: bool | None = None

    @field_validator("slug")
    @classmethod
    def normalise_slug(cls, value: str | None) -> str | None:
        return _normalise_slug(value)

    @model_validator(mode="after")
    def reject_null_name(self) -> CategoryUpdate:
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("name cannot be null")

        return self


class CategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    description: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime
