"""22/12: numeros por extenso so' na voz; as marcas continuam uma por palavra do roteiro."""
import os
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import voz_livre as V  # noqa: E402

TEXTO = "El General Sherman: 84 metros. Tú: 1,70 metros a 16 km/h."


class Marcas(unittest.TestCase):
    def _rodar(self, cfg, ouvidas):
        dito = {}

        class Modelo:
            def __init__(self, *a, **k): pass

            def transcribe(self, *a, **k):
                return [SimpleNamespace(words=[SimpleNamespace(word=" " + p, start=i * .4, end=i * .4 + .35) for i, p in enumerate(ouvidas)])], None
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(sys.modules, {"faster_whisper": SimpleNamespace(WhisperModel=Modelo)}), \
                mock.patch.object(V, "_chatterbox", lambda t, c, cru, tmp: (dito.setdefault("t", t), open(cru, "w").close())), \
                mock.patch.object(V, "_acabamento", lambda a, b: None), mock.patch.object(V, "_duracao", lambda w: len(ouvidas) * .4):
            V._WH.clear()
            m = V._sintetizar_local(TEXTO, cfg, os.path.join(d, "x.wav"))
            V._WH.clear()
        return dito["t"], m

    def test_whisper_devolve_algarismos(self):
        t, m = self._rodar({"motor": "chatterbox", "voice": "es-MX-JorgeNeural"}, "El General Sherman 84 metros Tú 1,70 metros a 16 km/h".split())
        self.assertEqual(t, "El General Sherman: ochenta y cuatro metros. Tú: uno coma setenta metros a dieciséis kilómetros por hora.")
        self.assertEqual([x["palavra"] for x in m], TEXTO.split())
        self.assertAlmostEqual(m[3]["inicio_s"], 1.2, places=2)      # "84" no tempo em que foi ouvido
        self.assertAlmostEqual(m[4]["inicio_s"], 1.6, places=2)
        self.assertTrue(all(a["inicio_s"] <= b["inicio_s"] for a, b in zip(m, m[1:])))

    def test_whisper_devolve_por_extenso(self):
        falado = V._texto_falado(TEXTO, {"voice": "es"})[0].split()
        _, m = self._rodar({"voice": "es-MX-JorgeNeural"}, falado)
        self.assertEqual([x["palavra"] for x in m], TEXTO.split())
        self.assertAlmostEqual(m[3]["inicio_s"], 3 * .4, places=2)
        self.assertAlmostEqual(m[3]["fim_s"], 5 * .4 + .35, places=2)

    def test_outras_linguas_e_desligado(self):
        for cfg in ({"voice": "pt-BR-FranciscaNeural"}, {"voice": "es-MX-JorgeNeural", "numeros_extenso": False}):
            self.assertEqual(V._texto_falado("mide 84 metros", cfg), ("mide 84 metros", None))


if __name__ == "__main__":
    unittest.main()
