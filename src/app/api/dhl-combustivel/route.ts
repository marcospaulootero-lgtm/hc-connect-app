import { NextResponse } from 'next/server'
import { exigirAdmin } from '@/lib/authServidor'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const FONTE = 'https://mydhl.express.dhl/br/pt/ship/surcharges.html'
const MESES = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro']
const MESES_EN = ['january','february','march','april','may','june','july','august','september','october','november','december']
function texto(s: string) {
 return s.replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;|&#xA0;/gi,' ').replace(/&ndash;|&mdash;|&#8211;|&#8212;|[–—]/gi,'-').replace(/&ccedil;/gi,'ç').replace(/&atilde;/gi,'ã').replace(/\s+/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase()
}
function iso(y:number,m:number,d:number) {
 const date=new Date(Date.UTC(y,m,d))
 if(date.getUTCFullYear()!==y||date.getUTCMonth()!==m||date.getUTCDate()!==d)return ''
 return date.toISOString().slice(0,10)
}
function periodo(s:string) {
 const t=texto(s)
 const match=t.match(/^([a-z]+)\s+(\d{1,2})\s*-\s*(?:([a-z]+)\s+)?(\d{1,2}),?\s+(\d{4})$/)
 if(!match)return null
 const month=(v:string)=>{const p=MESES.indexOf(v);return p>=0?p:MESES_EN.indexOf(v)}
 const m1=month(match[1]),m2=match[3]?month(match[3]):m1,y=Number(match[5])
 if(m1<0||m2<0)return null
 const inicio=iso(y-(m1>m2?1:0),m1,Number(match[2])),fim=iso(y,m2,Number(match[4]))
 if(!inicio||!fim||(Date.parse(fim)-Date.parse(inicio))/86400000!==6)return null
 return {inicio,fim}
}
function extrair(html:string) {
 const safe=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ')
 // Delimita exclusivamente a seção Time Definite internacional; não usa índice do querosene ou tabela doméstica.
 const marker=/servi(?:ç|c|&ccedil;)os\s+time\s+definite\s+internacionais|international\s+time\s+definite\s+services/i
 // remove tags preservando delimitadores de linha para tolerar cabeçalhos divididos em elementos.
 const lines=safe.replace(/<\/(?:tr|h[1-6]|p|div|section|table)>/gi,'\n').split('\n').map(texto).filter(Boolean)
 let internacional=false
 const taxas=new Map<string,{inicio:string;fim:string;percentual:number}>()
 for(const line of lines){
  if(/servico[s]?\s+domestico[s]?\s+time\s+definite|domestic\s+time\s+definite|indice do combustivel de aviacao|jet fuel index/.test(line)){if(internacional&&taxas.size)break;internacional=false}
  if(marker.test(line))internacional=true
  if(!internacional)continue
  // Cada linha precisa conter um intervalo semanal publicado e um único percentual.
  const m=line.match(/([a-z]+\s+\d{1,2}\s*-\s*(?:[a-z]+\s+)?\d{1,2},?\s+\d{4})\s+(\d{1,3}(?:[.,]\d{1,2})?)\s*%/)
  if(!m)continue
  const p=periodo(m[1]),percentual=Number(m[2].replace(',','.'))
  if(!p||!Number.isFinite(percentual)||percentual<0||percentual>100)continue
  const key=p.inicio,anterior=taxas.get(key)
  if(anterior&&anterior.percentual!==percentual)throw Error('Percentuais conflitantes na fonte DHL.')
  taxas.set(key,{...p,percentual})
 }
 return [...taxas.values()].sort((a,b)=>a.inicio.localeCompare(b.inicio))
}
export async function GET(req:Request) {
 const auth=await exigirAdmin(req);if(auth instanceof NextResponse)return auth
 const data=new URL(req.url).searchParams.get('data')||''
 if(!/^\d{4}-\d{2}-\d{2}$/.test(data)||iso(Number(data.slice(0,4)),Number(data.slice(5,7))-1,Number(data.slice(8)))!==data)return NextResponse.json({error:'Data de coleta inválida.'},{status:400})
 try{
  const res=await fetch(FONTE,{headers:{'Accept':'text/html','Accept-Language':'pt-BR,pt;q=0.9','User-Agent':'HC Connect/1.0 (consulta de sobretaxa publica)'},next:{revalidate:1800},signal:AbortSignal.timeout(12000)})
  if(!res.ok)throw Error('Fonte DHL indisponível (HTTP '+res.status+').')
  const taxas=extrair(await res.text())
  if(!taxas.length)throw Error('Não foi possível identificar a tabela internacional da DHL.')
  const t=taxas.find(x=>data>=x.inicio&&data<=x.fim)
  if(!t)return NextResponse.json({error:'A DHL ainda não publicou (ou não disponibiliza) o percentual para a data selecionada. Não foi aplicado percentual de outra semana.',fonte:FONTE},{status:404})
  return NextResponse.json({...t,fonte:FONTE,dataColeta:data,consultadoEm:new Date().toISOString()})
 }catch(e:any){return NextResponse.json({error:String(e?.message||'Falha na consulta de combustível DHL.'),fonte:FONTE},{status:502})}
}
