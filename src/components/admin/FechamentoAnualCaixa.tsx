'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'
import ConciliacaoBanco, { type Conciliacao } from '@/components/admin/ConciliacaoBanco'

type Banco = { id: string; banco: string; conta: string; saldo: number | null; data: string | null }
type Pendente = { categoria?: string; descricao?: string; cliente?: string; awb?: string; fatura?: string; vencimento?: string | null; valor: number; moeda?: string; depende_recebimento?: boolean; contestacao?: boolean; contestada?: boolean }
type Posicao = {
  ano: number; hoje: string; corte_profit: string; data_fechamento: string
  profit: number; recebido_sem_custo: number; processos_sem_custo: number
  despesas_pagas: number; retiradas_pagas: number; resultado_operacional: number; resultado_apos_retiradas: number
  contas_bancarias: Banco[]; qtd_contas: number; saldo_bancos: number | null; referencia_bancos: string | null
  contas_desatualizadas: number; contas_fora_fechamento: number
  a_receber: number; receber_vencido: number; receber_contestado: number; profit_potencial_recebiveis: number; recebiveis_sem_custo: number
  recebiveis_detalhes: Pendente[]; pagamentos_detalhes: Pendente[]
  transportadoras_a_pagar: number; terceiros_a_pagar: number; terceiros_condicionados: number; despesas_pendentes: number; total_a_pagar: number
  faturas_outras_moedas: number; reserva_constituida: number; caixa_apos_pagamentos: number | null; caixa_projetado: number | null
  movimentos_a_conciliar: number; mudancas_apos_fechamento: boolean; pode_registrar: boolean; conciliacao_banco?: Conciliacao
}
type Fechamento = { ano: number; data_referencia: string; registrado_em: string; dados: Posicao }

function hojeBH() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
}
function anoPadrao() {
  const hoje = hojeBH()
  const ano = Number(hoje.slice(0,4))
  return hoje.slice(5,7)==='01' ? ano-1 : ano
}
const dataBR = (data?: string | null) => data ? data.slice(0,10).split('-').reverse().join('/') : 'Não informada'
const moeda = (v: number|null, ocultar=false) => v===null?'Não informado':ocultar?'R$ ••••':Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const corValor = (v:number|null) => v===null?'text-slate-500':v<0?'text-red-700':'text-emerald-700'

