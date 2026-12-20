import { numeroValorBR } from '@/lib/valorContabil'
export const MOEDAS_LOTE = ['USD','EUR','GBP','CNY','HKD','BRL'] as const
export type MoedaLote = typeof MOEDAS_LOTE[number]
export type TipoCambioLote = 'DOLAR_VENDA_DIA' | 'PTAX_DHL_MES_ANTERIOR' | 'MANUAL'
export type IdiomaLote = 'PT' | 'EN'
export const SERVICOS_PADRAO_LOTE = [["valor_compra","VALOR DE COMPRA"],["area_remota","ÁREA REMOTA"],["manuseio_formal","MANUSEIO FORMAL"],["delivery_fee_doc","DELIVERY FEE DOC"],["desconto","DESCONTO"],["dgr","DGR"],["tarifa_carga_nao_empilhavel","TARIFA ADICIONAL P/ CARGA NÃO EMPILHÁVEL"],["dta","DTA"],["outras_taxas","OUTRAS TAXAS"],["due_dre","DUE / DRE"],["frete","FRETE"],["frete_fedex","FRETE FEDEX"],["handling","HANDLING"],["impostos","IMPOSTOS"],["impostos_brl","IMPOSTOS R$"],["divergencia_peso","DIVERGÊNCIA DE PESO"],["oversize_piece","OVERSIZE PIECE"],["seguro","SEGURO"],["taxa_alta_demanda","TAXA DE ALTA DEMANDA"],["entrega_fora_area","ENTREGA FORA DA ÁREA"],["coberta_nivel_b","COBERTA NÍVEL B"]] as const
export type ServicoRascunhoLote = { id: string; descricao: string; selecionado: boolean; moeda: MoedaLote; original: string; observacao: string; manualBRL: string; motivoManual: string }
export type TaxaRascunhoLote = { base: string; data: string; fonte: string }
export type RascunhoLote = { dataEmbarque: string; tipo: TipoCambioLote; spread: string; taxas: Record<MoedaLote,TaxaRascunhoLote>; servicos: ServicoRascunhoLote[]; despachante: string; fechado: string; pdfLinhaUnica: boolean; descricaoPdf: string; buscando: boolean; aviso: string; requisicao?: string }
export type ServicoCalculadoLote = { descricao: string; moeda: MoedaLote; valor_original: number; valor_brl: number; valor_usd: number; taxa_base: number; taxa_conversao: number; manual_brl: boolean; motivo_manual: string | null; observacao: string }
export type CambioSalvoLote = { tipo: TipoCambioLote; data_embarque: string | null; spread: number; taxas: Record<MoedaLote,{base:number;data:string|null;fonte:string}> }
const norm = (v: unknown) => String(v ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()
export const fmtLote = (n: number, digits=2) => Number(n).toLocaleString('pt-BR',{minimumFractionDigits:digits,maximumFractionDigits:digits})
export const moedaLote = (v: unknown, fallback: MoedaLote='USD'): MoedaLote => {
  const m = norm(v)
  if (!m) return fallback
  if (m === 'R$') return 'BRL'
  if (m === 'DOLAR' || m === 'DOLAR AMERICANO') return 'USD'
  if (m === 'EURO') return 'EUR'
  if (MOEDAS_LOTE.includes(m as MoedaLote)) return m as MoedaLote
  throw new Error('Moeda não reconhecida: '+String(v))
}
export const taxaFinalLote = (base:number,spread:number,moeda:MoedaLote) => moeda==='BRL'?1:base>0?base*(1+spread/100):0
// Mesma conversão do emissor, com arredondamento monetário por serviço; escala fixa evita erro em meio centavo.
export function centavosConvertidosLote(original:number,base:number,spread:number,moeda:MoedaLote):number {
  const cent = Math.round(Math.abs(original)*100+1e-8)
  if (moeda==='BRL') return Math.sign(original)*cent
  const b = Math.round(base*1e6), p = Math.round(spread*1e4)
  if (b<=0 || p<0) return 0
  const den = BigInt(1000000000000)
  const num = BigInt(cent)*BigInt(b)*BigInt(1000000+p)
  return Math.sign(original)*Number((num+den/BigInt(2))/den)
}
export const internoLote = (descricao:string) => norm(descricao).includes('VALOR DE COMPRA') || norm(descricao).includes('PRESTACAO DE CONTAS')
export function chaveServicoLote(nome:unknown) {
  const base = norm(nome)
  if (internoLote(base)) return 'valor_compra'
  if (base.includes('AREA REMOTA')) return 'area_remota'
  if (base.includes('MANUSEIO FORMAL')) return 'manuseio_formal'
  if (base.includes('DELIVER FEE DOC') || base.includes('DELIVERY FEE DOC')) return 'delivery_fee_doc'
  if (base.includes('DESCONTO')) return 'desconto'
  if (base.includes('DGR')) return 'dgr'
  if (base.includes('NAO EMPILHAVEL')) return 'tarifa_carga_nao_empilhavel'
  if (base==='DTA'||base.includes(' DTA')) return 'dta'
  if (base.includes('OUTRAS TAXAS')) return 'outras_taxas'
  if (base.includes('DUE')||base.includes('DRE')) return 'due_dre'
  if (base.includes('FRETE FEDEX')) return 'frete_fedex'
  if (base==='FRETE'||base.includes('FRETE ')) return 'frete'
  if (base.includes('HANDLING')) return 'handling'
  if (base.includes('IMPOSTOS R')) return 'impostos_brl'
  if (base.includes('IMPOSTOS')) return 'impostos'
  if (base.includes('DIVERGENCIA DE PESO')) return 'divergencia_peso'
  if (base.includes('OVERSIZE')) return 'oversize_piece'
  if (base.includes('SEGURO')) return 'seguro'
  if (base.includes('ALTA DEMANDA')) return 'taxa_alta_demanda'
  if (base.includes('ENTREGA FORA')) return 'entrega_fora_area'
  if (base.includes('COBERTA NIVEL B')) return 'coberta_nivel_b'
  return ''
}
export const novaLinhaLote = (id:string,descricao:string,moeda:MoedaLote='USD',obs=''):ServicoRascunhoLote => ({id,descricao,moeda,selecionado:false,original:'',observacao:obs,manualBRL:'',motivoManual:''})
export function criarRascunhoLote(e:any,fin:any):RascunhoLote {
  const moeda = moedaLote(e.moeda_cobranca || e.moeda)
  const dhl = norm(e.transportadora).includes('DHL')
  const servicos = SERVICOS_PADRAO_LOTE.map(([id,desc])=>novaLinhaLote(id,desc, id==='impostos_brl'?'BRL':moeda))
  const salvos = Array.isArray(e.servicos_financeiros)?e.servicos_financeiros:[]
  const usados = new Set<string>()
  for (const [idx,s] of salvos.entries()) {
    const nome=String(s?.nome||s?.descricao||s?.servico||'').trim()
    if(!nome) continue
    const k=chaveServicoLote(nome)
    const existente=!!k&&!usados.has(k)?servicos.find(x=>x.id===k):null
    const row=existente||novaLinhaLote('salvo_'+idx,nome,moeda)
    if(k)usados.add(k)
    let val=numeroValorBR(s.valor??s.valor_original??s.valor_usd??s.valor_brl)
    if(k==='desconto'&&val>0)val=-val
    Object.assign(row,{selecionado:true,moeda:moedaLote(s.moeda,moeda),original:val?fmtLote(val):'',observacao:String(s.observacao||e.transportadora||'')})
    if(!existente)servicos.push(row)
  }
  // O financeiro existente tem valor em BRL; quando o embarque tem moeda explícita, usar VALOR ORIGINAL.
  if(!salvos.some((s:any)=>!!(s?.nome||s?.descricao||s?.servico))) {
    const finValor=numeroValorBR(fin?.valor_cobranca)
    const valor=numeroValorBR(e.valor_cobrado_cliente)||numeroValorBR(e.valor_fechado)||numeroValorBR(e.valor_venda)
    const frete=servicos.find(s=>s.id==='frete')!
    frete.selecionado=true; frete.observacao=e.transportadora||''
    if(finValor>0){frete.moeda='BRL';frete.original=fmtLote(finValor)}
    else if(valor>0 && (e.moeda_cobranca||e.moeda)){frete.moeda=moeda;frete.original=fmtLote(valor)}
  }
  const taxas=Object.fromEntries(MOEDAS_LOTE.map(m=>[m,{base:m==='BRL'?'1':'',data:'',fonte:m==='BRL'?'BRL':''}])) as Record<MoedaLote,TaxaRascunhoLote>
  if(!dhl&&numeroValorBR(e.taxa_conversao)>0)taxas.USD={base:fmtLote(numeroValorBR(e.taxa_conversao),4),data:'',fonte:'Embarque (conferir)'}
  return {dataEmbarque:String(e.data_envio||e.data_coleta||'').slice(0,10),tipo:dhl?'PTAX_DHL_MES_ANTERIOR':'DOLAR_VENDA_DIA',spread:'3',taxas,servicos,despachante:fin?.despachante||e.despachante||'',fechado:'',pdfLinhaUnica:false,descricaoPdf:'FRETE PORTA A PORTA',buscando:false,aviso:''}
}
export function calcularServicoLote(s:ServicoRascunhoLote,d:RascunhoLote):ServicoCalculadoLote {
  let original=numeroValorBR(s.original)
  if(chaveServicoLote(s.descricao)==='desconto'&&original>0)original=-original
  original=Math.sign(original)*Math.round(Math.abs(original)*100+1e-8)/100
  const base=s.moeda==='BRL'?1:numeroValorBR(d.taxas[s.moeda].base)
  const spread=numeroValorBR(d.spread)
  const taxa=taxaFinalLote(base,spread,s.moeda)
  const manual=s.manualBRL.trim()!=='' 
  const brl=manual?numeroValorBR(s.manualBRL):centavosConvertidosLote(original,base,spread,s.moeda)/100
  return {descricao:s.descricao.trim(),moeda:s.moeda,valor_original:original,valor_brl:brl,valor_usd:s.moeda==='USD'?original:0,taxa_base:base,taxa_conversao:taxa,manual_brl:manual,motivo_manual:manual?s.motivoManual.trim():null,observacao:s.observacao.trim()}
}
export const servicosCobradosLote = (d:RascunhoLote) => d.servicos.filter(s=>s.selecionado&&!internoLote(s.descricao)).map(s=>calcularServicoLote(s,d)).filter(s=>s.valor_original!==0||s.valor_brl!==0)
export function resumoRascunhoLote(d:RascunhoLote) {
  const servicos=servicosCobradosLote(d)
  const valores=Object.fromEntries(MOEDAS_LOTE.map(m=>[m,servicos.filter(s=>s.moeda===m).reduce((n,s)=>n+Math.round(s.valor_original*100),0)/100])) as Record<MoedaLote,number>
  const total=servicos.reduce((n,s)=>n+Math.round(s.valor_brl*100),0)/100
  const taxaOk=(s:ServicoCalculadoLote) => s.moeda==='BRL'||(s.taxa_base>0 && s.taxa_base<=100000 && !!d.taxas[s.moeda].fonte && (d.taxas[s.moeda].fonte==='Manual'||!!d.taxas[s.moeda].data))
  const usdPtax=servicos.some(s=>s.moeda==='USD')&&d.tipo==='PTAX_DHL_MES_ANTERIOR'
  const motivo=d.buscando?'Buscando câmbio...':!servicos.length?'Informe pelo menos um serviço e valor':d.spread.trim()===''||numeroValorBR(d.spread)<0||numeroValorBR(d.spread)>100?'Spread inválido':usdPtax&&!d.dataEmbarque?'Informe a data do embarque DHL':servicos.some(s=>!taxaOk(s))?'Confira as taxas de câmbio (BCB ou manual)':servicos.some(s=>!s.descricao||Math.abs(s.valor_original)>999999999||Math.abs(s.valor_brl)>999999999||s.valor_original===0||chaveServicoLote(s.descricao)==='desconto'&&s.valor_brl>0||s.manual_brl&&!s.motivo_manual)?'Confira serviços e motivo dos ajustes manuais':total<=0||total>999999999?'O total do AWB precisa ser positivo':d.pdfLinhaUnica&&(!d.descricaoPdf.trim()||new Set(servicos.map(s=>s.moeda)).size!==1)?'PDF em uma linha exige uma moeda e descrição':''
  return {servicos,totaisOriginais:valores,total,motivo}
}
export function cambioSalvoLote(d:RascunhoLote):CambioSalvoLote {
 return {tipo:d.tipo,data_embarque:d.dataEmbarque||null,spread:numeroValorBR(d.spread),taxas:Object.fromEntries(MOEDAS_LOTE.map(m=>[m,{base:m==='BRL'?1:numeroValorBR(d.taxas[m].base),data:d.taxas[m].data||null,fonte:d.taxas[m].fonte}])) as CambioSalvoLote['taxas']}
}
export function handlingFechadoLote(d:RascunhoLote):RascunhoLote {
 const fechado=numeroValorBR(d.fechado)
 if(fechado<=0)throw new Error('Informe o valor fechado em USD.')
 const outros=d.servicos.filter(s=>s.selecionado&&s.id!=='handling'&&!internoLote(s.descricao)).map(s=>calcularServicoLote(s,d))
 if(outros.some(s=>s.moeda!=='USD'&&s.valor_original!==0))throw new Error('O cálculo pelo valor fechado exige serviços em USD.')
 const v=Math.round((fechado-outros.reduce((n,s)=>n+s.valor_original,0))*100)/100
 if(v<0)throw new Error('O valor fechado é menor que os serviços.')
 return {...d,servicos:d.servicos.map(s=>s.id==='handling'?{...s,moeda:'USD',original:v?fmtLote(v):'',selecionado:v>0,manualBRL:'',motivoManual:''}:s)}
}
