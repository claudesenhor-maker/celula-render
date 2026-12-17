"""17/12 (intervencao MINI QUE PASARIA): cena 2 viva so' no lowpoly com a flag; atraso do infografico; sons acompanham;
audio P4 (curva do gancho)."""
import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
import montar_web as M  # noqa: E402
import sfx as S  # noqa: E402


def _spec(atraso=None, esquema=True):
    c2 = {"texto": "Tu lengua se pega al metal, porque el frio congela la saliva.", "ini": 4.0, "fim": 9.0, "acao": "x_sem_som"}
    if esquema:
        c2["esquema"] = {"tipo": "passos", "itens": [{"icone": "gota", "texto": "a"}, {"icone": "x", "texto": "b"}, {"icone": "sol", "texto": "c"}]}
    if atraso is not None:
        c2["esq_atraso"] = atraso
    return {"estilo": "lowpoly", "cena2_viva": True, "cenas": [{"texto": "x", "ini": 0.0, "fim": 4.0}, c2, {"texto": "y", "ini": 9.0, "fim": 12.0}]}


class Cena2VivaTest(unittest.TestCase):
    def test_flag_so_no_lowpoly(self):
        self.assertTrue(M._cena2_viva({"estilo": "lowpoly", "cena2_viva": True}))
        self.assertFalse(M._cena2_viva({"estilo": "lowpoly"}))
        self.assertFalse(M._cena2_viva({"estilo": "escala", "cena2_viva": True}))
        self.assertEqual(M.MIN_TROCA_S["lowpoly"], 3.0)   # sem a flag o piso continua

    def test_atraso_no_fim_da_primeira_oracao(self):
        sp = _spec()
        pal = []
        t = 4.05
        for w in sp["cenas"][1]["texto"].split():
            pal.append({"palavra": w, "ini": round(t, 3), "fim": round(t + 0.25, 3)}); t += 0.3
        a = M._atraso_esquema(sp, pal)
        # "Tu lengua se pega al metal," -> 'metal,' e' a 6a palavra: fim = 4,05 + 5*0,3 + 0,25 = 5,80 -> 1,80 s
        self.assertAlmostEqual(a, 1.8, places=2)

    def test_atraso_limitado_e_cena_curta(self):
        sp = _spec()
        sp["cenas"][1]["fim"] = 5.6   # 1,6 s: nao cabem os 3 itens depois de atraso nenhum
        self.assertEqual(M._atraso_esquema(sp, []), 0.0)
        self.assertEqual(M._atraso_esquema(_spec(esquema=False), []), 0.0)

    def test_sons_do_esquema_acompanham_o_atraso(self):
        base = [e for e in M.eventos_sonoros(_spec()) if e["t"] > 3.9 and e["t"] < 9.0]
        mov = [e for e in M.eventos_sonoros(_spec(atraso=1.2)) if e["t"] > 3.9 and e["t"] < 9.0]
        self.assertEqual(len(base), len(mov))
        for a, b in zip(base, mov):
            self.assertAlmostEqual(b["t"] - a["t"], 1.2, places=3)

    def test_sem_atraso_sons_identicos(self):
        sp = _spec(); sp.pop("cena2_viva")
        self.assertEqual(M.eventos_sonoros(sp), M.eventos_sonoros(_spec()))

    def test_curva_gancho(self):
        g = S._curva_gancho(48000, 48000, -7.0, 0.6)
        self.assertAlmostEqual(float(g[0]), 10 ** (-7 / 20), places=4)
        self.assertAlmostEqual(float(g[-1]), 1.0, places=4)
        self.assertTrue(np.all(np.diff(g) >= -1e-7))


if __name__ == "__main__":
    unittest.main()
