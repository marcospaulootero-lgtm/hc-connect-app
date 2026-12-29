-- Fechamento gerencial anual: snapshot imutável, separado de lançamentos e do caixa bancário.
create table public.financeiro_fechamentos_anuais (
  ano integer primary key check (ano between 2022 and 2100),
  data_referencia date not null check (data_referencia=make_date(ano,12,31)),
  registrado_em timestamptz not null default now(),
  registrado_por uuid not null default auth.uid(),
  dados jsonb not null check (jsonb_typeof(dados)='object')
);
alter table public.financeiro_fechamentos_anuais enable row level security;
revoke all on table public.financeiro_fechamentos_anuais from public, anon, authenticated;
grant select, insert on table public.financeiro_fechamentos_anuais to authenticated;
create policy fechamento_anual_admin_leitura on public.financeiro_fechamentos_anuais for select to authenticated
using (exists(select 1 from public.perfis p where p.id=(select auth.uid()) and p.ativo is true and lower(p.tipo_acesso)='admin'));
create policy fechamento_anual_admin_registro on public.financeiro_fechamentos_anuais for insert to authenticated
with check (registrado_por=(select auth.uid()) and data_referencia <= (now() at time zone 'America/Sao_Paulo')::date and
  exists(select 1 from public.perfis p where p.id=(select auth.uid()) and p.ativo is true and lower(p.tipo_acesso)='admin'));

