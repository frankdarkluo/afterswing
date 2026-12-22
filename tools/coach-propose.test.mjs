import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { test } from 'node:test'

const withId = messages => ({ id: createHash('sha256').update(JSON.stringify(messages)).digest('hex'), messages })
const task = (content = '合成问题') => withId([
  { role: 'system', content: '只提名"候选"\n不写答案。' }, { role: 'user', content },
])

// Stub torch and transformers before the CLI loads either dependency. No weights or server.
const mock = String.raw`
import os, runpy, sys
from types import SimpleNamespace as NS
from unittest.mock import MagicMock
sys.modules["torch"] = MagicMock(inference_mode=lambda: lambda fn: fn)
class Stream:
    def __init__(self, tokenizer, **opts):
        assert opts == dict(skip_prompt=True, skip_special_tokens=True)
transformers = sys.modules["transformers"] = MagicMock(TextStreamer=Stream)
tokenizer = transformers.AutoTokenizer.from_pretrained.return_value
model = transformers.AutoModelForCausalLM.from_pretrained.return_value.eval.return_value
model.device = "cpu"
model.generation_config.eos_token_id = [8, 9]
def template(messages, **options):
    assert options == dict(tokenize=False, add_generation_prompt=True, enable_thinking=False)
    return messages[1]["content"]
def tokenize(text, **options):
    n = 4097 if text == "too long" else 4096
    return NS(input_ids=NS(shape=(1, n)), to=lambda device: {"prompt": text})
def generate(prompt, **options):
    assert os.environ["HF_HUB_OFFLINE"] == "1" and os.environ["CUDA_VISIBLE_DEVICES"] == ""
    assert options == dict(max_new_tokens=128, repetition_penalty=1.0, do_sample=False,
                           temperature=None, top_k=None, top_p=None)
    if prompt == "fatal":
        raise RuntimeError("private text")
    assert prompt in ("合成问题", "cut")
    output = MagicMock()
    def generated_tokens(index):
        assert index == (0, slice(4096, None))
        return NS(tolist=lambda: [1] if prompt == "cut" else [1, 9])
    output.__getitem__.side_effect = generated_tokens
    return output
tokenizer.apply_chat_template.side_effect = template
tokenizer.side_effect = tokenize
tokenizer.decode.side_effect = lambda ids, **kw: ' 文本\n' if ids == [1] else 'wrong'
model.generate.side_effect = generate
`
const python = (script, input, ...args) => spawnSync('python3', ['-IBu', '-c', mock + script, ...args], {
  cwd: new URL('../', import.meta.url), input, encoding: 'utf8', timeout: 5000,
})
const run = (data, ...flags) => python(`runpy.run_path('backend/local/propose.py', run_name='__main__')`,
  typeof data === 'string' ? data : JSON.stringify(data), '.', '--threads', '12', '--pack-fp16', ...flags)

test('offline proposals verify Node digests, keep raw text and flag truncation', () => {
  const tasks = [task(), task('cut'), task('too long')]
  const { status, stdout, stderr } = run(JSON.stringify(tasks, null, 2))
  assert.equal(status, 0, stderr)
  const rows = stdout.trim().split('\n').map(line => JSON.parse(line))
  assert.deepEqual(rows.map(({ ms, ...row }) => {
    assert.ok(Number.isFinite(ms) && ms >= 0)
    return row
  }), tasks.map(({ id }, i) => ({ id, raw: i === 2 ? '' : ' 文本\n', ended: i === 0 })))
  assert.doesNotMatch(stderr, /合成问题|文本/)
})

test('invalid batches, stale digests and duplicate identities fail before loading', () => {
  const a = task(), stale = task('原来的问题')
  stale.messages[1].content = '改写后的问题'
  const oversize = Array.from({ length: 257 }, (_, n) => task(String(n)))
  for (const invalid of ['', [], [a, a], [a, stale], oversize, [task(' ')],
    [task('球'.repeat(5500))], [{ ...a, extra: true }], [withId(a.messages.toReversed())],
    JSON.stringify([a]).replace('"id":', '"id":0,"id":')]) {
    const { status, stdout, stderr } = run(invalid)
    assert.equal(status, 2, stderr)
    assert.equal(stdout, '')
    assert.match(stderr, /Invalid proposal batch/)
    assert.doesNotMatch(stderr, /Inference:|合成问题/)
  }
  assert.equal(run([a], '--cuda').status, 2)
})

test('fatal inference errors stop the batch without logging prompts or exception text', () => {
  const { status, stdout, stderr } = run([task('fatal'), task()])
  assert.equal(status, 1)
  assert.equal(stdout, '')
  assert.match(stderr, /Offline inference failed: RuntimeError/)
  assert.doesNotMatch(stderr, /private text|fatal|合成问题/)
})

test('the HTTP generator still prefills text and keeps the model’s own repetition settings', () => {
  const { status, stderr } = python(String.raw`
def chat(prompt, streamer, **options):
    assert prompt == '问题{"text":"'
    assert options == dict(max_new_tokens=192, do_sample=False, temperature=None, top_k=None, top_p=None)
    streamer.on_finalized_text('回答"}')
    output = MagicMock()
    output.__getitem__.return_value.item.return_value = 8
    return output
model.generate.side_effect = chat
load = runpy.run_path('backend/local/coach-local.py')['load_model']
generate = load(NS(model_dir='.', threads=12, cuda=False, pack_fp16=False))
parts = []
generate([{}, {'content': '问题'}], parts.append)
assert ''.join(parts) == '{"text":"回答"}'
`)
  assert.equal(status, 0, stderr)
})
