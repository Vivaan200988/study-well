export const providerNames = ['openai', 'gemini', 'anthropic', 'groq', 'ollama']
const endpoints = {
  openai: 'https://api.openai.com/v1/chat/completions',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  anthropic: 'https://api.anthropic.com/v1/messages',
}
export function providers(env) {
  return providerNames.filter(
    (name) =>
      env['AI_' + name.toUpperCase() + '_MODEL'] &&
      (name === 'ollama' ? env.AI_OLLAMA_URL : env['AI_' + name.toUpperCase() + '_KEY']),
  )
}
async function readEvents(res, name, emit) {
  let buf = '',
    answer = '',
    input = null,
    output = null,
    complete = false
  const decoder = new TextDecoder(),
    reader = res.body.getReader()
  try {
    while (true) {
      const part = await reader.read()
      buf += decoder.decode(part.value, { stream: !part.done })
      if (buf.length > 120000) throw Error('Oversized provider event.')
      let boundary
      while ((boundary = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, boundary).trim()
        buf = buf.slice(boundary + 1)
        if (!line.startsWith('data:')) continue
        const value = line.slice(5).trim()
        if (value === '[DONE]') {
          complete = true
          continue
        }
        if (!value) continue
        const event = JSON.parse(value)
        if (event.error || event.type === 'error') throw Error('Provider error.')
        const delta = name === 'anthropic' ? event.delta?.text : event.choices?.[0]?.delta?.content
        if (typeof delta === 'string' && delta) {
          answer += delta
          if (answer.length > 20000) throw Error('Answer too long.')
          emit(delta)
        }
        input = event.message?.usage?.input_tokens ?? event.usage?.prompt_tokens ?? input
        output = event.usage?.output_tokens ?? event.usage?.completion_tokens ?? output
        if (event.type === 'message_stop' || event.choices?.[0]?.finish_reason) complete = true
      }
      if (part.done) break
    }
    if (!complete || !answer.trim()) throw Error('Incomplete response.')
    return { answer, input, output }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
export async function generate({ env, order, models, deep, messages, signal, observe, emit, image }) {
  const choices=order.filter(n=>providers(env).includes(n))
  for (const name of choices) {
    if (signal?.aborted) throw new Error('Request cancelled.')
    const prefix = 'AI_' + name.toUpperCase()
    const model = (image && env[prefix+'_VISION_MODEL']) ||
      (deep && (models[name]?.advanced || env[prefix + '_ADVANCED_MODEL'])) ||
      models[name]?.standard ||
      env[prefix + '_MODEL']
    const headers = { 'Content-Type': 'application/json' },
      key = env[prefix + '_KEY']
    let url = endpoints[name],
      body = { model, messages }
    if (name === 'anthropic') {
      headers['x-api-key'] = key
      headers['anthropic-version'] = '2023-06-01'
      body = { model, max_tokens: 1800, system: messages[0].content, messages: messages.slice(1) }
    } else {
      if (key) headers.Authorization = 'Bearer ' + key
      body[name === 'openai' ? 'max_completion_tokens' : 'max_tokens'] = 1800
      if (name === 'ollama') url = env.AI_OLLAMA_URL.replace(/\/$/, '') + '/v1/chat/completions'
      if (name === 'openai') body.store = false
    }
    if(image){
      const messages=body.messages.slice(),last=messages.at(-1)
      const picture=name==='anthropic'?{type:'image',source:{type:'base64',media_type:'image/jpeg',data:image}}:{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+image}}
      messages[messages.length-1]={role:'user',content:[picture,{type:'text',text:last.content}]}
      body.messages=messages
    }
    if (emit) {
      body.stream = true
      if (['openai', 'groq', 'ollama'].includes(name)) body.stream_options = { include_usage: true }
    }
    let delivered = false
    const start = Date.now()
    const controller = new AbortController()
    const cancel = () => controller.abort()
    signal?.addEventListener('abort', cancel, { once: true })
    const timeout = setTimeout(cancel, 20000)
    try {
      const request=()=>fetch(url,{method:'POST',headers,body:JSON.stringify(body),signal:controller.signal,redirect:'error'})
      let res=await request()
      if(name===choices.at(-1) && [429,502,503,504].includes(res.status)){
        const hint=res.headers.get('retry-after')
        const ms=hint==null?300:/^\d+$/.test(hint)?Number(hint)*1000:Date.parse(hint)-Date.now()
        if(Number.isFinite(ms)&&ms<=1500){
          await res.body?.cancel()
          await new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)))
          if(controller.signal.aborted)throw Error('Cancelled.')
          res=await request()
        }
      }
      if (!res.ok) throw Error('Provider unavailable.')
      if (emit && res.headers.get('content-type')?.includes('text/event-stream')) {
        const result = await readEvents(res, name, (delta) => {
          delivered = true
          emit(delta)
        })
        await observe(name, model, 'ok', Date.now() - start, result.input, result.output)
        return { answer: result.answer, provider: name, model }
      }
      const r = await res.json()
      const answer =
        name === 'anthropic'
          ? r.content
              ?.filter((x) => x.type === 'text')
              .map((x) => x.text)
              .join('\n')
          : r.choices?.[0]?.message?.content
      if (typeof answer !== 'string' || !answer.trim()) throw Error('Empty model response.')
      await observe(
        name,
        model,
        'ok',
        Date.now() - start,
        r.usage?.input_tokens ?? r.usage?.prompt_tokens ?? null,
        r.usage?.output_tokens ?? r.usage?.completion_tokens ?? null,
      )
      return { answer: answer.slice(0, 16000), provider: name, model }
    } catch {
      await observe(name, model, 'failed', Date.now() - start, null, null)
      if (delivered) throw Error('Response interrupted.')
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', cancel)
    }
  }
  throw Error('The configured models could not answer. Try again or search your sources.')
}
