'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { formatarEntradaValorBR, formatarEntradaTaxaBR, numeroValorBR } from '@/lib/valorContabil'
import { liberarRepasseParceiroAposRecibo } from '@/lib/liberarRepasseParceiro'
import {
  awbLoteCourier, chaveLoteCourier, clienteConfereLote, grupoOperacionalLote, ehEmbarqueCourier,
  ehFaturaLoteCourier, faturaLoteDoEmbarque, itensLoteCourier, totalLoteCentavos,
  type ItemLoteCourier,
} from '@/lib/faturamentoLoteCourier'

import FaturamentoLoteDetalhe from '@/components/admin/FaturamentoLoteDetalhe'
import { MOEDAS_LOTE, criarRascunhoLote, resumoRascunhoLote, cambioSalvoLote, fmtLote, type RascunhoLote, type TipoCambioLote, type IdiomaLote } from '@/lib/faturaCourierCalculo'

type Props = {
  embarques: any[]; faturas: any[]; financeiros: any[]; clientes: any[]
  usuariosPortal: { id: string; nome?: string | null; email?: string | null }[]
  contas: { id: string; banco: string | null; nome_conta: string | null }[]
  gerarQrPix: (valor:number,numero:string)=>Promise<string|null>
  carregarLogo: ()=>Promise<string|null>
  carregando: boolean
  atualizar: () => Promise<void>
  notificar: (params: { tipo: string; fatura: any; embarque?: any; mensagem?: string; dados?: Record<string, any> }) => Promise<void>
}

const dinheiro = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const valorInput = (v: number) => v > 0 ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const dataBR = (v: string) => (v || '').slice(0, 10).split('-').reverse().join('/')
const numeroNovo = () => 'LOTE-' + hoje().replace(/-/g, '') + '-' + String(Date.now()).slice(-6)
const campo = 'w-full rounded-xl border border-blue-900 bg-[#020817] p-3 font-semibold text-white'
const botao = 'rounded-xl bg-blue-600 px-4 py-3 text-sm font-black text-white hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed'
const pago = (f: any) => !!(f.data_pagamento || f.recibo_pdf) || ['PAGO','CONFIRMADO','PAGAMENTO CONFIRMADO'].includes(chaveLoteCourier(f.status_pagamento))

function dadosFinanceiro(e: any, financeiros: any[]) {
  return financeiros.filter(f => String(f.embarque_id || '') === String(e.id) ||
    (!!awbLoteCourier(e.awb) && [f.awb, f.numero_awb, f.hawb, f.h_awb].some(a => awbLoteCourier(a) === awbLoteCourier(e.awb))))
}
function valorSugerido(e: any, f: any) {
  const valorFin = numeroValorBR(f?.valor_cobranca)
  if (valorFin > 0) return valorFin
  // Só sugerir moeda já confirmada em BRL; nunca aplicar uma taxa implícita.
  if (chaveLoteCourier(e.moeda_cobranca || e.moeda) !== 'BRL') return 0
  return numeroValorBR(e.valor_fechado) || numeroValorBR(e.valor_cobrado_cliente) || numeroValorBR(e.valor_venda)
}

