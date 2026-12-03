"""drop NFL / sports tables and their alerts

Revision ID: d4e6f8a0b125
Revises: c3e5a7b9d214
Create Date: 2026-12-03 12:00:00.000000

NFL tuần này, Khoảnh khắc NFL, NFL player alerts, 🏆 big sports events and the team/player names in the IP check
were removed from the app (user request, 2026-12-03). The daily backup taken before migrating keeps the old data.
"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'd4e6f8a0b125'
down_revision: Union[str, Sequence[str], None] = 'c3e5a7b9d214'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ("nfl_performances", "nfl_player_demand", "nfl_players", "nfl_moments", "sports_teams")


def upgrade() -> None:
    for table in TABLES:
        op.execute(f"DROP TABLE IF EXISTS {table}")  # also drops their indexes
    op.execute("DELETE FROM alerts WHERE kind IN ('nfl', 'nfl_moment', 'event')")


def downgrade() -> None:
    raise NotImplementedError(
        "The NFL/sports features were removed; restore a backup from backend/data/backups/ to get the data back."
    )
