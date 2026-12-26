import React, { useId, useRef } from 'react'
export function StudyDiagram({ data }) {
  const svg = useRef(),
    id = 'arrow' + useId().replace(/[^a-z0-9]/gi, '')
  const height = data.nodes.length * 70 + 55
  function download() {
    const blob = new Blob([new XMLSerializer().serializeToString(svg.current)], {
        type: 'image/svg+xml',
      }),
      url = URL.createObjectURL(blob),
      a = document.createElement('a')
    a.href = url
    a.download = 'study-diagram.svg'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <figure className="study-diagram">
      <figcaption>{data.title}</figcaption>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        ref={svg}
        role="img"
        aria-label={data.title}
        viewBox={'0 0 490 ' + height}
        style={{ width: '100%', maxWidth: 490 }}
      >
        <title>{data.title}</title>
        <defs>
          <marker id={id} markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0 0 L6 3 L0 6" fill="none" stroke="#507259" />
          </marker>
        </defs>
        {data.edges.map(([a, b], i) => {
          const x = data.nodes.findIndex((n) => n.id === a),
            y = data.nodes.findIndex((n) => n.id === b),
            lane = 330 + (i % 8) * 18
          return (
            <path
              key={i}
              d={`M312 ${x * 70 + 42} H${lane} V${y * 70 + 49} H314`}
              fill="none"
              stroke="#507259"
              strokeWidth="2"
              markerEnd={'url(#' + id + ')'}
            />
          )
        })}
        {data.nodes.map((n, i) => (
          <g key={n.id}>
            <rect
              x="8"
              y={i * 70 + 18}
              width="304"
              height="45"
              rx="8"
              fill="#ecf3e8"
              stroke="#76917b"
            />
            <text
              x="20"
              y={i * 70 + 45}
              fontFamily="sans-serif"
              fontSize={n.label.length > 34 ? 12 : 16}
              fill="#233e2c"
              textLength={n.label.length > 38 ? 278 : undefined}
              lengthAdjust="spacingAndGlyphs"
            >
              {n.label}
            </text>
          </g>
        ))}
      </svg>
      <button onClick={download} type="button" className="text-link">
        Download diagram
      </button>
    </figure>
  )
}
