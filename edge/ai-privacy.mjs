const encoder = new TextEncoder(),
  decoder = new TextDecoder()
function encode(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 4096)
    s += String.fromCharCode(...bytes.subarray(i, i + 4096))
  return btoa(s)
}
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
export function vault(secret, owner) {
  let key
  async function getKey() {
    if (!/^[a-f0-9]{64}$/i.test(secret || ''))
      throw Object.assign(
        Error('Configure AI memory encryption on the server to save conversations.'),
        { aiStatus: 503 },
      )
    return (key ??= crypto.subtle.importKey(
      'raw',
      Uint8Array.from(secret.match(/../g), (v) => parseInt(v, 16)),
      { name: 'AES-GCM' },
      false,
      ['encrypt', 'decrypt'],
    ))
  }
  const params = (iv, label) => ({
    name: 'AES-GCM',
    iv,
    additionalData: encoder.encode(owner + '|' + label),
  })
  return {
    async seal(text, label) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      return (
        encode(iv) +
        '.' +
        encode(
          new Uint8Array(
            await crypto.subtle.encrypt(params(iv, label), await getKey(), encoder.encode(text)),
          ),
        )
      )
    },
    async open(value, label) {
      const [iv, body] = value.split('.')
      return decoder.decode(
        await crypto.subtle.decrypt(params(decode(iv), label), await getKey(), decode(body)),
      )
    },
  }
}
