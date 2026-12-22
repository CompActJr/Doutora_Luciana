import { test } from "node:test";
import assert from "node:assert/strict";
import { redact, safeConversation } from "../src/modules/ai/privacy.js";
import { profileName } from "../src/modules/handoffs/service.js";

test("Somente nomes simples no aviso",()=>{
  for(const input of ["Ana https://example.invalid","<b>Ana</b>","000.000.000-00","Ana Aviso clique aqui","5511999990000","PIX"]) assert.equal(profileName(input),null);
  assert.equal(profileName("Ana Maria D’Ávila"),"Ana Maria D’Ávila");
});
test("dados sensíveis são ocultados antes da IA, sem apagar o pedido",()=>{
  for(const [text,expected] of [
    ["Sou Ana, meu cpf é 529.982.247-25, quero marcar","Sou Ana, meu cpf é [número omitido], quero marcar"],
    ["fone 53981404341 pode ser?","fone [número omitido] pode ser?"],
    ["meu email é ana.b@gmail.com viu","meu email é [e-mail omitido] viu"],
    ["olha https://foo.invalid/exame.pdf e www.bar.com","olha [link omitido] e [link omitido]"],
    ["doctoralia.com.br/luciana é dela?","[link omitido] é dela?"],
    ["529\u200B98224725","[número omitido]"],
  ]) assert.equal(redact(text),expected);
  assert.equal(safeConversation([{role:"user",content:"cpf 52998224725"}])[0].content,"cpf [número omitido]");
});
test("palavras comuns, datas e horas chegam inteiras à IA",()=>{
  for(const text of ["CPF dela?","sou servidor público","a casa dela é no Cassino","vi no doctoralia.com.br","dia 28/12/2026 às 14:30","2026-12-28T10:00","R$ 1.390,00","pode corrigir meus dados?","👩‍⚕️ oi"]) assert.equal(redact(text),text);
});
