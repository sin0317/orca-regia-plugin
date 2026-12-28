// Il tema che Orca sta usando, letto dalle impostazioni vive e dal JSON del plugin di tema installato.
// «Segui Orca» nel pannello ci appoggia le sue variabili. Gli altri template non passano di qui.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/

export type VariabiliTema = Record<string, string>

/** `plugin:editore.id/tema` come lo scrive Orca. Altro: null, e il pannello resta sul ripiego. */
export function idTemaPlugin(v: unknown): { plugin: string; tema: string } | null {
  const s = typeof v === 'string' ? v.trim() : ''
  const m = /^plugin:([A-Za-z0-9][A-Za-z0-9._-]{0,80})\/([A-Za-z0-9][A-Za-z0-9._-]{0,80})$/.exec(s)
  if (!m || !ID.test(m[1]) || !ID.test(m[2])) return null
  return { plugin: m[1], tema: m[2] }
}

const hex = (tokens: Record<string, unknown>, k: string): string => {
  const v = tokens[k]
  return typeof v === 'string' && HEX.test(v.trim()) ? v.trim() : ''
}

/**
 * I token di un tema di Orca (`--background`, `--foreground`, `--primary`, …) sulle variabili del pannello.
 * Il terracotta del tema sta sull'accento (`--menta`); il blu del lavoro resta un blu, perché deve staccarsi
 * dall'accento. Manca lo sfondo, il testo o l'accento: null, e non si tocca niente.
 */
export function variabiliTema(tokens: Record<string, unknown>, base: 'dark' | 'light'): VariabiliTema | null {
  const bg = hex(tokens, '--background') || hex(tokens, '--sidebar')
  const fg = hex(tokens, '--foreground')
  const card = hex(tokens, '--card') || bg
  const muted = hex(tokens, '--muted-foreground') || fg
  const primary = hex(tokens, '--primary')
  const ink = hex(tokens, '--primary-foreground') || (base === 'dark' ? '#201914' : '#ffffff')
  const border = hex(tokens, '--border') || muted
  const sec = hex(tokens, '--secondary') || hex(tokens, '--muted') || card
  if (!bg || !fg || !card || !primary) return null
  const scuro = base === 'dark'
  return {
    '--bg': bg,
    '--fondo': bg,
    '--pan': card,
    '--pan2': sec,
    '--sup': card,
    '--carta': card,
    '--velo': card,
    '--fumetto': hex(tokens, '--popover') || card,
    '--testata': card,
    '--sopra': sec,
    '--riga-piede': card,
    '--riga': border,
    '--riga2': border,
    '--trama': border,
    '--testo': fg,
    '--testo2': muted,
    '--tenue': muted,
    '--spento': muted,
    '--menta': primary,
    '--menta2': muted,
    '--inchiostro': ink,
    '--lume': fg,
    '--blu': scuro ? '#6aabff' : '#1d4ed8',
    '--ambra': scuro ? '#e0b15a' : '#9a5b00',
    '--verde': scuro ? '#8fbc7a' : '#0f766e',
    '--rosso': scuro ? '#e08b78' : '#8f0014',
    '--p0': scuro ? '#e08b78' : '#8f0014',
    '--p1': scuro ? '#e0b15a' : '#b13a0b',
    '--p2': scuro ? '#d6b575' : '#9a5b00',
    '--ombra': scuro ? '#000000b3' : '#0000002e',
    '--inverti': scuro ? 'none' : 'invert(1)',
    '--sem1': scuro ? '#e08b78' : '#e40014',
    '--sem2': scuro ? '#d6b575' : '#ca8a04',
    '--sem3': scuro ? '#8fbc7a' : '#147638',
    'color-scheme': scuro ? 'dark' : 'light'
  }
}

export type TemiLetti = { impronta: string; scuro: VariabiliTema | null; chiaro: VariabiliTema | null }

