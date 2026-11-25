"""Support standalone recurrence templates and expanded schedules.

Revision ID: a7c8d9e0f1b2
Revises: f3a1c9d7e5b2
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "a7c8d9e0f1b2"
down_revision: Union[str, Sequence[str], None] = ("f3a1c9d7e5b2", "c9d1e2f3a4b5")
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("task_recurrences") as batch:
        batch.drop_constraint("uq_task_recurrences_task", type_="unique")
        batch.drop_constraint("recurrence_frequency", type_="check")
        batch.create_check_constraint(
            "recurrence_frequency",
            "frequency IN ('daily', 'weekly', 'monthly', 'yearly', 'custom')",
        )
        batch.alter_column("task_id", existing_type=sa.Integer(), nullable=True)
        batch.add_column(sa.Column("title", sa.String(255), nullable=True))
        batch.add_column(sa.Column("notes", sa.Text(), nullable=True))
        batch.add_column(sa.Column("priority", sa.String(16), nullable=False, server_default="medium"))
        batch.add_column(sa.Column("end_after", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("generated_count", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("pause_until", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("reminder_offset_minutes", sa.Integer(), nullable=True))
    op.execute("UPDATE task_recurrences SET title = (SELECT title FROM tasks WHERE tasks.id = task_recurrences.task_id), priority = (SELECT priority FROM tasks WHERE tasks.id = task_recurrences.task_id)")


def downgrade() -> None:
    with op.batch_alter_table("task_recurrences") as batch:
        batch.drop_column("reminder_offset_minutes")
        batch.drop_column("pause_until")
        batch.drop_column("generated_count")
        batch.drop_column("end_after")
        batch.drop_column("priority")
        batch.drop_column("notes")
        batch.drop_column("title")
        batch.alter_column("task_id", existing_type=sa.Integer(), nullable=False)
        batch.drop_constraint("recurrence_frequency", type_="check")
        batch.create_check_constraint("ck_recurrence_frequency", "frequency IN ('daily', 'weekly', 'monthly')")
        batch.create_unique_constraint("uq_task_recurrences_task", ["task_id"])
