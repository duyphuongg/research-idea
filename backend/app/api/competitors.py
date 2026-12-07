from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_session
from app.api.schemas import CompetitorOut, CompetitorProductOut, CompetitorProductPage
from app.clock import utc_today
from app.connectors.base import ConnectorError
from app.models import ShopifyProduct, ShopifyStore
from app.pipeline.shopify import ShopifyClient, load_shopify_config, normalize_domain, store_catalogue
from app.services.ip import ip_index

router = APIRouter(prefix="/api")


class CompetitorIn(BaseModel):
    url: str


def _new_since() -> date:
    return utc_today() - timedelta(days=load_shopify_config().new_days)


def _out(session: Session, store: ShopifyStore, since: date) -> CompetitorOut:
    new_count = session.scalar(
        select(func.count()).select_from(ShopifyProduct).where(
            ShopifyProduct.store_domain == store.domain, ShopifyProduct.is_new.is_(True),
            ShopifyProduct.first_seen_on >= since,
        )
    ) or 0
    return CompetitorOut(
        domain=store.domain, name=store.name, url=f"https://{store.domain}", added_at=store.added_at,
        last_checked_at=store.last_checked_at, last_status=store.last_status, last_error=store.last_error,
        product_count=store.product_count, new_count=new_count,
    )


@router.get("/competitors", response_model=list[CompetitorOut])
def list_competitors(session: Session = Depends(get_session)) -> list[CompetitorOut]:
    since = _new_since()
    stores = session.scalars(select(ShopifyStore).order_by(ShopifyStore.added_at))
    return sorted((_out(session, s, since) for s in stores), key=lambda c: (-c.new_count, c.name.lower()))


@router.post("/competitors", response_model=CompetitorOut, status_code=201)
async def add_competitor(body: CompetitorIn, session: Session = Depends(get_session)) -> CompetitorOut:
    domain = normalize_domain(body.url)
    if domain is None:
        raise HTTPException(422, "Địa chỉ shop không hợp lệ")
    if session.get(ShopifyStore, domain) is not None:
        raise HTTPException(409, "Shop đã có trong danh sách")
    cfg = load_shopify_config()
    async with ShopifyClient(cfg) as client:
        try:
            raws = await client.catalogue(domain)
        except ConnectorError as exc:
            raise HTTPException(422, f"Không đọc được sản phẩm của {domain} — có phải shop Shopify không? ({exc})")
        name = await client.store_name(domain)

    def save() -> ShopifyStore:
        store = ShopifyStore(domain=domain, name=name, baseline_done=False)
        session.add(store)
        session.flush()
        store_catalogue(session, store, raws, utc_today())  # baseline: nothing is "new" yet
        session.commit()
        return store

    try:  # thousands of products: keep the synchronous writes off the event loop
        store = await run_in_threadpool(save)
    except IntegrityError:  # added twice at once: the other request won
        session.rollback()
        raise HTTPException(409, "Shop đã có trong danh sách")
    return _out(session, store, _new_since())


@router.delete("/competitors/{domain}", status_code=204)
def remove_competitor(domain: str, session: Session = Depends(get_session)) -> None:
    store = session.get(ShopifyStore, domain)
    if store is None:
        raise HTTPException(404, "Không có shop này")
    session.execute(delete(ShopifyProduct).where(ShopifyProduct.store_domain == domain))
    session.delete(store)
    session.commit()


@router.get("/competitors/{domain}/products", response_model=CompetitorProductPage)
def competitor_products(
    domain: str,
    new_only: bool = False,
    limit: int = Query(60, ge=1, le=250),
    offset: int = Query(0, ge=0),
    session: Session = Depends(get_session),
) -> CompetitorProductPage:
    store = session.get(ShopifyStore, domain)
    if store is None:
        raise HTTPException(404, "Không có shop này")
    since = _new_since()
    filters = [ShopifyProduct.store_domain == domain]
    if new_only:
        filters += [ShopifyProduct.is_new.is_(True), ShopifyProduct.first_seen_on >= since]
    total = session.scalar(select(func.count()).select_from(ShopifyProduct).where(*filters)) or 0
    rows = session.scalars(
        select(ShopifyProduct).where(*filters)
        .order_by(ShopifyProduct.first_seen_on.desc(), ShopifyProduct.published_at.desc().nulls_last(),
                  ShopifyProduct.id.desc())
        .limit(limit).offset(offset)
    )
    index = ip_index(session)
    items = [
        CompetitorProductOut(
            product_id=p.product_id, title=p.title, url=p.url, image_url=p.image_url, price=p.price,
            product_type=p.product_type, tags=list(p.tags or [])[:8], published_at=p.published_at,
            first_seen_on=p.first_seen_on, new=bool(p.is_new and p.first_seen_on >= since),
            ip_level=index.check(p.title)["level"],
        )
        for p in rows
    ]
    return CompetitorProductPage(store=_out(session, store, since), total=total, items=items)
