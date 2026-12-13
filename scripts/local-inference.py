"""Persistent local inference transport. Model prompts and input images stay on this PC."""
import gc
import json
import os
import sys
import time
import traceback
import faulthandler
from pathlib import Path
faulthandler.enable(all_threads=True)

ROOT = Path(os.environ.get('FORM_ROOT', Path(__file__).resolve().parents[1]))
os.environ.setdefault('HF_HOME', str(ROOT / '.local-data/models/huggingface'))
os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
os.environ['HF_HUB_DISABLE_IMPLICIT_TOKEN'] = '1'
os.environ['DO_NOT_TRACK'] = '1'
DEPTH = 'depth-anything/Depth-Anything-V2-Small-hf'
GENERATION = 'black-forest-labs/FLUX.2-klein-4B'
depth_pipe = None
generation_pipe = None

def emit(request, event, **data):
    print(json.dumps({'id': request['id'], 'event': event, **data}), flush=True)

def progress(request, phase, value, message=None):
    emit(request, 'progress', phase=phase, progress=value, message=message)

def status():
    from huggingface_hub import try_to_load_from_cache
    def cached(repo, paths):
        return all(isinstance(try_to_load_from_cache(repo, path), str) for path in paths)
    return {'depth': cached(DEPTH, ['config.json', 'preprocessor_config.json', 'model.safetensors']),
            'generation': cached(GENERATION, ['model_index.json', 'transformer/diffusion_pytorch_model.safetensors', 'text_encoder/model-00001-of-00002.safetensors', 'text_encoder/model-00002-of-00002.safetensors']),
            'depthLoaded': depth_pipe is not None, 'generationLoaded': generation_pipe is not None}

def execute(request):
    global depth_pipe, generation_pipe
    task = request['task']
    if task == 'status':
        return status()
    if task == 'prepare':
        from huggingface_hub import snapshot_download
        models = [DEPTH] if request.get('kind') == 'depth' else [GENERATION] if request.get('kind') == 'generate' else [DEPTH, GENERATION]
        for index, model in enumerate(models):
            progress(request, 'downloading', index / len(models), 'Downloading public model weights to this PC')
            snapshot_download(model, allow_patterns=['*.json', '*.safetensors', '*.txt', '*.model', 'README.md', 'LICENSE*'], token=False)
        return status()
    from PIL import Image
    import torch
    started = time.time()
    output = Path(request['output'])
    output.parent.mkdir(parents=True, exist_ok=True)
    if task == 'depth':
        if not status()['depth']:
            raise RuntimeError('Depth model is not prepared. Download it from the studio first.')
        if depth_pipe is None:
            progress(request, 'loading', .05, 'Loading the local depth model')
            from transformers import AutoImageProcessor, AutoModelForDepthEstimation
            processor = AutoImageProcessor.from_pretrained(DEPTH, local_files_only=True)
            model = AutoModelForDepthEstimation.from_pretrained(DEPTH, local_files_only=True).eval().to('cuda' if torch.cuda.is_available() else 'cpu')
            depth_pipe = (processor, model)
        image = Image.open(request['sources'][0]).convert('RGB')
        processor, model = depth_pipe
        progress(request, 'predicting', .4, 'Estimating actual scene depth')
        inputs = processor(images=image, return_tensors='pt').to(model.device)
        with torch.inference_mode():
            predicted = model(**inputs).predicted_depth
        predicted = torch.nn.functional.interpolate(predicted.unsqueeze(1), size=(image.height, image.width), mode='bicubic', align_corners=False).squeeze()
        predicted = (predicted - predicted.min()) / (predicted.max() - predicted.min()).clamp_min(1e-8)
        result = Image.fromarray((predicted.cpu().numpy() * 255).astype('uint8'))
        result.save(output, format='PNG')
        return {'path': str(output), 'width': result.width, 'height': result.height, 'model': DEPTH, 'seconds': time.time() - started}
    if task != 'generate':
        raise ValueError('Unsupported local inference task')
    if not torch.cuda.is_available():
        raise RuntimeError('Local image generation needs a supported CUDA GPU on this PC.')
    if not status()['generation']:
        raise RuntimeError('Generation model is not prepared. Download it from the studio first.')
    if generation_pipe is None:
        depth_pipe = None
        gc.collect()
        torch.cuda.empty_cache()
        progress(request, 'loading', .03, 'Loading the 4-bit image model; first load can take a few minutes')
        from diffusers import Flux2KleinPipeline
        from diffusers.quantizers import PipelineQuantizationConfig
        quant = PipelineQuantizationConfig(quant_backend='bitsandbytes_4bit', quant_kwargs={'load_in_4bit': True, 'bnb_4bit_quant_type': 'nf4', 'bnb_4bit_compute_dtype': torch.bfloat16}, components_to_quantize=['transformer', 'text_encoder'])
        from inference_loading import prefer_owned_safetensors
        with prefer_owned_safetensors():
            generation_pipe = Flux2KleinPipeline.from_pretrained(GENERATION, dtype=torch.bfloat16, quantization_config=quant, device_map='cuda', local_files_only=True)
        generation_pipe.vae.enable_tiling()
    images = []
    for path in request['sources'][:4]:
        image = Image.open(path).convert('RGB')
        image.thumbnail((1024, 1024))
        images.append(image)
    width, height = int(request['width']), int(request['height'])
    if width < 64 or height < 64 or width % 16 or height % 16 or width * height > 1024 * 1024:
        raise ValueError('Native dimensions must be multiples of 16 with at most 1 megapixel')
    def step(pipe, index, timestep, tensors):
        progress(request, 'generating', .2 + .65 * (index + 1) / 4, 'Restyling the supplied image locally')
        return tensors
    progress(request, 'generating', .15, 'Using the actual supplied source image')
    result = generation_pipe(image=images if len(images) > 1 else images[0], prompt=request['prompt'], height=height, width=width, num_inference_steps=4, guidance_scale=1.0, generator=torch.Generator('cpu').manual_seed(int(request.get('seed', 42))), callback_on_step_end=step).images[0]
    result.save(output, format='PNG')
    return {'path': str(output), 'width': result.width, 'height': result.height, 'model': GENERATION, 'seed': int(request.get('seed', 42)), 'seconds': time.time() - started, 'quantization': 'nf4'}

for line in sys.stdin:
    request = None
    try:
        request = json.loads(line)
        emit(request, 'result', result=execute(request))
    except Exception as error:
        traceback.print_exc(file=sys.stderr)
        emit(request or {'id': 'invalid'}, 'error', error=str(error))
