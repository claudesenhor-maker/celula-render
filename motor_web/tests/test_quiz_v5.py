"""quiz v5 "variado" (13/12/2026, frente estudo-canais/odd): tempo por cena, revelacao por cena (ache os N, diferencas,
contagem), loop no fim e sons que batem com o desenho do quiz.js."""
import importlib.util
import os
import sys
import tempfile
import types
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))


def carregar():
    if "sfx" not in sys.modules:                           # o teste nao mistura audio
        falso = types.ModuleType("sfx"); falso.SR = 48000; sys.modules["sfx"] = falso
    spec = importlib.util.spec_from_file_location("montar_web_quiz_v4", os.path.join(AQUI, "..", "montar_web.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


class QuizV5(unittest.TestCase):
    def setUp(self):
        self.m = carregar()
        self.m._silencio = lambda caminho, dur: caminho

    def linha(self, spec):
        with tempfile.TemporaryDirectory() as tmp:
            self.m.linha_do_tempo(spec, tmp, "demo", {})
        return spec

    def test_tempo_por_cena_loop_e_revela(self):
        sp = self.linha({"estilo": "quiz", "semente": "x", "rodadas_max": 5, "fim_s": 0.6, "loop_s": 0.4, "cenas": [
            {"mecanica": "cor", "tempo_s": 3}, {"mecanica": "espelhado", "alvos": 4, "tempo_s": 9},
            {"mecanica": "contagem", "alvos": 11, "tempo_s": 9}, {"mecanica": "diferencas", "tempo_s": 15}, {"mecanica": "memoria", "tempo_s": 7}]})
        self.assertAlmostEqual(sp["dur_s"], 3 + 9 + 9 + 15 + 7 + 1.0, places=3)
        rv = [c["revela_s"] for c in sp["cenas"]]
        self.assertEqual(rv, [0.8, round(0.5 + 0.3 * 4, 3), round(1.0 + 0.12 * 11, 3), round(0.5 + 0.3 * 3, 3), 0.8])
        self.assertEqual(sp["cenas"][2]["alvos"], 11)
        self.assertEqual(sp["cenas"][4]["memo_s"], 2.5)

    def test_sons_um_por_alvo_e_tique_opcional(self):
        sp = self.linha({"estilo": "quiz", "semente": "y", "fim_s": 0.6, "som": {"tique": "nenhum", "revela": "sino"},
                         "cenas": [{"mecanica": "espelhado", "alvos": 3, "tempo_s": 6}]})
        ev = self.m.eventos_sonoros(sp)
        nomes = [e["nome"] for e in ev]
        self.assertNotIn("tique", nomes); self.assertIn("sino", nomes)
        r0 = self.m._relogio_quiz(sp, sp["cenas"][0])
        pops = sorted(e["t"] for e in ev if e["nome"] == "pop" and e["t"] > 0)
        self.assertEqual(pops, [round(r0 + 0.05 + 0.3, 3), round(r0 + 0.05 + 0.6, 3)])


if __name__ == "__main__":
    unittest.main()
