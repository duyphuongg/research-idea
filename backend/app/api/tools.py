from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_session
from app.models import TagSet
from app.services.tools import tag_research, tag_score

router = APIRouter(prefix="/api/tools")


class TagScoreIn(BaseModel):
    tags: list[str] = Field(max_length=30)


@router.post("/tag-score")
def post_tag_score(body: TagScoreIn, session: Session = Depends(get_session)) -> dict:
    tags = [t for t in body.tags if t.strip()]
    if not tags:
        raise HTTPException(422, "Nhập ít nhất 1 tag")
    return tag_score(session, tags)


@router.get("/tag")
def get_tag(tag: str = Query(min_length=2, max_length=60), session: Session = Depends(get_session)) -> dict:
    return tag_research(session, tag)


class TagSetIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    tags: list[str] = Field(max_length=13)


class TagSetOut(BaseModel):
    id: int
    name: str
    tags: list[str]
    updated_at: datetime


def _clean(tags: list[str]) -> list[str]:
    return [t.strip() for t in tags if t.strip()]


@router.get("/tag-sets", response_model=list[TagSetOut])
def list_tag_sets(session: Session = Depends(get_session)) -> list[TagSet]:
    return list(session.scalars(select(TagSet).order_by(TagSet.updated_at.desc())))


@router.post("/tag-sets", response_model=TagSetOut, status_code=201)
def create_tag_set(body: TagSetIn, session: Session = Depends(get_session)) -> TagSet:
    now = datetime.now(UTC).replace(tzinfo=None)
    row = TagSet(name=body.name.strip(), tags=_clean(body.tags), created_at=now, updated_at=now)
    session.add(row)
    session.commit()
    return row


@router.put("/tag-sets/{set_id}", response_model=TagSetOut)
def update_tag_set(set_id: int, body: TagSetIn, session: Session = Depends(get_session)) -> TagSet:
    row = session.get(TagSet, set_id)
    if row is None:
        raise HTTPException(404, "Không có bộ tag này")
    row.name, row.tags = body.name.strip(), _clean(body.tags)
    row.updated_at = datetime.now(UTC).replace(tzinfo=None)
    session.commit()
    return row


@router.delete("/tag-sets/{set_id}", status_code=204)
def delete_tag_set(set_id: int, session: Session = Depends(get_session)) -> Response:
    row = session.get(TagSet, set_id)
    if row is not None:
        session.delete(row)
        session.commit()
    return Response(status_code=204)
