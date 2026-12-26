export function parseDiagram(text) {
  if (typeof text !== 'string' || text.length > 10000) return null
  try {
    const data = JSON.parse(text)
    if (
      !Array.isArray(data.nodes) ||
      data.nodes.length < 2 ||
      data.nodes.length > 12 ||
      !Array.isArray(data.edges) ||
      data.edges.length > 20
    )
      return null
    const ids = new Set()
    for (const n of data.nodes) {
      if (
        typeof n?.id !== 'string' ||
        !/^\w{1,16}$/.test(n.id) ||
        ids.has(n.id) ||
        typeof n.label !== 'string' ||
        !n.label.trim() ||
        n.label.length > 64
      )
        return null
      ids.add(n.id)
    }
    if (
      data.edges.some(
        (e) => !Array.isArray(e) || e.length !== 2 || !e.every((x) => ids.has(x)) || e[0] === e[1],
      )
    )
      return null
    return {
      title: typeof data.title === 'string' ? data.title.slice(0, 100) : 'Study diagram',
      nodes: data.nodes.map(({ id, label }) => ({ id, label })),
      edges: data.edges,
    }
  } catch {
    return null
  }
}