async function pdfLote(params: {
  numero:string; cliente:any; itens:ItemLoteCourier[]; vencimento:string;
  observacoes?:string; idioma?:IdiomaLote; qr?:string|null; logo?:string|null;
  recebimento?:{data:string;forma:string;banco:string}
}) {
  const jsPDFModule=await import('jspdf'), autoTableModule=await import('jspdf-autotable')
  const jsPDF=jsPDFModule.jsPDF||(jsPDFModule as any).default
  const autoTable=(autoTableModule as any).default||(autoTableModule as any).autoTable
  if(!jsPDF||!autoTable)throw new Error('Biblioteca de PDF indisponível.')
  const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4'})
  const total=totalLoteCentavos(params.itens.map(i=>i.valor_brl))/100
  const rec=!!params.recebimento,en=params.idioma==='EN'
  const t=(pt:string,eng:string)=>en?eng:pt
  const fmt=(n:number,digits=2)=>Number(n).toLocaleString(en?'en-US':'pt-BR',{minimumFractionDigits:digits,maximumFractionDigits:digits})
  const brl=(n:number)=>'BRL '+fmt(n)
  const traduzir=(s:string)=>{if(!en)return s;const k=s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();const m:Record<string,string>={'FRETE':'FREIGHT','FRETE FEDEX':'FEDEX FREIGHT','ÁREA REMOTA':'REMOTE AREA','AREA REMOTA':'REMOTE AREA','DESCONTO':'DISCOUNT','SEGURO':'INSURANCE','OUTRAS TAXAS':'OTHER CHARGES','IMPOSTOS':'TAXES','IMPOSTOS R$':'TAXES BRL','MANUSEIO FORMAL':'FORMAL HANDLING','TARIFA ADICIONAL P/ CARGA NAO EMPILHAVEL':'NON-STACKABLE CARGO SURCHARGE','DIVERGENCIA DE PESO':'WEIGHT DISCREPANCY','TAXA DE ALTA DEMANDA':'HIGH DEMAND SURCHARGE','ENTREGA FORA DA AREA':'OUT-OF-AREA DELIVERY','COBERTA NIVEL B':'COVERAGE LEVEL B','FRETE PORTA A PORTA':'DOOR-TO-DOOR FREIGHT','FRETE E SERVICOS COURIER':'COURIER FREIGHT AND SERVICES'};return m[k]||s}
  doc.setFillColor(13,43,78);doc.rect(0,0,210,30,'F')
  doc.setTextColor(255,255,255);doc.setFont('helvetica','bold');doc.setFontSize(17)
  doc.text('HC CONSULTORIA',14,12)
  doc.setFontSize(10);doc.text(rec?t('RECIBO CONSOLIDADO - COURIER','CONSOLIDATED RECEIPT - COURIER'):t('FATURA DE SERVIÇO CONSOLIDADA - COURIER','CONSOLIDATED SERVICE INVOICE - COURIER'),14,23)
  if(params.logo){try{const props=doc.getImageProperties(params.logo);const w=Math.min(27,18*props.width/props.height);doc.addImage(params.logo,196-w,5,w,Math.min(18,w*props.height/props.width))}catch{/* logo opcional */}}
  doc.setTextColor(20,36,56);doc.setFontSize(10);doc.text('COUTO E OTERO INTERMEDIAÇÃO LTDA',14,39)
  doc.setFont('helvetica','normal');doc.text('CNPJ: 41.456.630/0001-52 | Rua dos Comanches, 131 | Belo Horizonte - MG',14,45)
  doc.setFont('helvetica','bold');doc.text(t('Fatura: ','Invoice: ')+params.numero,14,55)
  doc.setFont('helvetica','normal');doc.text(t('Emissão: ','Issued: ')+dataBR(hoje())+'  |  '+t('Vencimento: ','Due: ')+dataBR(params.vencimento),14,61)
  if(params.recebimento)doc.text(t('Recebimento: ','Received: ')+dataBR(params.recebimento.data),14,67)
  let y=rec?77:72
  const linhasCliente=[t('Cliente: ','Customer: ')+(params.cliente.nome_empresa||params.cliente.nome||'-'),'CNPJ/CPF: '+(params.cliente.cnpj||params.cliente.cpf||params.cliente.documento||'-'),
    [params.cliente.endereco,params.cliente.cidade,params.cliente.estado,params.cliente.cep].filter(Boolean).join(' - '),
    [params.cliente.codigo_hc?t('Código cliente: ','Customer code: ')+params.cliente.codigo_hc:'',params.cliente.inscricao_estadual?'IE: '+params.cliente.inscricao_estadual:'',params.cliente.inscricao_municipal?'IM: '+params.cliente.inscricao_municipal:''].filter(Boolean).join(' | ')]
  for(const linha of linhasCliente.filter(Boolean)){const partes=doc.splitTextToSize(linha,180);doc.text(partes,14,y);y+=partes.length*5}
  const body:any[]=[]
  for(const i of params.itens){
    const ref=[i.awb,i.transportadora,i.referencia_cliente].filter(Boolean).join('\n')
    if(rec || !i.servicos?.length){body.push([ref,traduzir(i.descricao),'—','—',brl(i.valor_brl)]);continue}
    const ss=i.servicos
    if(i.pdf_linha_unica){
      const original=MOEDAS_LOTE.map(m=>({m,v:ss.filter(s=>s.moeda===m).reduce((n,s)=>n+s.valor_original,0)})).filter(x=>x.v!==0).map(x=>x.m+' '+fmt(x.v)).join('\n')
      const taxas=Array.from(new Set(ss.filter(s=>s.moeda!=='BRL').map(s=>s.moeda+' '+fmt(s.taxa_conversao,s.moeda==='USD'||s.moeda==='EUR'?4:6)))).join('\n')
      body.push([ref,traduzir(i.descricao_pdf||i.descricao),original,taxas||'1',brl(i.valor_brl)])
    }else{
      ss.forEach((s,index)=>body.push([index===0?ref:'',traduzir(s.descricao)+(s.observacao?'\n'+s.observacao:''),s.moeda+' '+fmt(s.valor_original),s.moeda==='BRL'?'1':fmt(s.taxa_conversao,s.moeda==='USD'||s.moeda==='EUR'?4:6),brl(s.valor_brl)]))
      body.push([{content:'AWB '+i.awb+' — '+t('Subtotal','Subtotal'),colSpan:4,styles:{fontStyle:'bold',fillColor:[229,237,245]}},{content:brl(i.valor_brl),styles:{fontStyle:'bold',fillColor:[229,237,245]}}])
    }
  }
  autoTable(doc,{startY:y+4,margin:{left:14,right:14,top:14,bottom:17},theme:'striped',
    head:[[t('AWB / referência','AWB / reference'),t('Serviço','Service'),t('Original','Original'),t('Câmbio final','FX rate'),t('Valor BRL','Amount BRL')]],
    body,foot:[['','','',t('TOTAL','TOTAL'),brl(total)]],showFoot:'lastPage',headStyles:{fillColor:[13,43,78]},footStyles:{fillColor:[13,43,78]},styles:{fontSize:8,cellPadding:2.5,overflow:'linebreak'},columnStyles:{0:{cellWidth:38},1:{cellWidth:61},2:{cellWidth:27,halign:'right'},3:{cellWidth:24,halign:'right'},4:{cellWidth:32,halign:'right'}}})
  y=((doc as any).lastAutoTable?.finalY||y+25)+9
  const originais=MOEDAS_LOTE.map(m=>({m,v:params.itens.flatMap(i=>i.servicos||[]).filter(s=>s.moeda===m).reduce((n,s)=>n+s.valor_original,0)})).filter(x=>x.v!==0).map(x=>x.m+' '+fmt(x.v)).join(' | ')
  const linhas=rec?[t('Recebemos o valor integral da fatura acima.','We received full payment of the above invoice.'),t('Forma: ','Method: ')+params.recebimento!.forma+' | '+t('Banco: ','Bank: ')+(params.recebimento!.banco||'-')]:
    [originais?t('Totais nas moedas originais: ','Original currency totals: ')+originais:'',t('Pagamento em BRL:','Payment in BRL:'),'BS2 - 218 | Agência 0001 | Conta 8749272','Itaú | Agência 4508 | Conta 99842-6 | PIX: GRUPOHCCONSULTORIA@OUTLOOK.COM','Contabilizei Dock IP - 301 | Agência 0001 | Conta 311413-7','PIX CNPJ: 41.456.630/0001-52']
  if(params.observacoes?.trim())linhas.push(t('Observações: ','Notes: ')+params.observacoes.trim())
  doc.setFontSize(9)
  for(const linha of linhas.filter(Boolean)){for(const parte of doc.splitTextToSize(linha,182) as string[]){if(y>272){doc.addPage();y=20}doc.text(parte,14,y);y+=5}}
  if(!rec&&params.qr){if(y>230){doc.addPage();y=20}try{doc.addImage(params.qr,14,y,29,29);doc.text(t('PIX — Escaneie para pagar','PIX — Scan to pay'),47,y+13);y+=34}catch{}}
  doc.setFont('helvetica','bold');if(y>270){doc.addPage();y=20};doc.text('COUTO E OTERO INTERMEDIAÇÃO LTDA',14,y+5)
  const n=doc.getNumberOfPages();for(let k=1;k<=n;k++){doc.setPage(k);doc.setFontSize(8);doc.setFont('helvetica','normal');doc.text(t('Fatura ','Invoice ')+params.numero+' | '+t('Página ','Page ')+k+'/'+n,196,289,{align:'right'})}
  return doc.output('blob')
}

