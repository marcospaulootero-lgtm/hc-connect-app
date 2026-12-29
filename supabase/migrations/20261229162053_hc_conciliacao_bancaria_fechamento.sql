-- Conferência de caixa pelo saldo bancário da mesma data, sem ajuste automático.
create function public.hc_conciliacao_caixa(p_data date default null)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
 hoje date := (now() at time zone 'America/Sao_Paulo')::date;
 corte date;
 base date := '2026-08-17';
 saldo_base numeric := 12095.80;
 qtd int; qtd_validas int; min_ref date; max_ref date;
 fechamento record;
 resultado jsonb;
begin
 if not exists(select 1 from public.perfis p where p.id=(select auth.uid()) and p.ativo is true and lower(p.tipo_acesso)='admin') then raise exception 'Acesso restrito à administração' using errcode='42501'; end if;
 select count(*),count(*) filter(where saldo_atual is not null and data_referencia is not null),min(data_referencia),max(data_referencia)
 into qtd,qtd_validas,min_ref,max_ref from public.financeiro_contas_bancarias where ativo is true;
 corte:=coalesce(p_data,case when qtd>0 and qtd=qtd_validas and min_ref=max_ref and min_ref<=hoje then min_ref else hoje end);
 if corte>hoje then corte:=hoje; end if;
 select data_referencia,(dados->>'saldo_bancos')::numeric as valor into fechamento
 from public.financeiro_fechamentos_anuais where data_referencia<corte and dados->>'saldo_bancos' is not null order by data_referencia desc limit 1;
 if found then base:=fechamento.data_referencia; saldo_base:=fechamento.valor; end if;
 with bancos as (
  select count(*) qtd,count(*) filter(where data_referencia=corte and saldo_atual is not null) corretas,coalesce(sum(saldo_atual),0) saldo
  from public.financeiro_contas_bancarias where ativo is true
 ), receb as (
  select coalesce(sum(coalesce(valor_cobranca,0)),0) valor from public.financeiro_embarques
  where recebimento>base and recebimento<=corte and upper(coalesce(status,'')||' '||coalesce(status_caixa,'')) !~ 'CANCEL|EXCLU|ESTORN'
 ), transp as (
  select coalesce(sum(greatest(0,coalesce(pago_ajustado,0),coalesce(total,0)-coalesce(saldo,total,0))) filter(where upper(trim(coalesce(nullif(moeda,''),'BRL'))) in ('BRL','R$','REAL','REAIS')),0) valor,
   count(*) filter(where upper(trim(coalesce(nullif(moeda,''),'BRL'))) not in ('BRL','R$','REAL','REAIS')) outras_moedas
  from public.faturas_transportadoras where data_pagamento>base and data_pagamento<=corte and upper(coalesce(situacao,'')) !~ 'CANCEL|EXCLU|ESTORN'
 ), terceiro as (
  select coalesce(sum(coalesce(debito_terceiro,0)),0) valor from public.financeiro_embarques where pagamento_parceiro>base and pagamento_parceiro<=corte and upper(coalesce(status,'')||' '||coalesce(status_caixa,'')) !~ 'CANCEL|EXCLU|ESTORN'
 ), fornecedor as (
  select coalesce(sum(coalesce(p.valor_compra,0)),0) valor from public.financeiro_embarques p where p.pagamento_fornecedor>base and p.pagamento_fornecedor<=corte and upper(coalesce(p.status,'')||' '||coalesce(p.status_caixa,'')) !~ 'CANCEL|EXCLU|ESTORN'
  and not exists(select 1 from public.faturas_transportadoras_itens i join public.faturas_transportadoras f on f.id=i.fatura_transportadora_id where p.awb is not null and trim(p.awb)<>'' and trim(i.awb)=trim(p.awb) and upper(coalesce(i.status_lancamento,'')) !~ 'CANCEL|EXCLU|ESTORN' and f.data_pagamento is not null and f.data_pagamento<=corte and upper(coalesce(f.situacao,'')) !~ 'CANCEL|EXCLU|ESTORN')
 ), mov as (
  select *,coalesce(data_pagamento,data_vencimento,(created_at at time zone 'America/Sao_Paulo')::date) data_efetiva from public.financeiro_movimentacoes
  where (data_pagamento is not null or upper(coalesce(status,''))='PAGO') and impacta_caixa is distinct from false and upper(coalesce(status,'')) !~ 'CANCEL|EXCLU|ESTORN'
  and not (tipo='FUNDO_CAIXA_ENTRADA' and upper(coalesce(categoria,'')||' '||coalesce(descricao,'')) ~ 'FECHAMENTO MENSAL|RESERVA 50')
 ), fluxo as (
  select coalesce(sum(abs(coalesce(valor,0))) filter(where tipo in ('APORTE_SOCIO','FUNDO_CAIXA_ENTRADA') or (tipo='AJUSTE_CAIXA' and valor>0)),0) entradas,
   coalesce(sum(abs(coalesce(valor,0))) filter(where tipo in ('DESPESA','PAGAMENTO_EMPRESTIMO','RETIRADA_SOCIO','PAGAMENTO_SOCIO','REEMBOLSO_SOCIO','FUNDO_CAIXA_SAIDA') or (tipo='AJUSTE_CAIXA' and valor<0)),0) saidas
  from mov where data_efetiva>base and data_efetiva<=corte
 ), pend as (
  select e.*,coalesce((select sum(c.valor_conciliado) from public.financeiro_extrato_conciliacoes c where c.movimento_id=e.id),0) vinculado
  from public.financeiro_extrato_movimentos e where e.data_movimento>base and e.data_movimento<=corte
   and coalesce(e.status,'A_CONCILIAR') in ('A_CONCILIAR','PARCIAL') and e.valor>0
   and upper(trim(coalesce(e.descricao,'')||' '||coalesce(e.memo,''))) !~ '^SALDO (TOTAL DISPON[IÍ]VEL|DISPON[IÍ]VEL|DO DIA|ANTERIOR|FINAL)( |$)'
 ), resumo_pend as (
  select count(*) qtd, count(*) filter(where natureza='SAIDA') qtd_saidas,
  coalesce(sum(greatest(0,valor-vinculado)) filter(where natureza='SAIDA'),0) saidas,
  coalesce(sum(greatest(0,valor-vinculado)) filter(where natureza='ENTRADA'),0) entradas,
  coalesce(jsonb_agg(jsonb_build_object('id',id,'conta',conta_bancaria_id,'data',data_movimento,'natureza',natureza,'descricao',descricao,'valor',valor,'restante',greatest(0,valor-vinculado)) order by data_movimento desc,id),'[]'::jsonb) itens
  from pend
 ), calculo as (
 select b.*,r.valor recebido,t.valor transportadoras,t.outras_moedas,te.valor terceiros,fo.valor fornecedores,f.entradas,f.saidas,p.qtd pendentes,p.qtd_saidas,p.saidas saidas_pendentes,p.entradas entradas_pendentes,p.itens,
 round(saldo_base+r.valor-t.valor-te.valor-fo.valor+f.entradas-f.saidas,2) esperado
 from bancos b cross join receb r cross join transp t cross join terceiro te cross join fornecedor fo cross join fluxo f cross join resumo_pend p
 )
 select jsonb_build_object('data_base',base,'saldo_base',saldo_base,'data_ref',corte,'qtd_contas',calculo.qtd,'contas_na_data',corretas,'saldo_bancos',case when calculo.qtd>0 and calculo.qtd=corretas then saldo end,
 'saldo_esperado',case when corte>=base then esperado end,'diferenca',case when calculo.qtd>0 and calculo.qtd=corretas and corte>=base and outras_moedas=0 then round(saldo-esperado,2) end,
 'recebimentos',recebido,'transportadoras',transportadoras,'terceiros',terceiros,'fornecedores',fornecedores,'entradas_mov',entradas,'saidas_mov',saidas,
 'pendentes',pendentes,'qtd_saidas_pendentes',qtd_saidas,'saidas_pendentes',saidas_pendentes,'entradas_pendentes',entradas_pendentes,'itens',itens,
 'outras_moedas',outras_moedas,'conciliado',calculo.qtd>0 and calculo.qtd=corretas and corte>=base and outras_moedas=0 and round(saldo-esperado,2)=0 and pendentes=0)
 into resultado from calculo;
 return resultado;
