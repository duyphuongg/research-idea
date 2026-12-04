from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_session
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
