import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

MODULE = Path(__file__).resolve().parents[1] / 'scripts/preparar-catalogo.py'
spec = importlib.util.spec_from_file_location('preparar_catalogo', MODULE)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class PreparacaoCatalogoTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.catalog = self.root / 'catalog.json'
        self.decisions = self.root / 'decisions.json'
        self.output = self.root / 'output.json'
        self.catalog.write_text(json.dumps({'exercicios': [{'ID':'GS-1','Exercício':'Movimento fictício','Categoria':'Peito','Foco muscular':'Peitoral','Equipamentos e apoios':'Barra; Banco','equipamentos_individuais':['Barra','Banco'],'Movimento e finalidade':'Descrição fictícia'}], 'base_ampliada':[{'ID da fonte':'fake','ID no catálogo':'GS-1','Nome original (inglês)':'Fake exercise','Músculos principais':'Peito','Músculos auxiliares':'','Modalidade':'Força','Equipamento na fonte':'Barra'}]}))

    def run_converter(self, decisions):
        self.decisions.write_text(json.dumps(decisions))
        with patch.object(sys, 'argv', ['preparar', '--catalogo', str(self.catalog), '--decisoes', str(self.decisions), '--saida', str(self.output)]):
            module.main()

    def test_explicit_review_creates_without_media(self):
        self.run_converter([{'dataset':'exercicios','id':'GS-1','reviewed':True,'rights_evidence':'Teste fictício','action':'new'}])
        item = json.loads(self.output.read_text())[0]
        self.assertEqual(item['equipment_items'], ['Barra', 'Banco'])
        self.assertEqual(item['external_id'], 'GS-1')
        self.assertNotIn('media_url', item)

    def test_rejects_unreviewed_and_overlapping_rows(self):
        with self.assertRaises(SystemExit):
            self.run_converter([{'dataset':'exercicios','id':'GS-1','action':'new'}])
        self.assertFalse(self.output.exists())
        with self.assertRaises(SystemExit):
            self.run_converter([{'dataset':'exercicios','id':'GS-1','reviewed':True,'rights_evidence':'Teste','action':'new'}, {'dataset':'base_ampliada','id':'fake','reviewed':True,'rights_evidence':'Teste','action':'new'}])
        self.assertFalse(self.output.exists())

if __name__ == '__main__':
    unittest.main()
