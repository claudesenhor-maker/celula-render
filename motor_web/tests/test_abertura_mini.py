import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import montar_web as M


class T(unittest.TestCase):
    def braco(self, **k):
        s = dict({"cell_id": M.CANAL_MINI, "estilo": "lowpoly", "fila_id": "x"}, **k)
        M._teste_abertura_mini(s)
        return s.get("sem_feed524")

    def test_sorteio_estavel_e_equilibrado(self):
        b = [self.braco(fila_id=str(i)) for i in range(400)]
        self.assertEqual(b, [self.braco(fila_id=str(i)) for i in range(400)])
        self.assertTrue(160 < sum(b) < 240)

    def test_so_o_mini_e_o_spec_manda(self):
        self.assertIsNone(self.braco(cell_id="outro"))
        self.assertIsNone(self.braco(estilo="escala"))
        self.assertIs(self.braco(sem_feed524=False), False)


if __name__ == "__main__":
    unittest.main()
