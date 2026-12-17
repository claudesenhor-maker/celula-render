"""16/12 (intervencao QTG, ee2-qtg-001): ritmo v2 so' no escala com a flag; compressao de pausas; master aac so' no escala."""
import os
import sys
import tempfile
import unittest
import wave

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
import montar_web as M  # noqa: E402


def _wav(caminho, trechos, sr=24000):
    """trechos = [(dur_s, tem_som)]"""
    x = []
    for d, som in trechos:
        n = int(d * sr)
        t = np.arange(n) / sr
        x.append((0.3 * np.sin(2 * np.pi * 220 * t)) if som else np.zeros(n))
    y = (np.concatenate(x) * 32000).astype("<i2")
    with wave.open(caminho, "w") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(y.tobytes())


class RitmoV2Test(unittest.TestCase):
    def test_flag_so_no_escala(self):
        self.assertTrue(M._ritmo_v2({"estilo": "escala", "ritmo_v2": True}))
        self.assertFalse(M._ritmo_v2({"estilo": "escala"}))
        self.assertFalse(M._ritmo_v2({"estilo": "lowpoly", "ritmo_v2": True}))
        self.assertFalse(M._ritmo_v2({"estilo": "quiz", "ritmo_v2": True}))

    def test_master_aac_so_no_escala(self):
        self.assertEqual(M.MASTER_AAC_ESTILOS, ("escala", "lowpoly", "quiz"))   # 17/12: lowpoly (MINI) e quiz (ODD) entraram
        self.assertEqual(M.MIN_TROCA_S["escala"], 3.8)

    def test_comprime_pausa_muda_e_anda_marcas(self):
        with tempfile.TemporaryDirectory() as tmp:
            w = os.path.join(tmp, "v.wav")
            _wav(w, [(0.5, True), (0.8, False), (0.5, True)])
            marcas = [{"palavra": "a", "inicio_s": 0.0, "fim_s": 0.5}, {"palavra": "b", "inicio_s": 1.3, "fim_s": 1.8}]
            novas, dur = M._comprimir_pausas(w, marcas, 1.8, 0.2)
            self.assertAlmostEqual(dur, 1.2, places=2)
            self.assertAlmostEqual(novas[1]["inicio_s"], 0.7, places=2)
            self.assertAlmostEqual(novas[1]["fim_s"], 1.2, places=2)

    def test_comprime_pausa_com_marcas_coladas(self):
        """r2: o whisper estica a palavra por cima da pausa; a pausa e' achada no audio."""
        with tempfile.TemporaryDirectory() as tmp:
            w = os.path.join(tmp, "v.wav")
            _wav(w, [(0.5, True), (0.6, False), (0.5, True), (0.3, False)])
            marcas = [{"palavra": "a", "inicio_s": 0.0, "fim_s": 1.05}, {"palavra": "b", "inicio_s": 1.05, "fim_s": 1.6}]
            novas, dur = M._comprimir_pausas(w, marcas, 1.9, 0.2)
            self.assertAlmostEqual(dur, 1.5, places=2)
            self.assertAlmostEqual(novas[1]["fim_s"], 1.2, places=2)

    def test_nao_corta_pausa_com_som(self):
        with tempfile.TemporaryDirectory() as tmp:
            w = os.path.join(tmp, "v.wav")
            _wav(w, [(1.8, True)])
            marcas = [{"palavra": "a", "inicio_s": 0.0, "fim_s": 0.5}, {"palavra": "b", "inicio_s": 1.3, "fim_s": 1.8}]
            novas, dur = M._comprimir_pausas(w, marcas, 1.8, 0.2)
            self.assertEqual(novas, marcas)
            self.assertEqual(dur, 1.8)


if __name__ == "__main__":
    unittest.main()