create function public.hc_posicao_virada_caixa(p_ano integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  inicio date;
  fim date;
  corte date;
  resultado jsonb;
begin
  if not exists(select 1 from public.perfis p where p.id=(select auth.uid()) and p.ativo is true and lower(p.tipo_acesso)='admin') then
    raise exception 'Acesso restrito à administração' using errcode='42501';
  end if;
  if p_ano is null or p_ano<2022 or p_ano>extract(year from hoje)::integer then
    raise exception 'Ano inválido';
  end if;
  inicio := make_date(p_ano,1,1);
  fim := make_date(p_ano,12,31);
  corte := least(hoje,fim);
  with
  processos as (
    select *, coalesce(valor_cobranca,0)-coalesce(valor_compra,0)-coalesce(doc_dta,0)-coalesce(debito_terceiro,0) as lucro,
      upper(trim(coalesce(status,'')||' '||coalesce(status_caixa,''))) as situacao_completa
    from public.financeiro_embarques
  ),
  pagos_ano as (
    select * from processos where recebimento between inicio and corte
  ),
  apuracao as (
    select coalesce(sum(lucro) filter(where coalesce(valor_compra,0)>0),0) profit,
      count(*) filter(where coalesce(valor_compra,0)<=0) sem_custo,
      coalesce(sum(valor_cobranca) filter(where coalesce(valor_compra,0)<=0),0) receita_sem_custo
    from pagos_ano
  ),
  movimentos as (
    select *,
      upper(trim(coalesce(status,''))) situacao_norm,
      coalesce(data_pagamento,case when mes_referencia ~ '^[12][0-9]{3}-(0[1-9]|1[0-2])$'
        then ((mes_referencia||'-01')::date+interval '1 month -1 day')::date end) pagamento_competencia,
      (tipo='FUNDO_CAIXA_ENTRADA' and (upper(coalesce(categoria,'')||' '||coalesce(descricao,'')) ~ 'FECHAMENTO MENSAL|RESERVA 50')) eh_reserva
    from public.financeiro_movimentacoes
  ),
  mov_ano as (
    select
      coalesce(sum(abs(coalesce(valor,0))) filter(where tipo in ('DESPESA','PAGAMENTO_EMPRESTIMO')),0) despesas,
      coalesce(sum(abs(coalesce(valor,0))) filter(where tipo in ('RETIRADA_SOCIO','PAGAMENTO_SOCIO','REEMBOLSO_SOCIO')),0) retiradas
    from movimentos where (situacao_norm='PAGO' or data_pagamento is not null)
      and impacta_resultado is distinct from false and pagamento_competencia between inicio and corte
  ),
  bancos as (
    select count(*) qtd, coalesce(sum(saldo_atual),0) saldo, min(data_referencia) referencia,
      count(*) filter(where data_referencia is distinct from hoje or saldo_atual is null) desatualizados,
      count(*) filter(where data_referencia is distinct from fim or saldo_atual is null) fora_fechamento,
      coalesce(jsonb_agg(jsonb_build_object('id',id,'banco',banco,'conta',nome_conta,'saldo',saldo_atual,'data',data_referencia)
        order by banco,nome_conta),'[]'::jsonb) contas
    from public.financeiro_contas_bancarias where ativo is true
  ),
  recebiveis as (
    select id,cliente,awb,fatura,vencimento_cobranca,coalesce(valor_cobranca,0) valor,
      lucro, coalesce(valor_compra,0)>0 com_custo,
      situacao_completa ~ 'CONTEST' contestado
    from processos where recebimento is null and situacao_completa !~ 'CANCEL|EXCLU|ESTORN'
      and coalesce(valor_cobranca,0)>0
  ),
  recebiveis_resumo as (
    select coalesce(sum(valor) filter(where not contestado),0) total,
      coalesce(sum(valor) filter(where not contestado and vencimento_cobranca<hoje),0) vencido,
      coalesce(sum(valor) filter(where contestado),0) contestado,
      coalesce(sum(lucro) filter(where not contestado and com_custo),0) profit_potencial,
      count(*) filter(where not contestado and not com_custo) sem_custo,
      coalesce(jsonb_agg(jsonb_build_object('cliente',cliente,'awb',awb,'fatura',fatura,'vencimento',vencimento_cobranca,'valor',valor,'contestacao',contestado)
        order by vencimento_cobranca nulls last,cliente),'[]'::jsonb) itens
    from recebiveis
  ),
  faturas_pendentes as (
    select id,transportadora,numero_fatura,vencimento,
      upper(trim(coalesce(nullif(moeda,''),'BRL'))) moeda,
      greatest(0,coalesce(saldo,coalesce(total,0)-coalesce(pago_ajustado,0))) valor,
      upper(coalesce(situacao,'')) ~ 'CONTEST' contestada
    from public.faturas_transportadoras where data_pagamento is null
      and upper(coalesce(situacao,'')) !~ 'CANCEL|(^|[^A-Z])(PAGO|PAGA|BAIXADO|BAIXADA|LIQUIDADO|LIQUIDADA)([^A-Z]|$)'
  ),
  faturas_resumo as (
    select coalesce(sum(valor) filter(where moeda in ('BRL','R$','REAL','REAIS')),0) total,
      count(*) filter(where valor>0 and moeda not in ('BRL','R$','REAL','REAIS')) outras_moedas,
      coalesce(jsonb_agg(jsonb_build_object('categoria','Transportadora','descricao',transportadora||' · '||coalesce(numero_fatura,''),'vencimento',vencimento,'valor',valor,'moeda',moeda,'contestada',contestada)
        order by vencimento nulls last,transportadora) filter(where valor>0),'[]'::jsonb) itens
    from faturas_pendentes
  ),
  terceiros_pendentes as (
    select id,cliente,awb,coalesce(nullif(parceiro,''),nullif(despachante,''),'Terceiro') parceiro,
      coalesce(debito_terceiro,0) valor, recebimento is null depende_recebimento, vencimento_fornecedor
    from processos where coalesce(debito_terceiro,0)>0 and pagamento_parceiro is null
      and upper(trim(coalesce(pgta_terceiros,''))) not in ('PAGO','PAGA','BAIXADO','BAIXADA','LIQUIDADO','LIQUIDADA')
      and situacao_completa !~ 'CANCEL|EXCLU|ESTORN'
  ),
  terceiros_resumo as (
    select coalesce(sum(valor),0) total, coalesce(sum(valor) filter(where depende_recebimento),0) condicionado,
      coalesce(jsonb_agg(jsonb_build_object('categoria','Terceiros','descricao',parceiro||' · '||coalesce(awb,cliente,''),'vencimento',vencimento_fornecedor,'valor',valor,'moeda','BRL','depende_recebimento',depende_recebimento)
        order by vencimento_fornecedor nulls last,parceiro),'[]'::jsonb) itens
    from terceiros_pendentes
  ),
  despesas_pendentes as (
    select id,tipo,descricao,data_vencimento,abs(coalesce(valor,0)) valor
    from movimentos where data_pagamento is null and situacao_norm not in ('PAGO','PAGA','BAIXADO','BAIXADA','LIQUIDADO','LIQUIDADA')
      and situacao_norm !~ 'CANCEL|EXCLU|ESTORN'
      and impacta_caixa is distinct from false
      and tipo in ('DESPESA','PAGAMENTO_EMPRESTIMO','RETIRADA_SOCIO','PAGAMENTO_SOCIO','REEMBOLSO_SOCIO')
  ),
  despesas_resumo as (
    select coalesce(sum(valor),0) total,
      coalesce(jsonb_agg(jsonb_build_object('categoria',case when tipo in ('RETIRADA_SOCIO','PAGAMENTO_SOCIO','REEMBOLSO_SOCIO') then 'Sócios' when tipo='PAGAMENTO_EMPRESTIMO' then 'Empréstimo' else 'Despesa' end,'descricao',descricao,'vencimento',data_vencimento,'valor',valor,'moeda','BRL')
        order by data_vencimento nulls last,descricao) filter(where valor>0),'[]'::jsonb) itens
    from despesas_pendentes
  ),
  reserva as (
    select greatest(0,coalesce(sum(coalesce(valor,0)) filter(where eh_reserva),0)-
      coalesce(sum(coalesce(valor,0)) filter(where tipo='FUNDO_CAIXA_SAIDA' and impacta_caixa is distinct from false),0)) valor
    from movimentos where (situacao_norm='PAGO' or data_pagamento is not null)
      and coalesce(data_pagamento,data_vencimento,(created_at at time zone 'America/Sao_Paulo')::date)>'2026-08-17'
      and coalesce(data_pagamento,data_vencimento,(created_at at time zone 'America/Sao_Paulo')::date)<=hoje
  ),
  conciliacao as (
    select count(*) pendencias from public.financeiro_extrato_movimentos where status='A_CONCILIAR' and (data_movimento is null or data_movimento<=hoje)
  ),
  mudancas as (
    -- Os saldos de faturas e classificações são mutáveis; não inventar uma retrospectiva depois de movimentos do novo ano.
    select case when hoje<=fim then false else
      exists(select 1 from public.financeiro_embarques where recebimento>fim or pagamento_parceiro>fim or pagamento_fornecedor>fim
        or (criado_em at time zone 'America/Sao_Paulo')::date>fim or (atualizado_em at time zone 'America/Sao_Paulo')::date>fim)
      or exists(select 1 from public.faturas_transportadoras where data_pagamento>fim or (criado_em at time zone 'America/Sao_Paulo')::date>fim or (atualizado_em at time zone 'America/Sao_Paulo')::date>fim)
      or exists(select 1 from public.financeiro_movimentacoes where data_pagamento>fim or (created_at at time zone 'America/Sao_Paulo')::date>fim or (updated_at at time zone 'America/Sao_Paulo')::date>fim)
      or exists(select 1 from public.financeiro_extrato_movimentos where data_movimento>fim)
    end houve
  )
  select jsonb_build_object(
    'ano',p_ano,'hoje',hoje,'corte_profit',corte,'data_fechamento',fim,
    'profit',a.profit,'recebido_sem_custo',a.receita_sem_custo,'processos_sem_custo',a.sem_custo,
    'despesas_pagas',m.despesas,'retiradas_pagas',m.retiradas,'resultado_operacional',a.profit-m.despesas,'resultado_apos_retiradas',a.profit-m.despesas-m.retiradas,
    'contas_bancarias',b.contas,'qtd_contas',b.qtd,'saldo_bancos',case when b.qtd>0 then b.saldo end,'referencia_bancos',b.referencia,'contas_desatualizadas',b.desatualizados,'contas_fora_fechamento',b.fora_fechamento,
    'a_receber',r.total,'receber_vencido',r.vencido,'receber_contestado',r.contestado,'profit_potencial_recebiveis',r.profit_potencial,'recebiveis_sem_custo',r.sem_custo,'recebiveis_detalhes',r.itens,
    'transportadoras_a_pagar',f.total,'faturas_outras_moedas',f.outras_moedas,'terceiros_a_pagar',t.total,'terceiros_condicionados',t.condicionado,'despesas_pendentes',d.total,
    'total_a_pagar',f.total+t.total+d.total,'reserva_constituida',v.valor,
    'caixa_apos_pagamentos',case when b.qtd>0 and f.outras_moedas=0 then b.saldo-f.total-t.total-d.total-v.valor end,
    'caixa_projetado',case when b.qtd>0 and f.outras_moedas=0 then b.saldo-f.total-t.total-d.total-v.valor+r.total end,
    'pagamentos_detalhes',f.itens||t.itens||d.itens,
    'movimentos_a_conciliar',c.pendencias,'mudancas_apos_fechamento',x.houve,
    'pode_registrar',hoje>=fim and b.qtd>0 and b.fora_fechamento=0 and f.outras_moedas=0 and not x.houve
  ) into resultado
  from apuracao a cross join mov_ano m cross join bancos b cross join recebiveis_resumo r
    cross join faturas_resumo f cross join terceiros_resumo t cross join despesas_resumo d cross join reserva v cross join conciliacao c cross join mudancas x;
  return resultado;
end;
$$;

create function public.hc_registrar_fechamento_anual(p_ano integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  resumo jsonb;
  registro public.financeiro_fechamentos_anuais%rowtype;
begin
  resumo := public.hc_posicao_virada_caixa(p_ano);
  if not coalesce((resumo->>'pode_registrar')::boolean,false) then
    raise exception 'Fechamento bloqueado: confira a data, saldos bancários de 31/12, moedas e movimentações do novo ano';
  end if;
  insert into public.financeiro_fechamentos_anuais(ano,data_referencia,dados)
    values(p_ano,make_date(p_ano,12,31),resumo) returning * into registro;
  return to_jsonb(registro);
end;
$$;
revoke all on function public.hc_posicao_virada_caixa(integer) from public, anon, authenticated;
revoke all on function public.hc_registrar_fechamento_anual(integer) from public, anon, authenticated;
grant execute on function public.hc_posicao_virada_caixa(integer) to authenticated;
grant execute on function public.hc_registrar_fechamento_anual(integer) to authenticated;
