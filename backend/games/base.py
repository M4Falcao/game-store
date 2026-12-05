from abc import ABC, abstractmethod
from typing import Any


class GameError(ValueError):
    """Raised when an invalid game action or setup occurs."""


class BaseGame(ABC):
    game_type: str
    title: str
    subtitle: str
    description: str
    min_players: int
    max_players: int
    accent_color: str = "#00f0ff"

    def metadata(self) -> dict[str, Any]:
        return {
            "game_type": self.game_type,
            "title": self.title,
            "subtitle": self.subtitle,
            "description": self.description,
            "min_players": self.min_players,
            "max_players": self.max_players,
            "accent_color": self.accent_color,
        }

    @abstractmethod
    def create_initial_state(self, players: list[dict[str, str]], options: dict[str, Any] | None = None) -> dict[str, Any]:
        """Create and return the initial JSON-serializable state dict."""

    @abstractmethod
    def handle_action(
        self,
        state: dict[str, Any],
        player_id: str,
        is_host: bool,
        action: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], str]:
        """Process a player action and return (updated_state, match_status)."""

    @abstractmethod
    def get_client_state(self, state: dict[str, Any], player_id: str) -> dict[str, Any]:
        """Return the view of state tailored for a specific player."""
