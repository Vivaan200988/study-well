import { StudyDiagram } from './study-diagram'
import { parseDiagram } from './diagram-data'
import React from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import math from 'remark-math'
import katex from 'rehype-katex'
import highlight from 'rehype-highlight'
const components = {
  pre: ({ children }) => {
    const code = React.Children.toArray(children)[0]
    if (React.isValidElement(code) && code.props.className?.includes('language-study-diagram')) {
      const graph = parseDiagram(String(code.props.children))
      if (graph) return <StudyDiagram data={graph} />
    }
    return <pre>{children}</pre>
  },
  img: ({ alt }) => <span>{alt}</span>,
  a: ({ children }) => <span>{children}</span>,
  input: ({ checked }) => <input type="checkbox" readOnly disabled checked={!!checked} />,
}
export function FormattedAnswer({ children }) {
  return (
    <div className="ai-markdown">
      <Markdown
        skipHtml
        remarkPlugins={[gfm, math]}
        rehypePlugins={[
          [katex, { trust: false, strict: 'ignore', maxExpand: 300, maxSize: 12 }],
          [highlight, { detect: false }],
        ]}
        components={components}
      >
        {children}
      </Markdown>
    </div>
  )
}
import { createRoot } from 'react-dom/client'
export function showAnswer(element, text) {
  const root = createRoot(element)
  root.render(<FormattedAnswer>{text}</FormattedAnswer>)
  return () => root.unmount()
}
