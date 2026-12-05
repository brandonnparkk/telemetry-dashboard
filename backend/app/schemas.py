import uuid
from datetime import UTC, datetime
from typing import Annotated, Any

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints, field_validator
from pydantic.alias_generators import to_camel

from app.health import Health

"""
Schemas define what a client may send and what it gets back.
Validation rules are set here.
"""

# Reusable field types: a type plus its rules. strict=True rejects strings and booleans
# ("450", true) instead of converting them; allow_inf_nan=False rejects NaN and Infinity.
PositiveNumber = Annotated[float, Field(strict=True, gt=0, allow_inf_nan=False)]
NonNegativeNumber = Annotated[float, Field(strict=True, ge=0, allow_inf_nan=False)]
FiniteNumber = Annotated[float, Field(strict=True, allow_inf_nan=False)]
SatelliteId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class ApiModel(BaseModel):
    # Python uses snake_case, JSON uses camelCase (satelliteId, pointHealth).
    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_name=True,
        validate_by_alias=True,
        serialize_by_alias=True,
    )


class Measurements(ApiModel):
    """A reading without its status. The body of POST /telemetry/evaluate."""

    satellite_id: SatelliteId
    timestamp: AwareDatetime
    altitude: PositiveNumber
    velocity: PositiveNumber
    battery_temperature: FiniteNumber
    solar_panel_output: NonNegativeNumber
    signal_strength: FiniteNumber  # dBm healthy range is negative
    contact_window: NonNegativeNumber

    @field_validator("timestamp", mode="before")
    @classmethod
    def require_utc_z(cls, value: Any) -> Any:
        # A4: Only UTC, any other values are rejected (i.e. "+02:00" or no offset).
        # Checking BEFORE pydantic parses it.
        if not isinstance(value, str) or not value.endswith("Z"):
            raise ValueError("timestamp must be an ISO 8601 UTC time ending in 'Z'")
        return value


class TelemetryCreate(Measurements):
    """The body of POST /telemetry. `status` must match what the server calculates (R8)."""

    status: Health


class TelemetryRead(ApiModel):
    # Merged with ApiModel's config: also lets this read a Telemetry row's attributes.
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    satellite_id: str
    timestamp: datetime
    altitude: float
    velocity: float
    battery_temperature: float
    solar_panel_output: float
    signal_strength: float
    contact_window: float
    status: Health
    point_health: dict[str, Health]

    @field_validator("timestamp")
    @classmethod
    def as_utc(cls, value: datetime) -> datetime:
        # Stored naive UTC; give it back its timezone so it serializes with Z.
        return value.replace(tzinfo=UTC) if value.tzinfo is None else value


class Evaluation(ApiModel):
    status: Health
    point_health: dict[str, Health]


class TelemetryPage(ApiModel):
    items: list[TelemetryRead]
    total: int
    limit: int
    offset: int
