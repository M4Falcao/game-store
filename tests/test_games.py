import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Configure isolated temporary SQLite DB before importing backend.main
_TMP_DIR = tempfile.TemporaryDirectory()
os.environ["GAME_STORE_DB_URL"] = f"sqlite+aiosqlite:///{Path(_TMP_DIR.name) / 'test_game_store.db'}"

from backend.games.acerte_ou_caia import AcerteOuCaiaGame
from backend.games.artista_falso import ArtistaFalsoGame
from backend.games.base import GameError
from backend.games.caixa_mesa import CaixaMesaGame
from backend.games.flip7 import Flip7Game, calculate_hand_score
from backend.games.hanabi import HanabiGame
from backend.games.imagem_acao import ImagemAcaoGame
from backend.games.ito import ItoGame
from backend.games.onde_estamos import OndeEstamosGame
from backend.games.parlamento import ParlamentoGame
from backend.games.placar import PlacarGame
from backend.games.resistance import ResistanceGame
from backend.games.sintonia import SintoniaGame
from backend.games.sueca import SuecaGame
from backend.main import app


def make_players(n: int) -> list[dict[str, str]]:
    return [{"id": f"p{i}", "name": f"Player {i}"} for i in range(1, n + 1)]


# =============================================================================
# 1. ITO — FULL SIMULATION TESTS
# =============================================================================

def test_ito_full_simulation_empty_queue_reorder_step_reveal_and_new_round():
    game = ItoGame()
    players = make_players(4)
    state = game.create_initial_state(players)

    # Queue MUST start empty with all 4 players unplaced
    assert state["ordered_ids"] == []
    assert set(state["unplaced_ids"]) == {"p1", "p2", "p3", "p4"}
    assert len(set(state["numbers"].values())) == 4
    assert all(1 <= v <= 100 for v in state["numbers"].values())

    # Only host can roll theme
    initial_theme = state["theme"]
    with pytest.raises(GameError):
        game.handle_action(state, "p2", False, "change_theme", {})
    state, _ = game.handle_action(state, "p1", True, "change_theme", {})
    assert state["theme"] != initial_theme

    # Any non-host player can add, reorder, and remove from queue
    state, _ = game.handle_action(state, "p2", False, "add_to_queue", {"target_player_id": "p3"})
    state, _ = game.handle_action(state, "p3", False, "add_to_queue", {"target_player_id": "p1"})
    state, _ = game.handle_action(state, "p4", False, "add_to_queue", {"target_player_id": "p4"})
    state, _ = game.handle_action(state, "p2", False, "add_to_queue", {"target_player_id": "p2"})
    assert state["ordered_ids"] == ["p3", "p1", "p4", "p2"]
    assert state["unplaced_ids"] == []

    # Remove & re-add
    state, _ = game.handle_action(state, "p3", False, "remove_from_queue", {"target_player_id": "p4"})
    assert state["unplaced_ids"] == ["p4"]
    state, _ = game.handle_action(state, "p4", False, "add_to_queue", {"target_player_id": "p4", "index": 0})
    assert state["ordered_ids"][0] == "p4"

    # Sort accurately by secret numbers and reveal step-by-step (reveal_next)
    correct_order = sorted(["p1", "p2", "p3", "p4"], key=lambda pid: state["numbers"][pid])
    state, _ = game.handle_action(state, "p2", False, "set_queue", {"ordered_ids": correct_order})

    for step in range(1, 5):
        state, status = game.handle_action(state, "p1", True, "reveal_next", {})
        assert state["revealed_count"] == step
        if step < 4:
            assert status == "in_progress"
            assert state["phase"] == "revealing"
        else:
            assert status == "finished"
            assert state["phase"] == "finished"
            assert state["result"] == "victory"
            assert state["error_indices"] == []

    # New round resets queue back to empty
    state, status = game.handle_action(state, "p1", True, "new_round", {})
    assert status == "in_progress"
    assert state["round_number"] == 2
    assert state["ordered_ids"] == []
    assert len(state["unplaced_ids"]) == 4


def test_ito_detects_defeat_on_wrong_order():
    game = ItoGame()
    state = game.create_initial_state(make_players(3))
    wrong_order = sorted(["p1", "p2", "p3"], key=lambda pid: state["numbers"][pid], reverse=True)
    state, _ = game.handle_action(state, "p1", True, "set_queue", {"ordered_ids": wrong_order})
    state, status = game.handle_action(state, "p1", True, "reveal_all", {})
    assert status == "finished"
    assert state["result"] == "defeat"
    assert len(state["error_indices"]) >= 1


# =============================================================================
# 2. THE RESISTANCE — FULL 7-PLAYER MATCH SIMULATION (INCLUDING 2-FAIL RULE)
# =============================================================================

