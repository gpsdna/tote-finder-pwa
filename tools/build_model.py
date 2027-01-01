"""
Builds the on-device photo helper from Google's open-source SigLIP 2 model (Apache 2.0 licence).

  python build_model.py <siglip2_*.npz> <gemma_tokenizer.model> <output folder> [q4|int8]

Only needed when labels.txt changes. Weights and tokenizer come from
https://storage.googleapis.com/big_vision/ (siglip2/siglip2_b16_224.npz and gemma_tokenizer.model).
Needs: torch onnx onnxruntime sentencepiece numpy
"""
import json, pathlib, sys
import numpy as np, torch
import torch.nn as nn, torch.nn.functional as F

W, HEADS, LAYERS, TOKENS = 768, 12, 12, 64
t = lambda a: torch.from_numpy(np.asarray(a, np.float32))


def linear(kernel, bias):
    l = nn.Linear(*kernel.shape)
    l.weight.data, l.bias.data = t(kernel.T).contiguous(), t(bias)
    return l


def norm(p, name, i=...):
    l = nn.LayerNorm(W, eps=1e-6)
    l.weight.data, l.bias.data = t(p[name + '/scale'][i]), t(p[name + '/bias'][i])
    return l


class Mlp(nn.Module):
    def __init__(self, p, name, i=...):
        super().__init__()
        self.a, self.b = (linear(p[f'{name}/Dense_{n}/kernel'][i], p[f'{name}/Dense_{n}/bias'][i]) for n in (0, 1))

    def forward(self, x):
        return self.b(F.gelu(self.a(x), approximate='tanh'))