/** I due slot di Orca (chiaro e scuro). Un file che non si legge, o che non è un tema, lascia quel lato vuoto. */
export function componiTemi(impostazioni: { pluginAppThemeLight?: unknown; pluginAppThemeDark?: unknown }, leggi: (plugin: string, tema: string) => string | null): TemiLetti {
  const lato = (riferimento: unknown, base: 'dark' | 'light'): { impronta: string; variabili: VariabiliTema | null } => {
    const id = idTemaPlugin(riferimento)
    if (!id) return { impronta: '', variabili: null }
    let testo = ''
    try {
      testo = leggi(id.plugin, id.tema) ?? ''
    } catch {
      testo = ''
    }
    if (!testo) return { impronta: `${id.plugin}/${id.tema}:manca`, variabili: null }
    try {
      const j = JSON.parse(testo) as { base?: unknown; tokens?: unknown }
      const tokens = j?.tokens && typeof j.tokens === 'object' && !Array.isArray(j.tokens) ? (j.tokens as Record<string, unknown>) : null
      const dichiarato = j?.base === 'light' || j?.base === 'dark' ? j.base : base
      return { impronta: `${id.plugin}/${id.tema}:${testo.length}`, variabili: tokens ? variabiliTema(tokens, dichiarato) : null }
    } catch {
      return { impronta: `${id.plugin}/${id.tema}:rotto`, variabili: null }
    }
  }
  const scuro = lato(impostazioni.pluginAppThemeDark, 'dark')
  const chiaro = lato(impostazioni.pluginAppThemeLight, 'light')
  return { impronta: `${scuro.impronta}|${chiaro.impronta}`, scuro: scuro.variabili, chiaro: chiaro.variabili }
}

const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()

/** Il JSON `themes/<id>.json` del plugin installato, la copia più nuova se ce n'è più d'una. Fuori da quella cartella: niente. */
export function leggiFileTema(radice: string, plugin: string, tema: string): string | null {
  if (!ID.test(plugin) || !ID.test(tema)) return null
  let base: string
  let casa: string
  try {
    base = realpathSync(radice)
    casa = realpathSync(join(radice, plugin))
  } catch {
    return null
  }
  if (!norm(casa).startsWith(norm(base) + '/')) return null
  let migliore: { quando: number; testo: string } | null = null
  let voci: string[] = []
  try {
    voci = readdirSync(casa)
  } catch {
    return null
  }
  for (const nome of voci) {
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(nome)) continue
    try {
      const vero = realpathSync(join(casa, nome, 'themes', `${tema}.json`))
      if (!norm(vero).startsWith(norm(casa) + '/')) continue
      const s = statSync(vero)
      if (!s.isFile() || s.size < 2 || s.size > 200_000) continue
      const testo = readFileSync(vero, 'utf8')
      if (!migliore || s.mtimeMs > migliore.quando) migliore = { quando: s.mtimeMs, testo }
    } catch {
      // Questa copia non ha quel tema.
    }
  }
  return migliore?.testo ?? null
}

/** Le impostazioni vive di Orca (profile-state.db, non l'export vecchio) e i due temi di plugin. Se non si legge: vuoto. */
export function leggiTemaOrca(appdata = process.env.APPDATA || ''): TemiLetti {
  const vuoto: TemiLetti = { impronta: '', scuro: null, chiaro: null }
  if (!appdata) return vuoto
  try {
    const db = new DatabaseSync(join(appdata, 'orca', 'profiles', 'local-default', 'profile-state.db'), { readOnly: true })
    try {
      const row = db.prepare("select payload from profile_state_documents where domain = 'settings'").get() as { payload?: string } | undefined
      const imp = row?.payload ? (JSON.parse(row.payload) as { pluginAppThemeLight?: unknown; pluginAppThemeDark?: unknown }) : null
      if (!imp || typeof imp !== 'object') return vuoto
      return componiTemi(imp, (plugin, tema) => leggiFileTema(join(appdata, 'orca', 'plugins'), plugin, tema))
    } finally {
      db.close()
    }
  } catch {
    return vuoto
  }
}