def test_resistance_full_7_player_match_with_mission_4_two_fails_rule():
    game = ResistanceGame()
    state = game.create_initial_state(make_players(7))

    assert state["num_spies"] == 3
    assert state["mission_sizes"] == [2, 3, 3, 4, 4]
    assert state["two_fails_mission_index"] == 3  # Mission 4 requires 2 fails

    spies = [pid for pid, role in state["roles"].items() if role == "spy"]
    res_players = [pid for pid, role in state["roles"].items() if role == "resistance"]
    assert len(spies) == 3 and len(res_players) == 4

    # Spies see each other, Resistance does not
    assert set(game.get_client_state(state, spies[0])["known_spies"]) == set(spies)
    assert game.get_client_state(state, res_players[0])["known_spies"] == []

    def play_mission(st, chosen_team, fail_voter_ids):
        leader = st["players"][st["leader_index"]]["id"]
        for pid in chosen_team:
            st, _ = game.handle_action(st, leader, False, "toggle_team_member", {"target_player_id": pid})
        st, _ = game.handle_action(st, leader, False, "submit_team", {})
        for p in st["players"]:
            st, _ = game.handle_action(st, p["id"], False, "cast_team_vote", {"vote": "approve"})
        st, _ = game.handle_action(st, leader, False, "continue_after_team_vote", {})
        for pid in chosen_team:
            vote = "fail" if pid in fail_voter_ids else "success"
            st, status = game.handle_action(st, pid, False, "cast_mission_vote", {"vote": vote})
        return st, status

    # Resistance member cannot sabotage
    leader = state["players"][state["leader_index"]]["id"]
    state, _ = game.handle_action(state, leader, False, "toggle_team_member", {"target_player_id": res_players[0]})
    state, _ = game.handle_action(state, leader, False, "toggle_team_member", {"target_player_id": spies[0]})
    state, _ = game.handle_action(state, leader, False, "submit_team", {})
    for p in state["players"]:
        state, _ = game.handle_action(state, p["id"], False, "cast_team_vote", {"vote": "approve"})
    state, _ = game.handle_action(state, leader, False, "continue_after_team_vote", {})
    with pytest.raises(GameError):
        game.handle_action(state, res_players[0], False, "cast_mission_vote", {"vote": "fail"})

    # Mission 1: 1 fail -> Spies win M1 (0-1)
    state, _ = game.handle_action(state, res_players[0], False, "cast_mission_vote", {"vote": "success"})
    state, _ = game.handle_action(state, spies[0], False, "cast_mission_vote", {"vote": "fail"})
    assert state["scores"] == {"resistance": 0, "spy": 1}
    state, _ = game.handle_action(state, state["players"][state["leader_index"]]["id"], False, "next_mission", {})

    # Mission 2 (3 players): all success -> Resistance wins M2 (1-1)
    state, _ = play_mission(state, res_players[:3], [])
    assert state["scores"] == {"resistance": 1, "spy": 1}
    state, _ = game.handle_action(state, state["players"][state["leader_index"]]["id"], False, "next_mission", {})

    # Mission 3 (3 players): 1 fail -> Spies win M3 (1-2)
    state, _ = play_mission(state, [res_players[0], res_players[1], spies[0]], [spies[0]])
    assert state["scores"] == {"resistance": 1, "spy": 2}
    state, _ = game.handle_action(state, state["players"][state["leader_index"]]["id"], False, "next_mission", {})

    # Mission 4 (4 players, requires 2 fails!): ONLY 1 fail -> Resistance still wins M4 (2-2)!
    state, _ = play_mission(state, [res_players[0], res_players[1], res_players[2], spies[0]], [spies[0]])
    assert state["scores"] == {"resistance": 2, "spy": 2}
    state, _ = game.handle_action(state, state["players"][state["leader_index"]]["id"], False, "next_mission", {})

    # Mission 5 (4 players): all success -> Resistance wins 3-2!
    state, status = play_mission(state, res_players[:4], [])
    assert status == "finished"
    assert state["winner"] == "resistance"
    assert game.get_client_state(state, res_players[0])["all_roles"] == state["roles"]


def test_resistance_five_rejections_spies_win():
    game = ResistanceGame()
    state = game.create_initial_state(make_players(5))

    for attempt in range(5):
        leader = state["players"][state["leader_index"]]["id"]
        team = [state["players"][0]["id"], state["players"][1]["id"]]
        for pid in team:
            state, _ = game.handle_action(state, leader, False, "toggle_team_member", {"target_player_id": pid})
        state, _ = game.handle_action(state, leader, False, "submit_team", {})

        for p in state["players"]:
            state, status = game.handle_action(state, p["id"], False, "cast_team_vote", {"vote": "reject"})

        if attempt < 4:
            assert state["phase"] == "team_vote_result"
            state, _ = game.handle_action(state, leader, False, "continue_after_team_vote", {})
            assert state["phase"] == "team_select"
        else:
            assert status == "finished"
            assert state["winner"] == "spy"


# =============================================================================
# 3. SINTONIA — TEAMS & COOP FULL SIMULATIONS
# =============================================================================

def test_sintonia_teams_and_coop_simulations():
    game = SintoniaGame()
    state = game.create_initial_state(make_players(4), options={"mode": "teams"})

    assert state["mode"] == "teams"
    assert state["phase"] == "psychic_peek"
    assert state["active_team"] == "A"
    psychic_id = state["psychic_id"]
    other_id = next(p["id"] for p in state["players"] if p["id"] != psychic_id)

    # Only Psychic sees target during psychic_peek
    assert game.get_client_state(state, psychic_id)["target"] == state["target"]
    assert game.get_client_state(state, other_id)["target"] is None
    assert game.get_client_state(state, "tv-screen")["target"] is None

    # Psychic rerolls pair and hides target
    old_pair = dict(state["pair"])
    state, _ = game.handle_action(state, psychic_id, False, "reroll_pair", {})
    assert state["pair"] != old_pair

    state, _ = game.handle_action(state, psychic_id, False, "hide_target", {})
    assert state["phase"] == "guessing"
    assert game.get_client_state(state, psychic_id)["target"] is None

    # Scoring bands: 4, 3, 2, 0
    assert SintoniaGame.score_distance(50, 50) == 4
    assert SintoniaGame.score_distance(50, 54) == 4
    assert SintoniaGame.score_distance(50, 58) == 3
    assert SintoniaGame.score_distance(50, 65) == 2
    assert SintoniaGame.score_distance(50, 75) == 0

    # Tela moves dial & reveals -> +4 pts for Team A
    state, _ = game.handle_action(state, "tv-screen", False, "set_dial", {"dial": state["target"]})
    state, _ = game.handle_action(state, "tv-screen", False, "reveal", {})
    assert state["last_points"] == 4
    assert state["scores"]["A"] == 4

    # Round 2 -> Team B scores 3 pts (offset by 8)
    state, _ = game.handle_action(state, "tv-screen", False, "next_round", {})
    assert state["active_team"] == "B"
    state, _ = game.handle_action(state, state["psychic_id"], False, "hide_target", {})
    guess_3 = state["target"] - 8 if state["target"] >= 20 else state["target"] + 8
    state, _ = game.handle_action(state, "tv-screen", False, "set_dial", {"dial": guess_3})
    state, _ = game.handle_action(state, "tv-screen", False, "reveal", {})
    assert state["last_points"] == 3
    assert state["scores"]["B"] == 3

    # Coop mode simulation
    coop = game.create_initial_state(make_players(3), options={"mode": "coop"})
    assert coop["mode"] == "coop"
    coop, _ = game.handle_action(coop, coop["psychic_id"], False, "hide_target", {})
    coop, _ = game.handle_action(coop, "tv-screen", False, "set_dial", {"dial": coop["target"]})
    coop, _ = game.handle_action(coop, "tv-screen", False, "reveal", {})
    assert coop["scores"]["coop"] == 4