class Attention(nn.Module):
    def __init__(self, p, name, i=...):
        super().__init__()
        self.q, self.k, self.v = (linear(p[f'{name}/{n}/kernel'][i].reshape(W, W), p[f'{name}/{n}/bias'][i].reshape(W)) for n in ('query', 'key', 'value'))
        self.out = linear(p[f'{name}/out/kernel'][i].reshape(W, W), p[f'{name}/out/bias'][i])

    def forward(self, x, y):
        split = lambda z: z.view(z.shape[0], z.shape[1], HEADS, W // HEADS).transpose(1, 2)
        q, k, v = split(self.q(x)), split(self.k(y)), split(self.v(y))
        a = (q @ k.transpose(-1, -2) * (W // HEADS) ** -0.5).softmax(-1)
        return self.out((a @ v).transpose(1, 2).reshape(y.shape[0], x.shape[1], W))


class Block(nn.Module):
    def __init__(self, p, name, i):
        super().__init__()
        self.n1, self.n2 = norm(p, name + '/LayerNorm_0', i), norm(p, name + '/LayerNorm_1', i)
        self.att, self.mlp = Attention(p, name + '/MultiHeadDotProductAttention_0', i), Mlp(p, name + '/MlpBlock_0', i)

    def forward(self, x):
        y = self.n1(x)
        x = x + self.att(y, y)
        return x + self.mlp(self.n2(x))


class Vision(nn.Module):
    def __init__(self, p):
        super().__init__()
        k = p['params/img/embedding/kernel']
        self.patch = nn.Conv2d(3, W, k.shape[0], k.shape[0])
        self.patch.weight.data, self.patch.bias.data = t(k.transpose(3, 2, 0, 1).copy()), t(p['params/img/embedding/bias'])
        self.pos = nn.Parameter(t(p['params/img/pos_embedding']))
        self.size = int(self.pos.shape[1] ** 0.5) * k.shape[0]
        self.blocks = nn.ModuleList(Block(p, 'params/img/Transformer/encoderblock', i) for i in range(LAYERS))
        self.norm = norm(p, 'params/img/Transformer/encoder_norm')
        h = 'params/img/MAPHead_0/'
        self.probe = nn.Parameter(t(p[h + 'probe']))
        self.pool, self.pool_norm, self.pool_mlp = Attention(p, h + 'MultiHeadDotProductAttention_0'), norm(p, h + 'LayerNorm_0'), Mlp(p, h + 'MlpBlock_0')

    def forward(self, image):
        x = self.patch(image).flatten(2).transpose(1, 2) + self.pos
        for b in self.blocks:
            x = b(x)
        x = self.pool(self.probe, self.norm(x))
        x = (x + self.pool_mlp(self.pool_norm(x)))[:, 0]
        return x / x.norm(dim=-1, keepdim=True)


class Text:
    def __init__(self, p, tokenizer):
        import sentencepiece
        self.sp = sentencepiece.SentencePieceProcessor(model_file=tokenizer)
        self.words, self.pos = t(p['params/txt/Embed_0/embedding']), t(p['params/txt/pos_embedding'])
        self.blocks = [Block(p, 'params/txt/Encoder_0/encoderblock', i) for i in range(LAYERS)]
        self.norm = norm(p, 'params/txt/Encoder_0/encoder_norm')
        self.head = linear(p['params/txt/head/kernel'], p['params/txt/head/bias'])

    @torch.no_grad()
    def embed(self, texts):
        ids = torch.zeros(len(texts), TOKENS, dtype=torch.long)
        for i, s in enumerate(texts):
            e = self.sp.encode(s.lower())[:TOKENS - 1] + [1]
            ids[i, :len(e)] = torch.tensor(e)
        x = self.words[ids] + self.pos
        for b in self.blocks:
            x = b(x)
        return F.normalize(self.head(self.norm(x)[:, -1]), dim=-1)


PROMPTS = ['a photo of a {}.', 'a close-up photo of a {} on a table.']


def read_labels():
    lines = (pathlib.Path(__file__).parent / 'labels.txt').read_text().splitlines()
    cut = lines.index('# --- less common ---')
    common, rest = ([l.strip() for l in part if l.strip() and not l.startswith('#')] for part in (lines[:cut], lines[cut:]))
    assert len({*common, *rest}) == len(common) + len(rest), 'repeated label'
    return common + rest, len(common)


def embed_labels(text, labels):
    total = sum(torch.cat([text.embed([p.format(l) for l in labels[i:i + 64]]) for i in range(0, len(labels), 64)]) for p in PROMPTS)
    return F.normalize(total, dim=-1).numpy()


def save_labels(p, tokenizer, out):
    labels, common = read_labels()
    emb = embed_labels(Text(p, tokenizer), labels)
    np.clip(np.round(emb / np.abs(emb).max(axis=1, keepdims=True) * 127), -127, 127).astype(np.int8).tofile(out / 'labels.bin')
    (out / 'labels.json').write_text(json.dumps({'names': labels, 'common': common, 'scale': float(np.exp(p['params/t'][0]))}, ensure_ascii=False))
    return len(labels)


def save_vision(p, out, kind):
    import onnx
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer
    v, big = Vision(p).eval(), out / '_big.onnx'
    torch.onnx.export(v, torch.zeros(1, 3, v.size, v.size), str(big), input_names=['image'], output_names=['embedding'], opset_version=17, dynamo=False)
    if kind == 'q4':
        q = MatMulNBitsQuantizer(onnx.load(str(big)), bits=4, block_size=32, is_symmetric=True, accuracy_level=4)
        q.process()
        onnx.save(q.model.model, str(out / 'vision.onnx'))
    else:
        quantize_dynamic(str(big), str(out / 'vision.onnx'), weight_type=QuantType.QInt8, per_channel=True, op_types_to_quantize=['MatMul', 'Gemm'])
    big.unlink()
    return v.size


if __name__ == '__main__':
    file, tokenizer, out = np.load(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])
    weights = {k: file[k] for k in file.files}
    out.mkdir(parents=True, exist_ok=True)
    size = save_vision(weights, out, sys.argv[4] if len(sys.argv) > 4 else 'q4')
    print(save_labels(weights, tokenizer, out), 'labels; picture size', size, {f.name: f'{f.stat().st_size / 1e6:.1f} MB' for f in out.iterdir()})
