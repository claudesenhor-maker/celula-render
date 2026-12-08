"""quiz v4 (08/12/2026, frente odd-mini): linha do tempo do ODD ONE OUT no formato SiS GAMING -- 3 rodadas de
3,5/4,0/4,5 s + 0,6 s de respiro (12,6 s), sem encerramento/CTA; molde board de 7 s; o piso antigo (42,6 s) saiu."""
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


class QuizV4(unittest.TestCase):
    def setUp(self):
        self.m = carregar()
        self.m._silencio = lambda caminho, dur: caminho

    def spec_antigo(self, n=4):
        """o que o n8n manda hoje: 4-5 niveis com dur_s 4-9 s"""
        return {"estilo": "quiz", "narrado": False, "cenas": [{"acao": "nivel", "dur_s": 4 + k} for k in range(n)]}

    def test_spec_antigo_vira_3_rodadas_de_12_6_s(self):
        s = self.spec_antigo(5)
        self.m.linha_do_tempo(s, tempfile.mkdtemp(), "mudo")
        self.assertEqual(len(s["cenas"]), 3)
        self.assertAlmostEqual(s["dur_s"], 3.5 + 4.0 + 4.5 + 0.6, places=3)
        self.assertNotIn("cta_s", s)
        self.assertEqual(s["revela_s"], 0.8)
        self.assertEqual(s["fim_s"], 0.6)
        self.assertLessEqual(s["dur_s"], 15.0)

    def test_tempos_s_e_rodadas_max(self):
        s = self.spec_antigo(4); s["tempos_s"] = [3, 3.5, 4, 4.5]; s["rodadas_max"] = 4
        self.m.linha_do_tempo(s, tempfile.mkdtemp(), "mudo")
        self.assertAlmostEqual(s["dur_s"], 15.0 + 0.6, places=3)

    def test_board_7_s(self):
        s = {"estilo": "quiz", "narrado": False, "molde": "board", "cenas": [{"dur_s": 5}, {"dur_s": 5}]}
        self.m.linha_do_tempo(s, tempfile.mkdtemp(), "mudo")
        self.assertEqual(len(s["cenas"]), 1)
        self.assertAlmostEqual(s["dur_s"], 7.0, places=3)
        ev = self.m.eventos_sonoros(s)
        self.assertAlmostEqual(max(e["t"] for e in ev if e["nome"] == "plim"), 7.0 - 1.0 + 0.05, places=3)
        self.assertEqual(len([e for e in ev if e["nome"].startswith("tique")]), 5)

    def test_plim_na_revelacao_e_tique_acelera(self):
        s = self.spec_antigo(3)
        self.m.linha_do_tempo(s, tempfile.mkdtemp(), "mudo")
        ev = self.m.eventos_sonoros(s)
        plims = sorted(e["t"] for e in ev if e["nome"] == "plim")
        self.assertEqual(len(plims), 3)
        ultima = s["cenas"][-1]
        self.assertAlmostEqual(plims[-1], ultima["fim"] - 0.6 - 0.8 + 0.05, places=3)
        r1 = [e["t"] for e in ev if e["nome"].startswith("tique") and e["t"] < s["cenas"][0]["fim"]]
        passos = [round(b - a, 3) for a, b in zip(r1, r1[1:])]
        self.assertIn(0.5, passos); self.assertIn(0.25, passos)
        self.assertFalse([e for e in ev if e["nome"] == "pop" and e["t"] > 0], "sem pops de encerramento")

    def test_outros_estilos_nao_mudam(self):
        s = {"estilo": "escala", "narrado": False, "cenas": [{"dur_s": 4}, {"dur_s": 5}, {"dur_s": 6}]}
        self.m.linha_do_tempo(s, tempfile.mkdtemp(), "mudo")
        self.assertNotIn("cta_s", s)
        self.assertAlmostEqual(s["dur_s"], 15, places=3)


if __name__ == "__main__":
    unittest.main()
