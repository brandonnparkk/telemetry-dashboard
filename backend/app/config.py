"""Read the settings from the environment (.env)"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_ignore_empty=True, extra="ignore")

    # with no path is treated as an in-memory database
    DATABASE_URL: str = "sqlite://"
    SEED_DATA: bool = True


settings = Settings()