# =============================================================================
# 4. O ARTISTA FALSO — FULL SIMULATION (2 LAPS, UNDO, TELA DRAW, VOTING)
# =============================================================================

def test_artista_falso_full_simulation_and_escape_case():
    game = ArtistaFalsoGame()
    state = game.create_initial_state(make_players(5))

    fake_id = state["fake_artist_id"]
    true_id = next(p["id"] for p in state["players"] if p["id"] != fake_id)

    assert len(set(state["colors"].values())) == 5
    assert game.get_client_state(state, fake_id)["word"] is None
    assert game.get_client_state(state, true_id)["word"] == state["word"]
    assert game.get_client_state(state, "tv-screen")["word"] is None

    # Turn 1 drawn on phone, then undone by host, then drawn via shared Tela
    first_drawer = game.get_client_state(state, true_id)["current_drawer_id"]
    state, _ = game.handle_action(state, first_drawer, False, "submit_stroke", {"points": [[10, 10], [50, 50]]})
    assert len(state["strokes"]) == 1
    state, _ = game.handle_action(state, "p1", True, "undo_stroke", {})
    assert len(state["strokes"]) == 0
    assert state["turn_index"] == 0

    # Complete all 10 strokes (2 laps); allow shared Tela ("tv-screen") to submit strokes too
    for turn in range(10):
        drawer = game.get_client_state(state, true_id)["current_drawer_id"]
        submitter = "tv-screen" if turn % 2 == 0 else drawer
        state, status = game.handle_action(state, submitter, False, "submit_stroke", {"points": [[10, 10], [100, 120]]})
        assert status == "in_progress"

    assert state["phase"] == "voting"
    assert len(state["strokes"]) == 10

    # Artists catch the Fake Artist
    for p in state["players"]:
        suspect = true_id if p["id"] == fake_id else fake_id
        state, status = game.handle_action(state, p["id"], False, "cast_vote", {"suspect_id": suspect})
    assert status == "finished"
    assert state["winner"] == "artists"

    # New round starts cleanly
    state, status = game.handle_action(state, "p1", True, "new_round", {})
    assert status == "in_progress"
    assert state["round_number"] == 2
    assert state["strokes"] == []


# =============================================================================
# 5. FLIP 7 — FULL SIMULATION (BASE + EXPANSION + SCORING + NUMBER TRACKER)
# =============================================================================

