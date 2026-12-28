// I template di colore del pannello: Classic (quello di sempre, in regia.css), Orca, Terminal e High contrast
// (in colors.css). Il template scelto sta su <html> come `data-colori`; il CSS fa il resto, quindi il cambio si
// vede subito, senza ricaricare.
//
// Dove si salva la scelta:
//   - nell'impostazione `colors` del plugin, se il manifest la dichiara (così si sceglie anche da Settings →
//     Plugins di Orca);
//   - se no, nello storage del plugin, chiave `colori`, come le corsie chiuse della coda: niente di nuovo nel
//     manifest, quindi nessuna nuova approvazione per chi aggiorna.
// In tutti e due i casi la sezione «colors» del riquadro «[ prefs ]» la cambia (regia.js la monta con prefs.js), e una
// scelta fatta altrove (Settings, un'altra finestra del pannello) arriva qui da sola.
//
// Pura all'import, come viste.js: niente DOM e niente `orca` finché non si chiama `avviaColori`.

/** I template, nell'ordine del menu. */
export const COLORI = ['classic', 'orca', 'terminal', 'contrast', 'follow']
/** Il template di chi non ne ha scelto uno: quello di sempre, così chi aggiorna non vede cambiare niente. */
export const COLORI_PREDEFINITI = 'classic'
/** La chiave nello storage del plugin. */
export const CHIAVE_COLORI = 'colori'
/** La chiave dell'impostazione, se il manifest la dichiara. */
export const IMPOSTAZIONE_COLORI = 'colors'

export const coloreValido = (v) => typeof v === 'string' && COLORI.includes(v)

const e = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/**
 * La sezione «colors» del riquadro «[ prefs ]»: un radio per template, come la sezione «platform and model» accanto.
 * `t` è il blocco `colori` di testi.js. Ogni radio ha `data-pref="colori"`, così dopo un ridisegno il focus torna su
 * quello scelto (prefs.js).
 */
export function sezioneColori(attuale, t) {
  const scelto = coloreValido(attuale) ? attuale : COLORI_PREDEFINITI
  const voce = (v) =>
    `<label class="pref-r"><input type="radio" name="pref-colori" value="${v}"${v === scelto ? ' checked' : ''} data-pref="colori"><span>${e(t.nomi[v])} <span class="muto">${e(t.brevi[v])}</span></span></label>`
  return `<fieldset class="pref" title="${e(t.hint)}"><legend class="pref-t">${e(t.head)}</legend><div class="pref-colori" role="radiogroup" aria-label="${e(t.label)}">${COLORI.map(voce).join('')}</div></fieldset>`
}

/**
 * Legge la scelta, la mette su <html>, segue i cambi fatti altrove e dà `scegli`, che il menu chiama.
 * `cambiato(v)` si chiama quando il template cambia senza `scegli`: da fuori, o alla prima lettura (anche se arriva
 * tardi, dopo il primo disegno).
 * Restituisce `{ pronto, attuale, scegli }`: `pronto` si risolve quando la prima lettura è finita.
 */
