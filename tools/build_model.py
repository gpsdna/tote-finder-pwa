"""
Builds the on-device photo helper from the open-source TinyCLIP model (MIT licence).

  python build_model.py <weights.pt> <bpe_simple_vocab_16e6.txt.gz> <output folder>

Only needed when labels.txt changes. Needs: torch onnx onnxruntime onnxscript numpy regex ftfy
"""
import gzip, html, json, pathlib, sys
import numpy as np, regex as re, torch
import torch.nn as nn, torch.nn.functional as F

W, HEADS = 512, 8


class Block(nn.Module):
    def __init__(self):
        super().__init__()
        self.ln_1, self.ln_2 = nn.LayerNorm(W), nn.LayerNorm(W)
        self.q, self.k, self.v, self.out = (nn.Linear(W, W) for _ in range(4))
        self.fc, self.proj = nn.Linear(W, 4 * W), nn.Linear(4 * W, W)

    def forward(self, x, mask=None):
        b, n, _ = x.shape
        y = self.ln_1(x)
        q, k, v = (f(y).view(b, n, HEADS, W // HEADS).transpose(1, 2) for f in (self.q, self.k, self.v))
        a = q @ k.transpose(-1, -2) * (W // HEADS) ** -0.5
        if mask is not None:
            a = a + mask
        x = x + self.out((a.softmax(-1) @ v).transpose(1, 2).reshape(b, n, W))
        return x + self.proj(F.gelu(self.fc(self.ln_2(x))))


def load_blocks(sd, prefix, count):
    blocks = nn.ModuleList(Block() for _ in range(count))
    for i, b in enumerate(blocks):
        p = f'{prefix}.{i}.'
        new = {}
        for kind in ('weight', 'bias'):
            for name, part in zip('qkv', sd[f'{p}attn.in_proj_{kind}'].chunk(3)):
                new[f'{name}.{kind}'] = part
            for mine, theirs in (('out', 'attn.out_proj'), ('fc', 'mlp.c_fc'), ('proj', 'mlp.c_proj'), ('ln_1', 'ln_1'), ('ln_2', 'ln_2')):
                new[f'{mine}.{kind}'] = sd[f'{p}{theirs}.{kind}']
        b.load_state_dict(new)
    return blocks


class Vision(nn.Module):
    def __init__(self, sd):
        super().__init__()
        self.conv = nn.Conv2d(3, W, 32, 32, bias=False)
        self.conv.weight.data = sd['visual.conv1.weight']
        self.cls = nn.Parameter(sd['visual.class_embedding'].view(1, 1, W))
        self.pos = nn.Parameter(sd['visual.positional_embedding'])
        self.pre, self.post = nn.LayerNorm(W), nn.LayerNorm(W)
        for ln, n in ((self.pre, 'ln_pre'), (self.post, 'ln_post')):
            ln.load_state_dict({k: sd[f'visual.{n}.{k}'] for k in ('weight', 'bias')})
        self.blocks = load_blocks(sd, 'visual.transformer.resblocks', 12)
        self.proj = nn.Parameter(sd['visual.proj'])

    def forward(self, image):
        x = self.conv(image).flatten(2).transpose(1, 2)
        x = self.pre(torch.cat([self.cls, x], 1) + self.pos)
        for b in self.blocks:
            x = b(x)
        x = self.post(x[:, 0]) @ self.proj
        return x / x.norm(dim=-1, keepdim=True)


class Text:
    def __init__(self, sd, bpe):
        self.sd, self.blocks = sd, load_blocks(sd, 'transformer.resblocks', 6)
        self.mask = torch.full((77, 77), float('-inf')).triu(1)
        b2u = self.bytes_to_unicode()
        merges = [tuple(m.split()) for m in gzip.open(bpe).read().decode().split('\n')[1:49152 - 256 - 2 + 1]]
        vocab = list(b2u.values())
        vocab += [v + '</w>' for v in vocab] + [''.join(m) for m in merges] + ['<s>', '<e>']
        self.b2u, self.ids, self.ranks = b2u, {v: i for i, v in enumerate(vocab)}, {m: i for i, m in enumerate(merges)}

    @staticmethod
    def bytes_to_unicode():
        bs = [*range(33, 127), *range(161, 173), *range(174, 256)]
        cs, n = bs[:], 0
        for b in range(256):
            if b not in bs:
                bs.append(b); cs.append(256 + n); n += 1
        return dict(zip(bs, map(chr, cs)))

    def encode(self, text):
        out = [self.ids['<s>']]
        for tok in re.findall(r"'s|'t|'re|'ve|'m|'ll|'d|[\p{L}]+|[\p{N}]|[^\s\p{L}\p{N}]+", html.unescape(text).lower()):
            word = [self.b2u[b] for b in tok.encode()]
            word[-1] += '</w>'
            while len(word) > 1:
                best = min(zip(word, word[1:]), key=lambda p: self.ranks.get(p, 1e9))
                if best not in self.ranks:
                    break
                i, new = 0, []
                while i < len(word):
                    if i + 1 < len(word) and (word[i], word[i + 1]) == best:
                        new.append(word[i] + word[i + 1]); i += 2
                    else:
                        new.append(word[i]); i += 1
                word = new
            out += [self.ids[w] for w in word]
        return out + [self.ids['<e>']]

    @torch.no_grad()
    def embed(self, texts):
        ids = torch.zeros(len(texts), 77, dtype=torch.long)
        for i, t in enumerate(texts):
            e = self.encode(t); ids[i, :len(e)] = torch.tensor(e)
        x = self.sd['token_embedding.weight'][ids] + self.sd['positional_embedding']
        for b in self.blocks:
            x = b(x, self.mask)
        x = F.layer_norm(x, (W,), self.sd['ln_final.weight'], self.sd['ln_final.bias'])
        x = x[torch.arange(len(texts)), ids.argmax(-1)] @ self.sd['text_projection']
        return F.normalize(x, dim=-1)


PROMPTS = ['a photo of a {}.', 'a product photo of a {} on a white background.', 'a close-up photo of a {} on a table.', '{}']


def load(weights):
    sd = torch.load(weights, map_location='cpu', weights_only=True)['state_dict']
    return {k.removeprefix('module.'): v.float() for k, v in sd.items()}


def read_labels():
    lines = (pathlib.Path(__file__).parent / 'labels.txt').read_text().splitlines()
    labels = [l.strip() for l in lines if l.strip() and not l.startswith('#')]
    assert len(set(labels)) == len(labels), 'repeated label'
    return labels


def embed_labels(text, labels):
    total = sum(torch.cat([text.embed([p.format(l) for l in labels[i:i + 64]]) for i in range(0, len(labels), 64)]) for p in PROMPTS)
    return F.normalize(total, dim=-1).numpy()


if __name__ == '__main__':
    import onnx
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from onnxruntime.quantization.preprocess import quant_pre_process
    weights, bpe, out = sys.argv[1], sys.argv[2], pathlib.Path(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    sd = load(weights)
    labels = read_labels()
    emb = embed_labels(Text(sd, bpe), labels)
    np.clip(np.round(emb * 254), -127, 127).astype(np.int8).tofile(out / 'labels.bin')
    (out / 'labels.json').write_text(json.dumps(labels, ensure_ascii=False))
    big = out / '_big.onnx'
    torch.onnx.export(Vision(sd).eval(), torch.zeros(1, 3, 224, 224), str(big), input_names=['image'], output_names=['embedding'],
                      opset_version=17, dynamo=False)
    quant_pre_process(str(big), str(out / '_pre.onnx'))
    quantize_dynamic(str(out / '_pre.onnx'), str(out / 'vision.onnx'), weight_type=QuantType.QInt8, per_channel=True, op_types_to_quantize=['MatMul', 'Gemm'])
    for f in ('_big.onnx', '_pre.onnx'):
        (out / f).unlink()
    print(len(labels), 'labels;', {f.name: f'{f.stat().st_size / 1e6:.1f} MB' for f in out.iterdir()})
