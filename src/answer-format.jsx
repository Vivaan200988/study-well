import React, { useEffect, useRef, useState } from 'react'
export function FormattedAnswer({ children }) {
  const target = useRef(null),
    [loaded, setLoaded] = useState(false)
  useEffect(() => {
    let active = true,
      dispose
    const path = '/assets/rich-answer.mjs'
    import(path)
      .then((m) => {
        if (active) {
          dispose = m.showAnswer(target.current, children)
          setLoaded(true)
        }
      })
      .catch(() => {})
    return () => {
      active = false
      if (dispose) queueMicrotask(dispose)
    }
  }, [children])
  return (
    <>
      {!loaded && children}
      <div ref={target} />
    </>
  )
}