def test_flip7_full_simulation_expansions_and_win_condition():
    game = Flip7Game()
    state = game.create_initial_state(make_players(3), options={"expansion": True, "target_score": 100})

    # Remaining numbers MUST track ONLY 0..12 (79 total)
    tv_view = game.get_client_state(state, "tv-screen")
    assert set(tv_view["remaining_numbers"].keys()) == {str(n) for n in range(13)}
    assert sum(tv_view["remaining_numbers"].values()) == 79

    # Score calculation unit checks
    assert calculate_hand_score({"numbers": [2, 5, 10], "modifiers": [4], "multipliers": [2], "status": "stayed"})["total"] == 38
    assert calculate_hand_score({"numbers": [1, 2, 3, 4, 5, 6, 7], "modifiers": [2], "multipliers": [], "status": "flip7"})["total"] == 45
    assert calculate_hand_score({"numbers": [10, 11], "modifiers": [8], "multipliers": [2], "status": "busted"})["total"] == 0

    p0, p1, p2 = [p["id"] for p in state["players"]]

    # 1. Draw a number card (12) -> remaining_numbers["12"] drops from 12 to 11
    state["deck"] = [c for c in state["deck"] if not (c.get("kind") == "number" and c.get("value") == 12)]
    for _ in range(12):
        state["deck"].append({"kind": "number", "value": 12, "label": "12"})
    state, _ = game.handle_action(state, p0, False, "hit", {})
    assert game.get_client_state(state, "tv-screen")["remaining_numbers"]["12"] == 11

    # 2. Second Chance saves p1 from duplicate 7; next duplicate busts and keeps busted_card visible
    state["hands"][p1]["numbers"] = [7]
    state["hands"][p1]["second_chance"] = True
    state["deck"].append({"kind": "number", "value": 7, "label": "7"})
    state, _ = game.handle_action(state, p1, False, "hit", {})
    assert state["hands"][p1]["status"] == "active"
    assert state["hands"][p1]["second_chance"] is False
    assert state["hands"][p1]["busted_card"] is None

    # Bust test on p2 with duplicate 5 -> busted_card stays on p2's hand!
    state["turn_index"] = 2
    state["hands"][p2]["numbers"] = [5]
    state["deck"].append({"kind": "number", "value": 5, "label": "5"})
    state, _ = game.handle_action(state, p2, False, "hit", {})
    assert state["hands"][p2]["status"] == "busted"
    assert state["hands"][p2]["busted_card"] == 5
    # Restore p2 to active for remaining expansion checks
    state["hands"][p2]["status"] = "active"
    state["hands"][p2]["busted_card"] = None
    state["hands"][p2]["numbers"] = []
    state["turn_index"] = 2

    # 3. Expansion: Sabotage -5 on p0
    state["deck"].append({"kind": "action", "action": "sabotage_minus5", "label": "Sabotagem -5"})
    state, _ = game.handle_action(state, p2, False, "hit", {})
    assert state["phase"] == "pending_target"
    state, _ = game.handle_action(state, p2, False, "choose_target", {"target_player_id": p0})
    assert -5 in state["hands"][p0]["modifiers"]

    # 4. Expansion: Steal Highest (both p1 and p2 have numbers -> prompts target selection -> p0 steals 7 from p1)
    state["turn_index"] = 0
    state["hands"][p2]["numbers"] = [3]
    state["deck"].append({"kind": "action", "action": "steal_highest", "label": "Roubar Maior"})
    state, _ = game.handle_action(state, p0, False, "hit", {})
    assert state["phase"] == "pending_target"
    state, _ = game.handle_action(state, p0, False, "choose_target", {"target_player_id": p1})
    assert 7 in state["hands"][p0]["numbers"]
    assert 7 not in state["hands"][p1]["numbers"]

    # 5. Flip 7 (+15 bonus) ends the round immediately and hits target_score (100)!
    state["turn_index"] = 0
    state["hands"][p0]["numbers"] = [1, 2, 3, 4, 5, 6]
    state["hands"][p0]["modifiers"] = []
    state["hands"][p0]["multipliers"] = [3]  # ×3 expansion multiplier!
    state["deck"].append({"kind": "number", "value": 12, "label": "12"})
    # (1+2+3+4+5+6+12)*3 + 15 = 33*3 + 15 = 114 >= 100 -> instant match victory!
    state, status = game.handle_action(state, p0, False, "hit", {})
    assert status == "finished"
    assert state["phase"] == "finished"
    assert p0 in state["winner_ids"]
    assert state["total_scores"][p0] == 114


# =============================================================================
# 5B. IMAGEM & AÇÃO (MÍMICA) — FULL SIMULATION
# =============================================================================

def test_imagem_acao_mime_flow_secrecy_and_win():
    game = ImagemAcaoGame()
    state = game.create_initial_state(
        make_players(4), options={"mode": "teams", "duration": 60, "target_score": 5}
    )

    assert state["phase"] == "ready"
    actor_id = state["actor_id"]
    other_id = next(p["id"] for p in state["players"] if p["id"] != actor_id)

    # ONLY the actor sees the 5-word card options & secret word; others & TV see only category
    actor_view = game.get_client_state(state, actor_id)
    assert len(actor_view["card_options"]) == 5
    assert [o["category"] for o in actor_view["card_options"]] == ["Ação", "Filme", "Livro", "Objeto", "Livre"]
    assert actor_view["word"] == state["card"]["word"]
    assert game.get_client_state(state, other_id)["word"] is None
    assert game.get_client_state(state, other_id)["card_options"] == []
    assert game.get_client_state(state, "tv-screen")["word"] is None
    assert game.get_client_state(state, "tv-screen")["category"] == state["card"]["category"]

    # Actor selects option #2 (Livro) -> active card & category update
    state, _ = game.handle_action(state, actor_id, False, "select_option", {"index": 2})
    assert state["card"]["category"] == "Livro"
    assert state["card"]["word"] == state["card_options"][2]["word"]
    assert game.get_client_state(state, "tv-screen")["category"] == "Livro"

    # Actor rerolls card & starts timer
    old_word = state["card"]["word"]
    state, _ = game.handle_action(state, actor_id, False, "reroll_card", {})
    assert state["card"]["word"] != old_word

    state, _ = game.handle_action(state, actor_id, False, "start_timer", {})
    assert state["phase"] == "acting"
    assert state["timer_started_at"] is not None

    # Team guesses correctly -> +1 pt & reveals word to everyone
    state, status = game.handle_action(state, actor_id, False, "mark_correct", {})
    assert status == "in_progress"
    assert state["phase"] == "turn_result"
    assert state["scores"]["A"] == 1
    assert game.get_client_state(state, "tv-screen")["word"] == state["card"]["word"]

    # Next turn switches to Team B
    state, _ = game.handle_action(state, "tv-screen", False, "next_turn", {})
    assert state["phase"] == "ready"
    assert state["active_team"] == "B"
    assert state["round_number"] == 2

    # Missed turn gives 0 pts
    state, _ = game.handle_action(state, state["actor_id"], False, "start_timer", {})
    state, _ = game.handle_action(state, state["actor_id"], False, "mark_missed", {})
    assert state["scores"]["B"] == 0
    assert state["last_outcome"] == "missed"


# =============================================================================
# 5C. PLACAR (MARCADOR DE PONTOS) — SCORING & SAVED SCOREBOARDS
# =============================================================================

