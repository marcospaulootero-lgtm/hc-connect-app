'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { fetchAutenticado } from '@/lib/fetchAutenticado'
import { DHL_PUBLICO_2026, FONTE_DHL_PUBLICO_2026 } from '@/lib/dhlPublico2026'

type Endereco={countryCode:string;cityName:string;postalCode:string;stateOrProvinceCode:string}
type Volume={quantidade:string;comprimento_cm:string;largura_cm:string;altura_cm:string;peso_kg:string}
type Tarifa={id:string;transportadora:string;servico:string;moeda:string;total:number;prazo:string;entrega:string;ambiente:string}
type Cambio={valor:number;data:string}
type CombustivelOficial={percentual:number;inicio:string;fim:string;dataColeta:string;fonte:string;consultadoEm:string}
type TabelaDhl={schema:string;ano:number;inicio:string;fim:string;zonas:Record<string,number>;IMP:{doc:number[][];goods:number[][];increments:number[][]};EXP:{doc:number[][];goods:number[][];increments:number[][]}}
function validarTabelaDhl(v:any):TabelaDhl {
 if(v?.schema!=='hc-dhl-v1'||!Number.isInteger(v.ano)||v.ano<2026||v.ano>2100||v.inicio!==v.ano+'-01-01'||v.fim!==v.ano+'-12-31'||!v.zonas||Object.keys(v.zonas).length<100||Object.values(v.zonas).some(z=>!Number.isInteger(z)||Number(z)<1||Number(z)>7))throw Error('Arquivo tarifário inválido.')
 const pesos=[...Array.from({length:20},(_,i)=>(i+1)/2),...Array.from({length:20},(_,i)=>11+i),40,50,60,70]
 for(const k of ['IMP','EXP']){
  const t=v[k]
  for(const [nome,ps] of [['doc',[.5,1,1.5,2]],['goods',pesos]] as const){
   if(!Array.isArray(t?.[nome])||t[nome].length!==ps.length||t[nome].some((row:any,i:number)=>!Array.isArray(row)||row.length!==8||row[0]!==ps[i]||row.some((x:any)=>typeof x!=='number'||!Number.isFinite(x)||x<=0)))throw Error('Tabela de pesos incompleta ou inválida.')
  }
  const limites=[[10.1,20],[20.1,30],[30.1,70],[70.1,300],[300.1,99999]]
  if(!Array.isArray(t.increments)||t.increments.length!==5||t.increments.some((row:any,i:number)=>!Array.isArray(row)||row.length!==9||row[0]!==limites[i][0]||row[1]!==limites[i][1]||row.some((x:any)=>typeof x!=='number'||!Number.isFinite(x)||x<=0)))throw Error('Incrementos inválidos.')
 }
 return v as TabelaDhl
}
function freteTabelaDhl(t:TabelaDhl,direcao:'IMP'|'EXP',zona:number,peso:number,doc:boolean){
 const tab=t[direcao],w=peso<=30?Math.max(.5,Math.ceil((peso-1e-9)*2)/2):Math.ceil(peso-1e-9)
 const row=(doc&&w<=2?tab.doc:tab.goods).find(r=>r[0]===w)
 if(row)return {peso:w,frete:row[zona]}
 if(w<=10)throw Error('Faixa de peso não localizada.')
 const base=tab.goods.find(r=>r[0]===10)![zona]
 const inc=tab.increments.reduce((a,r,i)=>a+Math.max(0,Math.min(w,r[1])-[10,20,30,70,300][i])/(i<2?.5:1)*r[zona+1],0)
 return {peso:w,frete:Math.round((base+inc)*100)/100}
}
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
const [carrier,setCarrier]=useState('DHL')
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
const [tabelaDhl,setTabelaDhl]=useState<TabelaDhl|null>(null)
const [descontoPublicoImp,setDescontoPublicoImp]=useState('')
const [descontoPublicoExp,setDescontoPublicoExp]=useState('')
const [confirmarEstimativa,setConfirmarEstimativa]=useState(false)
const tabelaEfetiva=tabelaDhl&&data>=tabelaDhl.inicio&&data<=tabelaDhl.fim?tabelaDhl:data.startsWith('2026-')?DHL_PUBLICO_2026 as TabelaDhl:null
const usandoPublica=!!tabelaEfetiva&&tabelaEfetiva!==tabelaDhl
const descontoPublico=origem.countryCode==='BR'?descontoPublicoExp:descontoPublicoImp
useEffect(()=>{setConfirmarEstimativa(false)},[data,origem.countryCode,destino.countryCode,descontoPublico])
const [combustivelDhl,setCombustivelDhl]=useState('')
const [modoCombustivel,setModoCombustivel]=useState<'AUTO'|'MANUAL'>('AUTO')
const [fuelOficial,setFuelOficial]=useState<CombustivelOficial|null>(null)
const [fuelErro,setFuelErro]=useState('')
const [fuelLoading,setFuelLoading]=useState(false)
const [fuelRefresh,setFuelRefresh]=useState(0)
useEffect(()=>{
 let cancelado=false
 if(modoCombustivel!=='AUTO'||carrier==='FEDEX'||!data){setFuelLoading(false);return}
 setFuelLoading(true);setFuelErro('');setFuelOficial(null);setCombustivelDhl('')
 const controller=new AbortController()
 fetchAutenticado('/api/dhl-combustivel?data='+encodeURIComponent(data),{cache:'no-store',signal:controller.signal})
 .then(async res=>{const j=await res.json();if(!res.ok)throw Error(j.error||'Fonte DHL indisponível.')
 if(j.dataColeta!==data||data<j.inicio||data>j.fim||typeof j.percentual!=='number'||!Number.isFinite(j.percentual)||j.percentual<0||j.percentual>100)throw Error('Percentual ou vigência inválidos.')
 if(!cancelado){setFuelOficial(j);setCombustivelDhl(String(j.percentual))}})
 .catch((e:any)=>{if(!cancelado){setFuelErro(e.message||'Não foi possível consultar a DHL.');setCombustivelDhl('')}})
 .finally(()=>{if(!cancelado)setFuelLoading(false)})
 return ()=>{cancelado=true;controller.abort()}
},[data,carrier,modoCombustivel,fuelRefresh])
const [adicionaisFuelDhl,setAdicionaisFuelDhl]=useState('0')
const [adicionaisSemFuelDhl,setAdicionaisSemFuelDhl]=useState('0')
const [detalheTabela,setDetalheTabela]=useState<{zona:number;peso:number;frete:number;fuel:number;adicionais:number;ano:number;total:number;alertas:string[]}|null>(null)
const [ptaxProvisoria,setPtaxProvisoria]=useState('')
async function importarTabela(e:React.ChangeEvent<HTMLInputElement>){
 const f=e.target.files?.[0]; if(!f)return
 setTabelaDhl(null);setAssinatura('');setDetalheTabela(null)
 try{
  if(f.size>500000)throw Error('Arquivo muito grande.')
  const t=validarTabelaDhl(JSON.parse(await f.text()))
  setTabelaDhl(t);setErros([])
 }catch(e:any){setErros([e.message||'Não foi possível ler o tarifário.'])}
}
const assinaturaAtual=JSON.stringify({origem,destino,data,volumes,valorMercadoria,moedaMercadoria,tipo,documento,carrier,incoterm,anoTabela:tabelaEfetiva?.ano,usandoPublica,descontoPublico,combustivelDhl,modoCombustivel,fuelInicio:fuelOficial?.inicio,fuelFim:fuelOficial?.fim,adicionaisFuelDhl,adicionaisSemFuelDhl})
const valido=assinatura===assinaturaAtual
const t=valido?tarifas.find(x=>x.id===selecionada):undefined
const peso=volumes.reduce((a,v)=>a+(num(v.quantidade)||0)*(num(v.peso_kg)||0),0)
const cubado=volumes.reduce((a,v)=>a+(num(v.quantidade)||0)*(num(v.comprimento_cm)||0)*(num(v.largura_cm)||0)*(num(v.altura_cm)||0)/5000,0)
const taxado=Math.ceil(volumes.reduce((a,v)=>a+(num(v.quantidade)||0)*Math.ceil((Math.max(num(v.peso_kg)||0,(num(v.comprimento_cm)||0)*(num(v.largura_cm)||0)*(num(v.altura_cm)||0)/5000)-1e-9)*2)/2,0)*2)/2
const cambioCompra=t?.transportadora==='DHL'?dhlFx?.valor:num(fedexFx)
const vendaCambio=vendaFx?vendaFx.valor*1.03:0
const custo=t&&Number.isFinite(num(extra))&&num(extra)>=0?(t.total+num(extra))*(t.moeda==='BRL'?1:(cambioCompra||0)):0
const m=num(margem)
const vendaBRL=custo>0&&m>=0&&m<100?custo/(1-m/100):0
const vendaUSD=vendaCambio>0?Math.ceil(vendaBRL/vendaCambio*100)/100:0
const pronto=!!t&&(!t.id.startsWith('DHL-TABELA')||!usandoPublica||confirmarEstimativa)&&t.ambiente!=='teste'&&custo>0&&vendaUSD>0&&(t.moeda==='BRL'||!!cambioCompra&&cambioCompra>0)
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
setErros([]);setLoading(true);setTarifas([]);setSelecionada('');setAssinatura('');setDhlFx(null);setVendaFx(null);setDetalheTabela(null)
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
async function consultarTabela(){
 setErros([]);setLoading(true);setTarifas([]);setSelecionada('');setAssinatura('');setDhlFx(null);setVendaFx(null);setDetalheTabela(null);setExtra('0');setConfirmarEstimativa(false)
 try{
  validar()
  const tab=tabelaEfetiva
  if(!tab)throw Error('Importe o arquivo privado do tarifário DHL.')
  if(data<tab.inicio||data>tab.fim)throw Error('Tarifário '+tab.ano+' não cobre a data de coleta. Selecione uma data de sua vigência ou importe a tabela correta.')
  if(modoCombustivel==='AUTO'&&(fuelLoading||!fuelOficial||fuelOficial.dataColeta!==data||data<fuelOficial.inicio||data>fuelOficial.fim))throw Error('Aguarde ou atualize o combustível oficial para esta coleta. Se não publicado, use o modo manual apenas como estimativa.')
  if(!combustivelDhl.trim()||![combustivelDhl,adicionaisFuelDhl,adicionaisSemFuelDhl].every(v=>v.trim()&&Number.isFinite(num(v))&&num(v)>=0)||num(combustivelDhl)>100)throw Error('Informe combustível (0 a 100%) e adicionais em USD, mesmo que sejam zero.')
  const dir=origem.countryCode==='BR'?'EXP':'IMP'
  const pais=dir==='EXP'?destino.countryCode:origem.countryCode
  const zona=tab.zonas[pais]
  if(!zona)throw Error('País não localizado no zoneamento do arquivo.')
  if(peso>3000||taxado>3000||volumes.some(v=>num(v.peso_kg)>1000||Math.max(num(v.comprimento_cm),num(v.largura_cm),num(v.altura_cm))>300))throw Error('Limites DHL excedidos ou remessa exige consulta especial.')
  const bruto=taxado
  const fBase=freteTabelaDhl(tab,dir,zona,bruto,documento)
  if(usandoPublica&&(!descontoPublico.trim()||!Number.isFinite(num(descontoPublico))||num(descontoPublico)<0||num(descontoPublico)>=100))throw Error('Informe o desconto comercial confirmado da conta para esta operação (0 a menos de 100%).')
  const f={...fBase,frete:usandoPublica?Math.round(fBase.frete*(1-num(descontoPublico)/100)*100)/100:fBase.frete}
  const alertas:string[]=[]
  if(tab.ano===2027){
   let dimensao=0,manuseio=0,sobrepeso=0
   for(const v of volumes){
    const d=[num(v.comprimento_cm),num(v.largura_cm),num(v.altura_cm)].sort((a,b)=>b-a),p=num(v.peso_kg),q=num(v.quantidade)
    if(p>70)sobrepeso+=q*120
    else {if(p>=25)manuseio+=q*24;if(d[0]>100||d[1]>80)dimensao+=q*24}
   }
   if(dimensao||manuseio||sobrepeso)alertas.push('Possíveis taxas 2027: dimensão USD '+dimensao.toFixed(2)+'; manuseio peso USD '+manuseio.toFixed(2)+'; sobrepeso USD '+sobrepeso.toFixed(2)+'. Confira incidência/cumulatividade e inclua nos adicionais antes de emitir.')
  }
  const fuel=Math.round((f.frete+num(adicionaisFuelDhl))*num(combustivelDhl))/100
  const adicionais=num(adicionaisFuelDhl)+num(adicionaisSemFuelDhl)
  const total=Math.round((f.frete+fuel+adicionais)*100)/100
  setDetalheTabela({zona,peso:f.peso,frete:f.frete,fuel,adicionais,ano:tab.ano,total,alertas})
  setTarifas([{id:'DHL-TABELA',transportadora:'DHL',servico:dir==='IMP'?'IMPORT EXPRESS WORLDWIDE':'EXPRESS WORLDWIDE',moeda:'USD',total,prazo:'A confirmar',entrega:'',ambiente:usandoPublica?'tarifa pública com desconto — estimativa':'tarifário negociado estimado'}])
  setSelecionada('DHL-TABELA');setAssinatura(assinaturaAtual)
  try{await cambio()}catch(e:any){setErros([e.message||'PTAX indisponível; valor em USD permanece calculado.'])}
 }catch(e:any){setErros([e.message||'Erro no cálculo tarifário.'])}finally{setLoading(false)}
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
<section className={panel}><h2 className="text-lg font-black text-amber-300">DHL • Cálculo pelo tarifário (sem API DHL)</h2>
<p className="mt-1 text-xs text-slate-400">Importe o arquivo JSON privado da HC. Os preços negociados ficam na memória desta página, não no GitHub. Reimporte após recarregar. Cálculo de frete base por país, peso e vigência, sem reaplicar desconto.</p>
<div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
<div className="space-y-2"><label>Tarifário privado JSON (opcional para 2026)<input type="file" accept=".json,application/json" className={cx} onChange={importarTabela}/></label><p className="text-xs text-emerald-300">{usandoPublica?'Guia público DHL 2026 carregado automaticamente':tabelaEfetiva?'Tabela negociada '+tabelaEfetiva.ano+' carregada':'Nenhuma tabela válida para a coleta'}</p>{usandoPublica&&<><a href={FONTE_DHL_PUBLICO_2026} target="_blank" rel="noreferrer" className="text-xs text-sky-300 underline">Guia público DHL 2026 — páginas 23 a 28</a><label className="block text-xs">Desconto confirmado de importação (%)<input className={cx} inputMode="decimal" value={descontoPublicoImp} onChange={e=>setDescontoPublicoImp(e.target.value)}/></label><label className="block text-xs">Desconto confirmado de exportação (%)<input className={cx} inputMode="decimal" value={descontoPublicoExp} onChange={e=>setDescontoPublicoExp(e.target.value)}/></label><p className="text-xs text-amber-300">Referência pública com desconto informado, não preço de conta confirmado. A tabela privada válida tem prioridade e já contém descontos.</p></>}</div>
<div className="space-y-2"><label className="block">Combustível DHL (%)<select className={cx} value={modoCombustivel} onChange={e=>{setModoCombustivel(e.target.value as 'AUTO'|'MANUAL');setCombustivelDhl('');setFuelOficial(null);setFuelErro('');setAssinatura('')}}><option value="AUTO">Automático — fonte DHL</option><option value="MANUAL">Manual — estimativa</option></select></label>
<input aria-label="Percentual de combustível DHL" className={cx} inputMode="decimal" readOnly={modoCombustivel==='AUTO'} placeholder={fuelLoading?'Consultando DHL...':'Percentual'} value={combustivelDhl} onChange={e=>setCombustivelDhl(e.target.value)}/>
{modoCombustivel==='AUTO'?<><button type="button" className="text-xs font-bold text-sky-300 disabled:opacity-50" disabled={fuelLoading} onClick={()=>{setAssinatura('');setFuelRefresh(v=>v+1)}}>Atualizar combustível DHL</button>{fuelOficial&&fuelOficial.dataColeta===data&&<p className="text-xs text-emerald-300">Vigência: {fuelOficial.inicio.split('-').reverse().join('/')} a {fuelOficial.fim.split('-').reverse().join('/')} • fonte oficial</p>}{fuelErro&&<p className="text-xs text-amber-300">{fuelErro}</p>}</>:<p className="text-xs text-amber-300">Percentual manual: estimativa, não confirmado na fonte.</p>}
<a href="https://mydhl.express.dhl/br/pt/ship/surcharges.html#/fuel_surcharge" target="_blank" rel="noreferrer" className="block text-xs text-sky-300 underline">Fonte oficial DHL Brasil</a></div>
<label>Adicionais sujeitos a combustível (USD)<input className={cx} inputMode="decimal" value={adicionaisFuelDhl} onChange={e=>setAdicionaisFuelDhl(e.target.value)}/></label>
<label>Adicionais não sujeitos a combustível (USD)<input className={cx} inputMode="decimal" value={adicionaisSemFuelDhl} onChange={e=>setAdicionaisSemFuelDhl(e.target.value)}/></label>
</div><p className="mt-2 text-xs text-slate-400">Combustível consultado automaticamente pela data de coleta (ou informado manualmente), sobre frete + adicionais elegíveis. Confirme CEP/área remota, seguro, ED, impostos e demais serviços. Não valida disponibilidade nem prazo.</p>
<button className={btn+' mt-3'} disabled={loading||!tabelaEfetiva||(modoCombustivel==='AUTO'&&(fuelLoading||!fuelOficial||fuelOficial.dataColeta!==data))} onClick={consultarTabela}>{loading?'Calculando...':'Calcular pelo tarifário DHL'}</button>
{valido&&detalheTabela&&<div className="mt-4 rounded-xl border border-amber-800 bg-slate-950 p-4"><p className="text-sm font-bold">Tarifário {detalheTabela.ano} • Zona {detalheTabela.zona} • Peso faturável estimado {detalheTabela.peso} kg</p><div className="mt-3 grid gap-3 md:grid-cols-4">{[['Frete negociado',detalheTabela.frete],['Combustível',detalheTabela.fuel],['Adicionais',detalheTabela.adicionais],['Total estimado',detalheTabela.total]].map(([k,v])=><div key={String(k)}><p className="text-xs text-slate-400">{k}</p><strong>{br(Number(v),'USD')}</strong></div>)}</div>{detalheTabela.alertas.map(a=><p key={a} className="mt-2 text-xs text-amber-300">{a}</p>)}{!dhlFx&&<label className="mt-3 block text-xs">PTAX provisória para simulação (não autoriza emissão)<input className={cx} value={ptaxProvisoria} onChange={e=>setPtaxProvisoria(e.target.value)} inputMode="decimal" placeholder="R$/USD"/>{num(ptaxProvisoria)>0&&Number.isFinite(num(ptaxProvisoria))&&<strong className="mt-1 block">Compra estimada: {br(detalheTabela.total*num(ptaxProvisoria))} • câmbio provisório</strong>}</label>}</div>}
{valido&&detalheTabela&&usandoPublica&&<label className="mt-3 flex items-center gap-2 text-sm text-amber-200"><input type="checkbox" checked={confirmarEstimativa} onChange={e=>setConfirmarEstimativa(e.target.checked)}/> Conferi o desconto e os adicionais; autorizo transferir a estimativa para revisão no emissor.</label>}
</section>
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
