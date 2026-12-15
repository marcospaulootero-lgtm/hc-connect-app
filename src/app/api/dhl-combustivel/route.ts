import { NextResponse } from 'next/server'
import { exigirAdmin } from '@/lib/authServidor'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const FONTE = 'https://mydhl.express.dhl/br/pt/ship/surcharges.html'
const MESES = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro']
const MESES_EN = ['january','february','march','april','may','june','july','august','september','october','november','december']
function texto(s: string) {
 return s.replace(/<[^>]+>/g,' ')
 .replace(/&#(x[0-9a-f]+|\d+);/gi,(_,v:string)=>{const n=v[0].toLowerCase()==='x'?parseInt(v.slice(1),16):Number(v);return n>=0&&n<=0x10ffff?String.fromCodePoint(n):' '})
 .replace(/&nbsp;|&ensp;|&emsp;|&thinsp;/gi,' ')
 .replace(/&ndash;|&mdash;|[–—−]/gi,'-')
 .replace(/&ccedil;/gi,'ç').replace(/&atilde;/gi,'ã').replace(/&eacute;/gi,'é').replace(/&iacute;/gi,'í').replace(/&oacute;/gi,'ó')
 .normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[\u200b-\u200d\ufeff]/g,'').replace(/\s+/g,' ').trim().toLowerCase()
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
type Taxa = {inicio:string;fim:string;percentual:number}
function extrair(html:string):Taxa[] {
 const safe=html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ')
 // Normalizar o documento inteiro preserva datas e percentuais em células/divs separados.
 const plano=texto(safe)
 const inicio=/servicos?\s+time\s+definite\s+internacionais|international\s+time\s+definite\s+services/g
 const fim=/mais\s+sobre\s+time\s+definite\s+internacionais|more\s+about\s+international\s+time\s+definite|servicos?\s+domesticos?\s+time\s+definite|domestic\s+time\s+definite|dhl\s+indice\s+do\s+combustivel\s+de\s+aviacao|dhl\s+jet\s+fuel\s+index/
 const taxas=new Map<string,Taxa>()
 for(const h of plano.matchAll(inicio)){
  const depois=plano.slice((h.index??0)+h[0].length)
  const limite=depois.search(fim)
  const secao=depois.slice(0,limite>=0?limite:12000)
  const rows=secao.matchAll(/([a-z]+\s+\d{1,2}\s*-\s*(?:[a-z]+\s+)?\d{1,2},?\s+\d{4})\s*(?:\|\s*)?(\d{1,3}(?:[.,]\d{1,2})?)\s*%/g)
  for(const m of rows){
   const p=periodo(m[1]),percentual=Number(m[2].replace(',','.'))
   if(!p||!Number.isFinite(percentual)||percentual<0||percentual>100)continue
   const old=taxas.get(p.inicio)
   if(old&&old.percentual!==percentual)throw Error('Percentuais conflitantes na fonte DHL.')
   taxas.set(p.inicio,{...p,percentual})
  }
 }
 return [...taxas.values()].sort((a,b)=>a.inicio.localeCompare(b.inicio))
}
// Reserva datada: valores públicos conferidos na página DHL Brasil em 15/12/2026.
// Nunca extrapolar para outra semana. A leitura ao vivo tem prioridade.
const RESERVA:Taxa[]=[
 {inicio:'2026-12-07',fim:'2026-12-13',percentual:34.75},
 {inicio:'2026-12-14',fim:'2026-12-20',percentual:33.25},
 {inicio:'2026-12-21',fim:'2026-12-27',percentual:31.75},
]
const FONTES=[FONTE,'https://mydhl.express.dhl/br/en/ship/surcharges.html']
export async function GET(req:Request) {
 const auth=await exigirAdmin(req);if(auth instanceof NextResponse)return auth
 const data=new URL(req.url).searchParams.get('data')||''
 if(!/^\d{4}-\d{2}-\d{2}$/.test(data)||iso(Number(data.slice(0,4)),Number(data.slice(5,7))-1,Number(data.slice(8)))!==data)return NextResponse.json({error:'Data de coleta inválida.'},{status:400})
 const falhas:string[]=[]
 let leuTabela=false
 for(const fonte of FONTES){
  try{
   const res=await fetch(fonte,{headers:{'Accept':'text/html','Accept-Language':fonte.includes('/br/en/')?'en-US,en;q=0.9':'pt-BR,pt;q=0.9','User-Agent':'Mozilla/5.0 (compatible; HC Connect; consulta de sobretaxa publica)'},next:{revalidate:1800},signal:AbortSignal.timeout(7000)})
   if(!res.ok)throw Error('HTTP '+res.status)
   const taxas=extrair(await res.text())
   if(!taxas.length)throw Error('Tabela internacional não identificada')
   leuTabela=true
   const t=taxas.find(x=>data>=x.inicio&&data<=x.fim)
   if(t)return NextResponse.json({...t,fonte,dataColeta:data,consultadoEm:new Date().toISOString(),origem:'ao-vivo'})
  }catch(e:any){falhas.push(String(e?.message||'Falha de consulta'))}
 }
 const reserva=RESERVA.find(x=>data>=x.inicio&&data<=x.fim)
 if(reserva&&!leuTabela)return NextResponse.json({...reserva,fonte:FONTE,dataColeta:data,consultadoEm:'2026-12-15',origem:'reserva-publicada',aviso:'Fonte ao vivo indisponível. Percentual da tabela oficial conferida em 15/12/2026; confirme se houve alteração.'})
 return NextResponse.json({error:leuTabela?'A DHL não disponibilizou percentual para a semana selecionada.':'Não foi possível consultar a tabela internacional DHL em português ou inglês. Nenhum percentual de outra semana foi aplicado.',fonte:FONTE,detalhes:falhas},{status:leuTabela?404:502})
}
