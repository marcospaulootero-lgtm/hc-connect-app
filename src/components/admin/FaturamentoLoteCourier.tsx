'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { formatarEntradaValorBR, numeroValorBR } from '@/lib/valorContabil'
import { liberarRepasseParceiroAposRecibo } from '@/lib/liberarRepasseParceiro'
import {
  awbLoteCourier, chaveLoteCourier, clienteConfereLote, grupoOperacionalLote, ehEmbarqueCourier,
  ehFaturaLoteCourier, faturaLoteDoEmbarque, itensLoteCourier, totalLoteCentavos,
  type ItemLoteCourier,
} from '@/lib/faturamentoLoteCourier'

type Props = {
  embarques: any[]; faturas: any[]; financeiros: any[]; clientes: any[]
  usuariosPortal: { id: string; nome?: string | null; email?: string | null }[]
  contas: { id: string; banco: string | null; nome_conta: string | null }[]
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
  numero: string; cliente: any; itens: ItemLoteCourier[]; vencimento: string
  observacoes?: string; recebimento?: { data: string; forma: string; banco: string }
}) {
  const jsPDFModule = await import('jspdf')
  const autoTableModule = await import('jspdf-autotable')
  const jsPDF = jsPDFModule.jsPDF || (jsPDFModule as any).default
  const autoTable = (autoTableModule as any).default || (autoTableModule as any).autoTable
  if (!jsPDF || !autoTable) throw new Error('Biblioteca de PDF indisponível.')
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const total = totalLoteCentavos(params.itens.map(i => i.valor_brl)) / 100
  const recibo = !!params.recebimento
  doc.setFillColor(13, 43, 78); doc.rect(0, 0, 210, 30, 'F')
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18)
  doc.text('HC CONSULTORIA', 14, 13)
  doc.setFontSize(11); doc.text(recibo ? 'RECIBO CONSOLIDADO - COURIER' : 'FATURA DE SERVIÇO CONSOLIDADA - COURIER', 14, 22)
  doc.setTextColor(20, 36, 56); doc.setFontSize(10)
  doc.text('COUTO E OTERO INTERMEDIAÇÃO LTDA', 14, 39)
  doc.setFont('helvetica', 'normal')
  doc.text('CNPJ: 41.456.630/0001-52 | Rua dos Comanches, 131 | Belo Horizonte - MG', 14, 45)
  doc.setFont('helvetica', 'bold'); doc.text('Fatura: ' + params.numero, 14, 55)
  doc.setFont('helvetica', 'normal'); doc.text('Emissão: ' + dataBR(hoje()) + '  |  Vencimento: ' + dataBR(params.vencimento), 14, 61)
  if (params.recebimento) doc.text('Recebimento: ' + dataBR(params.recebimento.data), 14, 67)
  let y = recibo ? 77 : 72
  const linhasCliente = [
    'Cliente: ' + (params.cliente.nome_empresa || params.cliente.nome || '-'),
    'CNPJ/CPF: ' + (params.cliente.cnpj || params.cliente.cpf || params.cliente.documento || '-'),
    [params.cliente.endereco, params.cliente.cidade, params.cliente.estado, params.cliente.cep].filter(Boolean).join(' - '),
  ].filter(Boolean)
  for (const linha of linhasCliente) {
    const partes = doc.splitTextToSize(linha, 180)
    doc.text(partes, 14, y); y += partes.length * 5
  }
  autoTable(doc, {
    startY: y + 4, margin: { left: 14, right: 14 }, theme: 'striped',
    head: [['AWB', 'Transportadora', 'Referência cliente', 'Serviço', 'Valor (R$)']],
    body: params.itens.map(i => [i.awb, i.transportadora || '-', i.referencia_cliente || '-', i.descricao, dinheiro(i.valor_brl)]),
    foot: [['', '', '', 'TOTAL', dinheiro(total)]], showFoot: 'lastPage',
    headStyles: { fillColor: [13, 43, 78] }, footStyles: { fillColor: [13, 43, 78] },
    styles: { fontSize: 8.5, cellPadding: 3, overflow: 'linebreak' },
    columnStyles: { 4: { halign: 'right', cellWidth: 31 } },
  })
  y = ((doc as any).lastAutoTable?.finalY || y + 25) + 10
  const linhas = recibo
    ? ['Recebemos o valor integral da fatura acima, referente aos AWBs discriminados.', 'Forma: ' + params.recebimento!.forma + ' | Banco: ' + (params.recebimento!.banco || '-')]
    : ['Dados para pagamento (BRL):', 'BS2 - 218 | Agência 0001 | Conta 8749272', 'Itaú | Agência 4508 | Conta 99842-6 | PIX: GRUPOHCCONSULTORIA@OUTLOOK.COM', 'Contabilizei Dock IP - 301 | Agência 0001 | Conta 311413-7', 'PIX CNPJ: 41.456.630/0001-52']
  if (params.observacoes?.trim()) linhas.push('Observações: ' + params.observacoes.trim())
  doc.setFontSize(9)
  for (const linha of linhas) {
    const partes: string[] = doc.splitTextToSize(linha, 182)
    for (const parte of partes) {
      if (y > 277) { doc.addPage(); y = 20 }
      doc.text(parte, 14, y); y += 5
    }
  }
  doc.setFont('helvetica', 'bold')
  if (y > 275) { doc.addPage(); y = 20 }
  doc.text('COUTO E OTERO INTERMEDIAÇÃO LTDA', 14, y + 5)
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setFont('helvetica', 'normal')
    doc.text(`Fatura ${params.numero} | Página ${i}/${n}`, 196, 289, { align: 'right' })
  }
  return doc.output('blob')
}

