import {requireFragmentationAdmin} from "../../_lib/fragmentation-auth.js";
import {CHECKOUT_IMAGE_BASE64} from "../../_lib/commercial-checkout-image.js";
import {PLANS,quotePlan} from "../../../src/commercial-plans.js";

import {PREVIEW_ORIGIN,LAB_PATH,isSandboxOrigin,LIFECYCLE_PROJECT_REF} from "../../../src/commercial-sandbox-origin.js";
export {PREVIEW_ORIGIN};
export const SANDBOX_API="https://api-sandbox.asaas.com/v3";
const LEGACY_DB="https://biqsdwzdkxdyqkzvaalr.supabase.co/rest/v1/bd_commercial_sandbox_checkouts";
const ISOLATED_DB="https://"+LIFECYCLE_PROJECT_REF+".supabase.co/rest/v1/bd_commercial_sandbox_checkouts";
const PUBLIC_KEY="sb_publishable_PrnCqnN55xOs7cu6JeMeTA_qryYhcln";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fields="id,owner_id,plan_id,period,amount_cents,state,checkout_id,checkout_link,proof,created_at,expires_at";
const openStates="in.(creating,ready,unknown)";
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const json=(body,status=200)=>new Response(JSON.stringify({environment:"sandbox",accessGranted:false,...body}),{status,headers});
const error=(status,code,message)=>json({status:code,message},status);
const utf8=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
const stable=record=>JSON.stringify([record.owner_id,record.id,record.plan_id,record.period,record.amount_cents,record.checkout_id,record.checkout_link]);
async function proofFor(key,row){
  // Domain-separated derived key. Bound only to sandbox test records, NOT to access entitlements.
  const source=await crypto.subtle.importKey("raw",utf8.encode(key),"HKDF",false,["deriveKey"]);
  const k=await crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:utf8.encode("BLAST-DESIGN:ASAAS:SANDBOX"),info:utf8.encode("checkout-record-v1")},source,{name:"HMAC",hash:"SHA-256",length:256},false,["sign"]);
  return hex(await crypto.subtle.sign("HMAC",k,utf8.encode(stable(row))));
}
export function validSandboxLink(raw,id){
  if(typeof raw!=="string"||raw.length>300||!UUID.test(id||""))return false;
  try{
    const link=new URL(raw);
    if(link.origin!=="https://sandbox.asaas.com"||link.username||link.password||link.hash)return false;
    if(link.pathname==="/checkoutSession/show")return link.searchParams.get("id")===id&&[...link.searchParams].length===1;
    return link.pathname==="/checkoutSession/show/"+id&&!link.search;
  }catch{return false;}
}
// The authenticated Sandbox endpoint supplies the checkout ID. The official guide
// documents building the hosted URL from that ID. Never forward an unrecognized
// provider-supplied URL, even when the rest of the successful response is valid.
export function checkoutLinkFromResponse(checkout,reference){
  if(!checkout||typeof checkout.id!=="string"||!UUID.test(checkout.id))return {reason:"identificador ausente ou inválido"};
  if(checkout.externalReference!=null&&checkout.externalReference!==reference)return {reason:"referência incompatível"};
  if(checkout.status!=null&&checkout.status!=="ACTIVE")return {reason:"estado inicial inesperado"};
  const id=checkout.id;
  if(validSandboxLink(checkout.link,id))return {link:checkout.link};
  // The fixed destination cannot inherit a host, query, path or fragment from checkout.link.
  return {link:"https://sandbox.asaas.com/checkoutSession/show?id="+id};
}
export function checkoutPayload(quote,id,now=new Date()){
  const p=PLANS.find(x=>x.id===quote.planId);
  if(!p||!UUID.test(id))throw new Error("Invalid order");
  const dateTime=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"});
  const format=value=>{
    const parts=Object.fromEntries(dateTime.formatToParts(value).map(x=>[x.type,x.value]));
    return parts.year+"-"+parts.month+"-"+parts.day;
  };
  // Test-only finite horizon, including a second annual cycle; future due date avoids clock skew.
  const due=format(new Date(now.getTime()+24*60*60*1000));
  const end=format(new Date(now.getTime()+400*24*60*60*1000));
  const callback=outcome=>PREVIEW_ORIGIN+LAB_PATH+"?checkout="+outcome;
  return {
    billingTypes:["CREDIT_CARD"],chargeTypes:["RECURRENT"],minutesToExpire:60,
    externalReference:"bd-sandbox-"+id,
    callback:{successUrl:callback("returned"),cancelUrl:callback("canceled"),expiredUrl:callback("expired")},
    items:[{name:"BLAST DESIGN - "+p.name,description:"Assinatura de homologação sem cobrança real",imageBase64:"data:image/png;base64,"+CHECKOUT_IMAGE_BASE64,quantity:1,value:quote.totalCents/100}],
    subscription:{cycle:quote.period==="annual"?"YEARLY":"MONTHLY",nextDueDate:due,endDate:end}
  };
}
async function authorize(request,env){
  const url=new URL(request.url);
  if(!isSandboxOrigin(url.origin))return {response:error(404,"preview_only","Checkout disponível exclusivamente na prévia de homologação.")};
  if(request.method==="POST" && request.headers.get("origin")!==PREVIEW_ORIGIN)return {response:error(403,"origin_denied","Origem inválida.")};
  const scope=url.searchParams.get("scope")??"legacy";
  if(!["legacy","isolated"].includes(scope)||url.searchParams.getAll("scope").length>1)return {response:error(400,"invalid_scope","Histórico inválido.")};
  // Old browser builds and explicit legacy requests can never create or update an attempt.
  if(request.method==="POST"&&scope!=="isolated")return {response:error(403,"legacy_read_only","Histórico anterior disponível somente para consulta.")};
  const auth=await requireFragmentationAdmin(request);
  if(!auth.ok)return {response:error(auth.response.status,"unauthorized","Somente administradores ativos podem testar a contratação.")};
  const key=typeof env.ASAAS_API_KEY==="string"?env.ASAAS_API_KEY.trim():"";
  if(!key||env.ASAAS_API_URL?.trim().replace(/\/$/,"")!==SANDBOX_API)return {response:error(503,"sandbox_unavailable","Asaas Sandbox não configurado.")};
  if(!UUID.test(auth.userId||""))return {response:error(403,"unauthorized","Identidade administrativa inválida.")};
  if(scope==="legacy")return {scope,owner:auth.userId,key,base:LEGACY_DB,authorization:request.headers.get("authorization")};
  const actor=env.BD_SANDBOX_CHECKOUT_ACTOR_ID?.trim(),owner=env.BD_SANDBOX_CHECKOUT_OWNER_ID?.trim();
  if(env.BD_SANDBOX_LIFECYCLE_PROJECT_REF?.trim()!==LIFECYCLE_PROJECT_REF||!UUID.test(actor||"")||!UUID.test(owner||"")||actor===owner)
    return {response:error(503,"isolated_not_configured","A identidade de teste do banco isolado ainda não está configurada.")};
  if(auth.userId!==actor)return {response:error(403,"isolated_actor_denied","Somente o administrador autorizado para este teste pode acessar o checkout isolado.")};
  const ledgerKey=typeof env.BD_SANDBOX_LIFECYCLE_DB_SECRET==="string"?env.BD_SANDBOX_LIFECYCLE_DB_SECRET.trim():"";
  if(ledgerKey===env.BD_SANDBOX_LEDGER_SECRET?.trim())return {response:error(503,"ledger_unavailable","Credenciais dos dois bancos devem permanecer separadas.")};
  return {scope,owner,key,ledgerKey,base:ISOLATED_DB};
}
const creationEnabled=env=>env.BD_SANDBOX_CHECKOUT_ENABLED==="1"&&env.BD_SANDBOX_ISOLATED_CHECKOUT_ENABLED==="1";
// Authenticated administrator only. HEAD requests no rows and never mutate the ledger.
async function ledgerCredentialStatus(ctx){
  if(ctx.scope!=="isolated"||ctx.base!==ISOLATED_DB)return "read_only";
  if(!ctx.ledgerKey)return "missing";
  if(ctx.ledgerKey.startsWith("eyJ"))return "legacy_format";
  if(!/^sb_secret_[A-Za-z0-9_-]+$/.test(ctx.ledgerKey))return "invalid_format";
  try{
    const query=new URLSearchParams({select:"id",owner_id:"eq."+ctx.owner,limit:"0"});
    const response=await fetch(ISOLATED_DB+"?"+query,{method:"HEAD",headers:{apikey:ctx.ledgerKey,accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(8000)});
    if(response.ok)return "verified";
    if(response.status===401||response.status===403)return "rejected";
    return "unavailable";
  }catch{return "unavailable";}
}
async function db(ctx,method,filters={},body){
  const write=method==="POST"||method==="PATCH";
  if(method!=="GET"&&!write)return {ok:false,status:405};
  const isolated=ctx.scope==="isolated"&&ctx.base===ISOLATED_DB;
  const legacy=ctx.scope==="legacy"&&ctx.base===LEGACY_DB;
  if(!UUID.test(ctx.owner)||(!isolated&&!legacy)||(write&&!isolated)||(isolated&&!/^sb_secret_[A-Za-z0-9_-]+$/.test(ctx.ledgerKey||"")))return {ok:false,status:403};
  if(method==="POST"&&(!body||body.owner_id!==ctx.owner))return {ok:false,status:403};
  if(method==="PATCH"&&(!body||!/^eq\.[0-9a-f-]{36}$/i.test(filters.id||"")||!("state" in filters)))return {ok:false,status:403};
  const query=new URLSearchParams(method==="POST"?{select:fields}:{...filters,select:fields,owner_id:"eq."+ctx.owner});
  // Legacy reads retain caller RLS; all isolated requests use ONLY the dedicated server
  // key and synthetic owner. Never forward the administrator JWT to the isolated database.
  const authHeaders=isolated?{apikey:ctx.ledgerKey}:{apikey:PUBLIC_KEY,authorization:ctx.authorization};
  const response=await fetch(ctx.base+"?"+query,{method,headers:{...authHeaders,accept:"application/json","content-type":"application/json",prefer:"return=representation"},...(body?{body:JSON.stringify(body)}:{}),redirect:"manual",signal:AbortSignal.timeout(8000)});
  if(!response.ok){if(response.body)await response.body.cancel().catch(()=>{});return {ok:false,status:response.status};}
  const rows=await response.json();
  if(!Array.isArray(rows)||rows.some(row=>row.owner_id!==ctx.owner))return {ok:false,status:502};
  return {ok:true,rows};
}
export async function verifiedCheckout(ctx,row){
  // Expiration closes a local reservation, not the financial history. An expired
  // signed checkout remains eligible for a strictly read-only provider query.
  return row.owner_id===ctx.owner&&["ready","expired"].includes(row.state)&&
    validSandboxLink(row.checkout_link,row.checkout_id)&&
    typeof row.proof==="string"&&row.proof===await proofFor(ctx.key,row);
}
async function rowSummary(ctx,row){
  const result={id:row.id,planId:row.plan_id,period:row.period,amountCents:row.amount_cents,state:row.state,createdAt:row.created_at,expiresAt:row.expires_at,paymentConfirmed:false,reconcileAvailable:false};
  const valid=await verifiedCheckout(ctx,row);
  result.reconcileAvailable=valid;
  if(ctx.scope==="isolated"&&valid&&row.state==="ready"&&Date.parse(row.expires_at)>Date.now())result.link=row.checkout_link;
  if(row.state==="ready"&&!valid)result.state="unknown";
  if(valid&&Date.parse(row.expires_at)<=Date.now())result.state="expired";
  return result;
}
// Conservative read-only correlation for recurring Checkout implementations that
// do not attach checkoutSession to the generated payment. The provider must
// independently return the unique external reference issued for this signed row.
async function lookupPaymentList(ctx,path,params){
  const response=await fetch(SANDBOX_API+path+"?"+new URLSearchParams(params),{method:"GET",headers:{accept:"application/json",access_token:ctx.key,"User-Agent":"BLAST-DESIGN-Sandbox"},redirect:"manual",signal:AbortSignal.timeout(8000)});
  if(!response.ok){await response.body?.cancel().catch(()=>{});throw Error("provider");}
  const list=await response.json();
  if(list?.object!=="list"||!Array.isArray(list.data))throw Error("list");
  return list;
}
const exactAmount=(p,row)=>typeof p.value==="number"&&Number.isFinite(p.value)&&Math.round(p.value*100)===row.amount_cents;
const providerSubId=id=>typeof id==="string"&&/^sub_[A-Za-z0-9_-]{1,100}$/.test(id);
const fullyPaid=p=>["CONFIRMED","RECEIVED"].includes(p.status)&&p.deleted!==true;
async function observePayment(ctx,row){
  // A client-created or altered row cannot query arbitrary provider data.
  // Never reopen a reservation, create a payment or write to the ledger here.
  if(!await verifiedCheckout(ctx,row))return error(409,"unverified_attempt","Tentativa não validada para conciliação.");
  let result;
  try{result=await lookupPaymentList(ctx,"/payments",{checkoutSession:row.checkout_id,limit:"20",offset:"0"});}
  catch{return error(502,"payment_unavailable","O Asaas não confirmou a consulta de cobranças. Confira a permissão PAYMENT:READ.");}
  if(result.hasMore!==false)return json({status:"payment_not_confirmed",paymentConfirmed:false,message:"O Asaas retornou uma consulta incompleta. Nenhum pagamento foi confirmado."});
  const linked=result.data.filter(p=>p&&p.checkoutSession===row.checkout_id);
  const matches=linked.filter(p=>providerSubId(p.subscription)&&exactAmount(p,row)&&fullyPaid(p));
  let confirmed=linked.length===1&&matches.length===1;
  let message=confirmed?"Cobrança recorrente de teste observada como paga no Asaas. Nenhum acesso liberado.":
    linked.length===0?"Nenhuma cobrança foi localizada para este checkout no Asaas.":
    linked.length>1?"Mais de uma cobrança vinculada ao checkout. Conciliação manual necessária.":
    "Cobrança localizada, mas pagamento recorrente e valor ainda não foram confirmados.";
  // Do not broaden the lookup for a legacy row, an inconsistent list, or a
  // conflicting checkout payment. The fallback is strictly read-only.
  if(ctx.scope==="isolated"&&result.data.length===0){
    try{
      const reference="bd-sandbox-"+row.id;
      const subList=await lookupPaymentList(ctx,"/subscriptions",{externalReference:reference,limit:"2",offset:"0"});
      if(subList.hasMore!==false||subList.data.length>1){
        message="Não foi possível vincular uma única assinatura pela referência externa.";
      }else if(subList.data.length===1){
        const s=subList.data[0],cycle=row.period==="annual"?"YEARLY":"MONTHLY";
        if(s&&s.externalReference===reference&&providerSubId(s.id)&&s.status==="ACTIVE"&&s.deleted===false&&s.billingType==="CREDIT_CARD"&&s.cycle===cycle&&exactAmount(s,row)){
          const payments=await lookupPaymentList(ctx,"/payments",{subscription:s.id,limit:"20",offset:"0"});
          const p=payments.data[0];
          confirmed=payments.hasMore===false&&payments.data.length===1&&p&&p.subscription===s.id&&typeof p.id==="string"&&/^pay_[A-Za-z0-9_-]{1,100}$/.test(p.id)&&(!p.checkoutSession||p.checkoutSession===row.checkout_id)&&(!p.externalReference||p.externalReference===reference)&&exactAmount(p,row)&&fullyPaid(p);
          message=confirmed?"Cobrança recorrente de teste observada como paga pela referência externa da assinatura. Nenhum acesso liberado.":"Assinatura vinculada pela referência externa, mas cobrança única paga ainda não confirmada.";
        }else message="Assinatura retornada sem vínculo inequívoco com a tentativa assinada.";
      }
    }catch{message="Não foi possível consultar a assinatura pela referência externa. Confira SUBSCRIPTION:READ; nenhum pagamento foi confirmado.";}
  }
  return json({status:confirmed?"payment_observed":"payment_not_confirmed",paymentConfirmed:!!confirmed,message});
}
async function getOpen(ctx){
  const result=await db(ctx,"GET",{state:openStates,order:"created_at.desc",limit:"1"});
  if(!result.ok)throw new Error("db");
  return result.rows[0];
}
async function currentOrConflict(ctx,row,quote){
  const summary=await rowSummary(ctx,row);
  return row.plan_id===quote.planId&&row.period===quote.period&&summary.link
    ?json({status:"ready",message:"Checkout de teste já disponível.",attempt:summary})
    :json({status:"attempt_in_progress",message:"Já existe uma tentativa de teste em andamento. Consulte o histórico; não foi criada uma duplicata.",attempt:summary},409);
}
export async function onRequestGet({request,env}){
  try{
    const ctx=await authorize(request,env);
    if(ctx.response)return ctx.response;
    const ledgerSecretStatus=ctx.scope==="isolated"?await ledgerCredentialStatus(ctx):"read_only";
    if(ctx.scope==="isolated"&&ledgerSecretStatus!=="verified")return json({status:"ledger_unavailable",scope:ctx.scope,checkoutEnabled:false,ledgerSecretStatus,attempts:[],message:"Credencial do banco isolado não confirmada."},503);
    const reconcile=new URL(request.url).searchParams.get("reconcile");
    if(reconcile!==null){
      if(!UUID.test(reconcile))return error(400,"invalid_attempt","Tentativa inválida.");
      const selected=await db(ctx,"GET",{id:"eq."+reconcile,limit:"1"});
      if(!selected.ok)return error(503,"ledger_unavailable","Histórico indisponível.");
      if(selected.rows.length!==1||selected.rows[0].id!==reconcile)return error(404,"not_found","Tentativa não encontrada.");
      return await observePayment(ctx,selected.rows[0]);
    }
    const result=await db(ctx,"GET",{order:"created_at.desc",limit:"10"});
    if(!result.ok)return error(503,"ledger_unavailable","Histórico de homologação indisponível.");
    return json({status:"ok",scope:ctx.scope,checkoutEnabled:ctx.scope==="isolated"&&creationEnabled(env)&&ledgerSecretStatus==="verified",ledgerSecretConfigured:ledgerSecretStatus==="verified",ledgerSecretStatus,attempts:await Promise.all(result.rows.map(row=>rowSummary(ctx,row)))});
  }catch{return error(503,"ledger_unavailable","Não foi possível consultar o histórico de teste.");}
}
export async function onRequestPost({request,env}){
  try{
    const ctx=await authorize(request,env);
    if(ctx.response)return ctx.response;
    if(!creationEnabled(env))return error(503,"checkout_paused","Criação de checkout isolado suspensa até concluir a validação técnica.");
    if(await ledgerCredentialStatus(ctx)!=="verified")return error(503,"ledger_unavailable","Credencial do histórico não validada. Nenhuma cobrança foi criada.");
    if(!request.headers.get("content-type")?.startsWith("application/json"))return error(415,"invalid_request","Use JSON.");
    let body;
    try{
      const raw=await request.text();
      if(raw.length>1024)return error(413,"invalid_request","Pedido inválido.");
      body=JSON.parse(raw);
      if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).sort().join(",")!=="period,planId")throw new Error("body");
    }catch{return error(400,"invalid_request","Escolha apenas o plano e a periodicidade.");}
    let quote;
    try{quote=quotePlan(body.planId,body.period);}catch{return error(400,"invalid_plan","Plano ou periodicidade inválidos.");}
    const open=await getOpen(ctx);
    // A local timeout does not prove the provider did not create a subscription.
    // Keep any uncertain/expired reservation for review instead of creating a duplicate.
    if(open&&Date.parse(open.expires_at)<=Date.now())return error(409,"attempt_review_required","Prazo da tentativa encerrado. Consulte a cobrança no histórico antes de qualquer nova tentativa.");
    if(open)return await currentOrConflict(ctx,open,quote);
    const id=crypto.randomUUID();
    const reservation=await db(ctx,"POST",{}, {id,owner_id:ctx.owner,plan_id:quote.planId,period:quote.period,amount_cents:quote.totalCents});
    if(!reservation.ok){
      if(reservation.status===409){const pending=await getOpen(ctx);if(pending)return await currentOrConflict(ctx,pending,quote);}
      return error(503,"ledger_unavailable","Não foi possível reservar a tentativa. Nenhum checkout foi solicitado.");
    }
    if(reservation.rows.length!==1||reservation.rows[0].id!==id)return error(503,"ledger_unavailable","Reserva não confirmada.");
    const row=reservation.rows[0];
    let response,withoutImage=false;
    const payload=checkoutPayload(quote,id);
    const create=body=>fetch(SANDBOX_API+"/checkouts",{method:"POST",headers:{accept:"application/json","content-type":"application/json",access_token:ctx.key,"User-Agent":"BLAST-DESIGN-Sandbox"},body:JSON.stringify(body),redirect:"manual",signal:AbortSignal.timeout(12000)});
    try{
      response=await create(payload);
      // The official guide does not list an image as mandatory. Try a blank
      // image only after an explicit HTTP 400, invalid_action, unsupported-extension rejection.
      // Reuse the reservation/reference. Never retry a timeout or ambiguous result.
      if(response.status===400){
        try{
          const problem=await response.clone().json();
          withoutImage=Array.isArray(problem?.errors)&&problem.errors.length===1&&problem.errors[0]?.code==="invalid_action"&&typeof problem.errors[0]?.description==="string"&&/extensao nao suportada/.test(problem.errors[0].description.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase());
        }catch{}
        if(withoutImage){
          if(response.body)await response.body.cancel().catch(()=>{});
          response=await create({...payload,items:payload.items.map(item=>({...item,imageBase64:""}))});
        }
      }
    }catch{
      await db(ctx,"PATCH",{id:"eq."+id,state:"eq.creating"},{state:"unknown"}).catch(()=>{});
      return error(503,"provider_uncertain","O Asaas não confirmou a criação. Não repita: consulte o histórico.");
    }
    if(!response.ok){
      const rejected=[400,401,403,422].includes(response.status);
      let category="",detail="";
      if([400,422].includes(response.status)){
        try{
          // Inspect only the response within the server; return fixed vocabulary, not provider text.
          const raw=(await response.text()).slice(0,24000);
          const hints=raw.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
          const checks=[
            [/imagebase64|imagem|image/,"imagem do item"],
            [/base64|base 64|data.?uri|data:image/,"codificação Base64"],
            [/mime|content.type|extensao|png|jpe?g|formato.{0,30}imagem/,"tipo de imagem"],
            [/pixel|dimensao|largura|altura|resolucao|width|height/,"dimensões de imagem"],
            [/tamanho|megabyte|kilobyte|\bbytes?\b|file size/,"tamanho do arquivo"],
            [/enddate|data.{0,30}(final|fim|termino)/,"data final"],
            [/nextduedate|vencimento|primeira cobranca/,"primeiro vencimento"],
            [/callback|redirecionamento|successurl|cancelurl|expiredurl/,"URL de retorno"],
            [/permission|permiss|acesso|autoriz/,"permissão"],
            [/customer|cliente/,"cliente"],
            [/subscription|assinatura|recorrencia|cycle|ciclo/,"recorrência"],
            [/billingtypes|cartao|credit_card|forma de pagamento/,"forma de pagamento"],
            [/chargetypes|tipo de cobranca/,"tipo de cobrança"],
            [/\bname\b|nome|caracteres|characters/,"nome do item"],
            [/item|valor|amount/,"itens/valor"],
            [/conta|account|habilita|libera|ativad/,"configuração da conta"],
            [/sandbox|ambiente/,"ambiente"],
            [/minutesToExpire|expiracao|expirad/i,"expiração"],
            [/externalreference|referencia externa/,"referência"],
            [/json|deserialize|parse|sintaxe|malform/,"formato JSON"],
            [/\bdata\b|\bdate\b|yyyy|formato/,"data ou formato"],
            [/invalid_object/,"objeto inválido"],
            [/invalid_request/,"requisição inválida"],
            [/invalid_action/,"ação inválida"],
            [/unavailable|indisponivel|not supported|nao disponivel|nao permitido/,"recurso indisponível"],
            [/required|obrigatorio|ausente/,"campo obrigatório"],
            [/\bhtml\b|\bdoctype\b/,"resposta HTML"]
          ];
          // Filter out every upstream word outside a small, fixed validation vocabulary.
          const safeWords=new Set("a o as os um uma de do da dos das em no na nos nas e ou com sem para por deve devem pode podem ser enviado enviada enviar informado informada informar conter possui possuir suportado suportada permitido permitida permitidos permitidas formatos formato tipo tipos extensao extensoes arquivo arquivos imagem imagens item itens valido valida validos validas invalido invalida invalidos invalidas incorreto incorreta nao somente apenas aceito aceita aceitos aceitas obrigatorio obrigatoria tamanho maximo maxima minimo minima limite acima abaixo menor maior pixels pixel resolucao dimensao dimensoes largura altura jpg jpeg png gif webp svg bmp base64 mime data uri encontrado encontrada impossivel erro ao processar processamento decodificar decodificacao converter conversao upload suporta reconhecido reconhecida binario string vazio vazia nulo nula corrupto corrompida corrompido detectado detectada content type image invalid file format supported required not must be valid only allowed maximum minimum size width height encoding encoded decode failed unsupported expected".split(" "));
          try{
            const parsed=JSON.parse(raw);
            const tokens=(Array.isArray(parsed.errors)?parsed.errors.slice(0,2):[]).flatMap(item=>typeof item?.description==="string"?item.description.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().match(/[a-z0-9_-]+/g)||[]:[]);
            detail=tokens.slice(0,40).map(word=>safeWords.has(word)?word:"…").join(" ").replace(/(?:… ){2,}/g,"… ").trim();
          }catch{}
          category=checks.filter(([pattern])=>pattern.test(hints)).map(([,name])=>name).slice(0,6).join(", ")||"motivo não classificado";
        }catch{}
      }else if(response.body)await response.body.cancel().catch(()=>{});
      await db(ctx,"PATCH",{id:"eq."+id,state:"eq.creating"},{state:rejected?"rejected":"unknown"}).catch(()=>{});
      const message=[401,403].includes(response.status)?"Asaas recusou a autorização do checkout (HTTP "+response.status+"). Confira CHECKOUT:WRITE na chave Sandbox.":rejected?"Asaas recusou os dados do checkout (HTTP "+response.status+"; "+(category||"validação")+")."+(withoutImage?" A alternativa sem imagem também foi recusada.":"")+(detail?" Detalhe filtrado: "+detail+".":""):"O Asaas não confirmou a criação. Consulte o histórico.";
      return error(502,rejected?"provider_rejected":"provider_uncertain",message);
    }
    let checkout;
    try{checkout=await response.json();}catch{}
    const resolved=checkoutLinkFromResponse(checkout,"bd-sandbox-"+id);
    if(!resolved.link){
      await db(ctx,"PATCH",{id:"eq."+id,state:"eq.creating"},{state:"unknown"}).catch(()=>{});
      return error(502,"provider_uncertain","O Asaas não devolveu um link Sandbox reconhecido ("+resolved.reason+"). Confira o histórico.");
    }
    const complete={...row,state:"ready",checkout_id:checkout.id,checkout_link:resolved.link};
    const proof=await proofFor(ctx.key,complete);
    const saved=await db(ctx,"PATCH",{id:"eq."+id,state:"eq.creating"},{state:"ready",checkout_id:checkout.id,checkout_link:resolved.link,proof});
    if(!saved.ok||saved.rows.length!==1||saved.rows[0].id!==id)return error(503,"provider_uncertain","Checkout solicitado, mas o registro não foi confirmado. Não repita; consulte o histórico.");
    const attempt=await rowSummary(ctx,saved.rows[0]);
    if(!attempt.link)return error(503,"provider_uncertain","Registro não validado.");
    return json({status:"ready",scope:"isolated",message:"Checkout recorrente de teste criado no banco isolado. Pagamento e assinatura ainda não foram confirmados.",attempt},201);
  }catch{return error(503,"checkout_unavailable","Não foi possível concluir o teste. Consulte o histórico antes de tentar novamente.");}
}

