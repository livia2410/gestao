const STORAGE_KEY = "gestao_etapa1_dados";
const initial = { produtos: [], categorias: ["Body splash","Hidratantes","Perfumes","Maquiagem","Outros"], clientes: [], fornecedores: [] };
let data = loadData();
let currentPage = "inicio";
let editing = null;

function loadData(){
  try { const saved = localStorage.getItem(STORAGE_KEY); return saved ? {...initial, ...JSON.parse(saved)} : structuredClone(initial); }
  catch(e){ return structuredClone(initial); }
}
function saveData(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
function money(v){ return Number(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}); }
function esc(v=""){ return String(v).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
const configs = {
 produtos:{title:"Produtos", singular:"produto", desc:"Cadastre os itens que farão parte do seu catálogo e controle de estoque.", fields:[
  ["nome","Nome do produto","text",true],["categoria","Categoria","select",true],["preco","Preço de venda (R$)","number",true],["estoqueMinimo","Estoque mínimo","number",false],["descricao","Descrição / observações","textarea",false]
 ], columns:[["nome","Produto"],["categoria","Categoria"],["preco","Preço de venda",v=>money(v)],["estoqueMinimo","Estoque mínimo"]]},
 clientes:{title:"Clientes", singular:"cliente", desc:"Mantenha um cadastro simples para identificar compras e pagamentos.", fields:[
  ["nome","Nome do cliente","text",true],["telefone","Telefone / WhatsApp","tel",false],["observacoes","Observações","textarea",false]
 ], columns:[["nome","Cliente"],["telefone","Telefone"],["observacoes","Observações"]]},
 fornecedores:{title:"Fornecedores", singular:"fornecedor", desc:"Registre quem fornece suas mercadorias.", fields:[
  ["nome","Nome do fornecedor","text",true],["telefone","Telefone / contato","tel",false],["observacoes","Observações","textarea",false]
 ], columns:[["nome","Fornecedor"],["telefone","Contato"],["observacoes","Observações"]]}
};
function setPage(page){
 currentPage=page;
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
 const titles={inicio:"Visão geral",financeiro:"Financeiro",estoque:"Estoque",vendas:"Vendas",compras:"Compras",clientes:"Clientes",fornecedores:"Fornecedores",receber:"A receber",pagar:"A pagar",relatorios:"Relatórios",backup:"Backup e dados"};
 document.getElementById("page-title").textContent=titles[page]||"Gestão";
 render();
}
function render(){
 const root=document.getElementById("page-content");
 if(configs[currentPage]) return renderCrud(root,currentPage);
 if(currentPage==="inicio") return root.innerHTML=dashboard();
 if(currentPage==="backup") return root.innerHTML=backupPage();
 const content={
 financeiro:["Financeiro","Nesta etapa, o módulo financeiro permanece reservado. Será conectado aos registros de vendas, recebimentos e despesas nas próximas etapas."],
 estoque:["Estoque","O cadastro de produtos já está disponível. A entrada de mercadorias, lotes, compras e baixas será implementada nas próximas etapas."],
 vendas:["Vendas","O registro de vendas será implementado depois dos cadastros e das regras de estoque."],
 compras:["Compras","O registro de compras, custos, frete, parcelas e recebimento será implementado na próxima etapa."],
 receber:["A receber","As contas a receber serão geradas a partir das vendas fiadas e pagamentos pendentes."],
 pagar:["A pagar","As contas a pagar serão geradas a partir das compras e despesas."],
 relatorios:["Relatórios","Os relatórios serão ativados quando os módulos estiverem conectados."]
 }[currentPage];
 root.innerHTML=`<div class="page-intro"><div><h2>${content[0]}</h2><p>${content[1]}</p></div></div><div class="empty-state"><strong>Módulo em preparação</strong><p>Estamos desenvolvendo este módulo por etapas para manter os cálculos e os registros consistentes.</p></div>`;
}
function dashboard(){
 const total=data.produtos.length;
 return `<div class="page-intro"><div><h2>Bem-vinda ao seu sistema.</h2><p>Etapa 1 · Cadastros básicos. Os registros são salvos neste navegador.</p></div><span class="pill">ETAPA 1 · CADASTROS</span></div>
 <div class="stats"><div class="stat"><small>Produtos cadastrados</small><strong>${total}</strong><span>Itens no catálogo</span></div><div class="stat"><small>Categorias</small><strong>${data.categorias.length}</strong><span>Classificações disponíveis</span></div><div class="stat"><small>Clientes</small><strong>${data.clientes.length}</strong><span>Cadastros realizados</span></div><div class="stat"><small>Fornecedores</small><strong>${data.fornecedores.length}</strong><span>Cadastros realizados</span></div></div>
 <div class="quick-grid"><div class="panel"><h3>Cadastros do sistema</h3><div class="steps"><div class="step"><em>01</em><span><b>Produtos</b> · catálogo e preço de venda</span></div><div class="step"><em>02</em><span><b>Categorias</b> · organização dos produtos</span></div><div class="step"><em>03</em><span><b>Clientes</b> · identificação de compradores</span></div><div class="step"><em>04</em><span><b>Fornecedores</b> · contatos de compra</span></div></div></div><div class="panel"><h3>Próxima etapa</h3><p>Depois de testar os cadastros, vamos construir compras, recebimento de mercadorias, lotes e atualização automática do estoque.</p><button class="btn primary" onclick="setPage('produtos')">Cadastrar primeiro produto</button></div></div>`;
}
function renderCrud(root,type){
 const c=configs[type], rows=data[type];
 root.innerHTML=`<div class="page-intro"><div><h2>${c.title}</h2><p>${c.desc}</p></div><button class="btn primary" onclick="openForm('${type}')">＋ Novo ${c.singular}</button></div>
 ${type==="produtos"?`<div class="panel"><h3>Categorias</h3><p>Escolha uma categoria ao cadastrar o produto. Para adicionar uma nova, use o campo de categoria no formulário do produto.</p><div class="toolbar">${data.categorias.map((x,i)=>`<span class="pill">${esc(x)} <button class="text-btn" onclick="removeCategory(${i})" title="Remover categoria">×</button></span>`).join(" ")}<button class="btn secondary" onclick="addCategory()">＋ Nova categoria</button></div></div>`:""}
 <div class="toolbar"><input class="search" id="table-search" placeholder="Buscar ${c.title.toLowerCase()}..." oninput="filterRows('${type}',this.value)"><span class="muted">${rows.length} registro(s)</span></div>
 <div class="table-wrap"><table class="data-table"><thead><tr>${c.columns.map(x=>`<th>${x[1]}</th>`).join("")}<th>Ações</th></tr></thead><tbody id="table-body">${tableRows(type,rows)}</tbody></table></div>`;
}
function tableRows(type,rows){
 const c=configs[type];
 if(!rows.length) return `<tr><td colspan="${c.columns.length+1}"><div class="empty-state"><strong>Nenhum cadastro ainda</strong><p>Use o botão “Novo ${c.singular}” para adicionar o primeiro registro.</p></div></td></tr>`;
 return rows.map(r=>`<tr>${c.columns.map(col=>`<td>${esc(col[2]?col[2](r[col[0]]):r[col[0]]||"—")}</td>`).join("")}<td><div class="row-actions"><button class="text-btn" onclick="openForm('${type}','${r.id}')">Editar</button><button class="text-btn" onclick="deleteRecord('${type}','${r.id}')">Excluir</button></div></td></tr>`).join("");
}
function filterRows(type,q){
 const rows=data[type].filter(r=>Object.values(r).join(" ").toLowerCase().includes(q.toLowerCase()));
 document.getElementById("table-body").innerHTML=tableRows(type,rows);
}
function openForm(type,id=null){
 editing={type,id}; const c=configs[type], record=id?data[type].find(x=>x.id===id):{};
 document.getElementById("dialog-kicker").textContent=c.title.toUpperCase();
 document.getElementById("dialog-title").textContent=id?`Editar ${c.singular}`:`Novo ${c.singular}`;
 document.getElementById("form-fields").innerHTML=c.fields.map(([key,label,kind,required])=>{
  let control="";
  if(kind==="select") control=`<select name="${key}" ${required?"required":""}><option value="">Selecione</option>${data.categorias.map(cat=>`<option ${record[key]===cat?"selected":""}>${esc(cat)}</option>`).join("")}</select>`;
  else if(kind==="textarea") control=`<textarea name="${key}">${esc(record[key]||"")}</textarea>`;
  else control=`<input name="${key}" type="${kind}" ${kind==="number"?'min="0" step="0.01"':""} value="${esc(record[key]??"")}" ${required?"required":""} ${kind==="number"?'placeholder="0,00"':""}>`;
  return `<div class="field ${kind==="textarea"?"full":""}"><label>${label}${required?" *":""}</label>${control}</div>`;
 }).join("");
 document.getElementById("record-dialog").showModal();
}
const recordForm = document.getElementById("record-form");
if (recordForm) recordForm.addEventListener("submit",e=>{
 e.preventDefault(); if(!editing)return;
 const c=configs[editing.type], form=new FormData(e.currentTarget), obj={};
 c.fields.forEach(([key,,kind])=>{let val=form.get(key)||"";obj[key]=kind==="number"?(Number(String(val).replace(",","."))||0):String(val).trim();});
 if(editing.id){const i=data[editing.type].findIndex(x=>x.id===editing.id);data[editing.type][i]={...data[editing.type][i],...obj};}
 else data[editing.type].push({id:crypto.randomUUID(),createdAt:new Date().toISOString(),...obj});
 saveData(); document.getElementById("record-dialog").close();render();
});
function deleteRecord(type,id){
 if(!confirm("Deseja realmente excluir este cadastro?"))return;
 data[type]=data[type].filter(x=>x.id!==id);saveData();render();
}
function addCategory(){
 const name=prompt("Nome da nova categoria:");
 if(!name||!name.trim())return;
 if(data.categorias.some(x=>x.toLowerCase()===name.trim().toLowerCase())){alert("Essa categoria já existe.");return;}
 data.categorias.push(name.trim());saveData();render();
}
function removeCategory(i){
 const name=data.categorias[i];
 if(data.produtos.some(p=>p.categoria===name)){alert("Não é possível remover: existem produtos vinculados a esta categoria. Edite esses produtos primeiro.");return;}
 if(confirm(`Remover a categoria “${name}”?`)){data.categorias.splice(i,1);saveData();render();}
}
function backupPage(){
 return `<div class="page-intro"><div><h2>Backup e dados</h2><p>Exporte uma cópia dos cadastros deste navegador ou restaure um arquivo JSON criado por este sistema.</p></div></div>
 <div class="panel"><h3>Baixar backup</h3><p>O arquivo inclui produtos, categorias, clientes e fornecedores cadastrados neste navegador.</p><button class="btn primary" onclick="downloadBackup()">Baixar backup (.json)</button></div>
 <div class="panel"><h3>Restaurar backup</h3><p>A restauração substitui os cadastros atuais pelos dados do arquivo escolhido. Faça um backup antes de continuar.</p><button class="btn secondary" onclick="document.getElementById('backup-file').click()">Selecionar arquivo de backup</button></div>
 <div class="panel"><h3>Dados locais</h3><p>Os dados ficam no armazenamento deste navegador e neste dispositivo. Limpar os dados do navegador pode apagá-los. Não use esta versão para informações sensíveis ou como único registro do negócio.</p><button class="btn danger" onclick="clearAll()">Apagar todos os cadastros de teste</button></div>`;
}
function downloadBackup(){
 const payload={app:"Gestão Financeiro & Estoque",version:1,createdAt:new Date().toISOString(),data};
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
 const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`backup-gestao-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(a.href);
}
const backupFileInput = document.getElementById("backup-file");
if (backupFileInput) backupFileInput.addEventListener("change",async e=>{
 const file=e.target.files[0];if(!file)return;
 try{const parsed=JSON.parse(await file.text());if(parsed.app!=="Gestão Financeiro & Estoque"||!parsed.data||!Array.isArray(parsed.data.produtos)||!Array.isArray(parsed.data.clientes))throw new Error("Arquivo incompatível");
 if(!confirm("Atenção: a restauração substituirá todos os cadastros atuais deste navegador. Deseja continuar?"))return;
 data={...initial,...parsed.data};saveData();render();alert("Backup restaurado.");}
 catch(err){alert("Não foi possível restaurar. Verifique se selecionou um backup válido deste sistema.");}
 e.target.value="";
});
function clearAll(){if(!confirm("Isso apagará todos os cadastros de teste deste navegador. Deseja continuar?"))return;if(!confirm("Confirmação final: apagar produtos, clientes, fornecedores e categorias personalizadas?"))return;data=structuredClone(initial);saveData();render();}
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>setPage(b.dataset.page)));
const closeDialogButton = document.getElementById("close-dialog");
if (closeDialogButton) closeDialogButton.onclick=()=>document.getElementById("record-dialog")?.close();
const cancelDialogButton = document.getElementById("cancel-dialog");
if (cancelDialogButton) cancelDialogButton.onclick=()=>document.getElementById("record-dialog")?.close();
const todayElement = document.getElementById("today");
if (todayElement) todayElement.textContent=new Date().toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit",month:"short",year:"numeric"});
setPage("inicio");
