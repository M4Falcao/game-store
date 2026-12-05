from backend.games.artista_falso import ArtistaFalsoGame
from backend.games.base import BaseGame
from backend.games.flip7 import Flip7Game
from backend.games.ito import ItoGame
from backend.games.resistance import ResistanceGame
from backend.games.sintonia import SintoniaGame

GAME_REGISTRY: dict[str, BaseGame] = {
    "ito": ItoGame(),
    "resistance": ResistanceGame(),
    "sintonia": SintoniaGame(),
    "artista_falso": ArtistaFalsoGame(),
    "flip7": Flip7Game(),
}


def get_game(game_type: str) -> BaseGame:
    game = GAME_REGISTRY.get(game_type)
    if game is None:
        raise KeyError(f"Jogo não encontrado: {game_type}")
    return game
