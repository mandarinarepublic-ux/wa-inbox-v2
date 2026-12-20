// lib/guias-lector.js — leer la FOTO de una guía (OCR gratuito, Tesseract: sin IA
// ni tokens). Dos lecturas (19-dic-2026):
//   1. la hoja entera en español → nombre, fecha y dónde está cada renglón;
//   2. SOLO el renglón del celular, en inglés y solo dígitos.
// La primera confunde el 9 con el 0. Medido con 23 fotos que había leído mal: la
// segunda acierta 22. Con el idioma español la segunda acierta 7: el modelo importa.

import { extraerDeOcr, renglonCelular, celularDeRenglon, celularesDeDireccion } from './guias-servientrega.js'

/** @param cachePath en Vercel solo /tmp se puede escribir: ahí cachea los idiomas que baja la primera vez. */
export async function crearLector(cachePath = '/tmp/tesseract') {
  const { createWorker } = await import('tesseract.js')
  const [hoja, numeros] = await Promise.all([
    createWorker('spa', 1, { cachePath }), createWorker('eng', 1, { cachePath }),
  ])
  await numeros.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: '7' })

  return {
    async leer(foto, direccion) {
      const { data } = await hoja.recognize(foto)
      const leido = extraerDeOcr(data?.text || '', direccion)
      const lineas = data?.lines || []
      const i = renglonCelular(lineas.map(l => l.text), direccion)
      let cel = ''
      if (i >= 0) {
        const { x0, y0, x1, y1 } = lineas[i].bbox
        const left = Math.max(0, x0 - 6), top = Math.max(0, y0 - 5)
        const r = await numeros.recognize(foto, { rectangle: { left, top, width: x1 - x0 + 14, height: y1 - y0 + 10 } })
        cel = celularDeRenglon(r.data?.text)
      }
      // Primero la segunda lectura (la buena); luego lo demás, por si acaso.
      leido.celulares = [...new Set([cel, ...leido.celulares, ...celularesDeDireccion(direccion)].filter(Boolean))]
      return leido
    },
    terminar: () => Promise.all([hoja.terminate(), numeros.terminate()]).catch(() => {}),
  }
}
