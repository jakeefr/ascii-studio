import unittest
from types import SimpleNamespace
from unittest.mock import Mock
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from inference_loading import prefer_owned_safetensors

class OwnedLoadingTests(unittest.TestCase):
    def test_windows_cpu_uses_pread_and_restores_loader(self):
        original=Mock(return_value={'actual':'weights'});module=SimpleNamespace(load_file=original)
        with prefer_owned_safetensors(module=module,windows=True):
            self.assertEqual(module.load_file('weights.safetensors'),{'actual':'weights'})
            original.assert_called_with('weights.safetensors',device='cpu',backend='pread')
            module.load_file('weights.safetensors',device='cuda:0')
            original.assert_called_with('weights.safetensors',device='cuda:0',backend='mmap')
            module.load_file('weights.safetensors',backend='mmap')
            original.assert_called_with('weights.safetensors',device='cpu',backend='mmap')
        self.assertIs(module.load_file,original)
    def test_other_platforms_are_unchanged_and_errors_restore_loader(self):
        original=Mock();module=SimpleNamespace(load_file=original)
        with prefer_owned_safetensors(module=module,windows=False): self.assertIs(module.load_file,original)
        with self.assertRaisesRegex(RuntimeError,'actual load failed'):
            with prefer_owned_safetensors(module=module,windows=True): raise RuntimeError('actual load failed')
        self.assertIs(module.load_file,original)

if __name__=='__main__': unittest.main()
