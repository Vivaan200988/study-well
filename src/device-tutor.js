// Use an already installed browser model. Availability checks never initiate a download.
export async function deviceAvailable(runtime) {
  try {
    return typeof runtime?.create === 'function' && (await runtime.availability()) === 'available'
  } catch {
    return false
  }
}
export async function deviceReply(runtime, messages, signal, onText) {
  if (!(await deviceAvailable(runtime)))
    throw Error('An installed on-device language model is unavailable.')
  const session = await runtime.create({ signal, initialPrompts: messages.slice(0, -1) })
  try {
    const stream = session.promptStreaming(messages.at(-1).content, { signal })
    let answer = ''
    for await (const part of stream) {
      answer += part
      if (answer.length > 6000) throw Error('The answer is too long. Try a narrower question.')
      onText(answer)
    }
    if (!answer.trim()) throw Error('The on-device model returned an empty answer.')
    return answer
  } finally {
    session.destroy()
  }
}
