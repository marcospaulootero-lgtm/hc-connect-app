'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'

type Item = {id:string; conta:string|null; data:string; natureza:'SAIDA'|'ENTRADA'; descricao:string|null; valor:number; restante:number}
type Candidato = {tipo:string; alvo:string; data:string; descricao:string; valor:number}
export type Conciliacao = {data_base:string;saldo_base:number;data_ref:string;qtd_contas:number;contas_na_data:number;saldo_bancos:number|null;saldo_esperado:number|null;diferenca:number|null;recebimentos:number;transportadoras:number;terceiros:number;fornecedores:number;entradas_mov:number;saidas_mov:number;pendentes:number;qtd_saidas_pendentes:number;saidas_pendentes:number;entradas_pendentes:number;outras_moedas:number;conciliado:boolean;itens:Item[]}
const moeda=(n:number|null|undefined)=>n==null?'A conferir':Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const dataBR=(d:string)=>d?.slice(0,10).split('-').reverse().join('/')||'—'
const cent=(v:number)=>Math.round(Number(v)*100)
const chave=(c:Candidato)=>c.tipo+'|'+c.alvo

export default function ConciliacaoBanco({dados,onAtualizar}:{dados:Conciliacao;onAtualizar:()=>void}){
 const [selecionado,setSelecionado]=useState<Item|null>(null)
 const [candidatos,setCandidatos]=useState<Candidato[]>([])
 const [alvos,setAlvos]=useState<Candidato[]>([])
 const [modo,setModo]=useState<'EXISTENTE'|'NOVO'>('EXISTENTE')
 const [tipo,setTipo]=useState('')
 const [descricao,setDescricao]=useState('')
 const [socio,setSocio]=useState('')
 const [busca,setBusca]=useState('')
 const [filtro,setFiltro]=useState('TODOS')
 const [carregando,setCarregando]=useState(false)
 const [salvando,setSalvando]=useState(false)
 const [erro,setErro]=useState('')
 const [confirmado,setConfirmado]=useState(false)
 const soma=alvos.reduce((a,c)=>a+cent(c.valor),0)
 useEffect(()=>{
  if(!selecionado)return
  let ativo=true
  setCarregando(true);setErro('');setAlvos([]);setCandidatos([]);setConfirmado(false);setModo('EXISTENTE');setDescricao(selecionado.descricao||'');setTipo('');setSocio('');setBusca('')
  void (async()=>{try{const r=await supabase.rpc('hc_candidatos_conciliar_extrato',{p_id:selecionado.id});if(!ativo)return;if(r.error)throw r.error;setCandidatos((r.data?.candidatos||[]) as Candidato[])}catch(e:any){if(ativo)setErro(e.message||'Não foi possível consultar lançamentos.')}finally{if(ativo)setCarregando(false)}})()
  return ()=>{ativo=false}
 },[selecionado])
 async function salvar(){
  if(!selecionado || salvando || !confirmado)return
  if(modo==='EXISTENTE' && (alvos.length===0||soma!==cent(selecionado.restante)))return
  if(modo==='NOVO'&&(!tipo||descricao.trim().length<5||(['RETIRADA_SOCIO','APORTE_SOCIO'].includes(tipo)&&socio.trim().length<2)))return
  if(!window.confirm(modo==='NOVO'?'Confirmar que o movimento é real e ainda não existe no Financeiro? Será criado um lançamento pago com a data e o valor do extrato.':'Confirmar que os lançamentos selecionados correspondem a este movimento bancário? Nenhuma nova receita ou despesa será criada.'))return
  setSalvando(true);setErro('')
  try{
   const r=await supabase.rpc('hc_confirmar_conciliacao_extrato',{p_id:selecionado.id,p_alvos:modo==='EXISTENTE'?alvos.map(c=>({tipo:c.tipo,alvo:c.alvo})):[],p_tipo_novo:modo==='NOVO'?tipo:null,p_descricao:modo==='NOVO'?descricao:null,p_socio:modo==='NOVO'?socio:null})
   if(r.error)throw r.error
   setSelecionado(null);onAtualizar()
  }catch(e:any){setErro(e.message||'Falha na conciliação.')}
  finally{setSalvando(false)}
 }
 const card=(nome:string,v:number|null,detalhe:string,cor:string)=> <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs font-bold text-slate-500">{nome}</p><p className={'mt-1 text-xl font-black '+cor}>{moeda(v)}</p><p className="mt-1 text-xs text-slate-500">{detalhe}</p></div>
 const dif=dados.diferenca
 return <div id="conciliacao-banco-fechamento" className="mt-5 rounded-2xl border border-blue-200 bg-slate-50 p-4">
  <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-black text-lg">Conciliação com o saldo real dos bancos</h3><p className="text-xs text-slate-600">Base em {dataBR(dados.data_base)} · comparação até {dataBR(dados.data_ref)}. Todos os valores na mesma data, sem filtro de ano.</p></div><span className={'rounded-full px-3 py-1 text-xs font-bold '+(dados.conciliado?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800')}>{dados.conciliado?'CONCILIADO':'A CONCILIAR'}</span></div>
  <div className="mt-3 grid gap-3 sm:grid-cols-3">
   {card('Esperado pelos lançamentos',dados.saldo_esperado,'Saldo-base + entradas − saídas','text-blue-800')}
   {card('Saldo real dos bancos',dados.saldo_bancos,dados.contas_na_data+'/'+dados.qtd_contas+' contas na data de referência','text-slate-900')}
   {card(dif==null?'Diferença a apurar':dif<0?'Saídas / diferença a identificar':dif>0?'Entradas / diferença a identificar':'Diferença',dif==null?null:Math.abs(dif),dif==null?'Informe os saldos de todas as contas na mesma data.':dif<0?'Saldo real menor que o registrado; confira o extrato.':dif>0?'Saldo real maior que o registrado; confira o extrato.':'Saldo contabilizado igual ao bancário.',dif===0?'text-emerald-700':'text-amber-700')}
  </div>
  <details className="mt-3 rounded-xl border bg-white p-3 text-sm"><summary className="cursor-pointer font-bold">Como o saldo esperado foi calculado</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">{[['Saldo-base',dados.saldo_base],['Recebimentos de clientes',dados.recebimentos],['Outras entradas',dados.entradas_mov],['Transportadoras',-dados.transportadoras],['Terceiros',-dados.terceiros],['Fornecedores diretos',-dados.fornecedores],['Despesas, retiradas e demais saídas',-dados.saidas_mov]].map(([n,v])=><div key={String(n)} className="flex justify-between gap-2 border-b pb-1"><span>{String(n)}</span><strong>{moeda(Number(v))}</strong></div>)}</div></details>
  {dados.outras_moedas>0&&<p className="mt-2 text-xs font-bold text-amber-800">Há pagamentos em moeda estrangeira a conferir. Não foi estimada conversão.</p>}
  <p className="mt-3 text-sm font-bold text-slate-800">Extrato pendente: {dados.pendentes} movimento(s)</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{card('Saídas a conciliar',dados.saidas_pendentes,dados.qtd_saidas_pendentes+' movimentos; não são necessariamente gastos novos','text-red-700')}{card('Entradas a conciliar',dados.entradas_pendentes,(dados.pendentes-dados.qtd_saidas_pendentes)+' movimentos','text-emerald-700')}</div>
  <p className="mt-2 text-xs text-slate-600">Importe os extratos de todas as contas até a data de fechamento. Primeiro vincule os registros já lançados; crie despesa somente se ela realmente ainda não existir. Transferências entre contas próprias não são despesas.</p>
  {!!dados.itens.length&&<><div className="mt-3 flex gap-2 text-xs font-bold">{[['TODOS','Todos'],['SAIDA','Saídas'],['ENTRADA','Entradas']].map(([v,n])=><button key={v} type="button" onClick={()=>setFiltro(v)} className={'rounded-lg border px-3 py-2 '+(filtro===v?'bg-blue-700 text-white':'bg-white text-slate-700')}>{n}</button>)}</div><div className="mt-2 max-h-96 overflow-auto rounded-xl border bg-white"><table className="w-full text-left text-xs"><thead className="sticky top-0 bg-slate-100"><tr><th className="p-2">Data / descrição do banco</th><th className="p-2 text-right">Pendente</th><th className="p-2 text-right">Ação</th></tr></thead><tbody>{dados.itens.filter(i=>filtro==='TODOS'||i.natureza===filtro).map(i=><tr key={i.id} className="border-t"><td className="p-2"><div className="font-bold">{dataBR(i.data)} · {i.natureza}</div><div>{i.descricao||'Movimento bancário'}</div></td><td className={'p-2 text-right font-bold whitespace-nowrap '+(i.natureza==='SAIDA'?'text-red-700':'text-emerald-700')}>{moeda(i.restante)}</td><td className="p-2 text-right"><button type="button" disabled={salvando} onClick={()=>setSelecionado(i)} className="rounded-lg bg-blue-600 px-3 py-2 font-bold text-white">Conciliar</button></td></tr>)}</tbody></table></div></>}
  {selecionado&&<div className="mt-4 rounded-xl border border-blue-300 bg-white p-4"><div className="flex justify-between gap-2"><div><h4 className="font-black">Conciliar {moeda(selecionado.restante)}</h4><p className="text-xs text-slate-500">{dataBR(selecionado.data)} · {selecionado.descricao}</p></div><button type="button" disabled={salvando} onClick={()=>setSelecionado(null)} className="text-xs font-bold text-slate-600">Fechar</button></div><div className="my-3 flex flex-wrap gap-2"><button type="button" disabled={salvando} onClick={()=>{setModo('EXISTENTE');setConfirmado(false)}} className={'rounded-lg px-3 py-2 text-xs font-bold '+(modo==='EXISTENTE'?'bg-blue-700 text-white':'bg-slate-100')}>Vincular lançamento existente</button><button type="button" disabled={salvando} onClick={()=>{setModo('NOVO');setConfirmado(false)}} className={'rounded-lg px-3 py-2 text-xs font-bold '+(modo==='NOVO'?'bg-blue-700 text-white':'bg-slate-100')}>Registrar movimento não lançado</button></div>
   {modo==='EXISTENTE'?<><p className="text-xs text-slate-600">Sugestões de registros pagos com data até 10 dias próxima ao extrato. Marque um ou mais cuja soma seja igual ao valor pendente. Para fatura ainda em aberto, dê a baixa no módulo original primeiro.</p><input value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Buscar nos lançamentos sugeridos" className="my-2 w-full rounded-lg border p-2 text-sm"/><div className="max-h-60 overflow-auto divide-y">{carregando?<p className="p-2 text-sm">Buscando lançamentos…</p>:candidatos.filter(c=>c.descricao.toLowerCase().includes(busca.toLowerCase())).map(c=><label key={chave(c)} className="flex cursor-pointer items-center gap-2 p-2 text-xs"><input type="checkbox" checked={alvos.some(a=>chave(a)===chave(c))} disabled={salvando} onChange={e=>{setAlvos(a=>e.target.checked?[...a,c]:a.filter(x=>chave(x)!==chave(c)));setConfirmado(false)}}/><span className="flex-1">{dataBR(c.data)} · {c.descricao}</span><strong>{moeda(c.valor)}</strong></label>)}{!carregando&&!candidatos.length&&<p className="p-2 text-xs text-amber-700">Nenhum candidato automático. Revise o módulo original ou registre somente um movimento realmente novo.</p>}</div><p className="mt-2 text-sm font-bold">Selecionado: {moeda(soma/100)} / {moeda(selecionado.restante)}</p></>:<div className="space-y-2"><p className="text-xs font-bold text-amber-800">Só use se não houver lançamento correspondente. O valor e a data vêm do extrato e não podem ser alterados aqui.</p><select value={tipo} onChange={e=>{setTipo(e.target.value);setConfirmado(false)}} className="w-full rounded-lg border p-2 text-sm"><option value="">Classifique o movimento</option>{selecionado.natureza==='SAIDA'?<><option value="DESPESA">Despesa da empresa</option><option value="RETIRADA_SOCIO">Retirada de sócio</option><option value="PAGAMENTO_EMPRESTIMO">Pagamento de empréstimo</option></>:<option value="APORTE_SOCIO">Aporte de sócio</option>}</select><label className="block text-xs font-bold">Descrição real<input value={descricao} onChange={e=>{setDescricao(e.target.value);setConfirmado(false)}} className="mt-1 w-full rounded-lg border p-2 text-sm"/></label>{['RETIRADA_SOCIO','APORTE_SOCIO'].includes(tipo)&&<label className="block text-xs font-bold">Sócio<select value={socio} onChange={e=>{setSocio(e.target.value);setConfirmado(false)}} className="mt-1 w-full rounded-lg border p-2 text-sm"><option value="">Selecione</option><option value="MARCOS">Marcos</option><option value="HERICA">Hérica</option></select></label>}<p className="text-xs text-slate-500">Recebimentos de clientes e pagamentos de transportadoras ou terceiros devem ser baixados no módulo de origem e vinculados; não crie outra despesa para eles.</p></div>}
   {erro&&<p className="mt-2 text-xs text-red-700">{erro}</p>}<label className="mt-3 flex gap-2 text-xs font-bold"><input type="checkbox" checked={confirmado} onChange={e=>setConfirmado(e.target.checked)}/> {modo==='NOVO'?'Confirmei que é um movimento real ainda não registrado.':'Conferi o extrato e os registros selecionados.'}</label><button type="button" disabled={salvando||!confirmado||(modo==='EXISTENTE'?(carregando||!alvos.length||soma!==cent(selecionado.restante)):(!tipo||descricao.trim().length<5||(['RETIRADA_SOCIO','APORTE_SOCIO'].includes(tipo)&&socio.trim().length<2)))} onClick={salvar} className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-black text-white disabled:opacity-40">{salvando?'Salvando…':'Confirmar conciliação'}</button></div>}
 </div>
}