def test_placar_scoring_and_saved_scoreboards():
    game = PlacarGame()
    state = game.create_initial_state([])

    # Anyone can add people who are not logged into the game
    state, _ = game.handle_action(state, "any-user", False, "add_entry", {"name": "Alice"})
    state, _ = game.handle_action(state, "other-user", False, "add_entry", {"name": "Bob"})
    assert len(state["entries"]) == 2
    alice_id = state["entries"][0]["id"]
    bob_id = state["entries"][1]["id"]

    # Add and subtract points
    state, _ = game.handle_action(state, "any-user", False, "adjust_score", {"entry_id": alice_id, "delta": 10})
    state, _ = game.handle_action(state, "other-user", False, "adjust_score", {"entry_id": alice_id, "delta": -3})
    state, _ = game.handle_action(state, "other-user", False, "adjust_score", {"entry_id": bob_id, "delta": 5})
    assert state["entries"][0]["score"] == 7
    assert state["entries"][1]["score"] == 5

    # Save, list, update, load, and delete via REST API + SQLite
    with TestClient(app) as client:
        save_res = client.post(
            "/api/scoreboards",
            json={"name": "Truco de Sexta", "entries": state["entries"]},
        )
        assert save_res.status_code == 200
        saved = save_res.json()
        assert saved["name"] == "Truco de Sexta"
        assert len(saved["entries"]) == 2

        list_res = client.get("/api/scoreboards")
        assert list_res.status_code == 200
        boards = list_res.json()["scoreboards"]
        assert any(b["id"] == saved["id"] and b["name"] == "Truco de Sexta" for b in boards)

        # Load saved scoreboard back into a fresh state
        fresh = game.create_initial_state([])
        loaded, _ = game.handle_action(
            fresh, "any-user", False, "load_board", {"name": saved["name"], "entries": saved["entries"]}
        )
        assert loaded["board_name"] == "Truco de Sexta"
        assert loaded["entries"][0]["score"] == 7

        # Reset scores to 0
        loaded, _ = game.handle_action(loaded, "any-user", False, "reset_scores", {})
        assert all(e["score"] == 0 for e in loaded["entries"])

        # Delete saved scoreboard
        del_res = client.delete(f"/api/scoreboards/{saved['id']}")
        assert del_res.status_code == 200


# =============================================================================
# 5D. ONDE ESTAMOS?, CAIXA DE MESA, AVATARS & GAME NIGHT
# =============================================================================

def test_onde_estamos_secrecy_voting_and_spy_guess():
    game = OndeEstamosGame()
    players = make_players(5)
    state = game.create_initial_state(players)

    spy_id = state["spy_ids"][0]
    local_id = next(p["id"] for p in players if p["id"] != spy_id)

    # Spy does NOT see location; local sees location + role; TV sees neither
    assert game.get_client_state(state, spy_id)["location"] is None
    assert game.get_client_state(state, spy_id)["is_spy"] is True
    assert game.get_client_state(state, local_id)["location"] == state["location"]
    assert game.get_client_state(state, "tv-screen")["location"] is None

    # Spy guesses correctly -> spies win
    s_win, _ = game.handle_action(state, spy_id, False, "spy_guess", {"location": state["location"]})
    assert s_win["phase"] == "finished"
    assert s_win["winner"] == "spies"

    # Voting catches spy -> locals win
    state, _ = game.handle_action(state, local_id, True, "start_voting", {})
    for p in players:
        state, _ = game.handle_action(state, p["id"], False, "cast_vote", {"suspect_id": spy_id})
    assert state["phase"] == "finished"
    assert state["winner"] == "locals"


def test_caixa_mesa_and_game_night_api():
    game = CaixaMesaGame()
    state = game.create_initial_state([])

    state, _ = game.handle_action(state, "u1", False, "roll_dice", {"sides": 20, "count": 2, "actor_name": "Ana"})
    assert len(state["last_roll"]["rolls"]) == 2
    assert 2 <= state["last_roll"]["total"] <= 40

    state, _ = game.handle_action(state, "u1", False, "flip_coin", {"actor_name": "Ana"})
    assert state["last_coin"]["result"] in ("CARA", "COROA")

    state, _ = game.handle_action(state, "u1", False, "pick_first", {"names": ["Ana", "Beto", "Cris"]})
    assert state["last_pick"]["winner"] in ("Ana", "Beto", "Cris")

    state, _ = game.handle_action(state, "u1", False, "split_teams", {"names": ["Ana", "Beto", "Cris", "Dani"], "num_teams": 2})
    assert len(state["last_teams"]["teams"]) == 2

    with TestClient(app) as client:
        # Avatar persisted on login
        login_res = client.post("/api/auth/login", json={"name": "Dino", "avatar": "🦖"})
        assert login_res.status_code == 200
        assert login_res.json()["avatar"] == "🦖"

        # Game Night award & reset
        client.post("/api/game-night/reset")
        aw = client.post("/api/game-night/award", json={"names": ["Dino"], "points": 2})
        assert aw.status_code == 200
        entries = aw.json()["entries"]
        assert entries[0]["name"] == "Dino"
        assert entries[0]["points"] == 2
        assert entries[0]["avatar"] == "🦖"
        client.post("/api/game-night/reset")