export default function FechamentoAnualCaixa({ compacto=false, ocultarValores=false, refreshKey, onConciliado }: { compacto?: boolean; ocultarValores?: boolean; refreshKey?: unknown; onConciliado?: ()=>void }) {
  const [ano,setAno] = useState(anoPadrao)
  const [posicao,setPosicao] = useState<Posicao|null>(null)
  const [fechamento,setFechamento] = useState<Fechamento|null>(null)
  const [conciliacaoAtual,setConciliacaoAtual] = useState<Conciliacao|null>(null)
  const [erro,setErro] = useState('')
  const [erroSalvar,setErroSalvar] = useState('')
  const [loading,setLoading] = useState(true)
  const [salvando,setSalvando] = useState(false)
  const [confirmado,setConfirmado] = useState(false)
  const [revisao,setRevisao] = useState(0)
  const hoje = hojeBH()
  const anoAtual = Number(hoje.slice(0,4))
  useEffect(()=> {
    if (compacto) setAno(anoPadrao())
  },[hoje,compacto])
  useEffect(()=>{
    let cancelado=false
    setLoading(true); setErro(''); setErroSalvar(''); setConfirmado(false)
    setPosicao(null); setFechamento(null); setConciliacaoAtual(null)
    async function carregar() {
      try {
        const [r,f,b] = await Promise.all([
          supabase.rpc('hc_posicao_virada_caixa',{p_ano:ano}),
          supabase.from('financeiro_fechamentos_anuais').select('ano,data_referencia,registrado_em,dados').eq('ano',ano).maybeSingle(),
          supabase.rpc('hc_conciliacao_caixa',{}),
        ])
        if (cancelado) return
        if (r.error || f.error || b.error) { setErro(r.error?.message || f.error?.message || b.error?.message || 'Falha ao carregar posição'); return }
        setPosicao(r.data as Posicao)
        setFechamento((f.data || null) as Fechamento|null)
        setConciliacaoAtual(b.data as Conciliacao)
      } catch(e:any) { if(!cancelado) setErro(e?.message||'Falha ao carregar posição') }
      finally { if(!cancelado) setLoading(false) }
    }
    void carregar()
    return ()=>{cancelado=true}
  },[ano,refreshKey,revisao,hoje])
  async function registrar() {
    if (loading || salvando || !confirmado || !posicao?.pode_registrar || fechamento) return
    if (!window.confirm('Registrar o fechamento de '+ano+' com os saldos bancários de 31/12 e as pendências conferidas? O registro ficará preservado como saldo de abertura do próximo ano. Não cria movimentações financeiras.')) return
    setSalvando(true); setErroSalvar('')
    try {
      const {data,error} = await supabase.rpc('hc_registrar_fechamento_anual',{p_ano:ano})
      if (error) {setErroSalvar(error.message);return}
      setFechamento(data as Fechamento); setConfirmado(false)
    } catch(e:any) {setErroSalvar(e?.message||'Falha ao registrar fechamento')}
    finally {setSalvando(false)}
  }
  const m = (v:number|null) => moeda(v,ocultarValores)
  const atual = posicao && posicao.contas_desatualizadas===0 && posicao.qtd_contas>0
  const saldoConfiavel = atual && posicao?.faturas_outras_moedas===0
  const link = '/admin/financeiro?aba=FUNDO#fechamento-anual-caixa'
  if (compacto) return (
    <div className="min-w-0 rounded-xl border border-blue-900/80 bg-gradient-to-br from-[#0b1a33] to-[#061020] p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-black text-slate-100">Caixa livre e virada de ano</h2>
      {loading ? <p className="text-xs text-slate-400">Atualizando posição…</p>:erro||!posicao?<p className="text-xs text-amber-300">Posição indisponível. Confira no financeiro.</p>:<>
        <div className="space-y-2 text-xs">
          <div className="flex justify-between gap-2"><span>Saldo dos bancos</span><strong>{m(posicao.saldo_bancos)}</strong></div>
          <div className="flex justify-between gap-2"><span>Pagamentos pendentes (BRL)</span><strong className="text-red-400">{m(posicao.total_a_pagar)}</strong></div>
          <div className="flex justify-between gap-2"><span>Reserva constituída</span><strong>{m(posicao.reserva_constituida)}</strong></div>
          <div className="flex justify-between gap-2"><span>A receber (não é caixa)</span><strong className="text-sky-400">{m(posicao.a_receber)}</strong></div>
        </div>
        <div className="mt-3 rounded-lg border border-blue-800 bg-[#071225] p-3"><p className="text-xs text-slate-400">Saldo após pendências e reserva</p><p className={'text-xl font-black '+(!saldoConfiavel?'text-amber-300':Number(posicao.caixa_apos_pagamentos)<0?'text-red-400':'text-emerald-400')}>{saldoConfiavel?m(posicao.caixa_apos_pagamentos):'A conferir'}</p></div>
        {!atual&&<p className="mt-2 text-xs text-amber-300">Atualize os saldos bancários na data de referência.</p>}
        {posicao.faturas_outras_moedas>0&&<p className="mt-2 text-xs text-amber-300">Há faturas em outra moeda.</p>}
        {conciliacaoAtual&&!conciliacaoAtual.conciliado&&<p className="mt-2 text-xs text-amber-300">Conciliação bancária pendente · {conciliacaoAtual.diferenca==null?'saldo a conferir':m(Math.abs(conciliacaoAtual.diferenca))+' de diferença'}.</p>}
        {fechamento?<p className="mt-2 text-xs text-emerald-400">Abertura {ano+1}: {m(fechamento.dados.saldo_bancos)} (saldo de {dataBR(fechamento.data_referencia)})</p>:<p className="mt-2 text-xs text-slate-400">Fechamento {ano} ainda não registrado.</p>}
      </>}
      <a href={link} className="mt-3 inline-block text-xs font-bold text-sky-400">Fechamento anual e abertura →</a>
    </div>
  )

  const card = (label:string,valor:number|null,detalhe:string,cor='text-slate-950') => (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</p><p className={'mt-1 text-2xl font-black '+cor}>{m(valor)}</p><p className="mt-1 text-xs text-slate-500">{detalhe}</p></div>
  )
  const linha = (label:string,valor:number|null,cor='text-slate-950') => <div className="flex justify-between gap-3 border-b border-slate-100 py-2 text-sm"><span>{label}</span><strong className={'text-right '+cor}>{m(valor)}</strong></div>
  const lista = (itens:Pendente[],receber=false) => <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-500"><tr><th className="p-2">{receber?'Cliente / AWB':'Categoria / compromisso'}</th><th className="p-2">Vencimento</th><th className="p-2 text-right">Valor</th></tr></thead><tbody>{itens.map((i,idx)=><tr key={idx} className="border-t border-slate-100"><td className="p-2">{receber?[i.cliente,i.awb||i.fatura].filter(Boolean).join(' · '):[i.categoria,i.descricao].filter(Boolean).join(' · ')}{i.depende_recebimento?' (cliente ainda não pagou)':''}{i.contestacao||i.contestada?' (contestação)':''}</td><td className="p-2">{dataBR(i.vencimento)}</td><td className="whitespace-nowrap p-2 text-right font-bold">{i.moeda&& !['BRL','R$','REAL','REAIS'].includes(i.moeda)?(ocultarValores?'•••':i.moeda+' '+Number(i.valor).toLocaleString('pt-BR',{minimumFractionDigits:2})):m(i.valor)}</td></tr>)}</tbody></table>{!itens.length&&<p className="p-2 text-slate-500">Nenhum lançamento pendente.</p>}</div>
  return (
    <section id="fechamento-anual-caixa" className="scroll-mt-5 rounded-3xl border border-blue-200 bg-white p-5 shadow-sm text-slate-950 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="text-xl font-black">Fechamento anual e abertura de caixa</h2><p className="mt-1 text-sm text-slate-500">O saldo de 31/12 passa para o ano seguinte. Profit e pagamentos pendentes ficam separados.</p></div>
        <div className="flex items-end gap-2"><label className="text-xs font-bold">Ano do fechamento<select value={ano} disabled={salvando} onChange={e=>setAno(Number(e.target.value))} className="mt-1 block rounded-lg border p-2">{Array.from({length:anoAtual-2022+1},(_,i)=>anoAtual-i).map(y=><option key={y} value={y}>{y}</option>)}</select></label><button type="button" disabled={loading||salvando} onClick={()=>setRevisao(v=>v+1)} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-black text-white disabled:opacity-50">Atualizar posição</button></div>
      </div>
      {loading?<p className="mt-4 text-sm text-slate-500">Carregando posição completa…</p>:erro||!posicao?<p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Não foi possível carregar o fechamento: {erro}</p>:<>
        <h3 className="mt-5 font-black">Posição atual · {dataBR(posicao.hoje)} (todos os anos)</h3>
        <div className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {card('Saldo bancário informado',posicao.saldo_bancos,posicao.qtd_contas>0?'Referência mais antiga: '+dataBR(posicao.referencia_bancos):'Cadastre os saldos de cada banco abaixo')}
          {card('Saldo devido / contas a pagar',posicao.total_a_pagar,'Compromissos registrados em BRL, sem filtro anual','text-red-700')}
          {card('A receber',posicao.a_receber,m(posicao.receber_vencido)+' vencidos; não é saldo bancário','text-sky-700')}
          {card('Caixa após pagamentos e reserva',saldoConfiavel?posicao.caixa_apos_pagamentos:null,saldoConfiavel?'Sem somar os valores a receber':'Atualize saldos e confira moedas',saldoConfiavel?corValor(posicao.caixa_apos_pagamentos):'text-amber-700')}
        </div>
        {!atual&&<p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm font-semibold text-amber-900">Saldo real ainda não confirmado para hoje. {posicao.qtd_contas===0?'Informe todas as contas bancárias, inclusive saldo zero ou negativo.':'Existem saldos com outra data de referência.'}</p>}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 p-4"><h3 className="font-black">Pagamentos que ainda precisam sair</h3>
            {linha('Transportadoras em BRL',posicao.transportadoras_a_pagar,'text-red-700')}
            {linha('Terceiros / parceiros',posicao.terceiros_a_pagar,'text-red-700')}
            {posicao.terceiros_condicionados>0&&<p className="text-xs text-slate-500">Inclui {m(posicao.terceiros_condicionados)} de processos ainda não recebidos.</p>}
            {linha('Despesas, empréstimos e retiradas pendentes',posicao.despesas_pendentes,'text-red-700')}
            {linha('Total conhecido a pagar',posicao.total_a_pagar,'text-red-700')}
            {linha('Reserva constituída (separada das dívidas)',posicao.reserva_constituida)}
            {linha('Projeção se todos os recebíveis entrarem',saldoConfiavel?posicao.caixa_projetado:null,saldoConfiavel?corValor(posicao.caixa_projetado):'text-slate-500')}
            <p className="mt-2 text-xs text-slate-500">Projeção condicional: não inclui custos ainda não faturados ou despesas futuras não registradas. Não some o Profit ao saldo bancário.</p>
            {posicao.faturas_outras_moedas>0&&<p className="mt-2 text-xs font-bold text-amber-800">{posicao.faturas_outras_moedas} fatura(s) em outra moeda impedem confirmar o caixa livre.</p>}
          </div>
          <div className="rounded-xl border border-slate-200 p-4"><h3 className="font-black">Profit e resultado de {ano} até {dataBR(posicao.corte_profit)}</h3>
            {linha('Profit HC apurado',posicao.profit,corValor(posicao.profit))}
            {linha('Despesas e empréstimos pagos',posicao.despesas_pagas,'text-red-700')}
            {linha('Resultado operacional',posicao.resultado_operacional,corValor(posicao.resultado_operacional))}
            {linha('Retiradas pagas',posicao.retiradas_pagas,'text-red-700')}
            {linha('Resultado após retiradas',posicao.resultado_apos_retiradas,corValor(posicao.resultado_apos_retiradas))}
            {linha('Profit potencial dos recebíveis (todos os anos)',posicao.profit_potencial_recebiveis,'text-sky-700')}
            <p className="mt-2 text-xs text-slate-500">Profit HC = valores recebidos menos compra, DTA e terceiros. Resultado após retiradas não é saldo de banco.</p>
            {posicao.processos_sem_custo>0&&<p className="mt-2 text-xs font-bold text-amber-800">{posicao.processos_sem_custo} processo(s) recebido(s) sem custo: {m(posicao.recebido_sem_custo)} não entram no profit anual.</p>}
            {posicao.recebiveis_sem_custo>0&&<p className="mt-1 text-xs text-amber-800">{posicao.recebiveis_sem_custo} recebível(is) sem custo excluídos do profit potencial.</p>}
          </div>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer font-bold text-sm">Ver pagamentos pendentes ({posicao.pagamentos_detalhes.length})</summary>{lista(posicao.pagamentos_detalhes)}</details>
          <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer font-bold text-sm">Ver recebíveis ({posicao.recebiveis_detalhes.length})</summary>{posicao.receber_contestado>0&&<p className="mt-2 text-xs text-amber-800">Em contestação: {m(posicao.receber_contestado)} fora da projeção.</p>}{lista(posicao.recebiveis_detalhes,true)}</details>
        </div>
        {conciliacaoAtual && <ConciliacaoBanco dados={conciliacaoAtual} onAtualizar={()=>{setRevisao(v=>v+1);onConciliado?.()}} />}
        <div className="mt-5 rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
          <h3 className="font-black">Fechamento {ano} → abertura {ano+1}</h3>
          {fechamento?<><p className="mt-1 text-sm font-bold text-emerald-700">Registrado em {new Date(fechamento.registrado_em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}. Posição preservada em {dataBR(fechamento.data_referencia)}.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {card('Saldo de abertura '+(ano+1),fechamento.dados.saldo_bancos,'Saldo bancário de 31/12')}
              {card('Dívidas trazidas',fechamento.dados.total_a_pagar,'Pendências na data do fechamento','text-red-700')}
              {card('Caixa líquido na abertura',fechamento.dados.caixa_apos_pagamentos,'Saldo menos dívidas e reserva',corValor(fechamento.dados.caixa_apos_pagamentos))}
              {card('Profit do ano encerrado',fechamento.dados.profit,'Resultado histórico, não é nova receita',corValor(fechamento.dados.profit))}
            </div>
            <p className="mt-2 text-sm">Recebíveis trazidos: <strong>{m(fechamento.dados.a_receber)}</strong> · Reserva: <strong>{m(fechamento.dados.reserva_constituida)}</strong>.</p>
            {(fechamento.dados.processos_sem_custo>0||fechamento.dados.movimentos_a_conciliar>0)&&<p className="mt-2 text-xs text-amber-800">No registro: {fechamento.dados.processos_sem_custo} processo(s) sem custo e {fechamento.dados.movimentos_a_conciliar} movimento(s) a conciliar. Profit parcial quando há custos faltantes.</p>}
            <details className="mt-3 rounded-xl border bg-white p-3"><summary className="cursor-pointer text-sm font-bold">Pendências preservadas no fechamento</summary><h4 className="mt-3 text-sm font-black">Pagamentos</h4>{lista(fechamento.dados.pagamentos_detalhes)}<h4 className="mt-4 text-sm font-black">Recebíveis</h4>{lista(fechamento.dados.recebiveis_detalhes,true)}</details>
          </>:<>
            <p className="mt-2 text-sm text-slate-700">Registre o fechamento depois do último movimento de 31/12, somente com a conciliação bancária zerada e todos os saldos referenciados em {dataBR(posicao.data_fechamento)}, antes de alterar as movimentações do novo ano.</p>
            <ul className="mt-3 space-y-1 text-sm">
              <li>{posicao.hoje<posicao.data_fechamento?'⚪':'✅'} Data do fechamento: {dataBR(posicao.data_fechamento)}</li>
              <li>{posicao.qtd_contas>0&&posicao.contas_fora_fechamento===0?'✅':'⚪'} Saldos das contas em 31/12 ({posicao.qtd_contas-posicao.contas_fora_fechamento}/{posicao.qtd_contas})</li>
              <li>{posicao.faturas_outras_moedas===0?'✅':'⚪'} Moedas das obrigações conferidas</li>
              <li>{posicao.mudancas_apos_fechamento?'⚠️':'✅'} {posicao.mudancas_apos_fechamento?'Há mudanças após 31/12. Não é possível reconstruir automaticamente todos os saldos antigos.':'Sem alterações financeiras do novo ano identificadas'}</li>
              <li>{posicao.conciliacao_banco?.conciliado?'✅':'⚪'} Diferença bancária zerada e movimentos do extrato conciliados</li>
              <li>{posicao.processos_sem_custo?'⚠️':'✅'} {posicao.processos_sem_custo} processo(s) sem custo (profit parcial)</li>
            </ul>
            {posicao.contas_bancarias.length>0&&<div className="mt-2">{posicao.contas_bancarias.map(b=><p key={b.id} className="text-xs text-slate-600">{b.banco} · {b.conta}: {m(b.saldo)} em {dataBR(b.data)}</p>)}</div>}
            <label className="mt-4 flex items-start gap-2 text-sm font-semibold"><input type="checkbox" disabled={!posicao.pode_registrar||salvando} checked={confirmado} onChange={e=>setConfirmado(e.target.checked)} className="mt-1"/> Conferi os extratos completos de todas as contas até 31/12, os saldos, as pendências e os custos ainda sem lançamento.</label>
            <button type="button" disabled={!posicao.pode_registrar||!confirmado||salvando} onClick={registrar} className="mt-3 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-40">{salvando?'Registrando…':'Registrar fechamento e saldo de abertura'}</button>
            {erroSalvar&&<p className="mt-2 text-sm text-red-700">{erroSalvar}</p>}
            <p className="mt-2 text-xs text-slate-500">O registro é preservado e não gera entrada, saída, baixa ou retirada. As pendências permanecem nos módulos originais até serem quitadas.</p>
          </>}
        </div>
      </>}
    </section>
  )
}
