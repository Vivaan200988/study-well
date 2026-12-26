"""Local graph-ranked concept extraction and source-grounded quiz generation."""

import collections
import math
import random
import re
import unicodedata

STOP = set(
    """about across after along also among another around become becomes because been before being between both called changes contain describes different does during each even form from have higher into involves known less many more most near occurs often only onto other over part process provides rate refer refers same several should some specific such than that their them then there these they this those through toward under used uses using when where which while with within without would information""".split()
)
SPLIT = re.compile(r"(?<=[.!?।॥])\s+|\n\s*\n")

def tokens(sentence):
    start = None
    for index, char in enumerate(sentence + " "):
        if char.isalpha() or (start is not None and (unicodedata.category(char).startswith("M") or char in "'-")):
            if start is None:
                start = index
        elif start is not None:
            if index - start >= 3:
                yield sentence[start:index], start, index
            start = None

def terms(sentence):
    return [w.lower() for w, _, _ in tokens(sentence) if w.lower() not in STOP]

def masked(sentence, answer):
    spans = [(a,b) for word,a,b in tokens(sentence) if word.lower() == answer]
    for start,end in reversed(spans):
        sentence = sentence[:start]+"_____"+sentence[end:]
    return sentence

def analyze(text):
    sentences = list(
        dict.fromkeys(
            " ".join(s.split()) for s in SPLIT.split(text) if len(s.strip()) >= 20
        )
    )[:500]
    if not sentences:
        raise ValueError(
            "This PDF needs more readable text. Upload notes with complete sentences."
        )
    graph = collections.defaultdict(collections.Counter)
    for sentence in sentences:
        words = terms(sentence)[:100]
        for index, word in enumerate(words):
            graph[word]
            for neighbor in words[index + 1 : index + 5]:
                if neighbor != word:
                    graph[word][neighbor] += 1
                    graph[neighbor][word] += 1
    ranks = dict.fromkeys(graph, 1.0)
    totals = {w: sum(edges.values()) or 1 for w, edges in graph.items()}
    for _ in range(12):
        ranks = {
            w: 0.15 + 0.85 * sum(ranks[n] * v / totals[n] for n, v in edges.items())
            for w, edges in graph.items()
        }
    keywords = sorted(ranks, key=lambda w: -ranks[w])
    ranked = sorted(
        range(len(sentences)),
        key=lambda i: -sum(ranks.get(w, 0) for w in set(terms(sentences[i])))
        / math.sqrt(max(1, len(terms(sentences[i])))),
    )
    return (
        {
            "summary": " ".join(sentences[i] for i in sorted(ranked[:3]))[:1400],
            "keywords": keywords[:8],
            "words": len(text.split()),
        },
        sentences,
        ranks,
    )


def generate(text, count, difficulty):
    _, sentences, ranks = analyze(text)
    rng = random.SystemRandom()
    candidates = []
    for sentence in sentences:
        words = [w for w,_,_ in tokens(sentence) if w.lower() in ranks]
        if not words or len(sentence) > 500:
            continue
        # Foundational questions favor the topic at the beginning of a statement.
        answer = (
            words[0]
            if difficulty == "Foundational"
            else max(words, key=lambda w: ranks[w.lower()] * (1.3 if len(w) > 6 else 1))
        )
        candidates.append((sentence, answer.lower()))
    rng.shuffle(candidates)
    questions = []
    for sentence, answer in candidates:
        options = list(
            dict.fromkeys(
                word
                for _, word in candidates
                if word != answer
                and word not in terms(sentence)
            )
        )
        extra = [
            w
            for w in ranks
            if w != answer and w not in options and w not in sentence.lower()
        ]
        rng.shuffle(options)
        choices = (options + extra)[:3] + [answer]
        if len(choices) < 4:
            continue
        rng.shuffle(choices)
        questions.append(
            {
                "prompt": masked(sentence, answer),
                "options": choices,
                "correct": choices.index(answer),
                "explanation": sentence,
            }
        )
        if len(questions) == count:
            break
    if not questions:
        raise ValueError(
            "Add more varied study notes to generate a quiz with four answer choices."
        )
    return questions
