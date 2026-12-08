"""browser extension: tracked listings and live-lookup cache

Revision ID: c1e3a5b7d902
Revises: b8d0f2c4e659
Create Date: 2026-12-08 12:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'c1e3a5b7d902'
down_revision: Union[str, Sequence[str], None] = 'b8d0f2c4e659'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'ext_tracked_listings',
        sa.Column('product_id', sa.Integer(), sa.ForeignKey('products.id'), primary_key=True),
        sa.Column('added_at', sa.DateTime(), nullable=False),
    )
    op.create_table(
        'ext_listing_cache',
        sa.Column('listing_id', sa.String(length=30), primary_key=True),
        sa.Column('payload', sa.JSON(), nullable=True),
        sa.Column('fetched_at', sa.DateTime(), nullable=False),
    )
    op.create_index('ix_ext_listing_cache_fetched_at', 'ext_listing_cache', ['fetched_at'])


def downgrade() -> None:
    op.drop_index('ix_ext_listing_cache_fetched_at', table_name='ext_listing_cache')
    op.drop_table('ext_listing_cache')
    op.drop_table('ext_tracked_listings')
