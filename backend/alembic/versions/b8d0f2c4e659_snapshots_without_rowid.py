"""product/shop snapshots keyed by (owner, date) WITHOUT ROWID

Drops the unused surrogate id and the unique index that duplicated the key (~40% of these tables).

Revision ID: b8d0f2c4e659
Revises: a7c9e1b3d548
Create Date: 2026-12-07 17:00:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'b8d0f2c4e659'
down_revision: Union[str, Sequence[str], None] = 'a7c9e1b3d548'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

PRODUCT_COLS = "product_id, date, reviews, favorites, rating, bsr, views, price"
SHOP_COLS = "shop_id, date, sold_count, favorers, listing_count, review_average, review_count"


def upgrade() -> None:
    op.execute("""
        CREATE TABLE product_snapshots_new (
            product_id INTEGER NOT NULL REFERENCES products (id),
            date DATE NOT NULL,
            reviews INTEGER,
            favorites INTEGER,
            rating FLOAT,
            bsr INTEGER,
            views INTEGER,
            price FLOAT,
            PRIMARY KEY (product_id, date)
        ) WITHOUT ROWID
    """)
    op.execute(f"INSERT INTO product_snapshots_new ({PRODUCT_COLS}) SELECT {PRODUCT_COLS} FROM product_snapshots")
    op.execute("DROP TABLE product_snapshots")
    op.execute("ALTER TABLE product_snapshots_new RENAME TO product_snapshots")
    op.create_index('ix_product_snapshots_date', 'product_snapshots', ['date'])

    op.execute("""
        CREATE TABLE shop_snapshots_new (
            shop_id INTEGER NOT NULL REFERENCES shops (id),
            date DATE NOT NULL,
            sold_count INTEGER,
            favorers INTEGER,
            listing_count INTEGER,
            review_average FLOAT,
            review_count INTEGER,
            PRIMARY KEY (shop_id, date)
        ) WITHOUT ROWID
    """)
    op.execute(f"INSERT INTO shop_snapshots_new ({SHOP_COLS}) SELECT {SHOP_COLS} FROM shop_snapshots")
    op.execute("DROP TABLE shop_snapshots")
    op.execute("ALTER TABLE shop_snapshots_new RENAME TO shop_snapshots")
    op.create_index('ix_shop_snapshots_date', 'shop_snapshots', ['date'])


def downgrade() -> None:
    op.execute("""
        CREATE TABLE product_snapshots_old (
            id INTEGER NOT NULL PRIMARY KEY,
            product_id INTEGER NOT NULL REFERENCES products (id),
            date DATE NOT NULL,
            reviews INTEGER, favorites INTEGER, rating FLOAT, bsr INTEGER, price FLOAT, views INTEGER,
            UNIQUE (product_id, date)
        )
    """)
    op.execute(f"INSERT INTO product_snapshots_old ({PRODUCT_COLS}) SELECT {PRODUCT_COLS} FROM product_snapshots")
    op.execute("DROP TABLE product_snapshots")
    op.execute("ALTER TABLE product_snapshots_old RENAME TO product_snapshots")
    op.create_index('ix_product_snapshots_date', 'product_snapshots', ['date'])
    op.execute("""
        CREATE TABLE shop_snapshots_old (
            id INTEGER NOT NULL PRIMARY KEY,
            shop_id INTEGER NOT NULL REFERENCES shops (id),
            date DATE NOT NULL,
            sold_count INTEGER, favorers INTEGER, listing_count INTEGER, review_average FLOAT, review_count INTEGER,
            UNIQUE (shop_id, date)
        )
    """)
    op.execute(f"INSERT INTO shop_snapshots_old ({SHOP_COLS}) SELECT {SHOP_COLS} FROM shop_snapshots")
    op.execute("DROP TABLE shop_snapshots")
    op.execute("ALTER TABLE shop_snapshots_old RENAME TO shop_snapshots")
    op.create_index('ix_shop_snapshots_date', 'shop_snapshots', ['date'])
