"""18/12 (intervencao Size Dive, SD-2 + audio, ee2-sd-002): `spec.mergulho_unidade_s` encurta so' a unidade e, no
mergulho, faz o master linear mirar -14 LUFS. Sem a chave (ou em outro estilo) nada muda."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import montar_web as MW  # noqa: E402

SPEC = {"estilo": "mergulho", "unidade": {"nome": "Ant", "tamanho_m": 0.005},
        "itens": [{"nome": "You", "tamanho_m": 1.75}, {"nome": "Earth", "tamanho_m": 12742000}],
        "final": {"pergunta": "Where does it end?"}}
ALVO = "loudnorm=I=-13.5:LRA=11:TP=-1.5"


class TestMergulhoSD(unittest.TestCase):
    def test_sem_chave_igual_a_hoje(self):
        c = MW._cenas_mergulho(dict(SPEC))
        self.assertEqual(c[0]["dur_s"], 2.0)
        self.assertEqual(c[-1]["dur_s"], 3.6)

    def test_com_chave_so_a_unidade_encurta(self):
        hoje, sd = MW._cenas_mergulho(dict(SPEC)), MW._cenas_mergulho(dict(SPEC, mergulho_unidade_s=1.4))
        self.assertEqual(sd[0]["dur_s"], 1.4)
        self.assertEqual([c["dur_s"] for c in sd[1:]], [c["dur_s"] for c in hoje[1:]])

    def test_limites(self):
        for v, esp in ((0.5, 1.2), (3, 2.0), ("x", 2.0), (0, 2.0), (None, 2.0), ("1.6", 1.6)):
            self.assertEqual(MW._unidade_mergulho_s({"mergulho_unidade_s": v}), esp, v)

    def test_master_so_mergulho_com_chave(self):
        s = dict(SPEC)
        self.assertEqual(MW._alvo_master_mergulho(s, "mergulho", ALVO), ALVO)
        self.assertNotIn("master", s)
        for est in ("escala", "lowpoly", "quiz"):
            s = dict(SPEC, estilo=est, mergulho_unidade_s=1.4)
            self.assertEqual(MW._alvo_master_mergulho(s, est, ALVO), ALVO)
            self.assertNotIn("master", s)
        s = dict(SPEC, mergulho_unidade_s=1.4)
        novo = MW._alvo_master_mergulho(s, "mergulho", ALVO)
        self.assertEqual(novo, "loudnorm=I=-14:LRA=11:TP=-1.5")
        self.assertEqual(s["master"]["versao"], "linear-sd-20261218")


if __name__ == "__main__":
    unittest.main()
