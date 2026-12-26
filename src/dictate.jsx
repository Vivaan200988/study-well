import React, { useEffect, useRef, useState } from 'react'
import { Mic } from 'lucide-react'
import { Button } from './ui'
export function Dictate({ language, onText, onError, disabled }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition,
    active = useRef(null)
  const [listening, setListening] = useState(false)
  useEffect(
    () => () => {
      if (active.current) {
        active.current.onend = null
        active.current.onresult = null
        active.current.onerror = null
        active.current.abort()
      }
    },
    [],
  )
  if (!Recognition?.available || !('processLocally' in Recognition.prototype)) return null
  const toggle = async () => {
    if (active.current) {
      active.current.stop()
      return
    }
    const lang =
      {
        English: 'en-US',
        Hindi: 'hi-IN',
        Hinglish: 'hi-IN',
        Marathi: 'mr-IN',
        Tamil: 'ta-IN',
        Gujarati: 'gu-IN',
      }[language] || 'en-US'
    try {
      if ((await Recognition.available({ langs: [lang], processLocally: true })) !== 'available') {
        onError('Install the on-device speech language pack in your browser to use dictation.')
        return
      }
      const r = new Recognition()
      r.processLocally = true
      r.lang = lang
      r.onresult = (e) => onText(e.results[0][0].transcript)
      r.onend = () => {
        active.current = null
        setListening(false)
      }
      r.onerror = () =>
        onError('Dictation stopped. Check microphone permission and the installed language pack.')
      active.current = r
      r.start()
      setListening(true)
    } catch {
      active.current = null
      setListening(false)
      onError('On-device dictation is unavailable in this browser.')
    }
  }
  return (
    <Button type="button" secondary icon={Mic} disabled={disabled} onClick={toggle}>
      {listening ? 'Stop dictation' : 'Dictate on device'}
    </Button>
  )
}
