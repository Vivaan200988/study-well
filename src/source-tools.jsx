import React, { useEffect, useState } from 'react'
import { Button } from './ui'
const tokens = (s) => s.toLocaleLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []
export function revisionCards(material) {
  const statements = material.text
    .split(/(?<=[.!?।])\s+|[\n\f]+/)
    .map((x) => x.trim())
    .filter((x) => x.length >= 20 && x.length <= 800)
  return material.keywords.flatMap((word) => {
    const sentence = statements.find((s) => tokens(s).includes(word.toLocaleLowerCase()))
    if (!sentence) return []
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return [
      {
        front: sentence.replace(
          new RegExp('(?<![\\p{L}\\p{M}\\p{N}])' + escaped + '(?![\\p{L}\\p{M}\\p{N}])', 'giu'),
          '_____',
        ),
        back: word,
        explanation: sentence,
      },
    ]
  })
}
export function SourceTools({ material }) {
  const [i, index] = useState(0),
    [answer, set] = useState(''),
    [seen, check] = useState(false),
    [deck, setDeck] = useState(null),
    [correct, score] = useState(0)
  useEffect(() => {
    setDeck(null)
    index(0)
    set('')
    check(false)
    score(0)
  }, [material.id])
  const cards = deck ?? revisionCards(material),
    card = cards[i]
  if (!cards.length) return null
  const correctAnswer = card && tokens(answer).join(' ') === tokens(card.back).join(' ')
  function start() {
    setDeck(revisionCards(material))
    index(0)
    set('')
    check(false)
    score(0)
  }
  return (
    <section className="panel learn-card space-top">
      <h2>Recall cards</h2>
      <p>Fill in the missing term from {material.title}.</p>
      {card ? (
        <>
          <small>
            Card {i + 1} of {cards.length} · {correct} correct this round
          </small>
          <p>{card.front}</p>
          <details key={i}>
            <summary>Hint</summary>
            <p>
              The term starts with {card.back.slice(0, 1)} and has {Array.from(card.back).length}{' '}
              characters.
            </p>
          </details>
          <form
            className="learn-form"
            onSubmit={(e) => {
              e.preventDefault()
              if (!seen) {
                check(true)
                if (correctAnswer) score((c) => c + 1)
              } else {
                index(i + 1)
                set('')
                check(false)
              }
            }}
          >
            <label>
              Your answer
              <input
                disabled={seen}
                maxLength={120}
                value={answer}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            {seen && (
              <p role="status">
                {correctAnswer ? 'Correct.' : 'The missing term is ' + card.back + '.'}{' '}
                {card.explanation}
              </p>
            )}
            <Button disabled={!answer.trim()}>
              {seen ? (i === cards.length - 1 ? 'Finish review' : 'Next card') : 'Check answer'}
            </Button>
          </form>
        </>
      ) : (
        <>
          <p>
            Review complete · {correct} of {cards.length} correct.
          </p>
          <Button secondary onClick={start}>
            Review again
          </Button>
        </>
      )}
    </section>
  )
}
