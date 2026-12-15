'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { fetchAutenticado } from '@/lib/fetchAutenticado'
import { DHL_PUBLICO_2026, FONTE_DHL_PUBLICO_2026 } from '@/lib/dhlPublico2026'

type Endereco={countryCode:string;cityName:string;postalCode:string;stateOrProvinceCode:string}
type Volume={quantidade:string;comprimento_cm:string;largura_cm:string;altura_cm:string;peso_kg:string;naoEmpilhavel?:boolean;irregular?:boolean}
type Tarifa={id:string;transportadora:string;servico:string;moeda:string;total:number;prazo:string;entrega:string;ambiente:string}
type Cambio={valor:number;data:string}
type CombustivelOficial={percentual:number;inicio:string;fim:string;dataColeta:string;fonte:string;consultadoEm:string;origem?:string;aviso?:string}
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
const cx='mt-1 w-full rounded-lg border border-slate-600/70 bg-[#0a1527] px-3 py-2 text-sm text-white focus:border-sky-400 focus:outline-none'
const cxEdit=cx
const panel='rounded-xl border border-slate-700/80 bg-[#0a1527] p-4'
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
const [descontosServidor,setDescontosServidor]=useState<{ano:string;imp:number|null;exp:number|null}|null>(null)
const [descontoLoading,setDescontoLoading]=useState(false)
const [descontoErro,setDescontoErro]=useState('')
const [descontoRefresh,setDescontoRefresh]=useState(0)
const anoDesconto=data.slice(0,4)
useEffect(()=>{
 let ativo=true
 const controller=new AbortController()
 setDescontosServidor(null);setDescontoErro('')
 if(!['2026','2027'].includes(anoDesconto)){setDescontoLoading(false);return}
 setDescontoLoading(true)
 fetchAutenticado('/api/dhl-descontos?ano='+encodeURIComponent(anoDesconto),{cache:'no-store',signal:controller.signal})
 .then(async r=>{
  const j=await r.json()
  if(!r.ok||j.ano!==anoDesconto)throw Error(j.error||'Não foi possível consultar os descontos DHL.')
  const validar=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<100?v:null
  if(ativo)setDescontosServidor({ano:j.ano,imp:validar(j.imp),exp:validar(j.exp)})
 }).catch(e=>{if(ativo)setDescontoErro(e?.message||'Falha ao consultar descontos DHL.')})
 .finally(()=>{if(ativo)setDescontoLoading(false)})
 return ()=>{ativo=false;controller.abort()}
},[anoDesconto,descontoRefresh])
const [confirmarEstimativa,setConfirmarEstimativa]=useState(false)
const tabelaEfetiva=tabelaDhl&&data>=tabelaDhl.inicio&&data<=tabelaDhl.fim?tabelaDhl:data.startsWith('2026-')?DHL_PUBLICO_2026 as TabelaDhl:null
const usandoPublica=!!tabelaEfetiva&&tabelaEfetiva!==tabelaDhl
const descontoConfigurado=descontosServidor?.ano===anoDesconto?(origem.countryCode==='BR'?descontosServidor.exp:descontosServidor.imp):null
const descontoPublico=descontoConfigurado===null?'':String(descontoConfigurado)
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
const [servicosDhl,setServicosDhl]=useState<Record<string,boolean>>({})
const [horaDhl,setHoraDhl]=useState('normal')
const [demandaManual,setDemandaManual]=useState('')
const [demandaRota,setDemandaRota]=useState('')
const chaveDemanda=[origem.countryCode,destino.countryCode,data].join('|')
const periodoDemanda=data>='2026-10-01'&&data<='2027-02-05'
const demandaValidada=origem.countryCode==='BR'&&destino.countryCode==='US'&&data>='2026-12-14'&&data<='2026-12-20'
const demandaManualAtual=demandaRota===chaveDemanda?demandaManual:''
const [valorSeguradoDhl,setValorSeguradoDhl]=useState('')
const [seguroPctDhl,setSeguroPctDhl]=useState('')
const [seguroMinDhl,setSeguroMinDhl]=useState('')
const [edDhl,setEdDhl]=useState('')
const [tributosDhl,setTributosDhl]=useState('')
const [gogreenDhl,setGogreenDhl]=useState('')
const [riscoDhl,setRiscoDhl]=useState('')
const [adicionaisFuelDhl,setAdicionaisFuelDhl]=useState('0')
const [adicionaisSemFuelDhl,setAdicionaisSemFuelDhl]=useState('0')
const [modoPreco,setModoPreco]=useState<'TABELA'|'CONSULTA'>('TABELA')
const [fxData,setFxData]=useState('')
const [fxErro,setFxErro]=useState('')
const [fxLoading,setFxLoading]=useState(false)
const [fxRefresh,setFxRefresh]=useState(0)
const [ptaxProvisoria,setPtaxProvisoria]=useState('')
async function importarTabela(e:React.ChangeEvent<HTMLInputElement>){
 const f=e.target.files?.[0]; if(!f)return
 setTabelaDhl(null);setAssinatura('');setConfirmarEstimativa(false)
 try{
  if(f.size>500000)throw Error('Arquivo muito grande.')
  const t=validarTabelaDhl(JSON.parse(await f.text()))
  setTabelaDhl(t);setErros([])
 }catch(e:any){setErros([e.message||'Não foi possível ler o tarifário.'])}
}
const assinaturaAtual=JSON.stringify({origem,destino,data,volumes,valorMercadoria,moedaMercadoria,tipo,documento,carrier,incoterm,anoTabela:tabelaEfetiva?.ano,usandoPublica,descontoPublico,combustivelDhl,modoCombustivel,fuelInicio:fuelOficial?.inicio,fuelFim:fuelOficial?.fim,adicionaisFuelDhl,adicionaisSemFuelDhl,servicosDhl,horaDhl,demandaManualAtual,valorSeguradoDhl,seguroPctDhl,seguroMinDhl,edDhl,tributosDhl,gogreenDhl,riscoDhl})
const valido=assinatura===assinaturaAtual
useEffect(()=>{setConfirmarEstimativa(false)},[assinaturaAtual,extra,margem,tabelaDhl,modoPreco])
const peso=volumes.reduce((a,v)=>a+(num(v.quantidade)||0)*(num(v.peso_kg)||0),0)
const cubado=volumes.reduce((a,v)=>a+(num(v.quantidade)||0)*(num(v.comprimento_cm)||0)*(num(v.largura_cm)||0)*(num(v.altura_cm)||0)/5000,0)
const taxado=Math.ceil(volumes.reduce((a,v)=>a+(num(v.quantidade)||0)*Math.ceil((Math.max(num(v.peso_kg)||0,(num(v.comprimento_cm)||0)*(num(v.largura_cm)||0)*(num(v.altura_cm)||0)/5000)-1e-9)*2)/2,0)*2)/2
// Composição inspirada nas ferramentas originais Inbound/Outbound da DHL.
const anoDhl=tabelaEfetiva?.ano
const novoDhl=anoDhl===2027
const impDhl=origem.countryCode!=='BR'
const zonaDhl=tabelaEfetiva?.zonas[impDhl?origem.countryCode:destino.countryCode]
const roundDhl=(n:number)=>Math.round((n+Number.EPSILON)*100)/100
const usdDhl=(n:number)=>br(n,'USD')
const validoNumDhl=(v:string)=>!!v.trim()&&Number.isFinite(num(v))&&num(v)>=0
const pesosValidosDhl=volumes.every(v=>Number.isInteger(num(v.quantidade))&&num(v.quantidade)>0&&Number.isFinite(num(v.peso_kg))&&num(v.peso_kg)>0)
const dimensoesValidasDhl=volumes.every(v=>Number.isInteger(num(v.quantidade))&&num(v.quantidade)>0&&[v.peso_kg,v.comprimento_cm,v.largura_cm,v.altura_cm].every(x=>Number.isFinite(num(x))&&num(x)>0))
const contaDhl={sobrepeso:0,dimensao:0,manuseio:0,irregular:0,naoEmpilhavel:0}
for(const v of volumes){
 if(!Number.isInteger(num(v.quantidade))||num(v.quantidade)<=0||!Number.isFinite(num(v.peso_kg))||num(v.peso_kg)<=0)continue
 const q=num(v.quantidade),p=num(v.peso_kg),d=[num(v.comprimento_cm),num(v.largura_cm),num(v.altura_cm)].sort((a,b)=>b-a)
 const pesado=(novoDhl?p:Math.max(p,d[0]*d[1]*d[2]/5000))>70
 const grande=d[0]>100||(novoDhl&&d[1]>80)
 if(pesado)contaDhl.sobrepeso+=q
 else if(novoDhl){
  if(grande)contaDhl.dimensao+=q
  if(p>=25&&p<=70)contaDhl.manuseio+=q
  if(v.irregular)contaDhl.irregular+=q
 }else if(grande)contaDhl.dimensao+=q
 else if(p>=25||v.irregular)contaDhl.manuseio+=q
 if(v.naoEmpilhavel)contaDhl.naoEmpilhavel+=q
}
const onDhl=(k:string)=>!!servicosDhl[k]
// A página pública indica incidência de combustível, mas rotula a matriz em BRL.
 // A referência USD 0,30/kg está comprovada apenas na cotação comparada BR→US.
