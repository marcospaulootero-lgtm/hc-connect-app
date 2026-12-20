'use client'
import { useState } from 'react'
import { formatarEntradaTaxaBR, formatarEntradaValorBR, numeroValorBR } from '@/lib/valorContabil'
import { MOEDAS_LOTE, calcularServicoLote, fmtLote, handlingFechadoLote, internoLote, novaLinhaLote, resumoRascunhoLote, taxaFinalLote, type MoedaLote, type RascunhoLote, type ServicoRascunhoLote, type TipoCambioLote } from '@/lib/faturaCourierCalculo'
const campo = 'w-full rounded-lg border border-blue-900 bg-[#020817] px-3 py-2 text-white'
const botao = 'rounded-lg bg-blue-700 px-3 py-2 font-bold text-white disabled:opacity-40'
const dinheiro=(n:number)=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
type Props={e:any; d:RascunhoLote; aberto:boolean; ocupado:boolean; alternar:()=>void; atualizar:(fn:(x:RascunhoLote)=>RascunhoLote)=>void; buscar:(tipo:TipoCambioLote,data:string,forcar?:boolean)=>void}
export default function FaturamentoLoteDetalhe({e,d,aberto,ocupado,alternar,atualizar,buscar}:Props){
 const [novo,setNovo]=useState('')
 const [mostrarTodos,setMostrarTodos]=useState(false)
 const [erro,setErro]=useState('')
 const resumo=resumoRascunhoLote(d)
 const linhas=mostrarTodos?d.servicos:d.servicos.filter(s=>s.selecionado)
 const editar=(id:string,fn:(s:ServicoRascunhoLote)=>ServicoRascunhoLote)=>atualizar(x=>({...x,servicos:x.servicos.map(s=>s.id===id?fn(s):s)}))
 const editarTaxa=(m:MoedaLote,v:string)=>atualizar(x=>({...x,buscando:false,requisicao:undefined,tipo:m==='USD'?'MANUAL':x.tipo,taxas:{...x.taxas,[m]:{base:formatarEntradaTaxaBR(v,m==='USD'||m==='EUR'?4:6),data:'',fonte:'Manual'}}}))
 const adicionar=()=>{const nome=novo.trim().toUpperCase();if(!nome)return; if(d.servicos.some(s=>s.descricao.toUpperCase()===nome)){setErro('Este serviço já existe. Marque a linha na lista de serviços.');return} atualizar(x=>({...x,servicos:[...x.servicos,{...novaLinhaLote('extra_'+crypto.randomUUID(),nome,'USD',e.transportadora||''),selecionado:true}]}));setNovo('');setErro('')}
 return <article className="rounded-2xl border border-blue-900 bg-[#071225]">
  <button type="button" onClick={alternar} className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left">
   <div><p className="font-black text-blue-200">AWB {e.awb} · {e.transportadora}</p><p className="text-xs text-slate-400">{e.referencia_cliente||''} {d.dataEmbarque?'· '+d.dataEmbarque.split('-').reverse().join('/'):''}</p></div>
   <div className="text-right"><p className="text-lg font-black text-emerald-300">{dinheiro(resumo.total)}</p><p className={resumo.motivo?'text-xs text-amber-300':'text-xs text-emerald-300'}>{resumo.motivo||'Pronto para faturar'} · {aberto?'Recolher':'Editar serviços e câmbio'}</p></div>
  </button>
  {aberto&&<div className="space-y-4 border-t border-blue-900 p-4">
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    <label className="text-xs font-bold">Data do embarque<input type="date" className={campo+' mt-1'} value={d.dataEmbarque} disabled={ocupado} onChange={ev=>{const data=ev.target.value;atualizar(x=>({...x,dataEmbarque:data}));if(d.tipo==='PTAX_DHL_MES_ANTERIOR')buscar(d.tipo,data,true)}}/></label>
    <label className="text-xs font-bold">Base cambial USD<select className={campo+' mt-1'} value={d.tipo} disabled={ocupado} onChange={ev=>{const tipo=ev.target.value as TipoCambioLote;if(tipo==='MANUAL')atualizar(x=>({...x,tipo,buscando:false,requisicao:undefined,taxas:{...x.taxas,USD:{...x.taxas.USD,fonte:'Manual',data:''}}}));else buscar(tipo,d.dataEmbarque,true)}}>
     <option value="DOLAR_VENDA_DIA">Dólar venda do dia (BCB)</option><option value="PTAX_DHL_MES_ANTERIOR">DHL: PTAX mês anterior</option><option value="MANUAL">Taxa manual</option>
    </select></label>
    <label className="text-xs font-bold">Spread %<input className={campo+' mt-1'} disabled={ocupado} inputMode="decimal" value={d.spread} onChange={ev=>atualizar(x=>({...x,spread:formatarEntradaTaxaBR(ev.target.value)}))}/></label>
    <div className="flex items-end"><button type="button" className={botao+' w-full'} disabled={ocupado||d.buscando} onClick={()=>buscar(d.tipo,d.dataEmbarque,true)}>{d.buscando?'Consultando BCB...':'Atualizar câmbio BCB'}</button></div>
   </div>
   <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-5">
    {MOEDAS_LOTE.filter(m=>m!=='BRL').map(m=><label key={m} className="rounded-xl border border-blue-900 bg-[#020817] p-3 text-xs font-bold">
     {m==='USD'&&d.tipo==='PTAX_DHL_MES_ANTERIOR'?'PTAX USD DHL':m+' base'}<input className={campo+' mt-1'} value={d.taxas[m].base} disabled={ocupado} inputMode="decimal" placeholder="R$ por unidade" onChange={ev=>editarTaxa(m,ev.target.value)}/>
     <span className="mt-1 block font-normal text-slate-400">{d.taxas[m].fonte||'Aguardando taxa'} {d.taxas[m].data?d.taxas[m].data.split('-').reverse().join('/'):''}</span>
     <span className="mt-1 block text-sm text-emerald-300">Final: {d.taxas[m].base?'R$ '+fmtLote(taxaFinalLote(numeroValorBR(d.taxas[m].base),numeroValorBR(d.spread),m),m==='USD'||m==='EUR'?4:6):'—'}</span>
    </label>)}
   </div>
   {d.aviso&&<p className="text-xs text-amber-300">{d.aviso}</p>}
   <p className="text-xs text-slate-400">DHL: USD do último PTAX válido do mês anterior à data do embarque. Demais moedas: venda BCB. BRL sem spread. Cada AWB mantém seu próprio câmbio.</p>
   <div className="grid gap-3 lg:grid-cols-2">
    <label className="text-xs font-bold">Parceiro / despachante (interno)<input className={campo+' mt-1'} value={d.despachante} disabled={ocupado} placeholder="Parceiro do repasse" onChange={ev=>atualizar(x=>({...x,despachante:ev.target.value}))}/></label>
    <div className="flex flex-wrap items-end gap-2"><label className="flex-1 text-xs font-bold">Valor fechado USD (opcional)<input className={campo+' mt-1'} value={d.fechado} disabled={ocupado} inputMode="decimal" onChange={ev=>atualizar(x=>({...x,fechado:formatarEntradaValorBR(ev.target.value)}))}/></label><button type="button" className="rounded-lg bg-amber-700 px-3 py-2 font-bold" disabled={ocupado} onClick={()=>{try{const novo=handlingFechadoLote(d);atualizar(()=>novo);setErro('')}catch(e:any){setErro(e.message)}}}>Calcular HANDLING</button></div>
   </div>
   <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-black">Serviços da cobrança</h4><button type="button" className={botao} onClick={()=>setMostrarTodos(!mostrarTodos)}>{mostrarTodos?'Mostrar serviços marcados':'Mostrar todos os serviços'}</button></div>
   <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-xs"><thead className="bg-[#10223c]"><tr><th className="p-2">Usar</th><th className="p-2">Serviço</th><th className="p-2">Moeda</th><th className="p-2">Valor original</th><th className="p-2">Valor R$</th><th className="p-2">Observação</th></tr></thead><tbody>
    {linhas.map(s=>{const calc=calcularServicoLote(s,d);const interno=internoLote(s.descricao);return <tr key={s.id} className="border-b border-blue-900/50">
     <td className="p-2"><input type="checkbox" aria-label={'Usar '+s.descricao} checked={s.selecionado} disabled={ocupado} onChange={ev=>editar(s.id,x=>({...x,selecionado:ev.target.checked,observacao:x.observacao||e.transportadora||''}))}/></td>
     <td className="p-2 font-bold">{s.descricao}{interno&&<span className="block text-amber-300">Interno, fora da fatura</span>}</td>
     <td className="p-2"><select className={campo} value={s.moeda} disabled={ocupado} onChange={ev=>editar(s.id,x=>({...x,moeda:ev.target.value as MoedaLote,manualBRL:'',motivoManual:''}))}>{MOEDAS_LOTE.map(m=><option key={m}>{m}</option>)}</select></td>
     <td className="p-2"><input className={campo} inputMode="decimal" placeholder="0,00" value={s.original} disabled={ocupado} onChange={ev=>editar(s.id,x=>({...x,original:formatarEntradaValorBR(ev.target.value),selecionado:true,manualBRL:'',motivoManual:''}))}/></td>
     <td className="p-2"><input className={campo} inputMode="decimal" placeholder="Automático" value={s.manualBRL!==''?s.manualBRL:calc.valor_brl?fmtLote(calc.valor_brl):''} disabled={ocupado} onChange={ev=>editar(s.id,x=>({...x,manualBRL:formatarEntradaValorBR(ev.target.value),selecionado:true}))}/>{s.manualBRL!==''&&<><input className={campo+' mt-1'} placeholder="Motivo do ajuste manual" value={s.motivoManual} disabled={ocupado} onChange={ev=>editar(s.id,x=>({...x,motivoManual:ev.target.value}))}/><button className="mt-1 text-blue-300 underline" type="button" disabled={ocupado} onClick={()=>editar(s.id,x=>({...x,manualBRL:'',motivoManual:''}))}>Restaurar automático</button></>}</td>
     <td className="p-2"><input className={campo} value={s.observacao} disabled={ocupado} onChange={ev=>editar(s.id,x=>({...x,observacao:ev.target.value}))}/></td>
    </tr>})}
   </tbody></table></div>
   <div className="flex flex-wrap gap-2"><input className={campo+' flex-1'} placeholder="Outro serviço (ex.: PALETIZAÇÃO)" disabled={ocupado} value={novo} onChange={ev=>setNovo(ev.target.value)} onKeyDown={ev=>{if(ev.key==='Enter'){ev.preventDefault();adicionar()}}}/><button type="button" className={botao} disabled={ocupado} onClick={adicionar}>Adicionar serviço</button></div>
   <label className="flex gap-2 items-center text-xs"><input type="checkbox" checked={d.pdfLinhaUnica} disabled={ocupado} onChange={ev=>atualizar(x=>({...x,pdfLinhaUnica:ev.target.checked}))}/>PDF com uma linha para este AWB (valor fechado)</label>
   {d.pdfLinhaUnica&&<input className={campo} value={d.descricaoPdf} disabled={ocupado} onChange={ev=>atualizar(x=>({...x,descricaoPdf:ev.target.value}))}/>}
   {erro&&<p className="text-amber-300 text-xs">{erro}</p>}
   <div className="flex justify-between gap-3 rounded-lg border border-emerald-900 bg-emerald-950/20 p-3"><div className="flex flex-wrap gap-3 text-sm">{MOEDAS_LOTE.filter(m=>resumo.totaisOriginais[m]!==0).map(m=><span key={m}>{m} {fmtLote(resumo.totaisOriginais[m])}</span>)}</div><span className="font-black text-emerald-300">{dinheiro(resumo.total)}</span></div>
  </div>}
 </article>
}
