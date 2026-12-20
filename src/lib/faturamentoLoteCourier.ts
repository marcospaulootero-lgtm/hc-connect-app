// HC_FATURAMENTO_LOTE_COURIER_V1: uma fatura, N processos financeiros.
import type { CambioSalvoLote, ServicoCalculadoLote } from '@/lib/faturaCourierCalculo'

export type ItemLoteCourier = {
  embarque_id: string
  financeiro_id?: string
  awb: string
  transportadora?: string
  referencia_cliente?: string
  descricao: string
  moeda: 'BRL'
  valor_brl: number
  valor_original: number
  valor_usd: 0
  taxa_conversao: 1
  servicos?: ServicoCalculadoLote[]
  cambio?: CambioSalvoLote
  despachante?: string
  pdf_linha_unica?: boolean
  descricao_pdf?: string
}
export function ehFaturaLoteCourier(fatura: any): boolean {
  return fatura?.dados_cliente_faturamento?.hc_lote_courier === true
}
export function itensLoteCourier(fatura: any): ItemLoteCourier[] {
  return ehFaturaLoteCourier(fatura) && Array.isArray(fatura.itens_fatura)
    ? fatura.itens_fatura.filter((item: any) => !!item?.embarque_id && !!item?.awb)
    : []
}
export function faturaLoteDoEmbarque(faturas: any[], id: string) {
  return faturas.find(fatura => itensLoteCourier(fatura).some(item => String(item.embarque_id) === String(id))) || null
}
export const chaveLoteCourier = (value: unknown) => String(value ?? '').trim().toUpperCase()
export const awbLoteCourier = (value: unknown) => chaveLoteCourier(value).replace(/[^A-Z0-9]/g, '')
export function ehEmbarqueCourier(e: any): boolean {
  const servico = chaveLoteCourier(e?.servico)
  return !/FORMAL|AGENTE|MAR[IÍ]TIM|A[EÉ]REO/.test(servico) &&
    servico.includes('COURIER')
}
export function clienteConfereLote(e: any, cliente: any): boolean {
  const idFiscal = String(e?.cliente_faturamento_id || '')
  return idFiscal ? idFiscal === String(cliente?.id || '') :
    !!chaveLoteCourier(e?.cliente_final) && chaveLoteCourier(e?.cliente_final) === chaveLoteCourier(cliente?.nome_empresa)
}
// Nome operacional, ou o login comum para registros sem nome. Nunca agrupar por nome fiscal presumido.
export function grupoOperacionalLote(e: any): string {
  const nome = chaveLoteCourier(e?.cliente_final)
  return nome ? 'NOME:' + nome : e?.usuario_id ? 'LOGIN:' + String(e.usuario_id) : ''
}
export function totalLoteCentavos(valores: number[]): number {
  return valores.reduce((soma, valor) => soma + Math.round(valor * 100), 0)
}
export function rotuloAwbsLote(fatura: any): string {
  return itensLoteCourier(fatura).map(item => item.awb).join(' • ')
}
