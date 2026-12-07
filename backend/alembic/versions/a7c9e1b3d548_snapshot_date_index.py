"""index product/shop snapshots by date

Revision ID: a7c9e1b3d548
Revises: e5f7a9b1c236
Create Date: 2026-12-07 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'a7c9e1b3d548'
down_revision: Union[str, Sequence[str], None] = 'e5f7a9b1c236'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index('ix_product_snapshots_date', 'product_snapshots', ['date'])
    op.create_index('ix_shop_snapshots_date', 'shop_snapshots', ['date'])


def downgrade() -> None:
    op.drop_index('ix_shop_snapshots_date', table_name='shop_snapshots')
    op.drop_index('ix_product_snapshots_date', table_name='product_snapshots')