def test_parlamento_secreto_full_flow_and_win_conditions():
    game = ParlamentoGame()
    players = make_players(5)
    state = game.create_initial_state(players)

    assert state["phase"] == "nominate"
    assert len(state["deck"]) == 17
    pres_id = state["president_id"]
    chanc_id = state["eligible_chancellor_ids"][0] if "eligible_chancellor_ids" in state else next(
        p["id"] for p in players if p["id"] != pres_id
    )

    # Nominate & approve
    state, _ = game.handle_action(state, pres_id, False, "nominate_chancellor", {"target_id": chanc_id})
    assert state["phase"] == "vote"
    for p in players:
        state, _ = game.handle_action(state, p["id"], False, "cast_vote", {"vote": "yes"})
    assert state["phase"] == "president_discard"
    assert len(game.get_client_state(state, pres_id)["hand"]) == 3
    assert game.get_client_state(state, chanc_id)["hand"] == []

    # President discards 1, Chancellor enacts 1
    state, _ = game.handle_action(state, pres_id, False, "president_discard", {"index": 0})
    assert state["phase"] == "chancellor_enact"
    assert len(game.get_client_state(state, chanc_id)["hand"]) == 2
    state, _ = game.handle_action(state, chanc_id, False, "chancellor_enact", {"index": 0})
    assert state["reformist_laws"] + state["authoritarian_laws"] == 1

    # Executing the Secret Leader gives instant Reformist victory!
    state["phase"] = "power"
    state["active_power"] = "execute"
    state["president_id"] = next(p["id"] for p in players if p["id"] != state["leader_id"])
    state, status = game.handle_action(
        state, state["president_id"], False, "use_power", {"target_id": state["leader_id"]}
    )
    assert status == "finished"
    assert state["winner"] == "reformist"


def test_sueca_rings_kings_cup_full_deck_and_fourth_king():
    game = SuecaGame()
    players = make_players(4)
    state = game.create_initial_state(players)
    assert len(state["deck"]) == 52

    fourth_king_seen = False
    for i in range(52):
        pid = players[i % 4]["id"]
        state, _ = game.handle_action(state, pid, False, "draw_card", {})
        if state["current_card"]["is_fourth_king"]:
            fourth_king_seen = True

    assert fourth_king_seen
    assert state["kings_drawn"] == 4
    assert state["remaining_cards"] == 0 if "remaining_cards" in state else len(state["deck"]) == 0
    assert state["phase"] == "finished"

    # New deck resets cleanly
    state, _ = game.handle_action(state, players[0]["id"], True, "new_deck", {})
    assert len(state["deck"]) == 52
    assert state["kings_drawn"] == 0
    assert state["phase"] == "playing"


# =============================================================================
# 6. API, AUTH, QR, PUBLIC URL, WEBSOCKET & SQLITE PERSISTENCE TESTS
# =============================================================================

def test_hanabi_full_simulation_visibility_clues_fuses_and_endgame():
    game = HanabiGame()

    # 3 players -> 5 cards each; 6-color rainbow option -> 60 cards total (45 left in deck)
    st3 = game.create_initial_state(make_players(3), options={"rainbow": True})
    assert len(st3["colors"]) == 6
    assert all(len(st3["hands"][p["id"]]) == 5 for p in st3["players"])
    assert len(st3["deck"]) == 45

    # 4 players -> 4 cards each, 5 colors (50 cards -> 34 left in deck)
    state = game.create_initial_state(make_players(4))
    assert len(state["colors"]) == 5
    assert all(len(state["hands"][p["id"]]) == 4 for p in state["players"])
    assert len(state["deck"]) == 34
    assert state["clues"] == 8
    assert state["fuses"] == 3

    curr = state["players"][state["turn_index"]]["id"]
    other = [p["id"] for p in state["players"] if p["id"] != curr][0]

    # Visibility: player hides own hand, sees ally hand; screen/spectator hides all hands
    cv_curr = game.get_client_state(state, curr)
    assert all(c["hidden"] and c["color"] is None and c["number"] is None for c in cv_curr["hands"][curr])
    assert all((not c["hidden"]) and c["color"] is not None and c["number"] is not None for c in cv_curr["hands"][other])

    cv_screen = game.get_client_state(state, "tv-screen-id")
    for pid in cv_screen["hands"]:
        assert all(c["hidden"] and c["color"] is None and c["number"] is None for c in cv_screen["hands"][pid])

    # Cannot discard when clues == 8
    with pytest.raises(GameError):
        game.handle_action(state, curr, True, "discard_card", {"card_index": 0})

    # Give valid color clue to other player
    target_card = state["hands"][other][0]
    state, status = game.handle_action(
        state,
        curr,
        False,
        "give_clue",
        {"target_player_id": other, "clue_type": "color", "clue_value": target_card["color"]},
    )
    assert status == "in_progress"
    assert state["clues"] == 7
    assert state["hands"][other][0]["known_color"] == target_card["color"]

    # Reject clue matching 0 cards
    curr2 = state["players"][state["turn_index"]]["id"]
    other2 = [p["id"] for p in state["players"] if p["id"] != curr2][0]
    present_nums = {c["number"] for c in state["hands"][other2]}
    missing_nums = [n for n in (1, 2, 3, 4, 5) if n not in present_nums]
    if missing_nums:
        with pytest.raises(GameError):
            game.handle_action(
                state,
                curr2,
                False,
                "give_clue",
                {"target_player_id": other2, "clue_type": "number", "clue_value": missing_nums[0]},
            )

    # Discard recovers +1 clue (back to 8)
    state, status = game.handle_action(state, curr2, False, "discard_card", {"card_index": 0})
    assert status == "in_progress"
    assert state["clues"] == 8
    assert len(state["discard"]) == 1

    # Deterministic play_card: force a playable 1 and a playable 5 (recovering clue)
    curr3 = state["players"][state["turn_index"]]["id"]
    state["clues"] = 6
    state["hands"][curr3][0] = {"id": 901, "color": "red", "number": 1, "known_color": None, "known_number": None}
    state, status = game.handle_action(state, curr3, False, "play_card", {"card_index": 0})
    assert status == "in_progress"
    assert state["stacks"]["red"] == 1

    # Playing a 5 on stack 4 recovers +1 clue
    curr4 = state["players"][state["turn_index"]]["id"]
    state["stacks"]["red"] = 4
    state["hands"][curr4][0] = {"id": 902, "color": "red", "number": 5, "known_color": None, "known_number": None}
    state, status = game.handle_action(state, curr4, False, "play_card", {"card_index": 0})
    assert status == "in_progress"
    assert state["stacks"]["red"] == 5
    assert state["clues"] == 7

    # 3 wrong plays trigger explosion (score = 0)
    for step in range(3):
        c_pid = state["players"][state["turn_index"]]["id"]
        state["hands"][c_pid][0] = {"id": 910 + step, "color": "blue", "number": 5, "known_color": None, "known_number": None}
        state, status = game.handle_action(state, c_pid, False, "play_card", {"card_index": 0})
    assert status == "finished"
    assert state["phase"] == "finished"
    assert state["result"] == "exploded"
    cv_end = game.get_client_state(state, curr)
    assert cv_end["score"] == 0
    assert all(not c["hidden"] for c in cv_end["hands"][curr])

    # Only host can start new_round
    with pytest.raises(GameError):
        game.handle_action(state, curr, False, "new_round", {})
    state, status = game.handle_action(state, curr, True, "new_round", {})
    assert status == "in_progress"
    assert state["round_number"] == 2
    assert state["fuses"] == 3


