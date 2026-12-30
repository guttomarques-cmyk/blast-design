import test from "node:test";
import assert from "node:assert/strict";
import {registrationInput,registerCustomer,registrationError} from "../src/customer-registration.js";
const values={fullName:" Cliente de teste ",email:" fixture@example.invalid ",password:"Synthetic-credential",confirmation:"Synthetic-credential",role:"admin",plan:"corporativo"};
const origin="https://blast-design-br.pages.dev";
test("registration sends only identity credentials and a fixed same-origin confirmation target",()=>{
 const result=registrationInput(values,origin);
 assert.deepEqual(result,{email:"fixture@example.invalid",password:values.password,options:{emailRedirectTo:origin+"/",data:{full_name:"Cliente de teste"}}});
 assert.throws(()=>registrationInput({...values,confirmation:"different"},origin),/não conferem/);
 assert.throws(()=>registrationInput({...values,password:"short",confirmation:"short"},origin),/senha/i);
 assert.throws(()=>registrationInput({...values,email:"invalid"},origin),/e-mail/);
});
test("registration without confirmation cannot return a paid, legacy, or authenticated account",async()=>{
 let called=0;
 const auth={signUp:async input=>{called++;assert.equal(input.options.data.role,undefined);return {data:{user:{id:"fixture"},session:null},error:null};}};
 assert.deepEqual(await registerCustomer(auth,values,origin),{status:"verify_email"});assert.equal(called,1);
});
test("unexpected unverified session is signed out locally",async()=>{
 let scope;
 const auth={signUp:async()=>({data:{user:{id:"fixture",email_confirmed_at:null},session:{access_token:"synthetic"}},error:null}),signOut:async opts=>{scope=opts.scope;}};
 assert.deepEqual(await registerCustomer(auth,values,origin),{status:"verify_email"});assert.equal(scope,"local");
});
test("confirmed Auth identity still only returns identity, not authorization",async()=>{
 const user={id:"fixture",email_confirmed_at:"2026-12-30"};
 const result=await registerCustomer({signUp:async()=>({data:{user,session:{}},error:null})},values,origin);
 assert.deepEqual(result,{status:"confirmed",user});
});
test("provider email problems are explicit and never promise enrollment",async()=>{
 const error={code:"email_address_not_authorized"};
 await assert.rejects(registerCustomer({signUp:async()=>({error})},values,origin),e=>e===error);
 assert.match(registrationError(error),/envio de confirmação.*não está disponível/);
 assert.match(registrationError({code:"over_email_send_rate_limit"}),/Limite temporário/);
});
