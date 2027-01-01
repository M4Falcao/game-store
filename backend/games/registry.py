from backend.games.acerte_ou_caia import AcerteOuCaiaGame
from backend.games.artista_falso import ArtistaFalsoGame
from backend.games.base import BaseGame
from backend.games.caixa_mesa import CaixaMesaGame
from backend.games.flip7 import Flip7Game
from backend.games.hanabi import HanabiGame
from backend.games.imagem_acao import ImagemAcaoGame
from backend.games.ito import ItoGame
from backend.games.onde_estamos import OndeEstamosGame
from backend.games.parlamento import ParlamentoGame
from backend.games.placar import PlacarGame
from backend.games.resistance import ResistanceGame
from backend.games.sintonia import SintoniaGame
from backend.games.sueca import SuecaGame

GAME_REGISTRY: dict[str, BaseGame] = {
    "acerte_ou_caia": AcerteOuCaiaGame(),
    "ito": ItoGame(),
    "resistance": ResistanceGame(),
    "sintonia": SintoniaGame(),
    "artista_falso": ArtistaFalsoGame(),
    "flip7": Flip7Game(),
    "hanabi": HanabiGame(),
    "imagem_acao": ImagemAcaoGame(),
    "onde_estamos": OndeEstamosGame(),
    "parlamento": ParlamentoGame(),
    "sueca": SuecaGame(),
    "placar": PlacarGame(),
    "caixa_mesa": CaixaMesaGame(),
}


def get_game(game_type: str) -> BaseGame:
    game = GAME_REGISTRY.get(game_type)
    if game is None:
        raise KeyError(f"Jogo não encontrado: {game_type}")
    return game
