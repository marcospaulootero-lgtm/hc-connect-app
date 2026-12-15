import { NextResponse } from 'next/server'
import { exigirAdmin } from '@/lib/authServidor'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Endereco = { countryCode: string; postalCode: string; cityName: string; stateOrProvinceCode?: string }
type Peca = { weight: number; length: number; width: number; height: number }
type Tarifa = { id: string; transportadora: string; servico: string; moeda: string; total: number; prazo: string; entrega: string; ambiente: string }
function endereco(v: any): Endereco {
  const countryCode = String(v?.countryCode || '').toUpperCase()
  const cityName = String(v?.cityName || '').trim().slice(0,100)
  const postalCode = String(v?.postalCode || '').trim().slice(0,20)
  const stateOrProvinceCode = String(v?.stateOrProvinceCode || '').trim().toUpperCase().slice(0,3)
  if (!/^[A-Z]{2}$/.test(countryCode) || !cityName) throw new Error('Informe país e cidade da origem e do destino.')
  return { countryCode, cityName, postalCode, ...(stateOrProvinceCode ? { stateOrProvinceCode } : {}) }
}
function pecas(v: any): Peca[] {
  if (!Array.isArray(v) || !v.length || v.length > 100) throw new Error('Informe entre 1 e 100 volumes.')
  return v.map(p => {
    const item = {weight:Number(p.weight),length:Number(p.length),width:Number(p.width),height:Number(p.height)}
    if (Object.values(item).some(n=>!Number.isFinite(n)||n<=0||n>3000)) throw new Error('Peso e dimensões inválidos.')
    return item
  })
}
async function jsonFetch(url: string, init: RequestInit) {
  const res = await fetch(url, { ...init, cache:'no-store', signal:AbortSignal.timeout(20000) })
  if (!res.ok) throw new Error('Transportadora retornou HTTP '+res.status+'. Confira os dados, credenciais e habilitação da conta.')
  return res.json()
}
const positivo = (n: any) => Number.isFinite(Number(n)) && Number(n)>0
function fedexEndereco(e: Endereco) {
  return { countryCode:e.countryCode, city:e.cityName, ...(e.postalCode?{postalCode:e.postalCode}:{}), ...(e.stateOrProvinceCode?{stateOrProvinceCode:e.stateOrProvinceCode}:{}) }
}
async function dhl(o:Endereco,d:Endereco,p:Peca[],data:string,documento:boolean): Promise<Tarifa[]> {
  const key=process.env.DHL_API_KEY, secret=process.env.DHL_API_SECRET
  const account=(o.countryCode==='BR'?process.env.DHL_ACCOUNT_EXPORT:process.env.DHL_ACCOUNT_IMPORT)||process.env.DHL_ACCOUNT_NUMBER
  if (!key||!secret||!account) throw new Error('DHL: configure as credenciais MyDHL e a conta de importação/exportação na Vercel.')
  const sandbox=process.env.DHL_API_SANDBOX==='true'
  const base=sandbox?'https://express.api.dhl.com/mydhlapi/test':'https://express.api.dhl.com/mydhlapi'
  const j=await jsonFetch(base+'/rates',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64'),'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({
    customerDetails:{shipperDetails:o,receiverDetails:d},
    accounts:[{typeCode:o.countryCode==='BR'?'shipper':'payer',number:account}],
    plannedShippingDateAndTime:data+'T12:00:00GMT+00:00',unitOfMeasurement:'metric',
    isCustomsDeclarable:!documento,requestAllValueAddedServices:false,returnStandardProductsOnly:false,
    packages:p.map(x=>({weight:x.weight,dimensions:{length:x.length,width:x.width,height:x.height}}))
  })})
  return (Array.isArray(j.products)?j.products:[]).flatMap((v:any,i:number)=>{
    const preços=Array.isArray(v.totalPrice)?v.totalPrice:[]
    // Não aplicar desconto uma segunda vez; usar somente total devolvido pela conta.
    const usd=preços.find((x:any)=>x.priceCurrency==='USD'&&positivo(x.price))
    const f=usd||preços.find((x:any)=>x.currencyType==='BILLC'&&positivo(x.price))
    if(!f||!['USD','BRL'].includes(f.priceCurrency))return []
    return [{id:'DHL-'+i,transportadora:'DHL',servico:String(v.productName||v.productCode||'DHL Express'),moeda:f.priceCurrency,total:Number(f.price),prazo:String(v.deliveryCapabilities?.totalTransitDays??''),entrega:String(v.deliveryCapabilities?.estimatedDeliveryDateAndTime||''),ambiente:sandbox?'teste':'produção'}]
  })
}
async function fedex(o:Endereco,d:Endereco,p:Peca[],data:string,documento:boolean,valor:number,moeda:string): Promise<Tarifa[]> {
  const key=process.env.FEDEX_CLIENT_ID, secret=process.env.FEDEX_CLIENT_SECRET, account=process.env.FEDEX_ACCOUNT_NUMBER
  if(!key||!secret||!account)throw new Error('FedEx: configure Client ID, Client Secret e conta na Vercel.')
  const sandbox=process.env.FEDEX_API_SANDBOX==='true',base=sandbox?'https://apis-sandbox.fedex.com':'https://apis.fedex.com'
  const auth=await jsonFetch(base+'/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:key,client_secret:secret})})
  if(!auth.access_token)throw new Error('FedEx não retornou token de acesso.')
  const j=await jsonFetch(base+'/rate/v1/rates/quotes',{method:'POST',headers:{Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json','X-locale':'pt_BR'},body:JSON.stringify({
    accountNumber:{value:account},rateRequestControlParameters:{returnTransitTimes:true},
    requestedShipment:{shipper:{address:fedexEndereco(o)},recipient:{address:fedexEndereco(d)},shipDateStamp:data,pickupType:'USE_SCHEDULED_PICKUP',packagingType:'YOUR_PACKAGING',rateRequestType:['ACCOUNT'],preferredCurrency:'USD',totalPackageCount:p.length,
    ...(documento?{}:valor>0?{customsClearanceDetail:{customsValue:{amount:valor,currency:moeda}}}:{}),
    requestedPackageLineItems:p.map(x=>({groupPackageCount:1,weight:{units:'KG',value:x.weight},dimensions:{units:'CM',length:Math.ceil(x.length),width:Math.ceil(x.width),height:Math.ceil(x.height)}}))}
  })})
  return (Array.isArray(j.output?.rateReplyDetails)?j.output.rateReplyDetails:[]).flatMap((v:any,i:number)=>{
    const a=(Array.isArray(v.ratedShipmentDetails)?v.ratedShipmentDetails:[]).find((x:any)=>String(x.rateType||'').includes('ACCOUNT')&&positivo(x.totalNetCharge))
    if(!a)return []
    const m=a.currency||a.shipmentRateDetail?.currency
    if(!['USD','BRL'].includes(m))return []
    return [{id:'FEDEX-'+i,transportadora:'FEDEX',servico:String(v.serviceName||v.serviceType||'FedEx'),moeda:m,total:Number(a.totalNetCharge),prazo:String(v.operationalDetail?.transitTime||''),entrega:String(v.commit?.dateDetail?.dayFormat||v.operationalDetail?.deliveryDate||''),ambiente:sandbox?'teste':'produção'}]
  })
}
export async function POST(req:Request) {
  const auth=await exigirAdmin(req); if(auth instanceof NextResponse)return auth
  try {
    const b=await req.json(),o=endereco(b.origem),d=endereco(b.destino),p=pecas(b.pecas),data=String(b.data||'')
    const hoje=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})
    if(!/^\d{4}-\d{2}-\d{2}$/.test(data)||!Number.isFinite(Date.parse(data))||data<hoje)throw new Error('Informe uma data de coleta válida, não anterior a hoje.')
    if((o.countryCode==='BR')===(d.countryCode==='BR'))throw new Error('Nesta versão, informe uma rota internacional com origem ou destino no Brasil.')
    const valor=Number(b.valorMercadoria||0),moeda=String(b.moedaMercadoria||'USD')
    if(!Number.isFinite(valor)||valor<0||!/^[A-Z]{3}$/.test(moeda))throw new Error('Valor da mercadoria inválido.')
    const carriers=['DHL','FEDEX'].filter(c=>b.transportadora==='AMBAS'||b.transportadora===c)
    if(!carriers.length)throw new Error('Selecione uma transportadora.')
    const results=await Promise.all(carriers.map(async c=>{
      try {
        const tarifas=c==='DHL'?await dhl(o,d,p,data,!!b.documento):await fedex(o,d,p,data,!!b.documento,valor,moeda)
        return {transportadora:c,tarifas,erro:tarifas.length?'':'Nenhuma tarifa de conta em USD ou BRL retornada.'}
      }catch(e:any){return {transportadora:c,tarifas:[],erro:String(e?.message||'Falha na consulta.').slice(0,220)}}
    }))
    return NextResponse.json({results})
  }catch(e:any){return NextResponse.json({error:String(e?.message||'Dados inválidos.')},{status:400})}
}
