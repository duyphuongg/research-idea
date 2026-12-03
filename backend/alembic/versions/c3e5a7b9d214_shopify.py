"""shopify_stores + shopify_products

Revision ID: c3e5a7b9d214
Revises: b2d4f6a8c013
Create Date: 2026-11-12 10:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'c3e5a7b9d214'
down_revision: Union[str, Sequence[str], None] = 'b2d4f6a8c013'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'shopify_stores',
        sa.Column('domain', sa.String(length=200), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('added_at', sa.DateTime(), nullable=False),
        sa.Column('last_checked_at', sa.DateTime(), nullable=True),
        sa.Column('last_status', sa.String(length=10), nullable=True),
        sa.Column('last_error', sa.String(length=500), nullable=True),
        sa.Column('product_count', sa.Integer(), nullable=True),
        sa.Column('baseline_done', sa.Boolean(), nullable=False),
        sa.PrimaryKeyConstraint('domain'),
    )
    op.create_table(
        'shopify_products',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('store_domain', sa.String(length=200), nullable=False),
        sa.Column('product_id', sa.Integer(), nullable=False),
        sa.Column('handle', sa.String(length=300), nullable=False),
        sa.Column('title', sa.String(length=500), nullable=False),
        sa.Column('product_type', sa.String(length=200), nullable=True),
        sa.Column('tags', sa.JSON(), nullable=False),
        sa.Column('price', sa.Float(), nullable=True),
        sa.Column('image_url', sa.String(length=1000), nullable=True),
        sa.Column('url', sa.String(length=1000), nullable=False),
        sa.Column('published_at', sa.DateTime(), nullable=True),
        sa.Column('first_seen_on', sa.Date(), nullable=False),
        sa.Column('is_new', sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(['store_domain'], ['shopify_stores.domain']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('store_domain', 'product_id'),
    )
    op.create_index('ix_shopify_products_store_domain', 'shopify_products', ['store_domain'])
    op.create_index('ix_shopify_products_first_seen_on', 'shopify_products', ['first_seen_on'])


def downgrade() -> None:
    op.drop_index('ix_shopify_products_first_seen_on', table_name='shopify_products')
    op.drop_index('ix_shopify_products_store_domain', table_name='shopify_products')
    op.drop_table('shopify_products')
    op.drop_table('shopify_stores')