end;
$$;
revoke all on function public.hc_conciliacao_caixa(date) from public,anon,authenticated;
grant execute on function public.hc_conciliacao_caixa(date) to authenticated;
create or replace function public.hc_posicao_virada_caixa(p_ano integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  inicio date;
  fim date;
  corte date;
  resultado jsonb;
  conciliacao_banco jsonb;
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
  conciliacao_banco := public.hc_conciliacao_caixa(case when hoje>=fim then fim else null end);
  resultado := resultado || jsonb_build_object('conciliacao_banco',conciliacao_banco,'pode_registrar',coalesce((resultado->>'pode_registrar')::boolean,false) and coalesce((conciliacao_banco->>'conciliado')::boolean,false));
  return resultado;
end;
$$;


-- O extrato é a fonte do valor e data. Conciliação de movimento existente ou novo lançamento só com comando explícito.
create function public.hc_candidatos_conciliar_extrato(p_id uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare e public.financeiro_extrato_movimentos%rowtype; restante numeric; resultado jsonb;
begin
 if not exists(select 1 from public.perfis p where p.id=(select auth.uid()) and p.ativo is true and lower(p.tipo_acesso)='admin') then raise exception 'Acesso restrito à administração' using errcode='42501'; end if;
 select * into e from public.financeiro_extrato_movimentos where id=p_id;
 if not found or coalesce(e.status,'A_CONCILIAR') not in ('A_CONCILIAR','PARCIAL') then raise exception 'Movimento não está pendente'; end if;
 select e.valor-coalesce(sum(valor_conciliado),0) into restante from public.financeiro_extrato_conciliacoes where movimento_id=p_id;
 with candidatos as (
  select 'FINANCEIRO_EMBARQUE' tipo,id::text alvo,recebimento data,coalesce(cliente,'')||' · '||coalesce(awb,'') descricao,coalesce(valor_cobranca,0) valor
   from public.financeiro_embarques where e.natureza='ENTRADA' and recebimento between e.data_movimento-10 and e.data_movimento+10 and upper(coalesce(status,'')||' '||coalesce(status_caixa,'')) !~ 'CANCEL|EXCLU|ESTORN'
  union all select 'FATURA_TRANSPORTADORA',id::text,data_pagamento,coalesce(transportadora,'')||' · '||coalesce(numero_fatura,''),greatest(0,coalesce(pago_ajustado,0),coalesce(total,0)-coalesce(saldo,total,0))
   from public.faturas_transportadoras where e.natureza='SAIDA' and data_pagamento between e.data_movimento-10 and e.data_movimento+10 and upper(trim(coalesce(nullif(moeda,''),'BRL'))) in ('BRL','R$','REAL','REAIS') and upper(coalesce(situacao,'')) !~ 'CANCEL|EXCLU|ESTORN'
  union all select 'OUTRO','TERCEIRO:'||id::text,pagamento_parceiro,'Terceiro · '||coalesce(nullif(parceiro,''),cliente,'')||' · '||coalesce(awb,''),coalesce(debito_terceiro,0)
   from public.financeiro_embarques where e.natureza='SAIDA' and pagamento_parceiro between e.data_movimento-10 and e.data_movimento+10 and upper(coalesce(status,'')||' '||coalesce(status_caixa,'')) !~ 'CANCEL|EXCLU|ESTORN'
  union all select 'MOVIMENTACAO',id::text,coalesce(data_pagamento,data_vencimento),coalesce(tipo,'')||' · '||coalesce(descricao,''),abs(coalesce(valor,0))
   from public.financeiro_movimentacoes where (data_pagamento is not null or upper(coalesce(status,''))='PAGO') and impacta_caixa is distinct from false and upper(coalesce(status,'')) !~ 'CANCEL|EXCLU|ESTORN'
    and not(tipo='FUNDO_CAIXA_ENTRADA' and upper(coalesce(categoria,'')||' '||coalesce(descricao,'')) ~ 'FECHAMENTO MENSAL|RESERVA 50')
    and coalesce(data_pagamento,data_vencimento) between e.data_movimento-10 and e.data_movimento+10 and
   ((e.natureza='SAIDA' and (tipo in ('DESPESA','PAGAMENTO_EMPRESTIMO','RETIRADA_SOCIO','PAGAMENTO_SOCIO','REEMBOLSO_SOCIO','FUNDO_CAIXA_SAIDA') or (tipo='AJUSTE_CAIXA' and valor<0))) or
    (e.natureza='ENTRADA' and (tipo in ('APORTE_SOCIO','FUNDO_CAIXA_ENTRADA') or (tipo='AJUSTE_CAIXA' and valor>0))))
  union all select 'TRANSFERENCIA_INTERNA',x.id::text,x.data_movimento,'Transferência interna · '||coalesce(x.descricao,''),x.valor
   from public.financeiro_extrato_movimentos x where x.id<>e.id and x.conta_bancaria_id is not null and e.conta_bancaria_id is not null and x.conta_bancaria_id<>e.conta_bancaria_id
    and x.natureza<>e.natureza and x.status='A_CONCILIAR' and x.data_movimento between e.data_movimento-3 and e.data_movimento+3
    and round(x.valor,2)=round(e.valor,2) and round(restante,2)=round(e.valor,2)
    and exists(select 1 from public.financeiro_contas_bancarias b where b.id=x.conta_bancaria_id and b.ativo is true)
    and exists(select 1 from public.financeiro_contas_bancarias b where b.id=e.conta_bancaria_id and b.ativo is true)
    and not exists(select 1 from public.financeiro_extrato_conciliacoes v where v.movimento_id=x.id)
 ), elegiveis as (
 select * from candidatos c where c.valor>0 and round(c.valor,2)<=round(restante,2) and not exists (select 1 from public.financeiro_extrato_conciliacoes v where v.tipo_alvo=c.tipo and v.alvo_id=c.alvo)
 order by abs(c.valor-restante),abs(c.data-e.data_movimento),c.descricao limit 150
 ) select coalesce(jsonb_agg(jsonb_build_object('tipo',tipo,'alvo',alvo,'data',data,'descricao',descricao,'valor',valor)),'[]'::jsonb) into resultado from elegiveis;
 return jsonb_build_object('restante',restante,'candidatos',resultado);
end; $$;
revoke all on function public.hc_candidatos_conciliar_extrato(uuid) from public,anon,authenticated;
grant execute on function public.hc_candidatos_conciliar_extrato(uuid) to authenticated;

create function public.hc_confirmar_conciliacao_extrato(p_id uuid,p_alvos jsonb default '[]'::jsonb,p_tipo_novo text default null,p_descricao text default null,p_socio text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.financeiro_extrato_movimentos%rowtype; candidatos jsonb; restante numeric; soma numeric:=0; alvo jsonb; candidato jsonb; novo uuid; tipo text; categoria text; impacto boolean;
begin
 if not exists(select 1 from public.perfis p where p.id=(select auth.uid()) and p.ativo is true and lower(p.tipo_acesso)='admin') then raise exception 'Acesso restrito à administração' using errcode='42501'; end if;
 -- Serializa esta conciliação para impedir uso repetido do mesmo lançamento.
 perform pg_advisory_xact_lock(90920261229);
 select * into e from public.financeiro_extrato_movimentos where id=p_id for update;
 if not found or coalesce(e.status,'A_CONCILIAR') not in ('A_CONCILIAR','PARCIAL') or e.data_movimento is null or e.data_movimento>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'Movimento inválido ou já conciliado'; end if;
 if exists(select 1 from public.financeiro_fechamentos_anuais where data_referencia>=e.data_movimento) then raise exception 'Período já fechado: não altere o histórico pelo extrato'; end if;
 candidatos:=public.hc_candidatos_conciliar_extrato(p_id); restante:=(candidatos->>'restante')::numeric;
 if restante<=0 then raise exception 'Não há saldo pendente'; end if;
 if p_tipo_novo is not null then
  tipo:=upper(trim(p_tipo_novo));
  if jsonb_array_length(coalesce(p_alvos,'[]'::jsonb))>0 then raise exception 'Escolha vincular ou criar um lançamento'; end if;
  if not ((e.natureza='SAIDA' and tipo in ('DESPESA','RETIRADA_SOCIO','PAGAMENTO_EMPRESTIMO')) or (e.natureza='ENTRADA' and tipo='APORTE_SOCIO')) then raise exception 'Classificação inválida'; end if;
  if length(trim(coalesce(p_descricao,'')))<5 then raise exception 'Descreva a origem do lançamento'; end if;
  if tipo in ('RETIRADA_SOCIO','APORTE_SOCIO') and length(trim(coalesce(p_socio,'')))<2 then raise exception 'Informe o sócio'; end if;
  categoria:=case tipo when 'DESPESA' then 'Despesa identificada no extrato' when 'RETIRADA_SOCIO' then 'Retirada de sócio' when 'APORTE_SOCIO' then 'Aporte de sócio' else 'Pagamento de empréstimo' end;
  impacto:=tipo in ('DESPESA','RETIRADA_SOCIO','PAGAMENTO_EMPRESTIMO');
  insert into public.financeiro_movimentacoes(tipo,categoria,descricao,valor,data_vencimento,data_pagamento,mes_referencia,status,socio,forma_pagamento,impacta_caixa,impacta_resultado,observacoes)
   values(tipo,categoria,trim(p_descricao),restante,e.data_movimento,e.data_movimento,to_char(e.data_movimento,'YYYY-MM'),'PAGO',nullif(trim(coalesce(p_socio,'')),''),'Banco',true,impacto,'Conciliação do extrato: '||e.id::text) returning id into novo;
  insert into public.financeiro_extrato_conciliacoes(movimento_id,tipo_alvo,alvo_id,valor_conciliado,descricao,confirmado_por)
   values(e.id,'MOVIMENTACAO',novo::text,restante,'Novo registro confirmado pelo administrador',auth.uid());
  soma:=restante;
 else
  if jsonb_typeof(p_alvos) is distinct from 'array' or jsonb_array_length(p_alvos)=0 then raise exception 'Selecione os lançamentos correspondentes'; end if;
  for alvo in select value from jsonb_array_elements(p_alvos) loop
    select value into candidato from jsonb_array_elements(candidatos->'candidatos') where value->>'tipo'=alvo->>'tipo' and value->>'alvo'=alvo->>'alvo';
    if not found then raise exception 'Lançamento não elegível ou já conciliado'; end if;
    if candidato->>'tipo'='TRANSFERENCIA_INTERNA' then
      if jsonb_array_length(p_alvos)<>1 then raise exception 'Transferência interna deve ser conciliada sozinha'; end if;
      perform 1 from public.financeiro_extrato_movimentos where id=(candidato->>'alvo')::uuid and status='A_CONCILIAR' for update;
      if not found then raise exception 'Contrapartida já conciliada'; end if;
      insert into public.financeiro_extrato_conciliacoes(movimento_id,tipo_alvo,alvo_id,valor_conciliado,descricao,confirmado_por)
       values((candidato->>'alvo')::uuid,'TRANSFERENCIA_INTERNA',e.id::text,restante,'Transferência entre contas da HC',auth.uid());
      update public.financeiro_extrato_movimentos set status='TRANSFERENCIA' where id=(candidato->>'alvo')::uuid;
    end if;
    soma:=soma+(candidato->>'valor')::numeric;
    insert into public.financeiro_extrato_conciliacoes(movimento_id,tipo_alvo,alvo_id,valor_conciliado,descricao,confirmado_por)
     values(e.id,candidato->>'tipo',candidato->>'alvo',(candidato->>'valor')::numeric,candidato->>'descricao',auth.uid());
  end loop;
 end if;
 if round(soma,2)<>round(restante,2) then raise exception 'A soma precisa corresponder ao valor bancário pendente'; end if;
 update public.financeiro_extrato_movimentos set status=case when candidato->>'tipo'='TRANSFERENCIA_INTERNA' then 'TRANSFERENCIA' else 'CONCILIADO' end where id=e.id;
 return jsonb_build_object('id',e.id,'valor',soma,'status','CONCILIADO','novo_id',novo);
end; $$;
revoke all on function public.hc_confirmar_conciliacao_extrato(uuid,jsonb,text,text,text) from public,anon,authenticated;
grant execute on function public.hc_confirmar_conciliacao_extrato(uuid,jsonb,text,text,text) to authenticated;