async function salvarPdfLote(blob: Blob, numero: string, recibo: boolean) {
  const caminho = `lote-courier/${crypto.randomUUID()}/${recibo ? 'recibo' : 'fatura'}-${numero.replace(/[^A-Z0-9_-]/gi, '-')}.pdf`
  const { error } = await supabase.storage.from('faturas').upload(caminho, blob, { contentType: 'application/pdf', upsert: false, cacheControl: '3600' })
  if (error) throw new Error(error.message)
  return supabase.storage.from('faturas').getPublicUrl(caminho).data.publicUrl
}

export default function FaturamentoLoteCourier({ embarques, faturas, financeiros, clientes, usuariosPortal, contas, carregando, atualizar, notificar }: Props) {
  const [disponivel, setDisponivel] = useState<boolean | null>(null)
  const [clienteId, setClienteId] = useState('')
  const [grupo, setGrupo] = useState('')
  const [busca, setBusca] = useState('')
  const [buscaLotes, setBuscaLotes] = useState('')
  const [selecionados, setSelecionados] = useState<Record<string, string>>({})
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
    void supabase.rpc('hc_fatura_lote_courier_disponivel').then(({ data, error }) => {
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
  const valores = marcados.map(({ e }) => Math.round(numeroValorBR(selecionados[String(e.id)]) * 100) / 100)
  const total = totalLoteCentavos(valores) / 100
  const lotes = faturas.filter(ehFaturaLoteCourier).filter(f => chaveLoteCourier([f.numero_fatura, f.dados_cliente_faturamento?.nome, ...itensLoteCourier(f).map(i => i.awb)].join(' ')).includes(chaveLoteCourier(buscaLotes)))
  const faturaRecibo = faturas.find(f => f.id === reciboId && ehFaturaLoteCourier(f))
  const escolher = (e: any, fin: any, on: boolean) => setSelecionados(atual => {
    const novo = { ...atual }
    if (on) {
      if (Object.keys(novo).length >= 100) return atual
      novo[String(e.id)] = valorInput(valorSugerido(e, fin))
    } else delete novo[String(e.id)]
    return novo
  })
  const selecionadosValidos = marcados.length >= 2 && marcados.length === Object.keys(selecionados).length &&
    marcados.every((m, i) => !m.motivo && valores[i] > 0 && valores[i] <= 999999999) && total > 0

  async function emitir() {
    if (ocupado || !disponivel || carregando || !cliente || !selecionadosValidos || !numero.trim() || !vencimento) return
    setOcupado(true); setErro(''); setMensagem('')
    try {
      const itens = marcados.map<ItemLoteCourier>(({ e }, i) => ({
        embarque_id: String(e.id), awb: String(e.awb), transportadora: String(e.transportadora || ''),
        referencia_cliente: String(e.referencia_cliente || ''), descricao: 'Frete e serviços Courier',
        moeda: 'BRL', valor_brl: valores[i], valor_original: valores[i], valor_usd: 0, taxa_conversao: 1,
      })).sort((a,b) => a.embarque_id.localeCompare(b.embarque_id))
      if (new Set(itens.map(i => awbLoteCourier(i.awb))).size !== itens.length) throw new Error('Há AWBs repetidos na seleção.')
      if (!confirm(`Emitir uma única fatura para ${itens.length} AWBs do grupo "${grupos.find(g => g.id === grupo)?.label || grupo}", em nome fiscal de "${cliente.nome_empresa}", total ${dinheiro(total)}? Confirme que ambos correspondem ao mesmo cliente e confira os valores em BRL.`)) return
      const pdf = await pdfLote({ numero: numero.trim(), cliente, itens, vencimento, observacoes })
      const url = await salvarPdfLote(pdf, numero.trim(), false)
      const { data, error } = await supabase.rpc('hc_fatura_lote_courier_emitir', {
        p_numero: numero.trim(), p_cliente: clienteId, p_vencimento: vencimento, p_pdf: url,
        p_itens: itens.map(i => ({ embarque_id: i.embarque_id, awb: i.awb, transportadora: i.transportadora, referencia_cliente: i.referencia_cliente, valor_brl: i.valor_brl })),
        p_observacoes: observacoes, p_visivel: visivel,
      })
      if (error) throw new Error(error.message + ' | Nenhum lote parcial deve ser lançado. Atualize antes de tentar outra vez.')
      setMensagem(`Fatura ${numero} emitida: ${itens.length} AWBs • ${dinheiro(total)}. Uma única cobrança.`)
      setSelecionados({}); setNumero(numeroNovo()); setObservacoes('')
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
        itens, vencimento: faturaRecibo.vencimento, recebimento: { data: recebimento, forma, banco } })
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
          <div><h2 className="text-2xl font-black">Faturamento em lote — Courier</h2><p className="text-sm text-slate-400 mt-1">Marque os AWBs do mesmo cliente e confira o valor de cada um em reais.</p></div>
          <button className="rounded-xl bg-slate-700 px-4 py-3 font-bold disabled:opacity-40" disabled={ocupado || carregando} onClick={() => void atualizar()}>Atualizar dados</button>
        </div>
        {disponivel === false && <p role="alert" className="mb-4 rounded-xl bg-amber-950/50 border border-amber-700 p-4 text-amber-200">Faturamento em lote ainda não habilitado no banco. Execute a migração HC_FATURAMENTO_LOTE_COURIER_V1 no Supabase e recarregue a página. Nenhuma fatura será criada enquanto estiver indisponível.</p>}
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
            <select value={clienteId} disabled={ocupado} onChange={e => { setClienteId(e.target.value); setSelecionados({}); setBusca(''); setVisivel(false) }} className={campo + ' mt-1'}>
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
                <td className="p-3">{marcado ? <input aria-label={'Valor AWB ' + e.awb} inputMode="decimal" className={campo + ' min-w-32'} value={selecionados[id]} disabled={ocupado} onChange={ev => setSelecionados(a => ({ ...a, [id]: formatarEntradaValorBR(ev.target.value) }))} /> : valorSugerido(e, fin) > 0 ? dinheiro(valorSugerido(e, fin)) : '-'}</td>
                <td className="p-3 text-xs">{motivo ? <span className="text-amber-300">{motivo}</span> : <span className="text-emerald-300">{fin ? 'Disponível' : 'Sem lançamento financeiro'}</span>}</td>
              </tr>
            })}</tbody>
          </table>
          {!lista.length && <p className="p-5 text-slate-400">Nenhum AWB Courier deste grupo encontrado.</p>}
        </div>}
        <div className="mt-5 grid sm:grid-cols-3 gap-3">
          <label className="text-sm font-bold">Número da fatura<input className={campo + ' mt-1'} value={numero} disabled={ocupado} onChange={e => setNumero(e.target.value)} /></label>
          <label className="text-sm font-bold">Vencimento<input className={campo + ' mt-1'} type="date" value={vencimento} disabled={ocupado} onChange={e => setVencimento(e.target.value)} /></label>
          <label className="flex items-center gap-2 text-sm font-bold sm:mt-5"><input type="checkbox" checked={visivel} disabled={ocupado} onChange={e => setVisivel(e.target.checked)} />Disponibilizar no portal do cliente</label>
          <label className="sm:col-span-3 text-sm font-bold">Observações (opcional)<input className={campo + ' mt-1'} value={observacoes} disabled={ocupado} onChange={e => setObservacoes(e.target.value)} /></label>
        </div>
        {marcados.some(m => !m.fin) && <p className="mt-3 text-sm text-amber-300">Há AWBs sem lançamento no Financeiro. Serão criados com os valores de venda informados; lance os custos reais separadamente.</p>}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-800 bg-emerald-950/20 p-4">
          <div><p className="text-sm text-slate-300">{marcados.length} AWB(s) selecionado(s)</p><p className="text-3xl font-black text-emerald-300">{dinheiro(total)}</p></div>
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
            <details className="mt-3"><summary className="cursor-pointer text-sm font-bold">Ver AWBs e valores</summary><ul className="mt-2 space-y-1">{itensLoteCourier(f).map(i => <li key={i.embarque_id} className="flex justify-between gap-4 text-sm text-slate-300"><span>{i.awb} • {i.transportadora}</span><span>{dinheiro(numeroValorBR(i.valor_brl))}</span></li>)}</ul></details>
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
