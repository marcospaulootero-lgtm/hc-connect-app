'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { fetchAutenticado } from '@/lib/fetchAutenticado'

type Endereco={countryCode:string;cityName:string;postalCode:string;stateOrProvinceCode:string}
type Volume={quantidade:string;comprimento_cm:string;largura_cm:string;altura_cm:string;peso_kg:string}
type Tarifa={id:string;transportadora:string;servico:string;moeda:string;total:number;prazo:string;entrega:string;ambiente:string}
type Cambio={valor:number;data:string}
const hoje=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})
const blank=():Volume=>({quantidade:'1',comprimento_cm:'',largura_cm:'',altura_cm:'',peso_kg:''})
const num=(v:string)=>Number(v.replace(',','.'))
const br=(v:number,m='BRL')=>v.toLocaleString('pt-BR',{style:'currency',currency:m})
const cx='w-full rounded-lg border border-blue-900 bg-[#071225] px-3 py-2 text-white'
const panel='rounded-2xl border border-blue-900 bg-[#071225] p-5'
const btn='rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-40'
const codes='AF AL DZ AS AD AO AI AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BR BN BG BF BI KH CM CA CV KY CF TD CL CN CO KM CG CD CK CR HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE ET FK FO FJ FI FR GF PF GA GM GE DE GH GI GR GL GD GP GU GT GN GW GY HT HN HK HU IS IN ID IQ IE IL IT CI JM JP JO KZ KE KI KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RE RO RU RW WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA SS ES LK KN LC VC SD SR SE CH TW TJ TZ TH TL TG TO TT TN TR TM TC TV UG UA AE GB US UY UZ VU VA VE VN VG VI WF YE ZM ZW'.split(' ')
const names=new Intl.DisplayNames(['pt-BR'],{type:'region'})
const countryName=(c:string)=>names.of(c)+' ('+c+')'
const options=codes.map(c=>({c,n:countryName(c)})).sort((a,b)=>a.n.localeCompare(b.n,'pt-BR'))
function EnderecoForm({titulo,v,set}:{titulo:string;v:Endereco;set:(v:Endereco)=>void}){
return <div className={panel}><h2 className="mb-4 text-lg font-black">{titulo}</h2><div className="grid gap-3 md:grid-cols-2">
<label>País<select className={cx} value={v.countryCode} onChange={e=>set({...v,countryCode:e.target.value,cityName:'',postalCode:'',stateOrProvinceCode:''})}>{options.map(x=><option key={x.c} value={x.c}>{x.n}</option>)}</select></label>
<label>Cidade<input className={cx} value={v.cityName} onChange={e=>set({...v,cityName:e.target.value})}/></label>
<label>CEP / Postal code<input className={cx} value={v.postalCode} onChange={e=>set({...v,postalCode:e.target.value})}/></label>
<label>Estado / UF<input className={cx} value={v.stateOrProvinceCode} onChange={e=>set({...v,stateOrProvinceCode:e.target.value})}/></label>
</div></div>
}
export default function SimuladorFretes(){
const router=useRouter()
const [origem,setOrigem]=useState<Endereco>({countryCode:'BR',cityName:'',postalCode:'',stateOrProvinceCode:''})
const [destino,setDestino]=useState<Endereco>({countryCode:'US',cityName:'',postalCode:'',stateOrProvinceCode:''})
const [data,setData]=useState(hoje)
const [tipo,setTipo]=useState('COURIER')
const [documento,setDocumento]=useState(false)
const [carrier,setCarrier]=useState('AMBAS')
const [incoterm,setIncoterm]=useState('DAP')
const [volumes,setVolumes]=useState<Volume[]>([blank()])
const [valorMercadoria,setValorMercadoria]=useState('')
const [moedaMercadoria,setMoedaMercadoria]=useState('USD')
const [tarifas,setTarifas]=useState<Tarifa[]>([])
const [erros,setErros]=useState<string[]>([])
const [loading,setLoading]=useState(false)
const [dhlFx,setDhlFx]=useState<Cambio|null>(null)
const [vendaFx,setVendaFx]=useState<Cambio|null>(null)
const [fedexFx,setFedexFx]=useState('')
const [manualCarrier,setManualCarrier]=useState('DHL')
const [manualServico,setManualServico]=useState('')
const [manualTotal,setManualTotal]=useState('')
const [manualMoeda,setManualMoeda]=useState('USD')
const [selecionada,setSelecionada]=useState('')
const [extra,setExtra]=useState('0')
const [margem,setMargem]=useState('20')
const [cliente,setCliente]=useState('')
const [descricao,setDescricao]=useState('')
const [assinatura,setAssinatura]=useState('')
const assinaturaAtual=JSON.stringify({origem,destino,data,volumes,valorMercadoria,moedaMercadoria,tipo,documento,carrier,incoterm})
const valido=assinatura===assinaturaAtual
const t=valido?tarifas.find(x=>x.id===selecionada):undefined
const peso=volumes.reduce((a,v)=>a+(num(v.quantidade)||0)*(num(v.peso_kg)||0),0)
const cubado=volumes.reduce((a,v)=>a+(num(v.quantidade)||0)*(num(v.comprimento_cm)||0)*(num(v.largura_cm)||0)*(num(v.altura_cm)||0)/5000,0)
const taxado=Math.ceil(volumes.reduce((a,v)=>a+(num(v.quantidade)||0)*Math.max(num(v.peso_kg)||0,(num(v.comprimento_cm)||0)*(num(v.largura_cm)||0)*(num(v.altura_cm)||0)/5000),0)*2)/2
const cambioCompra=t?.transportadora==='DHL'?dhlFx?.valor:num(fedexFx)
const vendaCambio=vendaFx?vendaFx.valor*1.03:0
const custo=t&&Number.isFinite(num(extra))&&num(extra)>=0?(t.total+num(extra))*(t.moeda==='BRL'?1:(cambioCompra||0)):0
const m=num(margem)
const vendaBRL=custo>0&&m>=0&&m<100?custo/(1-m/100):0
const vendaUSD=vendaCambio>0?Math.ceil(vendaBRL/vendaCambio*100)/100:0
const pronto=!!t&&t.ambiente!=='teste'&&custo>0&&vendaUSD>0&&(t.moeda==='BRL'||!!cambioCompra&&cambioCompra>0)
function validar(){
if(!origem.cityName.trim()||!destino.cityName.trim()||(origem.countryCode==='BR')===(destino.countryCode==='BR'))throw Error('Informe origem e destino internacionais, com uma das pontas no Brasil.')
if(!data||data<hoje())throw Error('Informe data de coleta não anterior a hoje.')
if(volumes.some(v=>!Number.isInteger(num(v.quantidade))||num(v.quantidade)<1||[v.peso_kg,v.comprimento_cm,v.largura_cm,v.altura_cm].some(x=>!Number.isFinite(num(x))||num(x)<=0)))throw Error('Preencha quantidade inteira, peso e dimensões de todos os volumes.')
if(volumes.reduce((a,v)=>a+num(v.quantidade),0)>100)throw Error('Limite de 100 volumes por consulta.')
if(!Number.isFinite(num(valorMercadoria))||num(valorMercadoria)<0)throw Error('Valor da mercadoria inválido.')
}
async function cambio(){
const [a,b]=await Promise.all([fetch('/api/cambio-bacen?data='+encodeURIComponent(data),{cache:'no-store'}),fetch('/api/cambio-bacen?data='+hoje(),{cache:'no-store'})])
const [j,k]=await Promise.all([a.json(),b.json()])
const mesFechado=data.slice(0,7)<=hoje().slice(0,7)
setDhlFx(a.ok&&mesFechado?j.ptax_dhl_mes_anterior||null:null);setVendaFx(b.ok?k.dolar_venda_dia||null:null)
if(!mesFechado)throw Error('O mês anterior à coleta ainda não encerrou. A PTAX definitiva de compra DHL ainda não existe; não será estimada como definitiva.')
if(!a.ok||!b.ok)throw Error('Uma das consultas de PTAX não está disponível.')
}
async function consultar(manual=false){
setErros([]);setLoading(true);setTarifas([]);setSelecionada('');setAssinatura('');setDhlFx(null);setVendaFx(null)
try{
validar()
if(manual&&(!Number.isFinite(num(manualTotal))||num(manualTotal)<=0||!manualServico.trim()))throw Error('Informe serviço e valor de compra consultado.')
const p=volumes.flatMap(v=>Array.from({length:num(v.quantidade)},()=>({weight:num(v.peso_kg),length:num(v.comprimento_cm),width:num(v.largura_cm),height:num(v.altura_cm)})))
const consulta=manual?Promise.resolve({results:[{transportadora:manualCarrier,tarifas:[{id:'MANUAL',transportadora:manualCarrier,servico:manualServico,moeda:manualMoeda,total:num(manualTotal),prazo:'',entrega:'',ambiente:'manual'}],erro:''}]}):fetchAutenticado('/api/simulador-fretes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({origem,destino,data,pecas:p,documento,transportadora:carrier,valorMercadoria:num(valorMercadoria),moedaMercadoria})}).then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error||'Falha na consulta.');return j})
const [res,fx]=await Promise.allSettled([consulta,cambio()])
const msgs:string[]=[]
if(res.status==='fulfilled'){
const list:Tarifa[]=res.value.results.flatMap((r:any)=>r.tarifas||[])
setTarifas(list);setSelecionada(list[0]?.id||'');setAssinatura(assinaturaAtual)
res.value.results.forEach((r:any)=>{if(r.erro)msgs.push(r.transportadora+': '+r.erro)})
}else msgs.push(String(res.reason?.message||res.reason))
if(fx.status==='rejected')msgs.push(String(fx.reason?.message||fx.reason))
setErros(msgs)
}catch(e:any){setErros([e.message||'Falha na consulta.'])}finally{setLoading(false)}
}
function transferir(){
if(!pronto||!t)return
const servico=(origem.countryCode==='BR'?'EXPORTAÇÃO ':'IMPORTAÇÃO ')+(tipo==='FORMAL'?'FORMAL':'COURIER')
const payload={versao:1,transportadora:t.transportadora,servico,origem:countryName(origem.countryCode),destino:countryName(destino.countryCode),incoterm,empresa:cliente,descricao,moeda:moedaMercadoria,valorMercadoria,volumes,transito:t.prazo&&/^\d+$/.test(t.prazo)?t.prazo+' dias':t.prazo,coleta:data,rotaOrigem:[origem.cityName,origem.stateOrProvinceCode,origem.postalCode].filter(Boolean).join(' / '),rotaDestino:[destino.cityName,destino.stateOrProvinceCode,destino.postalCode].filter(Boolean).join(' / '),servicoCarrier:t.servico,vendaUSD:vendaUSD.toFixed(2)}
try{sessionStorage.setItem('hc_simulador_cotacao_v1',JSON.stringify(payload));router.push('/admin/cotacoes/nova?simulador=1')}catch{setErros(['Não foi possível transferir os dados nesta sessão.'])}
}
return <main className="min-h-screen space-y-4 p-4 text-white md:p-6">
<header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-sky-400">HC Connect • Comercial</p><h1 className="text-3xl font-black">Simulador de Fretes</h1><p className="text-sm text-slate-400">Tarifas de conta, câmbio de compra, venda e emissão integrada.</p></div><a href="/admin/cotacoes" className={btn}>Cotações</a></header>
<section className={panel}><div className="grid gap-3 md:grid-cols-4">
<label>Transportadora<select className={cx} value={carrier} onChange={e=>setCarrier(e.target.value)}><option value="AMBAS">DHL e FedEx</option><option>DHL</option><option value="FEDEX">FedEx</option></select></label>
<label>Operação<select className={cx} value={tipo} onChange={e=>setTipo(e.target.value)}><option>COURIER</option><option>FORMAL</option></select></label>
<label>Coleta prevista<input type="date" min={hoje()} className={cx} value={data} onChange={e=>setData(e.target.value)}/></label>
<label>Incoterm<select className={cx} value={incoterm} onChange={e=>setIncoterm(e.target.value)}>{['EXW','FCA','CPT','CIP','DAP','DPU','DDP','FOB','CFR','CIF'].map(x=><option key={x}>{x}</option>)}</select></label>
<label className="flex items-center gap-2"><input type="checkbox" checked={documento} onChange={e=>setDocumento(e.target.checked)}/> Somente documentos</label>
<label>Valor mercadoria<input className={cx} inputMode="decimal" value={valorMercadoria} onChange={e=>setValorMercadoria(e.target.value)}/></label>
<label>Moeda<select className={cx} value={moedaMercadoria} onChange={e=>setMoedaMercadoria(e.target.value)}>{['USD','BRL','EUR','GBP','CNY','HKD'].map(x=><option key={x}>{x}</option>)}</select></label>
</div><p className="mt-2 text-xs text-slate-400">Formal/courier e Incoterm classificam a proposta HC; não são garantia de liberação, impostos ou modalidade aduaneira na API.</p></section>
<div className="grid gap-4 lg:grid-cols-2"><EnderecoForm titulo="Origem" v={origem} set={setOrigem}/><EnderecoForm titulo="Destino" v={destino} set={setDestino}/></div>
<section className={panel}><div className="flex justify-between"><h2 className="text-lg font-black">Volumes e dimensões</h2><button className={btn} onClick={()=>setVolumes(v=>[...v,blank()])}>+ Volume</button></div>
{volumes.map((v,i)=><div key={i} className="mt-3 grid items-end gap-2 md:grid-cols-6">{(['quantidade','peso_kg','comprimento_cm','largura_cm','altura_cm'] as const).map((k,n)=><label key={k}>{['Qtd.','Peso unit. kg','Comprimento cm','Largura cm','Altura cm'][n]}<input className={cx} inputMode="decimal" value={v[k]} onChange={e=>setVolumes(old=>old.map((x,j)=>j===i?{...x,[k]:e.target.value}:x))}/></label>)}<button disabled={volumes.length===1} className="rounded-lg border border-red-800 p-2 text-red-300 disabled:opacity-40" onClick={()=>setVolumes(v=>v.filter((_,j)=>i!==j))}>Remover</button></div>)}
<div className="mt-4 grid grid-cols-3 gap-2 text-sm">{[['Peso real',peso],['Peso dimensional',cubado],['Peso taxado estimado',taxado]].map(([k,v])=><div key={String(k)} className="rounded-lg bg-slate-950 p-3"><p className="text-slate-400">{k}</p><strong>{Number(v).toFixed(2)} kg</strong></div>)}</div><p className="mt-2 text-xs text-slate-400">Divisor 5.000; soma do maior peso por peça. A transportadora pode aplicar outras regras e mínimos.</p>
<button disabled={loading} className={btn+' mt-4'} onClick={()=>consultar()}>{loading?'Consultando...':'Consultar tarifas das contas'}</button></section>
<details className={panel}><summary className="cursor-pointer font-bold">Alternativa: importar valor consultado no site (manual)</summary><div className="mt-3 grid gap-3 md:grid-cols-4"><label>Transportadora<select className={cx} value={manualCarrier} onChange={e=>setManualCarrier(e.target.value)}><option>DHL</option><option value="FEDEX">FedEx</option></select></label><label>Serviço<input className={cx} value={manualServico} onChange={e=>setManualServico(e.target.value)}/></label><label>Compra total<input className={cx} inputMode="decimal" value={manualTotal} onChange={e=>setManualTotal(e.target.value)}/></label><label>Moeda<select className={cx} value={manualMoeda} onChange={e=>setManualMoeda(e.target.value)}><option>USD</option><option>BRL</option></select></label></div><button className={btn+' mt-3'} disabled={loading} onClick={()=>consultar(true)}>Usar valor informado</button></details>
{erros.map((e,i)=><p key={i} className="rounded-lg border border-amber-700 bg-amber-950/40 p-3 text-sm text-amber-200">{e}</p>)}
{!valido&&tarifas.length>0&&<p className="text-amber-300">Dados da remessa alterados. Consulte novamente antes de transferir.</p>}
{valido&&tarifas.length>0&&<section className={panel}><h2 className="mb-3 text-lg font-black">Serviços e preços retornados</h2><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{tarifas.map(x=><button key={x.id} onClick={()=>{setSelecionada(x.id);setExtra('0')}} className={'rounded-xl border p-4 text-left '+(selecionada===x.id?'border-sky-400 bg-blue-950':'border-slate-700 bg-slate-950')}><p className="text-xs font-bold text-sky-300">{x.transportadora} • {x.ambiente}</p><p className="font-bold">{x.servico}</p><p className="text-2xl font-black">{br(x.total,x.moeda)}</p><p className="text-xs text-slate-400">{x.prazo} {x.entrega}</p></button>)}</div><p className="mt-3 text-xs text-amber-300">Valores estimados de transporte. Impostos, seguro, taxas de liberação e adicionais não retornados precisam ser conferidos. Não há reserva/coleta automática.</p></section>}
<section className={panel}><h2 className="mb-4 text-lg font-black">Câmbio e formação do preço</h2><div className="grid gap-3 md:grid-cols-3"><div className="rounded-xl bg-slate-950 p-3"><p className="text-xs text-slate-400">DHL • PTAX venda mês anterior à coleta</p><strong>{dhlFx?'R$ '+dhlFx.valor.toFixed(4):'Não disponível'}</strong><p className="text-xs">{dhlFx?.data}</p></div><div className="rounded-xl bg-slate-950 p-3"><p className="text-xs text-slate-400">Venda HC • PTAX atual + 3%</p><strong>{vendaFx?'R$ '+vendaCambio.toFixed(4):'Não disponível'}</strong><p className="text-xs">{vendaFx?.data}</p></div><label>Câmbio de compra FedEx (se USD)<input className={cx} inputMode="decimal" placeholder="Conforme cobrança FedEx" value={fedexFx} onChange={e=>setFedexFx(e.target.value)}/></label></div>
<div className="mt-4 grid gap-3 md:grid-cols-2"><label>Custos adicionais não incluídos ({t?.moeda||'USD'})<input className={cx} inputMode="decimal" value={extra} onChange={e=>setExtra(e.target.value)}/></label><label>Margem sobre venda (%)<input className={cx} inputMode="decimal" value={margem} onChange={e=>setMargem(e.target.value)}/></label></div>
<div className="mt-4 grid gap-3 md:grid-cols-3">{[['Compra em BRL',custo],['Venda sugerida em BRL',vendaBRL],['Profit estimado em BRL',vendaBRL-custo]].map(([k,v])=><div key={String(k)} className="rounded-xl bg-slate-950 p-4"><p className="text-xs text-slate-400">{k}</p><strong className="text-xl text-emerald-300">{pronto?br(Number(v)):'—'}</strong></div>)}</div><p className="mt-3 text-xs text-slate-400">Se o valor de compra já vier em BRL, não convertemos novamente. A margem de 20% é sugestão editável, não regra da HC. Profit antes de custos ainda não informados. Venda calculada em USD: {pronto?br(vendaUSD,'USD'):'—'}.</p></section>
<section className={panel}><h2 className="mb-3 text-lg font-black">Transformar em cotação HC</h2><div className="grid gap-3 md:grid-cols-2"><label>Cliente (opcional)<input className={cx} value={cliente} onChange={e=>setCliente(e.target.value)}/></label><label>Mercadoria (opcional)<input className={cx} value={descricao} onChange={e=>setDescricao(e.target.value)}/></label></div><p className="my-3 text-xs text-slate-400">Transfere transportadora, operação, países, volumes, mercadoria, Incoterm e preço de venda. O custo interno não vai para o PDF. Seguro desativado no início para evitar duplicidade; revise os encargos e complete os dados antes de salvar.</p><button className={btn} disabled={!pronto||loading} onClick={transferir}>Transformar em cotação →</button></section>
</main>
}
