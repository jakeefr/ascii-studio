"""Keep Windows checkpoint loads within the owner's memory commit budget."""
import os
from contextlib import contextmanager

@contextmanager
def prefer_owned_safetensors(module=None, windows=None):
    """Use safetensors' per-tensor reader for CPU loads, without global installs.

    Transformers already chooses this backend on Windows. Diffusers' default
    load_file path still maps the full checkpoint copy-on-write; that reserves
    the full unquantized file in Windows commit even for a 4-bit model.
    """
    if windows is None:
        windows = os.name == 'nt'
    if not windows:
        yield
        return
    if module is None:
        import safetensors.torch as module
    original = module.load_file
    def load_owned(filename, device='cpu', backend=None):
        chosen = backend or ('pread' if str(device) == 'cpu' else 'mmap')
        return original(filename, device=device, backend=chosen)
    module.load_file = load_owned
    try:
        yield
    finally:
        if module.load_file is load_owned:
            module.load_file = original