const demandaManualOk=validoNumDhl(demandaManualAtual)
const demandaOk=demandaManualOk||demandaValidada
const demandaUsdKg=demandaManualOk?num(demandaManualAtual):demandaValidada?0.30:0
const linhasDhl:{id:string;nome:string;valor:number;fuel:boolean;grupo:'taxa'|'opcional';auto?:boolean;nota?:string}[]=[
 {id:'demanda',nome:'Sobretaxa de demanda',valor:roundDhl(taxado*demandaUsdKg),fuel:true,grupo:'taxa',auto:true,nota:demandaValidada&&!demandaManualOk?'USD 0,30/kg — referência validada da rota nesta semana':demandaManualOk?'USD/kg informado para esta rota e data':periodoDemanda?'Informe USD/kg confirmado para a rota; fonte pública com divergência de moeda':'Confirme incidência (informe zero se não aplicável)'},
 {id:'sobrepeso',nome:'Manuseio de sobrepeso',valor:contaDhl.sobrepeso*(novoDhl?120:112),fuel:true,grupo:'taxa',auto:true},
 {id:'dimensao',nome:'Manuseio de medida excedente',valor:contaDhl.dimensao*(novoDhl?24:23.5),fuel:true,grupo:'taxa',auto:true},
 {id:'manuseio',nome:'Manuseio adicional por peso / peça não convencional',valor:contaDhl.manuseio*(novoDhl?24:23.5),fuel:true,grupo:'taxa',auto:true},
 ...(novoDhl?[{id:'irregular',nome:'Embalagem irregular',valor:contaDhl.irregular*24,fuel:true,grupo:'taxa' as const,auto:true}]:[]),
 {id:'naoEmpilhavel',nome:'Volume não empilhável',valor:contaDhl.naoEmpilhavel*(novoDhl?370.5:346),fuel:true,grupo:'taxa',auto:true},
 {id:'remote',nome:'Área remota — coleta',valor:onDhl('remote')?Math.max(novoDhl?31.5:30,Math.ceil(taxado)*(novoDhl?.65:.6)):0,fuel:true,grupo:'taxa',nota:'Confirme CEP na lista oficial'},
 {id:'remoteEntrega',nome:'Área remota — entrega',valor:onDhl('remoteEntrega')?Math.max(novoDhl?31.5:30,Math.ceil(taxado)*(novoDhl?.65:.6)):0,fuel:true,grupo:'taxa'},
 {id:'gogreen',nome:'GoGreen Plus',valor:onDhl('gogreen')&&validoNumDhl(gogreenDhl)?roundDhl(taxado*num(gogreenDhl)):0,fuel:false,grupo:'taxa',nota:'Informe USD/kg conforme modalidade contratada'},
 {id:'risco',nome:'Risco elevado',valor:onDhl('risco')?(novoDhl?(validoNumDhl(riscoDhl)?num(riscoDhl):0):37.5):0,fuel:true,grupo:'taxa',nota:novoDhl?'Confirme valor aplicável':'Confirme rota'},
 {id:'restrito',nome:'Destino restrito',valor:onDhl('restrito')?(novoDhl?39.5:37.5):0,fuel:false,grupo:'taxa'},
 {id:'seguranca',nome:'Taxa de segurança',valor:onDhl('seguranca')?(novoDhl?0:15):0,fuel:false,grupo:'taxa',nota:novoDhl?'Use adicionais manuais se aplicável':undefined},
 ...(!impDhl?[{id:'due',nome:'Despacho de exportação (DU-E)',valor:onDhl('due')?(novoDhl?33:32):0,fuel:false,grupo:'taxa' as const}]:[]),
 ...(impDhl?[{id:'ed',nome:'Entrega de documentos (ED)',valor:onDhl('ed')?(validoNumDhl(edDhl)?num(edDhl):60):0,fuel:false,grupo:'taxa' as const,nota:'Referência pública USD 60; informe custo negociado se aplicável. Faturamento posterior.'},{id:'formal',nome:'Liberação alfandegária formal',valor:onDhl('formal')?(novoDhl?190:174):0,fuel:false,grupo:'taxa' as const,nota:'Câmbio de chegada pode ser diferente'}]:[]),
 {id:'litio',nome:'Baterias de lítio',valor:onDhl('litio')?(novoDhl?8:7.5):0,fuel:false,grupo:'taxa'},
 {id:'gelo',nome:'Gelo seco',valor:onDhl('gelo')?(novoDhl?16:15):0,fuel:false,grupo:'taxa'},
 {id:'perigosa',nome:'Carga perigosa',valor:onDhl('perigosa')?(novoDhl?130:122.5):0,fuel:false,grupo:'taxa'},
 {id:'hora',nome:'Entrega com hora marcada',valor:horaDhl==='9'?novoDhl?40:34:horaDhl==='1030'&&!impDhl?novoDhl?28.5:14:horaDhl==='12'?novoDhl?7.5:7:0,fuel:true,grupo:'opcional',auto:true,nota:'Disponibilidade a confirmar'},
 {id:'seguro',nome:'Seguro de transporte',valor:onDhl('seguro')&&validoNumDhl(valorSeguradoDhl)&&num(valorSeguradoDhl)>0?Math.max(validoNumDhl(seguroMinDhl)?num(seguroMinDhl):novoDhl?16.5:16,roundDhl(num(valorSeguradoDhl)*(validoNumDhl(seguroPctDhl)?num(seguroPctDhl):1)/100)):0,fuel:false,grupo:'opcional',nota:'Referência pública 1%; mínimo conforme vigência. Ajuste para o seguro contratado.'},
 {id:'dtp',nome:'Reversão de impostos e taxas (DTP)',valor:onDhl('dtp')&&validoNumDhl(tributosDhl)?Math.max(21,roundDhl(num(tributosDhl)*.02)):0,fuel:false,grupo:'opcional'},
 {id:'protecao',nome:'Proteção de documentos',valor:onDhl('protecao')?(novoDhl?7:6.5):0,fuel:false,grupo:'opcional'},
 {id:'especial',nome:'Manuseio especial',valor:onDhl('especial')?(novoDhl?33.5:31.5):0,fuel:false,grupo:'opcional'},
 {id:'conta',nome:'Alteração de conta no faturamento',valor:onDhl('conta')?(novoDhl?16:15):0,fuel:false,grupo:'opcional'},
 {id:'sabado',nome:'Entrega aos sábados',valor:onDhl('sabado')&&!novoDhl?48:0,fuel:true,grupo:'opcional',nota:novoDhl?'Confirmar tarifa 2027 e lançar em adicionais sujeitos a combustível':undefined},
 {id:'residencial',nome:'Endereço residencial',valor:onDhl('residencial')?(novoDhl?6.5:6):0,fuel:false,grupo:'opcional'},
]
const precisaValorDhl=(onDhl('seguro')&&((!!seguroPctDhl.trim()&&(!validoNumDhl(seguroPctDhl)||num(seguroPctDhl)>100))||(!!seguroMinDhl.trim()&&!validoNumDhl(seguroMinDhl))))||(impDhl&&onDhl('ed')&&!!edDhl.trim()&&!validoNumDhl(edDhl))||(onDhl('gogreen')&&!validoNumDhl(gogreenDhl))||(onDhl('risco')&&novoDhl&&!validoNumDhl(riscoDhl))||(onDhl('seguro')&&(!validoNumDhl(valorSeguradoDhl)||num(valorSeguradoDhl)<=0))||(onDhl('dtp')&&!validoNumDhl(tributosDhl))
const linhasAtivasDhl=linhasDhl.filter(x=>x.valor>0)
const totaisDhl=(()=>{
 if(!tabelaEfetiva||!zonaDhl||!pesosValidosDhl||taxado<=0||taxado>3000||origem.countryCode===destino.countryCode||(origem.countryCode==='BR')===(destino.countryCode==='BR'))return null
 const descontoOk=!usandoPublica||(validoNumDhl(descontoPublico)&&num(descontoPublico)<100)
 try{
 const f=freteTabelaDhl(tabelaEfetiva,impDhl?'IMP':'EXP',zonaDhl,taxado,documento)
 const desconto=usandoPublica&&descontoOk?roundDhl(f.frete*num(descontoPublico)/100):0
 const frete=roundDhl(f.frete-desconto)
 const temFuel=validoNumDhl(combustivelDhl)&&num(combustivelDhl)<=100&&(modoCombustivel==='MANUAL'||!!fuelOficial&&fuelOficial.dataColeta===data&&!fuelLoading)
 const adicionaisValidos=validoNumDhl(adicionaisFuelDhl)&&validoNumDhl(adicionaisSemFuelDhl)
 const taxa=roundDhl(linhasAtivasDhl.filter(x=>x.grupo==='taxa').reduce((a,x)=>a+x.valor,0))
 const opcional=roundDhl(linhasAtivasDhl.filter(x=>x.grupo==='opcional').reduce((a,x)=>a+x.valor,0))
 const basesFuel=[{nome:'Frete internacional',valor:frete},...linhasAtivasDhl.filter(x=>x.fuel),{nome:'Outros adicionais elegíveis',valor:num(adicionaisFuelDhl)||0}].filter(x=>x.valor>0)
 const fuelLinhas=temFuel?basesFuel.map(x=>({nome:x.nome,valor:roundDhl(x.valor*num(combustivelDhl)/100)})):[]
 const fuel=temFuel?roundDhl(basesFuel.reduce((a,x)=>a+x.valor,0)*num(combustivelDhl)/100):0
 const ajusteFuel=roundDhl(fuel-fuelLinhas.reduce((a,x)=>a+x.valor,0))
 if(ajusteFuel!==0)fuelLinhas.push({nome:'Ajuste de arredondamento',valor:ajusteFuel})
 const adicionais=roundDhl(taxa+opcional+(num(adicionaisFuelDhl)||0)+(num(adicionaisSemFuelDhl)||0))
 return {frete,freteBruto:f.frete,desconto,peso:f.peso,taxa,opcional,fuel,fuelLinhas,adicionais,descontoOk,temFuel,total:temFuel&&adicionaisValidos&&!precisaValorDhl&&!(novoDhl&&(onDhl('sabado')||onDhl('seguranca')))?roundDhl(frete+adicionais+fuel):null}
 }catch{return null}
})()
const tTabela:Tarifa|undefined=totaisDhl?.total!=null?{id:'DHL-TABELA',transportadora:'DHL',servico:(impDhl?'IMPORT ':'')+(horaDhl==='12'?'EXPRESS 12:00':horaDhl==='9'?'EXPRESS 9:00':horaDhl==='1030'?'EXPRESS 10:30':'EXPRESS WORLDWIDE'),moeda:'USD',total:totaisDhl.total,prazo:'A confirmar',entrega:'',ambiente:usandoPublica?'tarifa pública — estimativa':'tarifário negociado estimado'}:undefined
const t=modoPreco==='TABELA'?tTabela:valido?tarifas.find(x=>x.id===selecionada):undefined
const fxValido=fxData===data
const cambioCompra=t?.transportadora==='DHL'?(fxValido?dhlFx?.valor:undefined):num(fedexFx)
const vendaCambio=fxValido&&vendaFx?vendaFx.valor*1.03:0
const custo=t&&Number.isFinite(num(extra))&&num(extra)>=0?(t.total+num(extra))*(t.moeda==='BRL'?1:(cambioCompra||0)):0
const m=num(margem)
const vendaBRL=custo>0&&m>=0&&m<100?custo/(1-m/100):0
const vendaUSD=vendaCambio>0?Math.ceil(vendaBRL/vendaCambio*100)/100:0
const valoresDisponiveis=!!t&&custo>0&&vendaUSD>0&&(t.moeda==='BRL'||!!cambioCompra&&cambioCompra>0)
const cargaPermitida=dimensoesValidasDhl&&peso<=3000&&taxado<=3000&&volumes.reduce((a,v)=>a+num(v.quantidade),0)<=100&&!volumes.some(v=>num(v.peso_kg)>(anoDhl===2026?300:1000)||Math.max(num(v.comprimento_cm),num(v.largura_cm),num(v.altura_cm))>300)
const pronto=valoresDisponiveis&&t?.ambiente!=='teste'&&(modoPreco!=='TABELA'||!!totaisDhl?.descontoOk&&demandaOk&&confirmarEstimativa&&cargaPermitida&&data>=hoje()&&Number.isFinite(num(valorMercadoria))&&num(valorMercadoria)>=0)
function validar(){
if(!origem.cityName.trim()||!destino.cityName.trim()||(origem.countryCode==='BR')===(destino.countryCode==='BR'))throw Error('Informe origem e destino internacionais, com uma das pontas no Brasil.')
if(!data||data<hoje())throw Error('Informe data de coleta não anterior a hoje.')
if(volumes.some(v=>!Number.isInteger(num(v.quantidade))||num(v.quantidade)<1||[v.peso_kg,v.comprimento_cm,v.largura_cm,v.altura_cm].some(x=>!Number.isFinite(num(x))||num(x)<=0)))throw Error('Preencha quantidade inteira, peso e dimensões de todos os volumes.')
if(volumes.reduce((a,v)=>a+num(v.quantidade),0)>100)throw Error('Limite de 100 volumes por consulta.')
if(!Number.isFinite(num(valorMercadoria))||num(valorMercadoria)<0)throw Error('Valor da mercadoria inválido.')
}
useEffect(()=>{
 let ativo=true
 const controller=new AbortController()
 setFxData('');setFxErro('');setFxLoading(true);setDhlFx(null);setVendaFx(null)
 if(!/^\d{4}-\d{2}-\d{2}$/.test(data)||!Number.isFinite(Date.parse(data))){setFxLoading(false);return}
 const atual=hoje()
 const consultarFx=async(d:string)=>{const r=await fetch('/api/cambio-bacen?data='+encodeURIComponent(d),{cache:'no-store',signal:controller.signal});const j=await r.json();if(!r.ok)throw Error(j.error||'PTAX indisponível');return j}
 const mesFechado=data.slice(0,7)<=atual.slice(0,7)
 const venda=consultarFx(atual)
 const compra=mesFechado?(data===atual?venda:consultarFx(data)):Promise.resolve(null)
 Promise.allSettled([compra,venda]).then(([a,b])=>{
  if(!ativo)return
  const c=a.status==='fulfilled'?a.value?.ptax_dhl_mes_anterior:null
  const v=b.status==='fulfilled'?b.value?.dolar_venda_dia:null
  const mesAnterior=new Date(data+'T12:00:00Z');mesAnterior.setUTCDate(1);mesAnterior.setUTCMonth(mesAnterior.getUTCMonth()-1)
  const mes=mesAnterior.toISOString().slice(0,7)
  const compraOk=c&&Number.isFinite(c.valor)&&c.valor>0&&String(c.data).startsWith(mes)
  const vendaOk=v&&Number.isFinite(v.valor)&&v.valor>0&&v.data<=atual
  setDhlFx(compraOk?c:null);setVendaFx(vendaOk?v:null);setFxData(data)
  if(!mesFechado)setFxErro('PTAX de compra definitiva ainda não publicada para o mês da coleta.')
  else if(!compraOk||!vendaOk)setFxErro('Banco Central: uma das cotações não está disponível.')
 }).catch(()=>{if(ativo)setFxErro('Não foi possível consultar a PTAX.')}).finally(()=>{if(ativo)setFxLoading(false)})
 return ()=>{ativo=false;controller.abort()}
},[data,fxRefresh])
async function consultar(manual=false){
setErros([]);setLoading(true);setTarifas([]);setSelecionada('');setAssinatura('');setModoPreco('CONSULTA')
try{
validar()
if(manual&&(!Number.isFinite(num(manualTotal))||num(manualTotal)<=0||!manualServico.trim()))throw Error('Informe serviço e valor de compra consultado.')
const p=volumes.flatMap(v=>Array.from({length:num(v.quantidade)},()=>({weight:num(v.peso_kg),length:num(v.comprimento_cm),width:num(v.largura_cm),height:num(v.altura_cm)})))
const consulta=manual?Promise.resolve({results:[{transportadora:manualCarrier,tarifas:[{id:'MANUAL',transportadora:manualCarrier,servico:manualServico,moeda:manualMoeda,total:num(manualTotal),prazo:'',entrega:'',ambiente:'manual'}],erro:''}]}):fetchAutenticado('/api/simulador-fretes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({origem,destino,data,pecas:p,documento,transportadora:carrier,valorMercadoria:num(valorMercadoria),moedaMercadoria})}).then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error||'Falha na consulta.');return j})
const [res]=await Promise.allSettled([consulta])
const msgs:string[]=[]
if(res.status==='fulfilled'){
const list:Tarifa[]=res.value.results.flatMap((r:any)=>r.tarifas||[])
setTarifas(list);setSelecionada(list[0]?.id||'');setAssinatura(assinaturaAtual)
res.value.results.forEach((r:any)=>{if(r.erro)msgs.push(r.transportadora+': '+r.erro)})
}else msgs.push(String(res.reason?.message||res.reason))
setErros(msgs)
}catch(e:any){setErros([e.message||'Falha na consulta.'])}finally{setLoading(false)}
}
function transferir(){
if(!pronto||!t)return
try{validar()}catch(e:any){setErros([e.message||'Complete a remessa.']);return}
const servico=(origem.countryCode==='BR'?'EXPORTAÇÃO ':'IMPORTAÇÃO ')+(tipo==='FORMAL'?'FORMAL':'COURIER')
const payload={versao:1,transportadora:t.transportadora,servico,origem:countryName(origem.countryCode),destino:countryName(destino.countryCode),incoterm,empresa:cliente,descricao,moeda:moedaMercadoria,valorMercadoria,volumes,transito:t.prazo&&/^\d+$/.test(t.prazo)?t.prazo+' dias':t.prazo,coleta:data,rotaOrigem:[origem.cityName,origem.stateOrProvinceCode,origem.postalCode].filter(Boolean).join(' / '),rotaDestino:[destino.cityName,destino.stateOrProvinceCode,destino.postalCode].filter(Boolean).join(' / '),servicoCarrier:t.servico,vendaUSD:vendaUSD.toFixed(2)}
try{sessionStorage.setItem('hc_simulador_cotacao_v1',JSON.stringify(payload));router.push('/admin/cotacoes/nova?simulador=1')}catch{setErros(['Não foi possível transferir os dados nesta sessão.'])}
}
return <main className="mx-auto min-h-screen max-w-[1160px] space-y-3 p-4 text-sm text-white md:p-6">
<header className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0a1527] p-4"><div className="flex items-center gap-3"><span className="rounded-md bg-[#ffcc00] px-4 py-3 text-lg font-black italic text-[#d40511]">DHL EXPRESS</span><div><h1 className="text-xl font-black">Ferramenta de cotação HC</h1><p className="text-sm text-slate-400">Simulador de fretes • Tarifário {anoDhl||'a selecionar'}</p></div></div><a href="/admin/cotacoes" className="text-sm font-semibold text-sky-300">Cotações →</a></header>
<section className={panel}><div className="mb-4 grid grid-cols-2 gap-3"><div><p className="text-slate-400">Operação</p><strong className="text-base">{impDhl?'Importação':'Exportação'}</strong></div><div><p className="text-slate-400">{impDhl?'País de origem':'País de destino'}</p><strong className="text-base">{countryName(impDhl?origem.countryCode:destino.countryCode)} — Zona {zonaDhl||'—'}</strong></div></div><div className="grid gap-3 md:grid-cols-4">
<label>Direção<select className={cx} value={impDhl?'IMP':'EXP'} onChange={e=>{if((e.target.value==='IMP')!==impDhl){setOrigem(destino);setDestino(origem)}}}><option value="IMP">Importação</option><option value="EXP">Exportação</option></select></label>
<label>Modalidade<select className={cx} value={tipo} onChange={e=>setTipo(e.target.value)}><option>COURIER</option><option>FORMAL</option></select></label>
<label>Coleta prevista<input type="date" min={hoje()} className={cx} value={data} onChange={e=>setData(e.target.value)}/></label>
<label>Incoterm<select className={cx} value={incoterm} onChange={e=>setIncoterm(e.target.value)}>{['EXW','FCA','CPT','CIP','DAP','DPU','DDP','FOB','CFR','CIF'].map(x=><option key={x}>{x}</option>)}</select></label>
<label className="flex items-center gap-2"><input type="checkbox" checked={documento} onChange={e=>setDocumento(e.target.checked)}/> Somente documentos</label>
<label>Valor mercadoria<input className={cx} inputMode="decimal" value={valorMercadoria} onChange={e=>setValorMercadoria(e.target.value)}/></label>
<label>Moeda<select className={cx} value={moedaMercadoria} onChange={e=>setMoedaMercadoria(e.target.value)}>{['USD','BRL','EUR','GBP','CNY','HKD'].map(x=><option key={x}>{x}</option>)}</select></label>
</div><p className="mt-2 text-xs text-slate-400">Formal/courier e Incoterm classificam a proposta HC; não são garantia de liberação, impostos ou modalidade aduaneira na API.</p></section>
<div className="grid gap-3 md:grid-cols-2"><EnderecoForm titulo="Origem" v={origem} set={setOrigem}/><EnderecoForm titulo="Destino" v={destino} set={setDestino}/></div>
<section className={panel}><div className="flex justify-between"><h2 className="text-lg font-black">Volumes e dimensões</h2><button className={btn} onClick={()=>setVolumes(v=>[...v,blank()])}>+ Volume</button></div>
<div className="mt-3 space-y-3">{volumes.map((v,i)=>{const dim=(num(v.comprimento_cm)||0)*(num(v.largura_cm)||0)*(num(v.altura_cm)||0)/5000;const calc=Math.ceil(Math.max(num(v.peso_kg)||0,dim)*2-1e-9)/2;return <div key={i} className="rounded-lg border border-slate-700 p-3"><div className="mb-2 flex items-center justify-between"><span className="font-semibold text-slate-300">Volume {i+1}</span><div className="flex items-center gap-3"><label className="flex items-center gap-2 text-xs">Qtd.<input aria-label={'Quantidade volume '+(i+1)} className="w-16 rounded-md border border-slate-600 bg-[#0a1527] px-2 py-1" inputMode="numeric" value={v.quantidade} onChange={e=>setVolumes(old=>old.map((x,j)=>j===i?{...x,quantidade:e.target.value}:x))}/></label><button disabled={volumes.length===1} onClick={()=>setVolumes(old=>old.filter((_,j)=>i!==j))} className="text-xs text-red-300 disabled:hidden">Remover</button></div></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{([['peso_kg','Peso kg'],['comprimento_cm','Comp. cm'],['largura_cm','Larg. cm'],['altura_cm','Alt. cm']] as const).map(([k,nome])=><label key={k} className="font-medium text-slate-300">{nome}<input aria-label={nome+' volume '+(i+1)} className={cxEdit} inputMode="decimal" value={v[k]} onChange={e=>setVolumes(old=>old.map((x,j)=>j===i?{...x,[k]:e.target.value}:x))}/></label>)}</div><div className="mt-3 flex flex-wrap gap-4">{([['naoEmpilhavel','Volume não empilhável'],['irregular','Embalagem irregular']] as const).map(([k,nome])=><label key={k} className="flex items-center gap-2"><input type="checkbox" checked={!!v[k]} onChange={e=>setVolumes(old=>old.map((x,j)=>j===i?{...x,[k]:e.target.checked}:x))}/>{nome}</label>)}</div>{volumes.length>1&&<p className="mt-2 text-xs text-slate-400">Por peça: dimensional {dim.toFixed(2)} kg • considerado {calc.toFixed(2)} kg</p>}</div>})}</div>
<div className="mt-3 grid grid-cols-3 gap-3 text-sm">{[['Peso real',peso],['Peso dimensional',cubado],['Peso taxado estimado',taxado]].map(([k,v])=><div key={String(k)} className="rounded-lg bg-slate-950 p-3"><p className="text-slate-400">{k}</p><strong>{Number(v).toFixed(2)} kg</strong></div>)}</div><p className="mt-2 text-xs text-slate-400">Divisor 5.000; soma do maior peso por peça. A transportadora pode aplicar outras regras e mínimos.</p>
</section>
<section className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700 px-4 py-3"><div><span className="font-semibold">Combustível DHL: </span><strong className="text-sky-300">{combustivelDhl?combustivelDhl.replace('.',',')+'%':'—'}</strong><span className="ml-2 text-xs text-slate-400">{fuelLoading?'Consultando...':fuelOficial?.origem==='reserva-publicada'?'Reserva publicada':modoCombustivel==='MANUAL'?'Manual':fuelOficial?'Fonte DHL':''}</span></div><span className="text-xs text-slate-400">{usandoPublica?(descontoConfigurado===null?'Tarifa pública sem desconto':'Tarifa pública com desconto'):tabelaEfetiva?'Tarifário negociado':'Sem tarifário válido'}</span></div>
{fuelErro&&<p className="text-xs text-amber-300">{fuelErro}</p>}{usandoPublica&&<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700 bg-[#0a1527] px-4 py-3"><div><p className="text-xs text-slate-400">Desconto DHL — {impDhl?'importação':'exportação'}</p><strong className="text-lg text-emerald-300">{descontoLoading?'Consultando...':descontoConfigurado!==null?descontoConfigurado.toLocaleString('pt-BR')+'%':'Não configurado'}</strong></div><span className="text-xs text-slate-400">{descontoConfigurado!==null?'Automático • condição comercial HC': 'Condição comercial pendente'}</span>{!descontoLoading&&descontoConfigurado===null&&<div className="w-full text-xs text-amber-300">{descontoErro||'Configure o desconto do ano no servidor. O valor público não é o custo negociado.'} <button type="button" onClick={()=>setDescontoRefresh(v=>v+1)} className="text-sky-300 underline">Atualizar</button></div>}</div>}<details className={panel}><summary className="cursor-pointer font-semibold text-slate-300">Configurações do tarifário e combustível</summary>
<p className="mt-1 text-xs text-slate-400">Importe o arquivo JSON privado da HC. Os preços negociados ficam na memória desta página, não no GitHub. Reimporte após recarregar. Cálculo de frete base por país, peso e vigência, sem reaplicar desconto.</p>
<div className="mt-3 grid gap-3 md:grid-cols-2">
<div className="space-y-2"><label>Tarifário privado JSON (opcional para 2026)<input type="file" accept=".json,application/json" className={cx} onChange={importarTabela}/></label><p className="text-xs text-emerald-300">{usandoPublica?'Guia público DHL 2026 carregado automaticamente':tabelaEfetiva?'Tabela negociada '+tabelaEfetiva.ano+' carregada':'Nenhuma tabela válida para a coleta'}</p>{usandoPublica&&<><a href={FONTE_DHL_PUBLICO_2026} target="_blank" rel="noreferrer" className="text-xs text-sky-300 underline">Guia público DHL 2026 — páginas 23 a 28</a><p className="text-xs text-amber-300">Referência pública com desconto carregado do servidor, não preço de conta confirmado. A tabela privada válida tem prioridade e já contém descontos.</p></>}</div>
<div className="space-y-2"><label className="block">Combustível DHL (%)<select className={cx} value={modoCombustivel} onChange={e=>{setModoCombustivel(e.target.value as 'AUTO'|'MANUAL');setCombustivelDhl('');setFuelOficial(null);setFuelErro('');setAssinatura('')}}><option value="AUTO">Automático — fonte DHL</option><option value="MANUAL">Manual — estimativa</option></select></label>
<input aria-label="Percentual de combustível DHL" className={cx} inputMode="decimal" readOnly={modoCombustivel==='AUTO'} placeholder={fuelLoading?'Consultando DHL...':'Percentual'} value={combustivelDhl} onChange={e=>setCombustivelDhl(e.target.value)}/>
{modoCombustivel==='AUTO'?<><button type="button" className="text-xs font-bold text-sky-300 disabled:opacity-50" disabled={fuelLoading} onClick={()=>{setAssinatura('');setFuelRefresh(v=>v+1)}}>Atualizar combustível DHL</button>{fuelOficial&&fuelOficial.dataColeta===data&&<p className="text-xs text-emerald-300">Vigência: {fuelOficial.inicio.split('-').reverse().join('/')} a {fuelOficial.fim.split('-').reverse().join('/')} • {fuelOficial.origem==='reserva-publicada'?'reserva publicada, não ao vivo':'fonte oficial'}</p>}{fuelErro&&<p className="text-xs text-amber-300">{fuelErro}</p>}</>:<p className="text-xs text-amber-300">Percentual manual: estimativa, não confirmado na fonte.</p>}
<a href="https://mydhl.express.dhl/br/pt/ship/surcharges.html#/fuel_surcharge" target="_blank" rel="noreferrer" className="block text-xs text-sky-300 underline">Fonte oficial DHL Brasil</a></div>
<label>Adicionais sujeitos a combustível (USD)<input className={cx} inputMode="decimal" value={adicionaisFuelDhl} onChange={e=>setAdicionaisFuelDhl(e.target.value)}/></label>
<label>Adicionais não sujeitos a combustível (USD)<input className={cx} inputMode="decimal" value={adicionaisSemFuelDhl} onChange={e=>setAdicionaisSemFuelDhl(e.target.value)}/></label>
</div><p className="mt-2 text-xs text-slate-400">Combustível consultado automaticamente pela data de coleta (ou informado manualmente), sobre frete + adicionais elegíveis. Confirme CEP/área remota, seguro, ED, impostos e demais serviços. Não valida disponibilidade nem prazo.</p>
</details>
<div className="grid items-start gap-3 md:grid-cols-2">
<div className="space-y-3">
{(['taxa','opcional'] as const).map(grupo=><div key={grupo} className={panel}><h3 className="mb-2 text-base font-bold">{grupo==='taxa'?'Sobretaxas':'Serviços opcionais'}</h3><table className="w-full text-sm"><thead><tr className="text-xs text-slate-400"><th className="p-2 text-left">Serviço</th><th className="p-2">Aplicar</th><th className="p-2 text-right">USD</th></tr></thead><tbody>{linhasDhl.filter(x=>x.grupo===grupo).map(x=><tr key={x.id} className="border-t border-blue-950"><td className="p-2">{x.nome}{x.nota&&<p className="text-xs text-slate-400">{x.nota}</p>}{x.id==='demanda'&&<div className="mt-1"><input aria-label="Demanda USD por kg" className={cxEdit} placeholder={demandaValidada?'0,30 (automático)':'USD/kg (0 se não incidir)'} value={demandaManualAtual} onChange={e=>{setDemandaRota(chaveDemanda);setDemandaManual(e.target.value)}}/><a href="https://mydhl.express.dhl/br/pt/ship/surcharges/demand-surcharge.html" target="_blank" rel="noreferrer" className="text-xs text-sky-300 underline">Fonte DHL</a></div>}{x.id==='gogreen'&&onDhl(x.id)&&<input className={cxEdit} placeholder="USD/kg" value={gogreenDhl} onChange={e=>setGogreenDhl(e.target.value)}/>}{x.id==='risco'&&novoDhl&&onDhl(x.id)&&<input className={cxEdit} placeholder="Valor USD confirmado" value={riscoDhl} onChange={e=>setRiscoDhl(e.target.value)}/>}{x.id==='seguro'&&onDhl(x.id)&&<div className="mt-2 grid gap-2"><input aria-label="Valor segurado USD" className={cxEdit} placeholder="Valor segurado USD" value={valorSeguradoDhl} onChange={e=>setValorSeguradoDhl(e.target.value)}/><input aria-label="Percentual seguro" className={cxEdit} placeholder="Percentual contratado (padrão público 1%)" value={seguroPctDhl} onChange={e=>setSeguroPctDhl(e.target.value)}/><input aria-label="Mínimo seguro USD" className={cxEdit} placeholder={'Mínimo contratado (padrão público '+(novoDhl?'16,50':'16,00')+')'} value={seguroMinDhl} onChange={e=>setSeguroMinDhl(e.target.value)}/></div>}{x.id==='ed'&&onDhl(x.id)&&<input aria-label="Custo ED" className={cxEdit} placeholder="Custo contratado USD (padrão 60)" value={edDhl} onChange={e=>setEdDhl(e.target.value)}/>}{x.id==='dtp'&&onDhl(x.id)&&<input className={cxEdit} placeholder="Tributos USD" value={tributosDhl} onChange={e=>setTributosDhl(e.target.value)}/>}</td><td className="p-2 text-center">{x.id==='hora'?<select className={cxEdit} value={horaDhl} onChange={e=>setHoraDhl(e.target.value)}><option value="normal">Não</option><option value="9">09:00</option>{!impDhl&&<option value="1030">10:30</option>}<option value="12">12:00</option></select>:x.auto?<span className="text-xs text-sky-300">Auto</span>:<input aria-label={x.nome} type="checkbox" checked={onDhl(x.id)} onChange={e=>setServicosDhl(old=>({...old,[x.id]:e.target.checked}))}/>}</td><td className="p-2 text-right font-semibold">{usdDhl(x.valor)}</td></tr>)}</tbody></table></div>)}
<p className="text-xs text-amber-300">Tarifas 2026 públicas; manuseio por peça estimado conforme a lógica da planilha de 2025 (confirmar unidade faturada). Em 2027, regras atualizadas. ED e demais taxas de chegada podem ter câmbio próprio. GoGreen e risco exigem confirmação quando necessário.</p>
</div>
<div className="self-start rounded-xl border border-slate-700/80 bg-[#0a1527] p-4 md:sticky md:top-4">
<h3 className="text-base font-bold text-white">Composição do preço</h3>
<p className="my-2 text-sm text-slate-400">{impDhl?'Importação':'Exportação'} • Zona {zonaDhl||'—'} • {anoDhl||'Sem tabela'}</p>
<div className="space-y-2 text-sm">{[['Frete internacional bruto',totaisDhl?.freteBruto],['Desconto aplicado',totaisDhl?-totaisDhl.desconto:undefined],['Frete líquido',totaisDhl?.frete],['Combustível',totaisDhl?.temFuel?totaisDhl.fuel:undefined]].map(([k,v])=><div key={String(k)} className="flex justify-between border-b border-blue-950 pb-2"><strong>{k}</strong><strong>{typeof v==='number'?usdDhl(v):'—'}</strong></div>)}
{totaisDhl?.fuelLinhas.map(x=><div key={x.nome} className="flex justify-between pl-3 text-xs text-slate-400"><span>+ Sobre {x.nome}</span><span>{usdDhl(x.valor)}</span></div>)}
{[['Sobretaxas',totaisDhl?.taxa],['Serviços opcionais',totaisDhl?.opcional],['Outros adicionais',validoNumDhl(adicionaisFuelDhl)&&validoNumDhl(adicionaisSemFuelDhl)?num(adicionaisFuelDhl)+num(adicionaisSemFuelDhl):undefined]].map(([k,v])=><div key={String(k)} className="flex justify-between border-b border-blue-950 py-2"><span>{k}</span><strong>{typeof v==='number'?usdDhl(v):'—'}</strong></div>)}</div>
<div className="mt-4 border-t border-slate-700 pt-4"><p className="text-sm font-medium text-slate-300">{usandoPublica&&descontoConfigurado===null?'TOTAL PÚBLICO — SEM DESCONTO':demandaOk?'TOTAL DE COMPRA ESTIMADO':'TOTAL PARCIAL — DEMANDA A CONFIRMAR'}</p><p className="text-3xl font-black text-emerald-300">{totaisDhl?.total!=null?usdDhl(totaisDhl.total):'—'}</p>{dhlFx&&fxValido&&totaisDhl?.total!=null&&<p className="text-sm">{br(totaisDhl.total*dhlFx.valor)} • PTAX da coleta</p>}</div>
<p className="mt-3 text-xs text-slate-400">Atualização instantânea ao preencher os campos. Não representa preço confirmado via API.</p>{precisaValorDhl&&<p className="text-xs text-amber-300">Preencha os valores dos serviços selecionados.</p>}
</div></div>
{modoPreco==='CONSULTA'&&<button className={btn} onClick={()=>{setModoPreco('TABELA');setErros([])}}>Usar cálculo automático DHL</button>}
{totaisDhl&&!dimensoesValidasDhl&&<p className="text-xs text-amber-300">Estimativa pelo peso informado. Complete as dimensões antes de transferir.</p>}
{totaisDhl&&!demandaOk&&<p className="text-xs text-amber-300">Sobretaxa de demanda não confirmada para esta rota/data; total parcial. Informe a taxa antes de transferir.</p>}{totaisDhl&&!totaisDhl.descontoOk&&<p className="text-xs text-amber-300">Preço público sem desconto configurado. A transferência está bloqueada até a condição comercial ser carregada.</p>}
{totaisDhl?.total!=null&&!dhlFx&&!fxLoading&&<label className="block text-xs">PTAX provisória para simulação (não autoriza emissão)<input className={cx} value={ptaxProvisoria} onChange={e=>setPtaxProvisoria(e.target.value)} inputMode="decimal"/>{num(ptaxProvisoria)>0&&Number.isFinite(num(ptaxProvisoria))&&<strong className="mt-1 block">{br(totaisDhl.total*num(ptaxProvisoria))} • câmbio provisório</strong>}</label>}
</section>
<details className={panel}><summary className="cursor-pointer font-semibold text-slate-300">Consulta via API DHL / FedEx (opcional)</summary><div className="mt-3 grid gap-3 md:grid-cols-2"><label>Transportadora<select className={cx} value={carrier} onChange={e=>setCarrier(e.target.value)}><option value="AMBAS">DHL e FedEx</option><option>DHL</option><option value="FEDEX">FedEx</option></select></label>
<div className="self-end"><button disabled={loading} className={btn} onClick={()=>consultar()}>{loading?'Consultando...':'Consultar tarifas das contas'}</button></div></div></details>
<details className={panel}><summary className="cursor-pointer font-bold">Alternativa: importar valor consultado no site (manual)</summary><div className="mt-3 grid gap-3 md:grid-cols-4"><label>Transportadora<select className={cx} value={manualCarrier} onChange={e=>setManualCarrier(e.target.value)}><option>DHL</option><option value="FEDEX">FedEx</option></select></label><label>Serviço<input className={cx} value={manualServico} onChange={e=>setManualServico(e.target.value)}/></label><label>Compra total<input className={cx} inputMode="decimal" value={manualTotal} onChange={e=>setManualTotal(e.target.value)}/></label><label>Moeda<select className={cx} value={manualMoeda} onChange={e=>setManualMoeda(e.target.value)}><option>USD</option><option>BRL</option></select></label></div><button className={btn+' mt-3'} disabled={loading} onClick={()=>consultar(true)}>Usar valor informado</button></details>
{erros.map((e,i)=><p key={i} className="rounded-lg border border-amber-700 bg-amber-950/40 p-3 text-sm text-amber-200">{e}</p>)}
{modoPreco==='CONSULTA'&&!valido&&tarifas.length>0&&<p className="text-amber-300">Dados da remessa alterados. Consulte novamente antes de transferir.</p>}
{modoPreco==='CONSULTA'&&valido&&tarifas.length>0&&<section className={panel}><h2 className="mb-3 text-lg font-black">Serviços e preços retornados</h2><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{tarifas.map(x=><button key={x.id} onClick={()=>{setSelecionada(x.id);setExtra('0')}} className={'rounded-xl border p-4 text-left '+(selecionada===x.id?'border-sky-400 bg-blue-950':'border-slate-700 bg-slate-950')}><p className="text-xs font-bold text-sky-300">{x.transportadora} • {x.ambiente}</p><p className="font-bold">{x.servico}</p><p className="text-2xl font-black">{br(x.total,x.moeda)}</p><p className="text-xs text-slate-400">{x.prazo} {x.entrega}</p></button>)}</div><p className="mt-3 text-xs text-amber-300">Valores estimados de transporte. Impostos, seguro, taxas de liberação e adicionais não retornados precisam ser conferidos. Não há reserva/coleta automática.</p></section>}
<section className={panel}><h2 className="mb-4 text-lg font-black">Câmbio e formação do preço</h2><div className="grid gap-3 md:grid-cols-3"><div className="rounded-xl bg-slate-950 p-3"><p className="text-xs text-slate-400">DHL • PTAX venda mês anterior à coleta</p><strong>{fxLoading?'Consultando...':fxValido&&dhlFx?'R$ '+dhlFx.valor.toFixed(4):'Não disponível'}</strong><p className="text-xs">{dhlFx?.data}</p></div><div className="rounded-xl bg-slate-950 p-3"><p className="text-xs text-slate-400">Venda HC • PTAX atual + 3%</p><strong>{fxLoading?'Consultando...':fxValido&&vendaFx?'R$ '+vendaCambio.toFixed(4):'Não disponível'}</strong><p className="text-xs">{vendaFx?.data}</p></div>{(carrier!=='DHL'||t?.transportadora==='FEDEX')&&<label>Câmbio de compra FedEx (se USD)<input className={cx} inputMode="decimal" placeholder="Conforme cobrança FedEx" value={fedexFx} onChange={e=>setFedexFx(e.target.value)}/></label>}</div>
{fxErro&&<p className="mt-2 text-xs text-amber-300">{fxErro} <button onClick={()=>setFxRefresh(v=>v+1)} className="text-sky-300 underline">Atualizar PTAX</button></p>}
<div className="mt-4 grid gap-3 md:grid-cols-2"><label>Custos adicionais não incluídos ({t?.moeda||'USD'})<input className={cx} inputMode="decimal" value={extra} onChange={e=>setExtra(e.target.value)}/></label><label>Margem sobre venda (%)<input className={cx} inputMode="decimal" value={margem} onChange={e=>setMargem(e.target.value)}/></label></div>
<div className="mt-4 grid gap-3 md:grid-cols-3">{[['Compra em BRL',custo],['Venda sugerida em BRL',vendaBRL],['Profit estimado em BRL',vendaBRL-custo]].map(([k,v])=><div key={String(k)} className="rounded-xl bg-slate-950 p-4"><p className="text-xs text-slate-400">{k}</p><strong className="text-xl text-emerald-300">{valoresDisponiveis?br(Number(v)):'—'}</strong></div>)}</div><p className="mt-3 text-xs text-slate-400">Se o valor de compra já vier em BRL, não convertemos novamente. A margem de 20% é sugestão editável, não regra da HC. Profit antes de custos ainda não informados. Venda calculada em USD: {valoresDisponiveis?br(vendaUSD,'USD'):'—'}.</p></section>
<section className={panel}><h2 className="mb-3 text-lg font-black">Transformar em cotação HC</h2><div className="grid gap-3 md:grid-cols-2"><label>Cliente (opcional)<input className={cx} value={cliente} onChange={e=>setCliente(e.target.value)}/></label><label>Mercadoria (opcional)<input className={cx} value={descricao} onChange={e=>setDescricao(e.target.value)}/></label></div><p className="my-3 text-xs text-slate-400">Transfere transportadora, operação, países, volumes, mercadoria, Incoterm e preço de venda. O custo interno não vai para o PDF. Seguro desativado no início para evitar duplicidade; revise os encargos e complete os dados antes de salvar.</p>{modoPreco==='TABELA'&&totaisDhl?.total!=null&&<label className="mb-3 flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={confirmarEstimativa} onChange={e=>setConfirmarEstimativa(e.target.checked)}/> Conferi desconto, combustível e serviços para transferir a estimativa.</label>}<button className={btn} disabled={!pronto||loading} onClick={transferir}>Transformar em cotação →</button></section>
</main>
}
