"""يترجم أوصاف الألعاب من الإنجليزي للعربي على نفس الجهاز، لين يخلص الوقت المحدد.
النموذج: Helsinki-NLP/opus-mt-tc-big-en-ar (ترخيص CC-BY 4.0)."""
import json, os, re, sys, time
import ctranslate2
from transformers import MarianTokenizer

model, work = sys.argv[1], sys.argv[2]
end = time.time() + float(os.environ.get('TRANSLATE_SECONDS', '2400'))
tok = MarianTokenizer.from_pretrained(model + '/tokenizer')
tr = ctranslate2.Translator(model, compute_type='int8', inter_threads=os.cpu_count() or 2, intra_threads=1)
AR = re.compile('[\u0621-\u064a]')

def split(text):
    text = re.sub(r'\bU\.S\.(A\.)?', 'US', text).replace('vs.', 'vs')
    return [p[:600] for p in re.split(r'(?<=[.!?])\s+|\n+', text) if re.search(r'\w', p)][:14]

def tidy(t):
    t = re.sub(r'\s+([،؛,.!؟?:])', r'\1', t)
    return re.sub(r'\s+', ' ', t.replace(' ,', '،')).strip()

def good(src, out):
    letters = len(re.findall(r'\w', out)) or 1
    words = out.split()
    loops = any(words[i:i + 3] == words[i + 3:i + 6] == words[i + 6:i + 9] for i in range(max(0, len(words) - 8)))
    return len(AR.findall(out)) / letters > .35 and len(out) < 3 * len(src) + 40 and not loops

todo = json.load(open(work + '/pending.json', encoding='utf8'))
done, i = {}, 0
while i < len(todo) and time.time() < end:
    batch = todo[i:i + 48]; i += 48
    parts = [(g, s) for g in batch for s in split(g['text'])]
    if parts:
        src = [tok.convert_ids_to_tokens(tok.encode('>>ara<< ' + s, truncation=True, max_length=400)) for _, s in parts]
        out = tr.translate_batch(src, beam_size=3, max_batch_size=1536, batch_type='tokens', max_decoding_length=300, no_repeat_ngram_size=5)
        texts = {}
        for (g, _), o in zip(parts, out):
            texts.setdefault(g['id'], []).append(tok.decode(tok.convert_tokens_to_ids(o.hypotheses[0]), skip_special_tokens=True))
    for g in batch:
        t = tidy(' '.join(texts.get(g['id'], []))) if parts else ''
        done[g['id']] = [g['h'], t if good(g['text'], t) else '', 0]  # فاضي: ترجمة ما تنفع، ونعرض الأصل
json.dump(done, open(work + '/done.json', 'w', encoding='utf8'), ensure_ascii=False)
print('translated', len(done), 'of', len(todo), 'usable', sum(1 for v in done.values() if v[1]))
