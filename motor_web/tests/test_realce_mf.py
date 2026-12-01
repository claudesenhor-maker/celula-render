"""realce (01/12, motores-fieis): preset no formato, voz acelerada por atempo, planos longos divididos,
imagens prontas/locais com fallback e efeitos por preset -- sem rede e sem TTS."""
import importlib.util
import math
import os
import shutil
import struct
import sys
import tempfile
import unittest
import wave

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(AQUI, "..", ".."))
sys.path.insert(0, RAIZ)
sys.path.insert(0, os.path.join(AQUI, ".."))


def carregar():
    spec = importlib.util.spec_from_file_location("montar_web_realce", os.path.join(AQUI, "..", "montar_web.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


MW = carregar()
import realce_imagens as RI  # noqa: E402


def _tom(caminho, dur, sr=24000):
    with wave.open(caminho, "w") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(b"".join(struct.pack("<h", int(8000 * math.sin(2 * math.pi * 220 * i / sr))) for i in range(int(dur * sr))))


class RealceTest(unittest.TestCase):
    def test_formato_funde_preset(self):
        z, p = MW._formato("realce", "zack"), MW._formato("realce", "pordentro")
        self.assertNotIn("presets", z)
        self.assertIn("I=-11", z["loudnorm"]); self.assertEqual(z["trilha"]["genero"], "suspense")
        self.assertEqual(z["trilha"]["ganho_faixa_db"], -18)
        self.assertIn("I=-17", p["loudnorm"]); self.assertTrue(p.get("sem_trilha")); self.assertNotIn("trilha", p)
        self.assertEqual(MW._tp_do_estilo("realce", z), -1.0)
        self.assertIsNone(MW._tp_do_estilo("lowpoly", MW._formato("lowpoly")))
        self.assertGreater(p["plano_max_s"], z["plano_max_s"])

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg ausente")
    def test_atempo_leva_a_170_ppm_e_respeita_teto(self):
        with tempfile.TemporaryDirectory() as tmp:
            wav = os.path.join(tmp, "n0.wav")
            _tom(wav, 4.6)
            # 8 palavras em 4,0 s = 120 ppm (+0,6 s de silencio no fim)
            marcas = [{"palavra": f"w{k}", "inicio_s": k * 0.5, "fim_s": k * 0.5 + 0.45} for k in range(8)]
            novas, dur, f = MW._acelerar(wav, marcas, 4.6, 170 / 60.0, 1.35)
            self.assertAlmostEqual(f, 1.35, places=2)                 # 170/120 = 1,42 -> teto
            self.assertLess(dur, 4.0 / 1.35 + 0.15)                  # silencio do fim cortado
            self.assertAlmostEqual(novas[-1]["inicio_s"], 3.5 / 1.35, places=2)
            _tom(wav, 3.0)
            rapidas = [{"palavra": f"w{k}", "inicio_s": k * 0.3, "fim_s": k * 0.3 + 0.25} for k in range(10)]
            _, _, f2 = MW._acelerar(wav, rapidas, 3.0, 170 / 60.0, 1.35)
            self.assertEqual(f2, 1.0)                                 # ja' rapida: nunca desacelera

    def test_dividir_planos_longos(self):
        spec = {"cenas": [{"ini": 0.0, "fim": 2.0, "texto": "a b c", "camera": "push", "visual": "x"},
                          {"ini": 2.0, "fim": 6.0, "texto": "d e f g h i j", "camera": "push", "visual": "y", "imagem": "/a.jpg"},
                          {"ini": 6.0, "fim": 9.0, "texto": "k l", "camera": "mergulho", "visual": "z"}],
                "palavras": [{"palavra": w, "ini": 2.0 + 0.5 * k, "fim": 2.4 + 0.5 * k} for k, w in enumerate("defghij")]}
        RI.dividir_planos(spec, 2.4)
        cenas = spec["cenas"]
        self.assertEqual(len(cenas), 4)                               # 4 s -> 2 subplanos; mergulho nao divide
        self.assertEqual(cenas[2]["imagem"], "/a.jpg"); self.assertEqual(cenas[2]["subplano"], 1)
        self.assertIn("enq", cenas[2]); self.assertEqual(cenas[1]["fim"], cenas[2]["ini"])
        self.assertTrue(all(c["fim"] - c["ini"] >= 0.9 for c in cenas))

    def test_imagens_prontas_geradas_e_fallback(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp:
            local = os.path.join(tmp, "pronta.png")
            Image.new("RGB", (900, 900), (200, 40, 40)).save(local)
            import io

            def gerador(modelo, prompt, w, h, sem):
                if "falha" in prompt:
                    raise RuntimeError("transitorio")
                b = io.BytesIO(); Image.new("RGB", (w, h), (40, 40, 200)).save(b, "PNG"); return b.getvalue()
            os.environ["REALCE_CACHE"] = os.path.join(tmp, "cache")
            spec = {"preset": "pordentro", "semente": "t", "cenas": [
                {"visual": "a", "imagem_url": "file://" + local}, {"visual": "b", "imagem": local},
                {"visual": "falha c"}, {"visual": "d"}]}
            from unittest.mock import patch
            with patch.object(RI.time, "sleep", lambda *_: None), patch.object(RI, "_cache_ler", lambda *_: None), \
                    patch.object(RI, "_cache_gravar", lambda *_: None):
                rel = RI.preparar(spec, os.path.join(tmp, "out"), gerador=gerador, log=lambda *_: None)
            self.assertEqual(rel["proprias"], 3)
            for c in spec["cenas"]:
                im = Image.open(c["imagem"]); self.assertAlmostEqual(im.size[0] / im.size[1], 9 / 16, places=2)
            self.assertTrue(spec["cenas"][2]["enq"]["espelho"])       # plano sem imagem reusa a vizinha

    def test_fallback_varia_e_respeita_personagem(self):
        cenas = [{"personagem": True, "acao": "close"}, {"acao": "corte_anatomico"}, {"acao": "macro"},
                 {"personagem": True, "acao": "close"}, {"acao": "corte_anatomico"},
                 {"personagem": True, "acao": "close"}, {"acao": "corte_anatomico"}, {"personagem": True, "acao": "cena"}]
        proprias = [0, 1, 2]
        fonte, usos = {k: k for k in proprias}, {k: 0 for k in proprias}
        escolhas = []
        for i in range(3, len(cenas)):
            j = RI.escolher_vizinha(cenas, i, proprias, fonte, usos)
            fonte[i] = j; usos[j] += 1; escolhas.append(j)
        self.assertEqual(escolhas[0], 0)                              # o homem em close continua o homem
        self.assertEqual(escolhas[1], 1)                              # corte reusa corte
        self.assertTrue(all(a != b for a, b in zip(escolhas, escolhas[1:])))   # nunca a mesma imagem em seguida
        self.assertGreaterEqual(len(set(escolhas)), 3)

    def test_sons_por_preset(self):
        cenas = [{"ini": 0, "fim": 2, "acao": "close", "camera": "push"},
                 {"ini": 2, "fim": 4, "acao": "close", "camera": "mergulho"},
                 {"ini": 4, "fim": 6, "acao": "macro", "camera": "push"},
                 {"ini": 6, "fim": 7.5, "acao": "macro", "camera": "pan_e", "subplano": 1},
                 {"ini": 7.5, "fim": 9, "acao": "close", "camera": "pull"}]
        z = MW.eventos_sonoros({"estilo": "realce", "preset": "zack", "cenas": cenas})
        trocas = [e for e in z if e["nome"] == "whoosh" and e["t"] > 0]
        self.assertEqual(len(trocas), 3)                              # subplano nao ganha whoosh
        p = MW.eventos_sonoros({"estilo": "realce", "preset": "pordentro", "cenas": cenas})
        self.assertTrue(any(e["nome"] == "gole" and 2 < e["t"] < 4 for e in p))     # o mergulho
        self.assertFalse(any(e["nome"] == "whoosh" and e["ganho"] > 0.35 for e in p))
        self.assertEqual(MW.camas_de_ambiente({"estilo": "realce", "cenas": cenas}, MW._formato("realce", "pordentro"))[0][2], "sala")
        self.assertEqual(MW.camas_de_ambiente({"estilo": "realce", "cenas": cenas}, MW._formato("realce", "zack")), [])

    def test_fator_global_leva_o_video_ao_alvo(self):
        trechos = [(8, 3.2), (6, 2.8), (10, 4.0)]                       # 24 palavras em 10 s de fala (144/min)
        f = MW.fator_global(trechos, 0.06, 170 / 60.0)
        total = sum(d for _, d in trechos) / f + 0.06 * 3
        self.assertAlmostEqual(24 / total * 60, 170, delta=1)
        self.assertEqual(MW.fator_global([(20, 4.0)], 0.06, 170 / 60.0), 0.92)   # ja' rapida: desacelera no maximo 8%
        self.assertEqual(MW.fator_global([(4, 9.0)], 0.06, 170 / 60.0), 1.35)    # lenta: teto

    def test_tarja_preta_sai_da_imagem(self):
        from PIL import Image, ImageDraw
        im = Image.new("RGB", (768, 1344), (60, 200, 210))
        d = ImageDraw.Draw(im); d.rectangle((0, 0, 767, 120), fill=(0, 0, 0)); d.rectangle((0, 1224, 767, 1343), fill=(0, 0, 0))
        self.assertEqual(RI._sem_tarja(im).size, (768, 1103))
        escura = Image.new("RGB", (768, 1344), (5, 5, 5)); ImageDraw.Draw(escura).ellipse((300, 600, 400, 700), fill=(200, 50, 50))
        self.assertEqual(RI._sem_tarja(escura).size, (768, 1344))            # imagem escura de verdade fica inteira

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg ausente")
    def test_master_limitado_chega_a_11_lufs(self):
        import subprocess
        with tempfile.TemporaryDirectory() as tmp:
            mix, out = os.path.join(tmp, "mix.wav"), os.path.join(tmp, "o.wav")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=f=220:d=8,volume=0.05,apulsator=hz=3",
                            "-ar", "48000", mix], check=True)
            filtro = MW._masterizar(mix, "loudnorm=I=-11:LRA=9:TP=-1", tp=-1.0)
            self.assertIn("alimiter", filtro); self.assertNotIn("loudnorm", filtro)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mix, "-af", filtro, out], check=True)
            self.assertAlmostEqual(MW._medir_i(out, "anull"), -11, delta=0.6)


if __name__ == "__main__":
    unittest.main()