const NOME_VAR = /^--[a-z0-9-]{1,40}$/
const VALORE_VAR = /^(#[0-9a-fA-F]{3,8}|transparent|none|invert\(1\))$/
/** Solo variabili e valori che abbiamo scritto noi: un tema letto da disco non può mettere altro nel CSS. */
function cssTema(selettore, variabili) {
  if (!variabili || typeof variabili !== 'object') return ''
  const pezzi = []
  for (const [k, v] of Object.entries(variabili)) {
    if (k === 'color-scheme' && (v === 'dark' || v === 'light')) pezzi.push(`color-scheme:${v}`)
    else if (NOME_VAR.test(k) && typeof v === 'string' && VALORE_VAR.test(v)) pezzi.push(`${k}:${v}`)
  }
  return pezzi.length ? `${selettore}{${pezzi.join(';')}}` : ''
}

export function avviaColori(api, { radice = globalThis.document?.documentElement, cambiato = () => {}, leggiTema = null } = {}) {
  let attuale = COLORI_PREDEFINITI
  // 'impostazione' se il manifest dichiara `colors` (get ne dà il valore), 'storage' se no.
  let fonte = 'storage'
  let orologio = 0
  let ultima = ''
  const foglio = () => {
    const doc = radice?.ownerDocument
    if (!doc) return null
    return doc.getElementById('colori-segui') || doc.head?.appendChild(doc.createElement('style'))
  }
  const togliTema = () => {
    ultima = ''
    radice?.ownerDocument?.getElementById('colori-segui')?.remove()
  }
  const ferma = () => {
    if (orologio) clearInterval(orologio)
    orologio = 0
  }
  const applica = (tema) => {
    const el = foglio()
    if (!el) return
    el.id = 'colori-segui'
    const css = cssTema(':root[data-colori="follow"]', tema?.scuro) + cssTema(':root[data-colori="follow"].light', tema?.chiaro)
    // Niente da un tema di plugin: resta il ripiego (gli stessi token di Orca) già nel CSS.
    if (!css) el.remove()
    else el.textContent = css
  }
  const chiedi = async () => {
    if (attuale !== 'follow' || typeof leggiTema !== 'function') return
    try {
      const tema = await leggiTema()
      const firma = JSON.stringify(tema ?? null)
      if (firma === ultima) return
      ultima = firma
      applica(tema)
    } catch {
      // Il worker non risponde: si tiene l'ultimo tema, o il ripiego.
    }
  }
  const metti = (v) => {
    attuale = coloreValido(v) ? v : COLORI_PREDEFINITI
    if (radice) radice.dataset.colori = attuale
    if (attuale === 'follow') {
      void chiedi()
      if (!orologio) orologio = setInterval(() => void chiedi(), 4000)
    } else {
      ferma()
      togliTema()
    }
  }
  const leggi = async () => {
    try {
      const v = await api?.settings?.get?.(IMPOSTAZIONE_COLORI)
      if (coloreValido(v)) {
        fonte = 'impostazione'
        return v
      }
    } catch {
      // Nessuna impostazione da leggere: si guarda lo storage.
    }
    fonte = 'storage'
    try {
      const v = await api?.storage?.get?.(CHIAVE_COLORI)
      if (coloreValido(v)) return v
    } catch {
      // Lo storage non risponde: il template di sempre.
    }
    return COLORI_PREDEFINITI
  }
  // Più letture possono incrociarsi (un cambio da Settings mentre si sceglie dal menu): vale l'ultima partita.
  let giro = 0
  const rileggi = async () => {
    const mio = ++giro
    const v = await leggi()
    if (mio !== giro) return
    const prima = attuale
    metti(v)
    if (attuale !== prima) cambiato(attuale)
  }
  const pronto = rileggi()
  const segui = (chiave) => (cambio) => {
    if (cambio && typeof cambio.key === 'string' && cambio.key !== chiave) return
    void rileggi()
  }
  try {
    api?.settings?.onDidChange?.(segui(IMPOSTAZIONE_COLORI))
    api?.storage?.onDidChange?.(segui(CHIAVE_COLORI))
  } catch {
    // Un Orca senza questi eventi: la scelta fatta altrove arriva alla prossima apertura del pannello.
  }

  /** Mette subito il template scelto e lo salva; se il salvataggio non riesce torna quello di prima. */
  async function scegli(v) {
    if (!coloreValido(v)) return { ok: false, errore: String(v) }
    const prima = attuale
    ++giro
    metti(v)
    try {
      if (fonte === 'impostazione') await api.settings.set(IMPOSTAZIONE_COLORI, v)
      else await api.storage.set(CHIAVE_COLORI, v)
      return { ok: true }
    } catch (errore) {
      metti(prima)
      return { ok: false, errore: errore?.code || errore?.message || String(errore) }
    }
  }
  return { pronto, attuale: () => attuale, scegli }
}
