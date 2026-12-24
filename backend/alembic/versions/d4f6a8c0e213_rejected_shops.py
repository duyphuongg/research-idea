"""new-shop search: remember shops that are not US shops

Revision ID: d4f6a8c0e213
Revises: c1e3a5b7d902
Create Date: 2026-12-24 12:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'd4f6a8c0e213'
down_revision: Union[str, Sequence[str], None] = 'c1e3a5b7d902'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'rejected_shops',
        sa.Column('id', sa.Integer(), autoincrement=False, primary_key=True),
        sa.Column('checked_on', sa.Date(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table('rejected_shops')