def test_acerte_ou_caia_full_flow_presenter_and_final_challenge():
    game = AcerteOuCaiaGame()
    state = game.create_initial_state(make_players(4), options={"duration": 30})

    assert state["phase"] == "choose_opponent"
    assert state["duration"] == 30
    assert "lives" not in state  # No leader lives rule

    leader = state["leader_id"]
    others = [p["id"] for p in state["players"] if p["id"] != leader]
    opp1, opp2, opp3 = others

    # Leader picks first opponent
    state, status = game.handle_action(state, leader, False, "choose_opponent", {"target_player_id": opp1})
    assert status == "in_progress"
    assert state["phase"] == "duel"
    assert state["active_player_id"] == leader

    # Everyone sees the question & masked letters; active player does NOT see secret_answer
    cv_active = game.get_client_state(state, leader)
    cv_presenter = game.get_client_state(state, opp2)
    assert cv_active["current_question"]["question"] == cv_presenter["current_question"]["question"]
    assert cv_active["current_question"]["masked"] == cv_presenter["current_question"]["masked"]
    assert cv_active["secret_answer"] is None
    assert cv_presenter["secret_answer"] == state["current_question"]["answer"]

    # Active player cannot validate their own answer
    with pytest.raises(GameError):
        game.handle_action(state, leader, True, "mark_correct", {})

    # Presenter marks leader correct -> turn switches to opp1
    state, _ = game.handle_action(state, opp2, False, "mark_correct", {})
    assert state["active_player_id"] == opp1

    # Presenter marks opp1 fall -> opp1 eliminated, leader picks coin
    state, _ = game.handle_action(state, opp2, False, "mark_fall", {})
    assert opp1 in state["eliminated_ids"]
    assert state["phase"] == "coin_pick"

    # Force deterministic cash coin and pick side A
    state["coin"]["A"] = {"kind": "cash", "value": 20000, "label": "+R$ 20.000"}
    state, _ = game.handle_action(state, leader, False, "pick_coin", {"side": "A"})
    assert state["phase"] == "coin_result"
    assert state["pot"] == 20000

    state, _ = game.handle_action(state, leader, False, "continue_after_coin", {})
    assert state["phase"] == "choose_opponent"

    # Duel 2: leader challenges opp2 and leader falls -> opp2 becomes new leader, pot resets to 0
    state, _ = game.handle_action(state, leader, False, "choose_opponent", {"target_player_id": opp2})
    state, _ = game.handle_action(state, opp3, False, "mark_fall", {})
    assert leader in state["eliminated_ids"]
    assert state["leader_id"] == opp2
    assert state["pot"] == 0
    assert state["phase"] == "choose_opponent"

    # Duel 3: opp2 challenges opp3, opp2 gets it right, opp3 falls -> coin -> final_offer
    state, _ = game.handle_action(state, opp2, False, "choose_opponent", {"target_player_id": opp3})
    state, _ = game.handle_action(state, leader, True, "mark_correct", {})
    state, _ = game.handle_action(state, leader, True, "mark_fall", {})
    assert state["phase"] == "coin_pick"
    state["coin"]["B"] = {"kind": "cash", "value": 30000, "label": "+R$ 30.000"}
    state, _ = game.handle_action(state, opp2, False, "pick_coin", {"side": "B"})
    state, _ = game.handle_action(state, opp2, False, "continue_after_coin", {})
    assert state["phase"] == "final_offer"
    assert state["pot"] == 30000

    # Branch A: taking half finishes with 15000
    st_half, status_half = game.handle_action(state, opp2, False, "take_half", {})
    assert status_half == "finished"
    assert st_half["final_prize"] == 15000
    assert st_half["outcome"] == "took_half"

    # Branch B: Final Challenge (10 questions in 2 min) with pass + 10 correct -> doubles to 60000
    state, _ = game.handle_action(state, opp2, False, "start_final", {})
    assert state["phase"] == "final_challenge"
    first_q = state["current_question"]["question"]
    state, _ = game.handle_action(state, leader, True, "pass_final_question", {})
    assert state["current_question"]["question"] != first_q

    for i in range(10):
        state, status = game.handle_action(state, leader, True, "mark_correct", {})
        if i < 9:
            assert status == "in_progress"
        else:
            assert status == "finished"
            assert state["outcome"] == "won_final"
            assert state["final_prize"] == 60000
            assert state["winner_id"] == opp2


