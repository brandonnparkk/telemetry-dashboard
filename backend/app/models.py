import uuid

from pydantic import NaiveDatetime
from sqlalchemy import JSON, CheckConstraint, Column, UniqueConstraint
from sqlmodel import Field, SQLModel

"""
Model defines how a reading is stored in the database.
"""


class Telemetry(SQLModel, table=True):
    """
    One reading: one satellite at one timestamp. Can never be updated.(A3)
    The SQLModel uses table=True, which doesn't validate anything when you create it.
    This is exactly why the validation rules are set in the schema.py file.
    """

    __table_args__ = (
        # A5: The index used by the satellite filter and the "previous reading" lookup
        UniqueConstraint("satellite_id", "timestamp", name="uq_satellite_timestamp"),
        CheckConstraint("status IN ('healthy', 'warning', 'critical')", name="ck_status"),
    )

    # Random UUID (v4), made by the app. Never reused, so a deleted id can't come back.
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    satellite_id: str
    # SQLite does NOT have timezone type. Stored without tzinfo. schemas.py rejects anything not ending in "Z" to ensure UTC.
    timestamp: NaiveDatetime
    altitude: float  # km
    velocity: float  # km/s
    battery_temperature: float  # °C
    solar_panel_output: float  # W
    signal_strength: float  # dBm
    contact_window: float  # minutes
    status: str = Field(index=True)
    point_health: dict[str, str] = Field(sa_column=Column(JSON, nullable=False))
