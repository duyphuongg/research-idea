"""listing_signals.hot_since / heating + tag_sets

Revision ID: e5f7a9b1c236
Revises: d4e6f8a0b125
Create Date: 2026-12-04 15:00:00.000000

hot_since: first scan date of the listing's current breakout/steady run ("Mới bứt phá").
heating: saves/day over the last 3 days minus the 3 days before ("Đang nóng lên").
tag_sets: the seller's saved 13-tag sets (Công cụ tag).
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = 'e5f7a9b1c236'
down_revision: Union[str, Sequence[str], None] = 'd4e6f8a0b125'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('listing_signals') as batch:
        batch.add_column(sa.Column('hot_since', sa.Date(), nullable=True))
        batch.add_column(sa.Column('heating', sa.Float(), nullable=True))
    op.create_table(
        'tag_sets',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('tags', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )


def downgrade() -> None:
    op.drop_table('tag_sets')
    with op.batch_alter_table('listing_signals') as batch:
        batch.drop_column('heating')
        batch.drop_column('hot_since')
