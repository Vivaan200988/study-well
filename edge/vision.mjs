// Accept only a bounded JPEG reading copy. Discard metadata client-side before transport.
export function jpegImage(value) {
  const reject = () => {
    throw Object.assign(Error('Choose a readable JPEG study page up to 1600 pixels and 750 KB.'), {
      aiStatus: 422,
    })
  }
  if (
    typeof value !== 'string' ||
    value.length > 1000000 ||
    !value.length ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(value)
  )
    reject()
  let bytes
  try {
    bytes = Uint8Array.from(atob(value), (x) => x.charCodeAt(0))
  } catch {
    reject()
  }
  const u16 = (i) => (bytes[i] << 8) | bytes[i + 1]
  if (u16(0) !== 0xffd8 || u16(bytes.length - 2) !== 0xffd9) reject()
  let dimensions = false
  for (let i = 2; i + 4 < bytes.length; ) {
    if (bytes[i++] !== 255) reject()
    while (bytes[i] === 255) i++
    const type = bytes[i++],
      size = u16(i)
    if (type === 0xda) {
      if (dimensions) return value
      break
    }
    if (size < 2 || i + size > bytes.length) reject()
    if ([0xc0, 0xc1, 0xc2].includes(type)) {
      const height = u16(i + 3),
        width = u16(i + 5)
      if (size < 8 || !width || !height || width > 1600 || height > 1600) reject()
      dimensions = true
    }
    i += size
  }
  reject()
}
