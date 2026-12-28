// Indicadores gerenciais: volume por AWB/referência, nunca por quantidade de faturas.
type Registro = { awb?: unknown }
type Avaliador<T> = (item: T) => boolean
type ValorProfit<T> = (item: T) => number

export function chaveEmbarqueDashboard(valor: unknown): string {
  const texto = String(valor ?? '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (!texto || ['-', 'N/A', 'NA', '0', 'SEM AWB', 'A DEFINIR', 'NAO INFORMADO'].includes(texto)) return ''
  const chave = texto.replace(/[\s-]+/g, '')
  return /[A-Z0-9]/.test(chave) && !/^0+$/.test(chave) ? chave : ''
}

export function resumirVolumeRecebido<T extends Registro>(pagos: T[], temCusto: Avaliador<T>, calcularProfit: ValorProfit<T>) {
  const grupos = new Map<string, { profit: number; completo: boolean }>()
  let semReferencia = 0
  for (const item of pagos) {
    const chave = chaveEmbarqueDashboard(item.awb)
    if (!chave) { semReferencia++; continue }
    const grupo = grupos.get(chave) || { profit: 0, completo: true }
    if (temCusto(item)) grupo.profit += calcularProfit(item)
    else grupo.completo = false
    grupos.set(chave, grupo)
  }
  const completos = [...grupos.values()].filter(g => g.completo)
  return {
    volume: grupos.size,
    volumeApurado: completos.length,
    profitMedio: completos.length ? completos.reduce((a, g) => a + g.profit, 0) / completos.length : null,
    semReferencia,
  }
}

export function rankingProfitDashboard<T extends Registro>(
  pagos: T[], identificar: (item: T) => { nome: string; chave: string },
  temCusto: Avaliador<T>, calcularProfit: ValorProfit<T>,
) {
  const grupos = new Map<string, { nome: string; profit: number; awbs: Set<string>; comCusto: number }>()
  for (const item of pagos) {
    const { nome, chave } = identificar(item)
    const grupo = grupos.get(chave) || { nome, profit: 0, awbs: new Set<string>(), comCusto: 0 }
    const awb = chaveEmbarqueDashboard(item.awb)
    if (awb) grupo.awbs.add(awb)
    if (temCusto(item)) { grupo.profit += calcularProfit(item); grupo.comCusto++ }
    grupos.set(chave, grupo)
  }
  return [...grupos.values()].filter(g => g.comCusto > 0)
    .map(g => ({ nome: g.nome, profit: g.profit, volume: g.awbs.size }))
    .sort((a,b) => b.profit - a.profit || b.volume - a.volume || a.nome.localeCompare(b.nome, 'pt-BR'))
}

export function volumeOperacionalDashboard(registros: { chave: string; data: string }[], inicio: string, fim: string) {
  const primeiraData = registros.reduce((min, item) => !min || item.data < min ? item.data : min, '')
  if (!primeiraData || inicio < primeiraData || fim < inicio) return null
  return new Set(registros.filter(item => item.data >= inicio && item.data <= fim).map(item => item.chave)).size
}
