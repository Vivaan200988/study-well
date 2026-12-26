import template from '../shared/recall-template.pptx'
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate'

// The bundled template contains only editable text shapes and a standard theme.
const escapeXml = (value) =>
  String(value)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
export function presentation(title, cards) {
  const parts = unzipSync(template),
    read = (name) => strFromU8(parts[name]),
    set = (name, value) => {
      parts[name] = strToU8(value)
    }
  const slides = [
    { heading: title, body: 'Revision questions and source passages', source: '' },
    ...cards.map((c, i) => ({
      heading: 'Recall ' + (i + 1) + ' · ' + c.back,
      body: c.front + '\n\n' + c.explanation,
      source: title,
    })),
  ]
  const base = read('ppt/slides/slide1.xml'),
    links = read('ppt/slides/_rels/slide1.xml.rels').replace(
      /<Relationship [^>]*Type="[^"]*\/notesSlide"[^>]*\/>/,
      '',
    )
  const ids = [],
    rels = [],
    types = []
  slides.forEach((slide, i) => {
    const number = i + 1,
      id = 'studySlide' + number,
      path = 'ppt/slides/slide' + number + '.xml'
    set(
      path,
      base.replace(/SW_(HEADING|BODY|SOURCE)/g, (_, key) => escapeXml(slide[key.toLowerCase()])),
    )
    set('ppt/slides/_rels/slide' + number + '.xml.rels', links)
    ids.push('<p:sldId id="' + (256 + i) + '" r:id="' + id + '"/>')
    rels.push(
      '<Relationship Id="' +
        id +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' +
        number +
        '.xml"/>',
    )
    types.push(
      '<Override PartName="/' +
        path +
        '" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>',
    )
  })
  set(
    'ppt/presentation.xml',
    read('ppt/presentation.xml').replace(
      /<p:sldIdLst>.*?<\/p:sldIdLst>/s,
      '<p:sldIdLst>' + ids.join('') + '</p:sldIdLst>',
    ),
  )
  set(
    'ppt/_rels/presentation.xml.rels',
    read('ppt/_rels/presentation.xml.rels')
      .replace(/<Relationship [^>]*Target="slides\/slide1.xml"[^>]*\/>/, '')
      .replace('</Relationships>', rels.join('') + '</Relationships>'),
  )
  set(
    '[Content_Types].xml',
    read('[Content_Types].xml')
      .replace(/<Override [^>]*PartName="\/ppt\/slides\/slide1.xml"[^>]*\/>/, '')
      .replace('</Types>', types.join('') + '</Types>'),
  )
  set(
    'docProps/app.xml',
    read('docProps/app.xml').replace(
      /<Slides>\d+<\/Slides>/,
      '<Slides>' + slides.length + '</Slides>',
    ),
  )
  const blob = new Blob([zipSync(parts)], {
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  })
  const a = document.createElement('a'),
    url = URL.createObjectURL(blob)
  a.href = url
  a.download =
    (title.replace(/[^\p{L}\p{N} -]/gu, ' ').slice(0, 90) || 'Studywell') + ' revision.pptx'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