def test_acerte_ou_caia_tiered_bank_and_progressive_deck():
    from backend.games.acerte_ou_caia_questions import (
        EASY_QUESTIONS,
        HARD_QUESTIONS,
        MEDIUM_QUESTIONS,
        QUESTION_BANK,
    )

    assert len(EASY_QUESTIONS) == 75
    assert len(MEDIUM_QUESTIONS) == 100
    assert len(HARD_QUESTIONS) >= 125
    assert len(QUESTION_BANK) >= 300
    assert len({q for _, _, q, _ in QUESTION_BANK}) == len(QUESTION_BANK)

    game = AcerteOuCaiaGame()
    state = game.create_initial_state(make_players(4))
    counts = state["tier_counts"]
    assert 5 <= counts["facil"] <= 20
    assert 5 <= counts["medio"] <= 20
    assert 5 <= counts["dificil"] <= 20

    deck = state["question_deck"]
    assert len(deck) == counts["facil"] + counts["medio"] + counts["dificil"]
    diffs = [q["difficulty"] for q in deck]
    expected_diffs = (
        ["facil"] * counts["facil"]
        + ["medio"] * counts["medio"]
        + ["dificil"] * counts["dificil"]
    )
    assert diffs == expected_diffs


def test_api_catalog_qr_and_login_persistence():
    with TestClient(app) as client:
        # All games registered in catalog
        games_res = client.get("/api/games")
        assert games_res.status_code == 200
        game_types = {g["game_type"] for g in games_res.json()["games"]}
        assert game_types == {
            "acerte_ou_caia",
            "ito",
            "resistance",
            "sintonia",
            "artista_falso",
            "flip7",
            "hanabi",
            "imagem_acao",
            "onde_estamos",
            "parlamento",
            "sueca",
            "placar",
            "caixa_mesa",
        }

        # QR endpoint returns valid PNG
        qr_res = client.get("/api/qr?url=https://mangue.trycloudflare.com")
        assert qr_res.status_code == 200
        assert qr_res.headers["content-type"] == "image/png"
        assert qr_res.content[:8] == b"\x89PNG\r\n\x1a\n"

        # Public URL endpoint responds cleanly
        pub_res = client.get("/api/public-url")
        assert pub_res.status_code == 200
        assert "public_url" in pub_res.json()

        # Login + case-insensitive name fallback
        p1 = client.post("/api/auth/login", json={"name": "Teo"}).json()
        p2 = client.post("/api/auth/login", json={"name": "Ana"}).json()
        p1_rec = client.post("/api/auth/login", json={"name": "  TEO ", "player_id": "invalid-uuid"}).json()
        assert p1_rec["player_id"] == p1["player_id"]

        # WebSocket Ito match + Screen Mode + SQLite persistence
        tv = client.post("/api/auth/login", json={"name": "TV_Test"}).json()
        with client.websocket_connect(f"/ws/rooms/ito?player_id={tv['player_id']}") as ws_tv:
            _ = ws_tv.receive_json()
            ws_tv.send_json({"type": "toggle_screen", "is_screen": True})
            st_tv = ws_tv.receive_json()
            assert st_tv["you"]["is_screen"] is True

            with client.websocket_connect(f"/ws/rooms/ito?player_id={p1['player_id']}") as ws1:
                _ = ws1.receive_json()
                _ = ws_tv.receive_json()

                with client.websocket_connect(f"/ws/rooms/ito?player_id={p2['player_id']}") as ws2:
                    _ = ws2.receive_json()
                    _ = ws1.receive_json()
                    _ = ws_tv.receive_json()

                    ws_tv.send_json({"type": "start_match"})
                    m_tv = ws_tv.receive_json()
                    m1 = ws1.receive_json()
                    m2 = ws2.receive_json()

                    # Screen does NOT get a number; players DO
                    assert m_tv["match"]["state"]["my_number"] is None
                    assert m1["match"]["state"]["my_number"] is not None
                    assert m2["match"]["state"]["my_number"] is not None

                    # Non-host adds p1 to empty queue
                    ws2.send_json({
                        "type": "game_action",
                        "action": "add_to_queue",
                        "payload": {"target_player_id": p1["player_id"]},
                    })
                    u_tv = ws_tv.receive_json()
                    _ = ws1.receive_json()
                    _ = ws2.receive_json()
                    assert u_tv["match"]["state"]["ordered_ids"] == [p1["player_id"]]

        # State persisted in SQLite after everyone disconnects
        persisted = client.get(f"/api/rooms/ito?player_id={p1['player_id']}").json()
        assert persisted["match"]["state"]["ordered_ids"] == [p1["player_id"]]
        assert persisted["match"]["state"]["my_number"] == m1["match"]["state"]["my_number"]


def test_local_mode_content_endpoint():
    with TestClient(app) as client:
        res = client.get("/api/local/content")
        assert res.status_code == 200
        data = res.json()
        assert len(data["ito_themes"]) >= 10
        assert all(len(p) == 2 for p in data["sintonia_pairs"])
        assert all(len(w) == 2 for w in data["artista_words"])
        # Static files for the local mode are served
        assert client.get("/static/js/sala.js").status_code == 200
        # Arquivos do site não ficam presos no cache do celular
        index = client.get("/")
        assert index.headers["cache-control"] == "no-cache"
        assert "/static/js/sala.js?v=" in index.text
        assert "/static/js/app.js?v=" in index.text
        assert client.get("/static/js/app.js").headers["cache-control"] == "no-cache"