async function salvarPdfLote(blob: Blob, numero: string, recibo: boolean) {
  const caminho = `lote-courier/${crypto.randomUUID()}/${recibo ? 'recibo' : 'fatura'}-${numero.replace(/[^A-Z0-9_-]/gi, '-')}.pdf`
  const { error } = await supabase.storage.from('faturas').upload(caminho, blob, { contentType: 'application/pdf', upsert: false, cacheControl: '3600' })
  if (error) throw new Error(error.message)
  return supabase.storage.from('faturas').getPublicUrl(caminho).data.publicUrl
}

export default function FaturamentoLoteCourier({ embarques, faturas, financeiros, clientes, usuariosPortal, contas, gerarQrPix, carregarLogo, carregando, atualizar, notificar }: Props) {
  const [disponivel, setDisponivel] = useState<boolean | null>(null)
  const [clienteId, setClienteId] = useState('')
  const [grupo, setGrupo] = useState('')
  const [busca, setBusca] = useState('')
  const [buscaLotes, setBuscaLotes] = useState('')
  const [selecionados, setSelecionados] = useState<Record<string, RascunhoLote>>({})
  const [aberto,setAberto] = useState('')
  const [spreadGeral,setSpreadGeral] = useState('3')
  const [idioma,setIdioma] = useState<IdiomaLote>('PT')
  const cacheCambio = useRef(new Map<string,Promise<any>>())
  const [numero, setNumero] = useState(numeroNovo)
  const [vencimento, setVencimento] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [visivel, setVisivel] = useState(true)
  const [ocupado, setOcupado] = useState(false)
  const [mensagem, setMensagem] = useState('')
  const [erro, setErro] = useState('')
  const [reciboId, setReciboId] = useState('')
  const [recebimento, setRecebimento] = useState(hoje)
  const [valorRecebido, setValorRecebido] = useState('')
  const [forma, setForma] = useState('PIX / Transferência bancária')
  const [contaId, setContaId] = useState('')

  useEffect(() => {
    let ativo = true
    void supabase.rpc('hc_fatura_lote_courier_detalhado_disponivel').then(({ data, error }) => {
      if (ativo) setDisponivel(!error && data === true)
    })
    return () => { ativo = false }
  }, [])

  const cliente = clientes.find(c => String(c.id) === clienteId)
  const grupos = useMemo(() => {
    const map = new Map<string, { label: string; n: number }>()
    for (const e of embarques) {
      const g = grupoOperacionalLote(e)
      if (!g || !ehEmbarqueCourier(e) || !awbLoteCourier(e.awb) || e.faturado || e.pago ||
        faturas.some(f => String(f.embarque_id || '') === String(e.id)) || faturaLoteDoEmbarque(faturas, e.id)) continue
      const u = usuariosPortal.find(u => u.id === e.usuario_id)
      const info = map.get(g) || {label: e.cliente_final?.trim() || u?.nome || u?.email || 'Login ' + String(e.usuario_id).slice(-8), n: 0}
      info.n++; map.set(g, info)
    }
    return Array.from(map, ([id, info]) => ({id, ...info})).sort((a,b) => a.label.localeCompare(b.label))
  }, [embarques, faturas, usuariosPortal])
  const candidatos = useMemo(() => {
    if (!cliente || !grupo) return []
    return embarques.filter(e => ehEmbarqueCourier(e) && grupoOperacionalLote(e) === grupo && !!awbLoteCourier(e.awb))
      .map(e => {
        const fins = dadosFinanceiro(e, financeiros)
        const fin = fins[0]
        const jaFaturado = faturas.some(f => String(f.embarque_id || '') === String(e.id)) || !!faturaLoteDoEmbarque(faturas, e.id)
        const motivo = jaFaturado || e.faturado || e.pago ? 'Já faturado' : fins.length > 1 ? 'Financeiro duplicado' :
          /FORMAL|AGENTE|MAR[IÍ]TIM|A[EÉ]REO/.test(chaveLoteCourier(fin?.servico)) ? 'Financeiro formal' :
          fin?.recebimento || fin?.recebimento_cliente || fin?.data_recebimento || fin?.data_pagamento ? 'Já recebido' :
          fin?.fatura || fin?.numero_fatura ? 'Número de fatura já lançado' :
          fin?.embarque_id && String(fin.embarque_id) !== String(e.id) ? 'Vínculo financeiro divergente' : ''
        return { e, fin, motivo }
      })
  }, [embarques, faturas, financeiros, cliente, grupo])
  const lista = candidatos.filter(({ e }) => chaveLoteCourier([e.awb,e.transportadora,e.referencia_cliente,e.cliente_final].join(' ')).includes(chaveLoteCourier(busca)))
  const marcados = candidatos.filter(({ e }) => Object.prototype.hasOwnProperty.call(selecionados, String(e.id)))
  const resumos = marcados.map(({e})=>resumoRascunhoLote(selecionados[String(e.id)]))
  const valores = resumos.map(r=>r.total)
  const originais = MOEDAS_LOTE.map(m=>({moeda:m,total:resumos.reduce((n,r)=>n+Math.round(r.totaisOriginais[m]*100),0)/100})).filter(x=>x.total!==0)
  const total = totalLoteCentavos(valores) / 100
  const lotes = faturas.filter(ehFaturaLoteCourier).filter(f => chaveLoteCourier([f.numero_fatura, f.dados_cliente_faturamento?.nome, ...itensLoteCourier(f).map(i => i.awb)].join(' ')).includes(chaveLoteCourier(buscaLotes)))
  const faturaRecibo = faturas.find(f => f.id === reciboId && ehFaturaLoteCourier(f))
  const atualizarRascunho=(id:string,fn:(d:RascunhoLote)=>RascunhoLote)=>setSelecionados(atual=>atual[id]?{...atual,[id]:fn(atual[id])}:atual)
  async function buscarCambio(id:string,tipo:TipoCambioLote,data:string,forcar=false) {
    const token=crypto.randomUUID()
    if(tipo==='PTAX_DHL_MES_ANTERIOR'&&!data){
      atualizarRascunho(id,d=>({...d,tipo,dataEmbarque:data,buscando:false,requisicao:undefined,taxas:{...d.taxas,USD:{base:'',data:'',fonte:''}},aviso:'Informe a data do embarque DHL ou selecione taxa manual.'}));return
    }
    const key=tipo==='PTAX_DHL_MES_ANTERIOR'?data:'hoje'
    atualizarRascunho(id,d=>({...d,tipo,dataEmbarque:data,buscando:true,requisicao:token,aviso:'',taxas:tipo!=='MANUAL'?{...d.taxas,USD:{base:'',data:'',fonte:''}}:d.taxas}))
    let req=cacheCambio.current.get(key)
    if(!req||forcar){
      req=fetch(key==='hoje'?'/api/cambio-bacen':'/api/cambio-bacen?data='+encodeURIComponent(key),{cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw new Error(j.error||'BCB indisponível');return j})
      cacheCambio.current.set(key,req)
    }
    try {
      const j=await req
      atualizarRascunho(id,d=>{
        if(d.requisicao!==token)return d
        const taxas={...d.taxas}
        for(const m of MOEDAS_LOTE.filter(m=>m!=='BRL')){
          if(m==='USD'&&tipo==='MANUAL')continue
          const dados=m==='USD'?(tipo==='PTAX_DHL_MES_ANTERIOR'?j.ptax_dhl_mes_anterior:j.dolar_venda_dia):m==='EUR'?j.euro_venda_dia:j.cotacoes_moedas?.[m]
          if(Number(dados?.valor)>0&&dados?.data)taxas[m]={base:fmtLote(Number(dados.valor),m==='USD'||m==='EUR'?4:6),data:String(dados.data).slice(0,10),fonte:m==='USD'&&tipo==='PTAX_DHL_MES_ANTERIOR'?'BCB PTAX DHL':'BCB venda'}
          else if(taxas[m].fonte!=='Manual')taxas[m]={base:'',data:'',fonte:''}
        }
        return {...d,taxas,buscando:false,requisicao:undefined,aviso:'Câmbio consultado no Banco Central. Confira as taxas e o spread.'}
      })
    }catch(e:any){cacheCambio.current.delete(key);atualizarRascunho(id,d=>d.requisicao===token?{...d,buscando:false,requisicao:undefined,aviso:'Não foi possível consultar o BCB. Atualize ou informe a taxa manualmente. '+(e.message||'')}:d)}
  }
  const escolher=(e:any,fin:any,on:boolean)=>{
    const id=String(e.id)
    if(!on){setSelecionados(a=>{const n={...a};delete n[id];return n});if(aberto===id)setAberto('');return}
    if(Object.keys(selecionados).length>=100)return
    try {
      const d={...criarRascunhoLote(e,fin),spread:spreadGeral}
      setSelecionados(a=>({...a,[id]:d}));setAberto(id)
      void buscarCambio(id,d.tipo,d.dataEmbarque)
    }catch(e:any){setErro(e.message||'Confira a moeda do embarque.')}
  }
  const selecionadosValidos = marcados.length >= 2 && marcados.length === Object.keys(selecionados).length &&
    marcados.every((m, i) => !m.motivo && !resumos[i].motivo && valores[i] > 0 && valores[i] <= 999999999) && total > 0

  async function emitir() {
    if (ocupado || !disponivel || carregando || !cliente || !selecionadosValidos || !numero.trim() || !vencimento) return
    setOcupado(true); setErro(''); setMensagem('')
    try {
      const itens = marcados.map<ItemLoteCourier>(({ e }, i) => ({
        embarque_id: String(e.id), awb: String(e.awb), transportadora: String(e.transportadora || ''),
        referencia_cliente: String(e.referencia_cliente || ''), descricao: selecionados[String(e.id)].pdfLinhaUnica ? selecionados[String(e.id)].descricaoPdf : 'Frete e serviços Courier',
        moeda: 'BRL', valor_brl: valores[i], valor_original: valores[i], valor_usd: 0, taxa_conversao: 1,
        servicos: resumos[i].servicos, cambio: cambioSalvoLote(selecionados[String(e.id)]),
        despachante: selecionados[String(e.id)].despachante, pdf_linha_unica: selecionados[String(e.id)].pdfLinhaUnica,
        descricao_pdf: selecionados[String(e.id)].descricaoPdf,
      })).sort((a,b) => a.embarque_id.localeCompare(b.embarque_id))
      if (new Set(itens.map(i => awbLoteCourier(i.awb))).size !== itens.length) throw new Error('Há AWBs repetidos na seleção.')
      if (!confirm(`Emitir uma única fatura para ${itens.length} AWBs do grupo "${grupos.find(g => g.id === grupo)?.label || grupo}", em nome fiscal de "${cliente.nome_empresa}", total ${dinheiro(total)}? Confirme que ambos correspondem ao mesmo cliente e confira os valores em BRL.`)) return
      const pdf = await pdfLote({ numero: numero.trim(), cliente, itens, vencimento, observacoes, idioma, qr: await gerarQrPix(total,numero.trim()), logo: await carregarLogo() })
      const url = await salvarPdfLote(pdf, numero.trim(), false)
      const { data, error } = await supabase.rpc('hc_fatura_lote_courier_emitir_v2', {
        p_numero: numero.trim(), p_cliente: clienteId, p_vencimento: vencimento, p_pdf: url,
        p_itens: itens, p_idioma: idioma,
        p_observacoes: observacoes, p_visivel: visivel,
      })
      if (error) throw new Error(error.message + ' | Nenhum lote parcial deve ser lançado. Atualize antes de tentar outra vez.')
      setMensagem(`Fatura ${numero} emitida: ${itens.length} AWBs • ${dinheiro(total)}. Uma única cobrança.`)
      setSelecionados({}); setAberto(''); setNumero(numeroNovo()); setObservacoes('')
      await atualizar()
      if (data?.visivel_cliente && data?.usuario_id) await notificar({
        tipo: 'FATURA_DISPONIVEL', fatura: { ...data, numero_fatura: numero, valor_total: total, vencimento, visivel_cliente: true },
        embarque: { awb: itens.map(i => i.awb).join(', '), usuario_id: data.usuario_id },
        mensagem: 'Fatura consolidada Courier disponível no HC Connect.',
        dados: { AWBs: itens.map(i => i.awb).join(', '), Valor: dinheiro(total) },
      })
    } catch(e: any) { setErro(e?.message || 'Não foi possível emitir. Atualize os dados antes de tentar novamente.') }
    finally { setOcupado(false) }
  }

  function abrirRecebimento(f: any) {
    setReciboId(f.id); setRecebimento(hoje()); setValorRecebido(valorInput(numeroValorBR(f.valor_total))); setContaId(''); setErro(''); setMensagem('')
  }
  async function baixar() {
    if (!faturaRecibo || pago(faturaRecibo) || ocupado || !disponivel || !recebimento || recebimento > hoje()) return
    const valor = Math.round(numeroValorBR(valorRecebido) * 100) / 100
    const totalFatura = Math.round(numeroValorBR(faturaRecibo.valor_total) * 100) / 100
    if (valor !== totalFatura || valor <= 0) { setErro('Confira o pagamento: a baixa conjunta exige recebimento integral da fatura.'); return }
    if (!confirm(`Confirmar recebimento integral de ${dinheiro(valor)} e baixar todos os AWBs desta fatura?`)) return
    setOcupado(true); setErro(''); setMensagem('')
    try {
      const itens = itensLoteCourier(faturaRecibo)
      const conta = contas.find(c => c.id === contaId)
      const banco = conta ? [conta.banco, conta.nome_conta].filter(Boolean).join(' - ') : ''
      const pdf = await pdfLote({ numero: faturaRecibo.numero_fatura, cliente: faturaRecibo.dados_cliente_faturamento,
        itens, vencimento: faturaRecibo.vencimento, idioma: faturaRecibo.dados_cliente_faturamento?.idioma_fatura === 'EN'?'EN':'PT', logo:await carregarLogo(), recebimento: { data: recebimento, forma, banco } })
      const url = await salvarPdfLote(pdf, faturaRecibo.numero_fatura, true)
      const { data, error } = await supabase.rpc('hc_fatura_lote_courier_baixar', {
        p_fatura: faturaRecibo.id, p_data: recebimento, p_valor: valor, p_recibo: url,
        p_forma: forma, p_conta: contaId && !contaId.startsWith('BANCO:') ? contaId : null, p_banco: banco,
      })
      if (error) throw new Error(error.message)
      const { data: { user } } = await supabase.auth.getUser()
      for (const id of (data?.financeiro_ids || [])) await liberarRepasseParceiroAposRecibo(supabase, id, user?.id || null)
      setMensagem(`Recibo consolidado emitido. ${itens.length} AWBs baixados, sem duplicar valores.`); setReciboId('')
      await atualizar()
      await notificar({ tipo: 'RECIBO_DISPONIVEL', fatura: faturaRecibo,
        embarque: { awb: itens.map(i => i.awb).join(', '), usuario_id: faturaRecibo.usuario_id },
        mensagem: 'Recibo consolidado disponível no HC Connect.', dados: { Valor: dinheiro(valor), Recebimento: dataBR(recebimento) } })
    } catch(e: any) { setErro(e?.message || 'Não foi possível confirmar o pagamento. Atualize antes de tentar novamente.') }
    finally { setOcupado(false) }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-blue-900 bg-[#071225] p-5 lg:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div><h2 className="text-2xl font-black">Faturamento em lote — Courier</h2><p className="text-sm text-slate-400 mt-1">Marque os AWBs do mesmo cliente. Confira serviços, moedas, câmbio e valores individuais antes de gerar uma fatura.</p></div>
          <button className="rounded-xl bg-slate-700 px-4 py-3 font-bold disabled:opacity-40" disabled={ocupado || carregando} onClick={() => void atualizar()}>Atualizar dados</button>
        </div>
        {disponivel === false && <p role="alert" className="mb-4 rounded-xl bg-amber-950/50 border border-amber-700 p-4 text-amber-200">Faturamento em lote ainda não habilitado no banco. Execute a migração HC_FATURAMENTO_LOTE_COURIER_V2 no Supabase e recarregue a página. Nenhuma fatura será criada enquanto estiver indisponível.</p>}
        {disponivel === null && <p className="text-slate-400 mb-4">Verificando banco de dados...</p>}
        {erro && <p role="alert" className="mb-4 rounded-xl border border-red-700 bg-red-950/40 p-3 text-red-200">{erro}</p>}
        {mensagem && <p role="status" className="mb-4 rounded-xl border border-emerald-700 bg-emerald-950/40 p-3 text-emerald-200">{mensagem}</p>}
        <div className="grid sm:grid-cols-3 gap-4 mb-4">
          <label className="block text-sm font-bold">Cliente dos embarques
            <select value={grupo} disabled={ocupado} onChange={e => { setGrupo(e.target.value); setSelecionados({}); setBusca(''); setVisivel(false) }} className={campo + ' mt-1'}>
              <option value="">Selecione os embarques</option>
              {grupos.map(g => <option key={g.id} value={g.id}>{g.label} ({g.n} AWBs)</option>)}
            </select>
          </label>
          <label className="block text-sm font-bold">Cliente de faturamento
            <select value={clienteId} disabled={ocupado} onChange={e => { setClienteId(e.target.value); setSelecionados({}); setBusca(''); setVisivel(false); const c=clientes.find(x=>String(x.id)===e.target.value); const d=new Date(hoje()+'T12:00:00'); d.setDate(d.getDate()+(/DORF.*KETAL/i.test(c?.nome_empresa||'')?21:7)); setVencimento(d.toISOString().slice(0,10)) }} className={campo + ' mt-1'}>
              <option value="">Selecione o cliente</option>
              {clientes.map(c => <option key={c.id} value={c.id}>{c.nome_empresa}</option>)}
            </select>
          </label>
          <label className="block text-sm font-bold">Buscar AWB
            <input className={campo + ' mt-1'} placeholder="AWB, transportadora ou referência" value={busca} onChange={e => setBusca(e.target.value)} />
          </label>
        </div>
        {cliente && grupo && candidatos.some(({e}) => !clienteConfereLote(e, cliente)) && <p className="mb-3 text-sm text-amber-300">Os nomes operacional e fiscal podem ser diferentes. Confirme que são o mesmo cliente antes de emitir e habilitar a visibilidade no portal.</p>}
        {cliente && grupo && <div className="overflow-x-auto max-h-[470px] rounded-xl border border-blue-900">
          <table className="w-full text-sm text-left">
            <thead className="sticky top-0 bg-[#10223c] text-slate-300"><tr>
              <th className="p-3">Selecionar</th><th className="p-3">AWB</th><th className="p-3">Transportadora</th><th className="p-3">Referência</th><th className="p-3">Valor BRL</th><th className="p-3">Situação</th>
            </tr></thead>
            <tbody>{lista.map(({ e, fin, motivo }) => {
              const id = String(e.id); const marcado = Object.prototype.hasOwnProperty.call(selecionados, id)
              return <tr key={id} className="border-t border-blue-950">
                <td className="p-3"><input type="checkbox" aria-label={'Selecionar AWB ' + e.awb} checked={marcado} disabled={ocupado || !!motivo} onChange={ev => escolher(e, fin, ev.target.checked)} /></td>
                <td className="p-3 font-bold text-blue-300">{e.awb}</td><td className="p-3">{e.transportadora || '-'}</td><td className="p-3">{e.referencia_cliente || '-'}</td>
                <td className="p-3">{marcado ? <button type="button" className="text-left font-black text-emerald-300" onClick={()=>{setAberto(id);requestAnimationFrame(()=>document.getElementById('lote-detalhe-'+id)?.scrollIntoView({block:'nearest',behavior:'smooth'}))}}>{dinheiro(resumoRascunhoLote(selecionados[id]).total)} <span className="text-xs text-blue-300">Editar</span></button> : valorSugerido(e, fin) > 0 ? dinheiro(valorSugerido(e, fin)) : '-'}</td>
                <td className="p-3 text-xs">{motivo ? <span className="text-amber-300">{motivo}</span> : <span className="text-emerald-300">{fin ? 'Disponível' : 'Sem lançamento financeiro'}</span>}</td>
              </tr>
            })}</tbody>
          </table>
          {!lista.length && <p className="p-5 text-slate-400">Nenhum AWB Courier deste grupo encontrado.</p>}
        </div>}
        {marcados.length>0&&<div className="mt-5 space-y-3">
          <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-blue-900 bg-[#020817] p-4">
            <div className="flex-1"><h3 className="text-xl font-black">Câmbio e serviços por AWB</h3><p className="text-xs text-slate-400">Cada embarque tem sua própria data, moeda, PTAX, spread e serviços. O total é atualizado ao digitar.</p></div>
            <label className="text-xs font-bold">Spread padrão %<input className={campo+' mt-1 w-28'} inputMode="decimal" value={spreadGeral} disabled={ocupado} onChange={ev=>setSpreadGeral(formatarEntradaTaxaBR(ev.target.value))}/></label>
            <button type="button" className={botao} disabled={ocupado} onClick={()=>setSelecionados(a=>Object.fromEntries(Object.entries(a).map(([id,d])=>[id,{...d,spread:spreadGeral}])))}>Aplicar a todos</button>
          </div>
          {marcados.map(({e})=>{const id=String(e.id);return <div key={id} id={'lote-detalhe-'+id}><FaturamentoLoteDetalhe e={e} d={selecionados[id]} aberto={aberto===id} ocupado={ocupado} alternar={()=>setAberto(aberto===id?'':id)} atualizar={fn=>atualizarRascunho(id,fn)} buscar={(tipo,data,forcar)=>void buscarCambio(id,tipo,data,forcar)}/></div>})}
        </div>}
        <div className="mt-5 grid sm:grid-cols-3 gap-3">
          <label className="text-sm font-bold">Número da fatura<input className={campo + ' mt-1'} value={numero} disabled={ocupado} onChange={e => setNumero(e.target.value)} /></label>
          <label className="text-sm font-bold">Vencimento<input className={campo + ' mt-1'} type="date" value={vencimento} disabled={ocupado} onChange={e => setVencimento(e.target.value)} /></label>
          <label className="flex items-center gap-2 text-sm font-bold sm:mt-5"><input type="checkbox" checked={visivel} disabled={ocupado} onChange={e => setVisivel(e.target.checked)} />Disponibilizar no portal do cliente</label>
          <label className="text-sm font-bold">Idioma do PDF<select className={campo+' mt-1'} value={idioma} disabled={ocupado} onChange={ev=>setIdioma(ev.target.value as IdiomaLote)}><option value="PT">Português</option><option value="EN">English</option></select></label>
          <label className="sm:col-span-3 text-sm font-bold">Observações (opcional)<input className={campo + ' mt-1'} value={observacoes} disabled={ocupado} onChange={e => setObservacoes(e.target.value)} /></label>
        </div>
        {marcados.some(m => !m.fin) && <p className="mt-3 text-sm text-amber-300">Há AWBs sem lançamento no Financeiro. Serão criados com os valores de venda informados; lance os custos reais separadamente.</p>}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-800 bg-emerald-950/20 p-4">
          <div><p className="text-sm text-slate-300">{marcados.length} AWB(s) selecionado(s)</p><p className="text-3xl font-black text-emerald-300">{dinheiro(total)}</p><div className="flex flex-wrap gap-3 text-sm text-blue-200">{originais.map(x=><span key={x.moeda}>{x.moeda} {fmtLote(x.total)}</span>)}</div>{resumos.some(r=>r.motivo)&&<p className="mt-1 text-xs text-amber-300">Confira os AWBs com valores ou câmbio pendentes antes de faturar.</p>}</div>
          <button className={botao} disabled={!disponivel || ocupado || carregando || !selecionadosValidos || !numero.trim() || !vencimento} onClick={() => void emitir()}>{ocupado ? 'Processando...' : 'Faturar selecionados'}</button>
        </div>
      </section>

      <section className="rounded-3xl border border-blue-900 bg-[#071225] p-5 lg:p-7">
        <h2 className="text-2xl font-black mb-4">Faturas consolidadas</h2>
        <input className={campo + ' mb-4'} placeholder="Buscar fatura, cliente ou AWB" value={buscaLotes} onChange={e => setBuscaLotes(e.target.value)} />
        {lotes.length === 0 && <p className="text-sm text-slate-400">Nenhuma fatura em lote encontrada.</p>}
        <div className="space-y-3">{lotes.map(f => (
          <article key={f.id} className="rounded-2xl border border-blue-900 bg-[#020817] p-4">
            <div className="flex flex-wrap justify-between gap-3">
              <div><p className="font-black text-blue-300">{f.numero_fatura} • {f.dados_cliente_faturamento?.nome}</p>
                <p className="text-sm text-slate-300">{itensLoteCourier(f).length} AWB(s) • Vencimento {dataBR(f.vencimento)} • {pago(f) ? 'Pago' : 'Em aberto'} {!f.visivel_cliente ? '• Interno' : ''}</p></div>
              <p className="text-xl font-black text-emerald-300">{dinheiro(numeroValorBR(f.valor_total))}</p>
            </div>
            <details className="mt-3"><summary className="cursor-pointer text-sm font-bold">Ver AWBs, serviços e valores</summary><ul className="mt-2 space-y-1">{itensLoteCourier(f).map(i => <li key={i.embarque_id} className="flex justify-between gap-4 text-sm text-slate-300"><span>{i.awb} • {i.transportadora}{i.cambio&&<span className="block text-xs text-slate-400">Spread {i.cambio.spread}% · {i.cambio.tipo}</span>}{i.servicos?.map((s,k)=><span className="block text-xs" key={k}>{s.descricao}: {s.moeda} {fmtLote(s.valor_original)} → {dinheiro(s.valor_brl)}</span>)}</span><span>{dinheiro(numeroValorBR(i.valor_brl))}</span></li>)}</ul></details>
            <div className="mt-4 flex flex-wrap gap-2">
              {f.arquivo_pdf && <a href={f.arquivo_pdf} target="_blank" rel="noopener noreferrer" className={botao}>Abrir fatura PDF</a>}
              {f.comprovante_pagamento && <a href={f.comprovante_pagamento} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-purple-700 px-4 py-3 text-sm font-bold">Ver comprovante</a>}
              {f.recibo_pdf && <a href={f.recibo_pdf} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold">Abrir recibo PDF</a>}
              {!pago(f) && <button disabled={ocupado || !disponivel} className="rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold disabled:opacity-40" onClick={() => abrirRecebimento(f)}>Registrar pagamento e emitir recibo</button>}
            </div>
            {reciboId === f.id && !pago(f) && <div className="mt-4 grid sm:grid-cols-2 gap-3 rounded-xl border border-emerald-800 p-4">
              <label className="text-sm font-bold">Data real do recebimento<input type="date" max={hoje()} className={campo + ' mt-1'} value={recebimento} disabled={ocupado} onChange={e => setRecebimento(e.target.value)} /></label>
              <label className="text-sm font-bold">Valor recebido (BRL)<input inputMode="decimal" className={campo + ' mt-1'} value={valorRecebido} disabled={ocupado} onChange={e => setValorRecebido(formatarEntradaValorBR(e.target.value))} /></label>
              <label className="text-sm font-bold">Forma de recebimento<input className={campo + ' mt-1'} value={forma} disabled={ocupado} onChange={e => setForma(e.target.value)} /></label>
              <label className="text-sm font-bold">Banco / conta<select className={campo + ' mt-1'} value={contaId} disabled={ocupado} onChange={e => setContaId(e.target.value)}><option value="">Não informado</option>{contas.map(c => <option key={c.id} value={c.id}>{[c.banco,c.nome_conta].filter(Boolean).join(' - ')}</option>)}</select></label>
              {erro && <p className="sm:col-span-2 text-sm text-red-300" role="alert">{erro}</p>}
              <div className="sm:col-span-2 flex flex-wrap gap-2"><button className={botao} disabled={ocupado || !disponivel || !recebimento} onClick={() => void baixar()}>{ocupado ? 'Processando...' : 'Confirmar baixa conjunta'}</button><button className="rounded-xl bg-slate-700 px-4 py-3 font-bold" disabled={ocupado} onClick={() => setReciboId('')}>Cancelar</button></div>
            </div>}
          </article>
        ))}</div>
      </section>
    </div>
  )
}
