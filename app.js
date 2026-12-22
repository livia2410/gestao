const STORAGE_KEY = "gestao_etapa1_dados";
const initial = { produtos: [], categorias: ["Body splash","Hidratantes","Perfumes","Maquiagem","Outros"], clientes: [], fornecedores: [], compras: [] };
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
  ["nome","Nome do produto","text",true],["categoria","Categoria","select",true],["preco","Preço de venda (R$)","number",true],["estoqueMinimo","Estoque mínimo","number",false],["estoqueAtual","Estoque atual (inicialmente zero)","number",false],["descricao","Descrição / observações","textarea",false]
 ], columns:[["nome","Produto"],["categoria","Categoria"],["preco","Preço de venda",v=>money(v)],["estoqueMinimo","Estoque mínimo"],["estoqueAtual","Estoque atual",v=>Number(v||0)]]},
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
 const titles={inicio:"Visão geral",financeiro:"Financeiro",estoque:"Estoque",compras:"Compras",vendas:"Vendas",compras:"Compras",clientes:"Clientes",fornecedores:"Fornecedores",receber:"A receber",pagar:"A pagar",relatorios:"Relatórios",backup:"Backup e dados"};
 document.getElementById("page-title").textContent=titles[page]||"Gestão";
 render();
}
function render(){
 const root=document.getElementById("page-content");
 if(configs[currentPage]) return renderCrud(root,currentPage);
 if(currentPage==="compras") return renderPurchases(root);
 if(currentPage==="estoque") return renderStock(root);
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

function renderPurchases(root){
 const purchases=[...data.compras].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 root.innerHTML=`<div class="page-intro"><div><h2>Compras</h2><p>Registre pedidos, custos, frete, pagamentos e recebimentos das mercadorias.</p></div><button class="btn primary" onclick="newPurchase()">＋ Adicionar compra</button></div>
 <div class="stats"><div class="stat"><small>Compras registradas</small><strong>${purchases.length}</strong><span>Histórico de pedidos</span></div><div class="stat"><small>Valor total comprado</small><strong>${money(purchases.reduce((s,p)=>s+p.total,0))}</strong><span>Inclui frete e outros custos</span></div><div class="stat"><small>Mercadorias a caminho</small><strong>${purchases.reduce((s,p)=>s+p.items.reduce((a,i)=>a+Math.max(0,i.quantity-i.received),0),0)}</strong><span>Unidades ainda não recebidas</span></div><div class="stat"><small>Pagamentos pendentes</small><strong>${money(purchases.reduce((s,p)=>s+p.installments.filter(x=>!x.paid).reduce((a,x)=>a+x.amount,0),0))}</strong><span>Parcelas em aberto</span></div></div>
 <div class="toolbar"><input class="search" id="purchase-search" placeholder="Buscar por número ou fornecedor..." oninput="filterPurchases(this.value)"><span class="muted">${purchases.length} compra(s)</span></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Compra</th><th>Fornecedor</th><th>Data</th><th>Total</th><th>Recebimento</th><th>Pagamento</th><th>Ações</th></tr></thead><tbody id="purchase-body">${purchaseRows(purchases)}</tbody></table></div>`;
}
function purchaseRows(rows){
 if(!rows.length)return `<tr><td colspan="7"><div class="empty-state"><strong>Nenhuma compra registrada</strong><p>Use “Adicionar compra” para registrar seu primeiro pedido.</p></div></td></tr>`;
 return rows.map(p=>{const units=p.items.reduce((s,i)=>s+i.quantity,0),got=p.items.reduce((s,i)=>s+i.received,0),pay=p.installments.every(x=>x.paid)?"Quitada":p.installments.some(x=>x.paid)?"Parcial":"Pendente";
 return `<tr><td><b>${esc(p.number)}</b><br><span class="muted">${units} unidade(s)</span></td><td>${esc(p.supplierName)}</td><td>${new Date(p.date+"T12:00:00").toLocaleDateString("pt-BR")}</td><td>${money(p.total)}</td><td><span class="pill">${got}/${units} recebidas</span></td><td><span class="pill">${pay}</span></td><td><div class="row-actions"><button class="text-btn" onclick="purchaseDetails('${p.id}')">Detalhes</button><button class="text-btn" onclick="receivePurchase('${p.id}')">Receber</button></div></td></tr>`}).join("");
}
function filterPurchases(q){
 const rows=data.compras.filter(p=>(p.number+" "+p.supplierName).toLowerCase().includes(q.toLowerCase()));
 document.getElementById("purchase-body").innerHTML=purchaseRows(rows);
}
function newPurchase(){
 if(!data.fornecedores.length){alert("Cadastre um fornecedor antes de registrar uma compra.");setPage("fornecedores");return;}
 if(!data.produtos.length){alert("Cadastre pelo menos um produto antes de registrar uma compra.");setPage("produtos");return;}
 const supplierOptions=data.fornecedores.map((s,i)=>`${i+1}. ${s.nome}`).join("\n");
 const supplierIndex=Number(prompt("Escolha o número do fornecedor:\n"+supplierOptions))-1;
 const supplier=data.fornecedores[supplierIndex];if(!supplier)return;
 const date=prompt("Data da compra (AAAA-MM-DD):",new Date().toISOString().slice(0,10));if(!date)return;
 const itemOptions=data.produtos.map((p,i)=>`${i+1}. ${p.nome} — ${money(p.preco)}`).join("\n");
 const items=[];let addMore=true;
 while(addMore){
  const index=Number(prompt("Escolha o número do produto:\n"+itemOptions))-1;
  const product=data.produtos[index];if(!product)break;
  const quantity=Number(prompt(`Quantidade comprada de ${product.nome}:`));
  const unitCost=Number(String(prompt("Custo de aquisição por unidade (R$):","0")||"0").replace(",","."));
  if(!Number.isInteger(quantity)||quantity<1||!Number.isFinite(unitCost)||unitCost<0){alert("Quantidade ou custo inválido.");continue;}
  items.push({productId:product.id,productName:product.nome,quantity,received:0,unitCost,realUnitCost:0});
  addMore=confirm("Deseja adicionar outro produto nesta mesma compra?");
 }
 if(!items.length)return;
 const freight=Number(String(prompt("Valor do frete (R$):","0")||"0").replace(",","."));
 if(!Number.isFinite(freight)||freight<0){alert("Frete inválido.");return;}
 const subtotal=items.reduce((s,i)=>s+i.quantity*i.unitCost,0), total=subtotal+freight;
 items.forEach(i=>i.realUnitCost=i.unitCost+(subtotal?freight*(i.quantity*i.unitCost/subtotal)/i.quantity:0));
 const method=prompt("Forma de pagamento (Pix, Dinheiro, Crédito, Débito, Boleto ou Outro):","Pix")||"Outro";
 const parts=Math.max(1,Math.floor(Number(prompt("Em quantas parcelas? (1 para à vista)","1"))||1));
 const paidNow=confirm("A compra já foi totalmente paga? OK = sim; Cancelar = registrar parcelas pendentes.");
 const installments=Array.from({length:parts},(_,i)=>({id:crypto.randomUUID(),number:i+1,amount:total/parts,dueDate:date,paid:paidNow,paidAt:paidNow?date:null,method}));
 const purchase={id:crypto.randomUUID(),number:"CMP-"+String(Date.now()).slice(-7),supplierId:supplier.id,supplierName:supplier.nome,date,freight,subtotal,total,method,items,installments,createdAt:new Date().toISOString()};
 data.compras.push(purchase);saveData();render();
}
function purchaseDetails(id){
 const p=data.compras.find(x=>x.id===id);if(!p)return;
 const lines=p.items.map(i=>`${i.productName}: ${i.quantity} comprada(s), ${i.received} recebida(s), custo unitário com frete ${money(i.realUnitCost)}`).join("\n");
 const pays=p.installments.map(i=>`Parcela ${i.number}: ${money(i.amount)} — ${i.paid?"Paga":"Pendente"}`).join("\n");
 alert(`Compra ${p.number}\nFornecedor: ${p.supplierName}\nData: ${p.date}\nSubtotal: ${money(p.subtotal)}\nFrete: ${money(p.freight)}\nTotal: ${money(p.total)}\n\nPRODUTOS\n${lines}\n\nPAGAMENTOS (${p.method})\n${pays}`);
}
function receivePurchase(id){
 const p=data.compras.find(x=>x.id===id);if(!p)return;
 const pending=p.items.filter(i=>i.received<i.quantity);if(!pending.length){alert("Todos os produtos desta compra já foram recebidos.");return;}
 const options=pending.map((i,n)=>`${n+1}. ${i.productName} — faltam ${i.quantity-i.received}`).join("\n");
 const index=Number(prompt("Qual produto deseja receber?\n"+options))-1;const item=pending[index];if(!item)return;
 const remaining=item.quantity-item.received;
 const qty=Number(prompt(`Quantas unidades de ${item.productName} chegaram? (máximo ${remaining})`,String(remaining)));
 if(!Number.isInteger(qty)||qty<1||qty>remaining){alert("Quantidade inválida.");return;}
 item.received+=qty;
 const product=data.produtos.find(x=>x.id===item.productId);
 if(product)product.estoqueAtual=(Number(product.estoqueAtual)||0)+qty;
 saveData();render();
 alert(`${qty} unidade(s) recebida(s) e adicionada(s) ao estoque.`);
}
function renderStock(root){
 const stockRows=data.produtos;
 root.innerHTML=`<div class="page-intro"><div><h2>Estoque</h2><p>O estoque disponível aumenta somente quando uma mercadoria é recebida.</p></div><button class="btn primary" onclick="setPage('compras')">Ver compras</button></div>
 <div class="stats"><div class="stat"><small>Produtos cadastrados</small><strong>${stockRows.length}</strong><span>Itens no catálogo</span></div><div class="stat"><small>Unidades disponíveis</small><strong>${stockRows.reduce((s,p)=>s+(Number(p.estoqueAtual)||0),0)}</strong><span>Mercadorias recebidas</span></div><div class="stat"><small>Unidades a caminho</small><strong>${data.compras.reduce((s,p)=>s+p.items.reduce((a,i)=>a+(i.quantity-i.received),0),0)}</strong><span>Pedidos ainda não recebidos</span></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Categoria</th><th>Disponível</th><th>Estoque mínimo</th><th>Status</th></tr></thead><tbody>${stockRows.length?stockRows.map(p=>{const n=Number(p.estoqueAtual)||0,min=Number(p.estoqueMinimo)||0;return `<tr><td>${esc(p.nome)}</td><td>${esc(p.categoria)}</td><td><b>${n}</b></td><td>${min}</td><td><span class="pill">${n<=min?"Estoque baixo":"Normal"}</span></td></tr>`}).join(""):`<tr><td colspan="5"><div class="empty-state"><strong>Nenhum produto cadastrado</strong><p>Cadastre produtos antes de registrar compras.</p></div></td></tr>`}</tbody></table></div>`;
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
