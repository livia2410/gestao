const STORAGE_KEY = "gestao_etapa1_dados";
const initial = {
  produtos: [], categorias: ["Body splash","Hidratantes","Perfumes","Maquiagem","Outros"],
  clientes: [], fornecedores: [], compras: [], vendas: [], retiradas: [], descontos: [], despesas: [], movimentacoes: [], estoqueMovimentos: []
};
let data = loadData();
let currentPage = "inicio";
let editing = null;
let cloudReady = false;
let cloudUser = null;
let cloudSaveQueue = Promise.resolve();

function loadData(){
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? {...initial, ...JSON.parse(saved)} : structuredClone(initial);
  } catch(e){ return structuredClone(initial); }
}
function saveData(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  if(cloudReady && cloudUser){
    const snapshot=JSON.parse(JSON.stringify(data));
    cloudSaveQueue=cloudSaveQueue.then(async()=>{
      setSyncStatus("Salvando na nuvem…");
      const {error}=await window.supabaseClient.from("user_data").upsert(
        {user_id:cloudUser.id,payload:snapshot,updated_at:new Date().toISOString()},
        {onConflict:"user_id"}
      );
      if(error){console.error("Falha ao sincronizar:",error);setSyncStatus("Erro ao sincronizar");}
      else setSyncStatus("Sincronizado");
    }).catch(error=>{console.error(error);setSyncStatus("Erro ao sincronizar");});
  }
}
function money(v){ return Number(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}); }
function esc(v=""){ return String(v).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function parseLocalizedNumber(raw){
  let text=String(raw??"").trim().replace(/R\$|\s/g,"");
  if(!text)return 0;
  if(text.includes(",")) text=text.replace(/\./g,"").replace(",",".");
  else if((text.match(/\./g)||[]).length>1 || /^-?\d{1,3}(\.\d{3})+$/.test(text)) text=text.replace(/\./g,"");
  return Number(text);
}
function numPrompt(message, fallback="0"){
  const raw=prompt(message,fallback);
  if(raw===null)return null;
  const value=parseLocalizedNumber(raw);
  return Number.isFinite(value)?value:NaN;
}
const configs = {
  produtos:{title:"Produtos",singular:"produto",desc:"Cadastre os itens do catálogo e controle o estoque.",fields:[
    ["nome","Nome do produto","text",true],["categoria","Categoria","select",true],["preco","Preço de venda (R$)","number",true],
    ["estoqueMinimo","Estoque mínimo","number",false],["estoqueAtual","Estoque atual","number",false],["descricao","Descrição / observações","textarea",false]
  ],columns:[["nome","Produto"],["categoria","Categoria"],["preco","Preço de venda",v=>money(v)],["estoqueMinimo","Estoque mínimo"],["estoqueAtual","Estoque atual",v=>Number(v||0)]]},
  clientes:{title:"Clientes",singular:"cliente",desc:"Mantenha os dados dos compradores.",fields:[
    ["nome","Nome do cliente","text",true],["telefone","Telefone / WhatsApp","tel",false],["canal","Contato por","channel",true],["observacoes","Observações","textarea",false]
  ],columns:[["nome","Cliente"],["telefone","Telefone"],["canal","Contato por"],["observacoes","Observações"]]},
  fornecedores:{title:"Fornecedores",singular:"fornecedor",desc:"Registre quem fornece suas mercadorias.",fields:[
    ["nome","Nome do fornecedor","text",true],["telefone","Telefone / contato","tel",false],["observacoes","Observações","textarea",false]
  ],columns:[["nome","Fornecedor"],["telefone","Contato"],["observacoes","Observações"]]}
};

function setPage(page){
  currentPage=page;
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  const titles={inicio:"Visão geral",produtos:"Produtos",financeiro:"Financeiro",estoque:"Estoque",compras:"Compras",vendas:"Vendas",clientes:"Clientes",fornecedores:"Fornecedores",receber:"A receber",pagar:"A pagar",relatorios:"Relatórios",backup:"Backup e dados"};
  document.getElementById("page-title").textContent=titles[page]||"Gestão";
  render();
}
function render(){
  const root=document.getElementById("page-content");
  if(configs[currentPage]) return renderCrud(root,currentPage);
  if(currentPage==="compras") return renderPurchases(root);
  if(currentPage==="estoque") return renderStock(root);
  if(currentPage==="vendas") return renderSales(root);
  if(currentPage==="receber") return renderReceivables(root);
  if(currentPage==="financeiro") return renderFinance(root);
  if(currentPage==="pagar") return renderPayables(root);
  if(currentPage==="relatorios") return renderReports(root);
  if(currentPage==="inicio") return root.innerHTML=dashboard();
  if(currentPage==="backup") return root.innerHTML=backupPage();
  root.innerHTML=`<div class="empty-state"><strong>Módulo não encontrado</strong></div>`;
}


function averageProductCost(productId){
  const entries=(data.compras||[]).flatMap(p=>(p.items||[]).filter(i=>i.productId===productId).map(i=>({
    qty:Number(i.received)||0,
    cost:Number(i.realUnitCost)>0?Number(i.realUnitCost):(Number(i.unitCost)||0)
  }))).filter(x=>x.qty>0);
  const qty=entries.reduce((a,x)=>a+x.qty,0);
  return qty?entries.reduce((a,x)=>a+x.qty*x.cost,0)/qty:0;
}
function productCostLabel(productId){
  const cost=averageProductCost(productId);
  return cost>0?money(cost):"custo não cadastrado";
}

/* COMPRAS E ESTOQUE */
function renderPurchases(root){
  const purchases=[...data.compras].sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||""));
  root.innerHTML=`<div class="page-intro"><div><h2>Compras</h2><p>Registre pedidos, custos, frete, pagamentos e recebimentos.</p></div><div><button class="btn secondary" onclick="setPage('produtos');openForm('produtos')">＋ Cadastrar produto</button> <button class="btn primary" onclick="newPurchase()">＋ Adicionar compra</button></div></div>
  <div class="stats">
    <div class="stat"><small>Compras registradas</small><strong>${purchases.length}</strong><span>Histórico de pedidos</span></div>
    <div class="stat"><small>Valor total comprado</small><strong>${money(purchases.reduce((s,p)=>s+(Number(p.total)||0),0))}</strong><span>Inclui frete e custos</span></div>
    <div class="stat"><small>Mercadorias a caminho</small><strong>${purchases.reduce((s,p)=>s+(p.items||[]).reduce((a,i)=>a+Math.max(0,(Number(i.quantity)||0)-(Number(i.received)||0)),0),0)}</strong><span>Unidades não recebidas</span></div>
    <div class="stat"><small>Pagamentos pendentes</small><strong>${money(purchases.reduce((s,p)=>s+(p.installments||[]).filter(x=>!x.paid).reduce((a,x)=>a+(Number(x.amount)||0),0),0))}</strong><span>Parcelas em aberto</span></div>
  </div>
  <div class="toolbar"><input class="search" id="purchase-search" placeholder="Buscar por número ou fornecedor..." oninput="filterPurchases(this.value)"><span class="muted">${purchases.length} compra(s)</span></div>
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Compra</th><th>Fornecedor</th><th>Data</th><th>Total</th><th>Recebimento</th><th>Pagamento</th><th>Ações</th></tr></thead><tbody id="purchase-body">${purchaseRows(purchases)}</tbody></table></div>`;
}
function purchaseRows(rows){
  if(!rows.length)return `<tr><td colspan="7"><div class="empty-state"><strong>Nenhuma compra registrada</strong><p>Use “Adicionar compra” para registrar um pedido.</p></div></td></tr>`;
  return rows.map(p=>{
    const items=p.items||[], payments=p.installments||[];
    const units=items.reduce((s,i)=>s+(Number(i.quantity)||0),0),got=items.reduce((s,i)=>s+(Number(i.received)||0),0);
    const pay=payments.length&&payments.every(x=>x.paid)?"Quitada":payments.some(x=>x.paid)?"Parcial":"Pendente";
    return `<tr><td><b>${esc(p.number||"Compra")}</b><br><span class="muted">${units} unidade(s)</span></td><td>${esc(p.supplierName||"—")}</td><td>${p.date?new Date(p.date+"T12:00:00").toLocaleDateString("pt-BR"):"—"}</td><td>${money(p.total)}</td><td><span class="pill">${got}/${units} recebidas</span></td><td><span class="pill">${pay}</span></td><td><div class="row-actions"><button class="text-btn" onclick="purchaseDetails('${p.id}')">Detalhes</button><button class="text-btn" onclick="editPurchase('${p.id}')">Alterar</button><button class="text-btn" onclick="receivePurchase('${p.id}')">Receber</button><button class="text-btn" onclick="deletePurchase('${p.id}')">Excluir</button></div></td></tr>`;
  }).join("");
}
function filterPurchases(q){
  const rows=data.compras.filter(p=>((p.number||"")+" "+(p.supplierName||"")).toLowerCase().includes(q.toLowerCase()));
  document.getElementById("purchase-body").innerHTML=purchaseRows(rows);
}
function newPurchase(){
  if(!data.fornecedores.length){alert("Cadastre um fornecedor antes de registrar uma compra.");setPage("fornecedores");return;}
  if(!data.produtos.length){alert("Cadastre pelo menos um produto antes de registrar uma compra.");setPage("produtos");return;}
  const supplierSearch=prompt("Digite o nome ou parte do nome do fornecedor:");
  if(supplierSearch===null)return;
  const supplierMatches=data.fornecedores.filter(s=>s.nome.toLowerCase().includes(supplierSearch.trim().toLowerCase()));
  if(!supplierMatches.length){alert("Nenhum fornecedor encontrado.");return;}
  const supplierIndex=Number(prompt("Escolha o fornecedor:\n"+supplierMatches.map((s,i)=>`${i+1}. ${s.nome}`).join("\n")))-1;
  const supplier=supplierMatches[supplierIndex];if(!supplier)return;
  const date=prompt("Data da compra (AAAA-MM-DD):",new Date().toISOString().slice(0,10));if(!date)return;
  const items=[];let addMore=true;
  while(addMore){
    const search=prompt("Digite o nome ou parte do nome do produto:");
    if(search===null)break;
    const matches=data.produtos.filter(p=>p.nome.toLowerCase().includes(search.trim().toLowerCase()));
    if(!matches.length){alert("Nenhum produto encontrado. Tente outro nome.");continue;}
    const index=Number(prompt("Escolha o produto:\n"+matches.map((p,i)=>`${i+1}. ${p.nome} | ${p.categoria||"Sem categoria"} | Estoque: ${Number(p.estoqueAtual)||0}`).join("\n")))-1;
    const product=matches[index];if(!product)continue;
    const quantity=numPrompt(`Quantidade comprada de ${product.nome}:`);if(quantity===null)break;
    const unitCost=numPrompt("Custo de aquisição por unidade (R$):","0");
    if(!Number.isInteger(quantity)||quantity<1||unitCost===null||!Number.isFinite(unitCost)||unitCost<0){alert("Quantidade ou custo inválido.");continue;}
    items.push({productId:product.id,productName:product.nome,category:product.categoria||"",quantity,received:0,unitCost,realUnitCost:0});
    addMore=confirm("Deseja adicionar outro produto nesta mesma compra?");
  }
  if(!items.length)return;
  const freight=numPrompt("Valor do frete (R$):","0");
  if(freight===null||!Number.isFinite(freight)||freight<0){alert("Frete inválido.");return;}
  const subtotal=items.reduce((s,i)=>s+i.quantity*i.unitCost,0),total=subtotal+freight;
  items.forEach(i=>i.realUnitCost=i.unitCost+(subtotal?freight*(i.quantity*i.unitCost/subtotal)/i.quantity:0));
  const method=prompt("Forma de pagamento (Pix, Dinheiro, Crédito, Débito, Boleto ou Outro):","Pix")||"Outro";
  const parts=Math.max(1,Math.floor(Number(prompt("Em quantas parcelas? (1 para à vista)","1"))||1));
  const paidNow=confirm("A compra já foi totalmente paga? OK = sim; Cancelar = parcelas pendentes.");
  const installments=Array.from({length:parts},(_,i)=>({id:crypto.randomUUID(),number:i+1,amount:total/parts,dueDate:date,paid:paidNow,paidAt:paidNow?date:null,method}));
  data.compras.push({id:crypto.randomUUID(),number:"CMP-"+String(Date.now()).slice(-7),supplierId:supplier.id,supplierName:supplier.nome,date,freight,subtotal,total,method,items,installments,createdAt:new Date().toISOString()});
  saveData();render();
}
function purchaseDetails(id){
  const p=data.compras.find(x=>x.id===id);if(!p)return;
  const items=p.items||[],payments=p.installments||[];
  const received=items.reduce((sum,i)=>sum+(Number(i.received)||0),0);
  const units=items.reduce((sum,i)=>sum+(Number(i.quantity)||0),0);
  let dialog=document.getElementById("purchase-detail-dialog");
  if(!dialog){
    dialog=document.createElement("dialog");dialog.id="purchase-detail-dialog";
    dialog.style.width="min(1080px, calc(100% - 24px))";
    dialog.style.maxHeight="88vh";dialog.style.overflowY="auto";
    document.body.appendChild(dialog);
  }
  dialog.innerHTML=`<div class="dialog-head"><div><small>DETALHES DA COMPRA</small><h2>${esc(p.number||"Compra")}</h2></div><button type="button" class="icon-btn" onclick="document.getElementById('purchase-detail-dialog').close()">×</button></div>
  <div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))">
    <div class="stat"><small>Total da compra</small><strong>${money(p.total)}</strong></div>
    <div class="stat"><small>Mercadorias recebidas</small><strong>${received}/${units}</strong></div>
    <div class="stat"><small>Frete</small><strong>${money(p.freight)}</strong></div>
  </div>
  <div class="panel"><h3>Informações gerais</h3><p><b>Fornecedor:</b> ${esc(p.supplierName||"—")}<br><b>Data:</b> ${p.date?new Date(p.date+"T12:00:00").toLocaleDateString("pt-BR"):"—"}<br><b>Forma de pagamento:</b> ${esc(p.method||"—")}<br><b>Subtotal dos produtos:</b> ${money(p.subtotal)}</p></div>
  <div class="page-intro" style="margin-top:20px"><div><h3>Produtos da compra</h3><p>Custos unitários e quantidades completas.</p></div></div>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px">${items.map(i=>{const prod=data.produtos.find(x=>x.id===i.productId);const qty=Number(i.quantity)||0;return `<div class="panel" style="margin:0;min-width:0"><h3 style="overflow-wrap:anywhere">${esc(i.productName||"—")}</h3><p><b>Categoria:</b> ${esc(i.category||prod?.categoria||"—")}<br><b>Quantidade comprada:</b> ${qty}<br><b>Recebida:</b> ${Number(i.received)||0}<br><b>Falta receber:</b> ${Math.max(0,qty-(Number(i.received)||0))}<br><b>Custo unitário:</b> ${money(i.unitCost)}<br><b>Unitário com frete:</b> ${money(i.realUnitCost)}<br><b>Total deste produto:</b> ${money(qty*(Number(i.realUnitCost)||Number(i.unitCost)||0))}</p></div>`;}).join("")||`<div class="empty-state">Nenhum produto nesta compra.</div>`}</div>
  <div class="page-intro" style="margin-top:20px"><div><h3>Parcelas e pagamentos</h3><p>Forma de pagamento: ${esc(p.method||"—")}</p></div></div>
  <div class="table-wrap" style="overflow-x:auto"><table class="data-table"><thead><tr><th>Parcela</th><th>Vencimento</th><th>Valor</th><th>Status</th><th>Data do pagamento</th></tr></thead><tbody>${payments.map(i=>`<tr><td>${i.number||"—"}</td><td>${i.dueDate||"—"}</td><td>${money(i.amount)}</td><td>${i.paid?"Paga":"Pendente"}</td><td>${i.paidAt||"—"}</td></tr>`).join("")||`<tr><td colspan="5">Nenhuma parcela registrada.</td></tr>`}</tbody></table></div>
  <div class="dialog-actions" style="margin-top:18px"><button type="button" class="btn secondary" onclick="document.getElementById('purchase-detail-dialog').close()">Fechar</button><button type="button" class="btn primary" onclick="document.getElementById('purchase-detail-dialog').close();editPurchase('${p.id}')">Alterar compra</button></div>`;
  dialog.showModal();
}
function editPurchase(id){
  const purchaseIndex=data.compras.findIndex(x=>x.id===id);if(purchaseIndex<0)return;
  const p=structuredClone(data.compras[purchaseIndex]);
  const currentSupplier=data.fornecedores.find(x=>x.id===p.supplierId);
  const supplierSearch=prompt('Digite o nome ou parte do nome do fornecedor:',currentSupplier?.nome||p.supplierName||'');
  if(supplierSearch===null)return;
  const supplierMatches=data.fornecedores.filter(x=>x.nome.toLowerCase().includes(supplierSearch.trim().toLowerCase()));
  if(!supplierMatches.length){alert('Nenhum fornecedor encontrado.');return;}
  const supplierChoice=Number(prompt('Selecione o fornecedor:\n'+supplierMatches.map((x,i)=>(i+1)+'. '+x.nome).join('\n'),String(Math.max(1,supplierMatches.findIndex(x=>x.id===p.supplierId)+1))));
  const supplier=supplierMatches[supplierChoice-1];if(!supplier){alert('Fornecedor inválido.');return;}
  const date=prompt('Data da compra (AAAA-MM-DD):',p.date||'');if(!date)return;
  const updated=[];
  for(let n=0;n<(p.items||[]).length;n++){
    const old=p.items[n],prod=data.produtos.find(x=>x.id===old.productId);
    const label=(n+1)+'. '+old.productName+' | Categoria: '+(old.category||'Sem categoria')+' | Recebido: '+(old.received||0);
    const keep=confirm(label+'\n\nOK = manter/editar este item; Cancelar = remover (se ainda não recebido).');
    if(!keep){if((old.received||0)>0){alert('Este item já teve recebimento e não pode ser removido.');return;}continue;}
    const quantity=numPrompt('Quantidade total de '+old.productName+' (mínimo '+(old.received||0)+' já recebida):',String(old.quantity));if(quantity===null)return;
    const unitCost=numPrompt('Custo unitário de '+old.productName+' (R$):',String(old.unitCost||0));if(unitCost===null)return;
    if(!Number.isInteger(quantity)||quantity<(old.received||0)||!Number.isFinite(unitCost)||unitCost<0){alert('Quantidade ou custo inválido.');return;}
    updated.push({...structuredClone(old),quantity,unitCost,productName:old.productName,category:old.category||""});
  }
  while(confirm('Deseja adicionar outro produto a esta compra?')){
    const search=prompt('Digite o nome ou parte do nome do produto:');if(search===null)break;
    const matches=data.produtos.filter(x=>x.nome.toLowerCase().includes(search.trim().toLowerCase()));
    if(!matches.length){alert('Nenhum produto encontrado.');continue;}
    const choice=Number(prompt('Selecione o produto:\n'+matches.map((x,i)=>(i+1)+'. '+x.nome+' | Categoria: '+(x.categoria||'Sem categoria')).join('\n')));
    const product=matches[choice-1];if(!product){alert('Produto inválido.');continue;}
    const quantity=numPrompt('Quantidade de '+product.nome+':','1');if(quantity===null)break;
    const unitCost=numPrompt('Custo unitário de '+product.nome+' (R$):','0');if(unitCost===null)break;
    if(!Number.isInteger(quantity)||quantity<1||!Number.isFinite(unitCost)||unitCost<0){alert('Quantidade ou custo inválido.');continue;}
    updated.push({productId:product.id,productName:product.nome,category:product.categoria||"",quantity,received:0,unitCost,realUnitCost:unitCost});
  }
  if(!updated.length){alert('A compra precisa ter pelo menos um produto.');return;}
  const freight=numPrompt('Frete (R$):',String(p.freight||0));if(freight===null||!Number.isFinite(freight)||freight<0)return;
  const subtotal=updated.reduce((sum,i)=>sum+i.quantity*i.unitCost,0),total=subtotal+freight;
  updated.forEach(i=>i.realUnitCost=i.unitCost+(subtotal?(freight*(i.quantity*i.unitCost/subtotal)/i.quantity):0));
  const method=prompt('Forma de pagamento:',p.method||'Pix');if(method===null)return;
  const installments=structuredClone(p.installments||[]);
  const paidInstallments=installments.filter(i=>i.paid);
  const paidTotal=paidInstallments.reduce((sum,i)=>sum+(Number(i.amount)||0),0);
  if(paidTotal>total+0.009){alert("O novo total é menor que o valor que já foi pago. Não é seguro salvar essa alteração.");return;}
  const minParts=paidInstallments.length+(total-paidTotal>0.009?1:0);
  const askedParts=Math.max(1,Math.floor(Number(prompt('Quantidade total de parcelas (incluindo as já pagas):',String(Math.max(minParts,installments.length,1))))||1));
  if(askedParts<minParts){alert("A quantidade de parcelas não pode ser menor que as parcelas já pagas.");return;}
  const unpaidOld=installments.filter(i=>!i.paid);
  const unpaidCount=askedParts-paidInstallments.length;
  const remainingTotal=Math.max(0,total-paidTotal);
  const newInstallments=[
    ...paidInstallments.map(i=>({...i})),
    ...Array.from({length:unpaidCount},(_,n)=>({
      id:unpaidOld[n]?.id||crypto.randomUUID(),number:paidInstallments.length+n+1,
      amount:unpaidCount?remainingTotal/unpaidCount:0,dueDate:unpaidOld[n]?.dueDate||date,
      paid:false,paidAt:null,method
    }))
  ];
  if(!confirm('Salvar as alterações desta compra? Confira fornecedor, itens, quantidades, custos e pagamentos.'))return;
  p.supplierId=supplier.id;p.supplierName=supplier.nome;p.date=date;p.freight=freight;p.subtotal=subtotal;p.total=total;p.method=method;p.items=updated.map(item=>structuredClone(item));p.installments=newInstallments.map(item=>structuredClone(item));
  data.compras[purchaseIndex]=p;
  saveData();render();alert('Compra alterada com sucesso.');
}
function receivePurchase(id){
  const p=data.compras.find(x=>x.id===id);if(!p)return;
  const pending=(p.items||[]).filter(i=>i.received<i.quantity);
  if(!pending.length){alert("Todos os produtos desta compra já foram recebidos.");return;}
  const options=pending.map((i,n)=>`${n+1}. ${i.productName} — faltam ${i.quantity-i.received}`).join("\n");
  const index=Number(prompt("Qual produto deseja receber?\n"+options))-1,item=pending[index];if(!item)return;
  const remaining=item.quantity-item.received,qty=numPrompt(`Quantas unidades de ${item.productName} chegaram? (máximo ${remaining})`,String(remaining));
  if(!Number.isInteger(qty)||qty<1||qty>remaining){alert("Quantidade inválida.");return;}
  item.received+=qty;
  item.receiptHistory=item.receiptHistory||[];
  const receivedAt=new Date().toISOString().slice(0,10);
  item.receiptHistory.push({quantity:qty,date:receivedAt});
  const product=data.produtos.find(x=>x.id===item.productId);
  if(product)product.estoqueAtual=(Number(product.estoqueAtual)||0)+qty;
  data.estoqueMovimentos=data.estoqueMovimentos||[];
  data.estoqueMovimentos.push({id:crypto.randomUUID(),date:receivedAt,type:"Entrada de compra",productId:item.productId,productName:item.productName,quantity:qty,reference:p.number});
  saveData();render();alert(`${qty} unidade(s) recebida(s) e adicionada(s) ao estoque.`);
}
function deletePurchase(id){
  const p=data.compras.find(x=>x.id===id);if(!p)return;
  const received=(p.items||[]).reduce((s,i)=>s+(Number(i.received)||0),0);
  if(!confirm(`Excluir ${p.number}?\n\nSerão removidas também as parcelas desta compra. ${received} unidade(s) já recebidas serão descontadas do estoque.\n\nUse apenas para compras registradas por engano ou testes.`))return;
  for(const item of (p.items||[])){
    const product=data.produtos.find(x=>x.id===item.productId);
    const qty=Number(item.received)||0;
    if(product && qty>(Number(product.estoqueAtual)||0)){
      alert(`Não foi possível excluir: o estoque de "${product.nome}" está menor que a quantidade recebida nesta compra. Revise as movimentações primeiro.`);
      return;
    }
  }
  (p.items||[]).forEach(item=>{
    const product=data.produtos.find(x=>x.id===item.productId);
    if(product)product.estoqueAtual=(Number(product.estoqueAtual)||0)-(Number(item.received)||0);
    if(Number(item.received)>0){data.estoqueMovimentos=data.estoqueMovimentos||[];data.estoqueMovimentos.push({id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),type:"Estorno de compra excluída",productId:item.productId,productName:item.productName,quantity:-Number(item.received),reference:p.number});}
  });
  data.compras=data.compras.filter(x=>x.id!==id);saveData();render();alert("Compra excluída.");
}
function renderStock(root){
 const rows=data.produtos, rs=[...(data.retiradas||[])].sort((a,b)=>(b.date||"").localeCompare(a.date||""));
 root.innerHTML=`<div class="page-intro"><div><h2>Estoque</h2><p>Entradas, saídas, ajustes e histórico por produto.</p></div><div><button class="btn primary" onclick="setPage('produtos')">＋ Cadastrar produto</button> <button class="btn" onclick="adjustStock()">Ajustar estoque</button> <button class="btn" onclick="setPage('compras')">Ver compras</button> <button class="btn" onclick="registerOwnUse()">Retirar para uso próprio</button></div></div>
 <div class="stats"><div class="stat"><small>Produtos cadastrados</small><strong>${rows.length}</strong><span>Itens no catálogo</span></div><div class="stat"><small>Unidades disponíveis</small><strong>${rows.reduce((a,p)=>a+(Number(p.estoqueAtual)||0),0)}</strong><span>Mercadorias recebidas</span></div><div class="stat"><small>Unidades a caminho</small><strong>${data.compras.reduce((a,p)=>a+(p.items||[]).reduce((b,i)=>b+Math.max(0,(Number(i.quantity)||0)-(Number(i.received)||0)),0),0)}</strong><span>Pedidos não recebidos</span></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Categoria</th><th>Disponível</th><th>Mínimo</th><th>Status</th></tr></thead><tbody>${rows.map(p=>{const n=Number(p.estoqueAtual)||0,m=Number(p.estoqueMinimo)||0;return `<tr><td>${esc(p.nome)}</td><td>${esc(p.categoria)}</td><td>${n}</td><td>${m}</td><td><span class="pill">${n<=m?"Estoque baixo":"Normal"}</span></td></tr>`}).join("")||`<tr><td colspan="5">Nenhum produto cadastrado.</td></tr>`}</tbody></table></div>
 <div class="page-intro" style="margin-top:24px"><div><h2>Histórico de retiradas</h2><p>Saídas para uso próprio ou outras finalidades sem venda.</p></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Produto</th><th>Quantidade</th><th>Custo total</th><th>Observação</th></tr></thead><tbody>${rs.map(r=>`<tr><td>${r.date||"—"}</td><td>${esc(r.productName)}</td><td>${r.quantity}</td><td>${money(r.totalCost)}</td><td>${esc(r.reason||"—")}</td></tr>`).join("")||`<tr><td colspan="5">Nenhuma retirada registrada.</td></tr>`}</tbody></table></div>
 <div class="page-intro" style="margin-top:24px"><div><h2>Movimentações de estoque</h2><p>Histórico de entradas, vendas, retiradas e ajustes. Os registros antigos não disponíveis aparecem apenas nos saldos atuais.</p></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Movimento</th><th>Produto</th><th>Quantidade</th><th>Referência</th></tr></thead><tbody>${[...(data.estoqueMovimentos||[])].sort((a,b)=>(b.date||"").localeCompare(a.date||"")).map(m=>`<tr><td>${esc(m.date||"—")}</td><td>${esc(m.type)}</td><td>${esc(m.productName)}</td><td>${Number(m.quantity)>0?"+":""}${Number(m.quantity)||0}</td><td>${esc(m.reference||"—")}</td></tr>`).join("")||`<tr><td colspan="5">Nenhuma movimentação detalhada registrada após a ativação deste histórico.</td></tr>`}</tbody></table></div>`;
}
function adjustStock(){
  if(!data.produtos.length){alert("Cadastre um produto primeiro.");return;}
  const search=prompt("Digite o nome ou parte do nome do produto:");
  if(search===null)return;
  const matches=data.produtos.filter(p=>p.nome.toLowerCase().includes(search.trim().toLowerCase()));
  if(!matches.length){alert("Nenhum produto encontrado.");return;}
  const idx=Number(prompt("Escolha o produto:\n"+matches.map((p,i)=>`${i+1}. ${p.nome} — estoque atual: ${Number(p.estoqueAtual)||0}`).join("\n")))-1;
  const product=matches[idx];if(!product)return;
  const delta=numPrompt("Informe a quantidade a ajustar. Use número positivo para entrada e negativo para saída:", "0");
  if(delta===null||!Number.isInteger(delta)||delta===0){alert("Informe um número inteiro diferente de zero.");return;}
  const current=Number(product.estoqueAtual)||0;
  if(current+delta<0){alert("O ajuste não pode deixar o estoque negativo.");return;}
  const reason=prompt("Motivo do ajuste (ex.: contagem física, perda, correção):");
  if(reason===null||!reason.trim())return;
  if(!confirm(`Confirmar ajuste de ${delta>0?"+":""}${delta} unidade(s) em ${product.nome}? Estoque: ${current} → ${current+delta}.`))return;
  product.estoqueAtual=current+delta;
  data.estoqueMovimentos=data.estoqueMovimentos||[];
  data.estoqueMovimentos.push({id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),type:"Ajuste manual",productId:product.id,productName:product.nome,quantity:delta,reference:reason.trim()});
  saveData();render();alert("Estoque ajustado e movimento registrado.");
}
function registerOwnUse(){
  if(!data.produtos.length){
    alert("Cadastre produtos primeiro.");
    return;
  }

  const options=data.produtos.map((p,i)=>`${i+1} - ${p.nome} (Estoque: ${p.estoqueAtual||0})`).join("\n");
  const choice=prompt("Escolha o produto pelo número:\n\n"+options);
  if(choice===null)return;

  const index=Number(choice)-1;
  const product=data.produtos[index];

  if(!product){
    alert("Produto inválido.");
    return;
  }

  const quantity=numPrompt("Quantidade retirada:","1");
  if(quantity===null)return;

  if(!Number.isInteger(quantity)||quantity<=0||quantity>Number(product.estoqueAtual||0)){
    alert("Quantidade inválida ou estoque insuficiente.");
    return;
  }

  const cost=numPrompt("Custo de aquisição por unidade (R$):","0");
  if(cost===null||cost<0)return;

  const reason=prompt("Observação (opcional):")||"";

  if(!confirm(`Confirmar retirada de ${quantity} unidade(s) de ${product.nome}?`))return;

  product.estoqueAtual=Number(product.estoqueAtual||0)-quantity;
  data.estoqueMovimentos=data.estoqueMovimentos||[];
  data.estoqueMovimentos.push({id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),type:"Retirada para uso próprio",productId:product.id,productName:product.nome,quantity:-quantity,reference:"Retirada"});

  if(!data.retiradas)data.retiradas=[];

  data.retiradas.push({
    id:"RET-"+Date.now(),
    productId:product.id,
    productName:product.nome,
    quantity,
    unitCost:cost,
    totalCost:quantity*cost,
    date:new Date().toISOString().slice(0,10),
    reason
  });

  saveData();
  alert("Retirada registrada e estoque atualizado!");
  render();
}
/* VENDAS */
function renderSales(root){
 const sales=[...data.vendas].sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||"")),ds=[...(data.descontos||[])].sort((a,b)=>(b.date||"").localeCompare(a.date||""));
 const total=sales.reduce((a,v)=>a+(Number(v.total)||0),0),rec=sales.reduce((a,v)=>a+(Number(v.received)||0),0),pend=sales.reduce((a,v)=>a+(Number(v.pending)||0),0);
 root.innerHTML=`<div class="page-intro"><div><h2>Vendas</h2><p>Registre vendas, descontos e pagamentos.</p></div><button class="btn primary" onclick="newSale()">＋ Nova venda</button></div>
 <div class="stats"><div class="stat"><small>Vendas</small><strong>${sales.length}</strong><span>Pedidos registrados</span></div><div class="stat"><small>Total vendido</small><strong>${money(total)}</strong><span>Após descontos</span></div><div class="stat"><small>Recebido</small><strong>${money(rec)}</strong><span>Pagamentos informados</span></div><div class="stat"><small>A receber</small><strong>${money(pend)}</strong><span>Valores pendentes</span></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Venda</th><th>Cliente</th><th>Data</th><th>Total</th><th>Recebido</th><th>Pendente</th><th>Ações</th></tr></thead><tbody>${sales.map(v=>`<tr><td>${esc(v.number)}</td><td>${esc(v.customerName)}</td><td>${v.date||"—"}</td><td>${money(v.total)}</td><td>${money(v.received)}</td><td>${money(v.pending)}</td><td><button class="text-btn" onclick="saleDetails('${v.id}')">Detalhes</button></td></tr>`).join("")||`<tr><td colspan="7">Nenhuma venda registrada.</td></tr>`}</tbody></table></div>
 <div class="page-intro" style="margin-top:24px"><div><h2>Histórico de descontos</h2><p>Descontos concedidos nas vendas.</p></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Venda</th><th>Cliente</th><th>Tipo</th><th>Valor</th><th>Motivo</th></tr></thead><tbody>${ds.map(d=>`<tr><td>${d.date}</td><td>${esc(d.saleNumber)}</td><td>${esc(d.customerName)}</td><td>${d.type==="P"?"Percentual":"Valor fixo"}</td><td>${money(d.amount)} ${d.type==="P"?"("+d.value+"%)":""}</td><td>${esc(d.reason||"—")}</td></tr>`).join("")||`<tr><td colspan="6">Nenhum desconto registrado.</td></tr>`}</tbody></table></div>`;
}
function newSale(){
  if(!data.produtos.length){alert("Cadastre produtos antes de vender.");setPage("produtos");return;}
  const customerOptions=["0. Venda sem cadastro",...data.clientes.map((c,i)=>`${i+1}. ${c.nome}`)].join("\n");
  const customerIndex=Number(prompt("Escolha o cliente:\n"+customerOptions,"0"));
  if(!Number.isInteger(customerIndex)||customerIndex<0||customerIndex>data.clientes.length)return;
  const customer=customerIndex===0?null:data.clientes[customerIndex-1];
  const items=[];let more=true;
  while(more){
    const search=prompt("Digite o nome ou parte do nome do produto que deseja vender:");
    if(search===null)return;
    const matches=data.produtos.filter(p=>p.nome.toLowerCase().includes(search.trim().toLowerCase()));
    if(!matches.length){alert("Nenhum produto encontrado. Tente outro trecho do nome.");continue;}
    const productOptions=matches.map((p,i)=>`${i+1}. ${p.nome} | ${money(p.preco)} | Estoque: ${Number(p.estoqueAtual)||0} | Custo médio: ${productCostLabel(p.id)}`).join("\n");
    const index=Number(prompt("Selecione o produto pelo número. Os nomes e detalhes aparecem abaixo:\n\n"+productOptions))-1;
    const product=matches[index];if(!product)continue;
    const quantity=numPrompt(`Quantidade de ${product.nome}:\nPreço de venda: ${money(product.preco)}\nCusto médio com frete: ${productCostLabel(product.id)}`,"1");
    if(quantity===null)return;
    const available=Number(product.estoqueAtual)||0;
    if(!Number.isInteger(quantity)||quantity<1){alert("Quantidade inválida.");continue;}
    const already=items.filter(i=>i.productId===product.id).reduce((sum,i)=>sum+i.quantity,0);
    if(quantity+already>available){alert(`Estoque insuficiente de ${product.nome}. Disponível: ${available}.`);continue;}
    const unitCost=averageProductCost(product.id);
    items.push({productId:product.id,productName:product.nome,quantity,unitPrice:Number(product.preco)||0,lineTotal:quantity*(Number(product.preco)||0),unitCost,costTotal:quantity*unitCost});
    more=confirm("Deseja adicionar outro produto nesta venda?");
  }
  if(!items.length)return;
  const packagingChoice=prompt("Embalagem usada nesta venda:\n0 - Sem sacola\n1 - Sacola comum (R$ 1,21)\n2 - Sacola com laço (R$ 3,50)","1");
  if(packagingChoice===null)return;
  const packagingTypes={"0":{name:"Sem sacola",unitCost:0},"1":{name:"Comum",unitCost:1.21},"2":{name:"Com laço",unitCost:3.50}};
  const packaging=packagingTypes[packagingChoice.trim()];
  if(!packaging){alert("Escolha de embalagem inválida.");return;}
  let packagingQty=0;
  if(packaging.unitCost>0){
    packagingQty=numPrompt("Quantas sacolas foram usadas nesta venda? (normalmente 1)","1");
    if(packagingQty===null)return;
    if(!Number.isInteger(packagingQty)||packagingQty<1){alert("Quantidade de sacolas inválida.");return;}
  }
  const packagingCost=packaging.unitCost*packagingQty;
  const subtotal=items.reduce((sum,i)=>sum+i.lineTotal,0);
  let discountType=null,discountValue=0,discount=0;
  if(confirm(`Subtotal: ${money(subtotal)}\n\nDeseja conceder desconto nesta venda?`)){
    discountType=prompt("Digite R para desconto em reais ou P para porcentagem:","R");
    if(discountType===null)return;
    discountType=discountType.trim().toUpperCase();
    if(!["R","P"].includes(discountType)){alert("Tipo de desconto inválido. Digite R ou P.");return;}
    discountValue=numPrompt("Informe o valor do desconto:","0");
    if(discountValue===null||!Number.isFinite(discountValue)||discountValue<0){alert("Desconto inválido.");return;}
    discount=discountType==="P"?subtotal*discountValue/100:discountValue;
    if(discount>subtotal){alert("O desconto não pode ser maior que o valor da venda.");return;}
  }
  const total=subtotal-discount;
  const discountReason=discount>0?(prompt("Motivo do desconto (opcional):")||""):"";
  const method=prompt("Forma de pagamento: Pix, Dinheiro, Crédito, Débito, Fiado ou Outro","Pix");
  if(method===null)return;
  const received=numPrompt(`Total da venda: ${money(total)}\nQuanto foi recebido agora? (0 se ficou tudo pendente)`,method.toLowerCase()==="fiado"?"0":String(total));
  if(received===null||!Number.isFinite(received)||received<0||received>total){alert("Valor recebido inválido.");return;}
  let dueDate="";
  if(total-received>0){
    const suggested=new Date();suggested.setDate(suggested.getDate()+7);
    const defaultDue=suggested.getFullYear()+"-"+String(suggested.getMonth()+1).padStart(2,"0")+"-"+String(suggested.getDate()).padStart(2,"0");
    dueDate=prompt("Data de vencimento do valor pendente (AAAA-MM-DD):",defaultDue);
    if(dueDate===null)return;
    if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(dueDate)){alert("Data inválida. Use AAAA-MM-DD.");return;}
  }
  if(!confirm(`Confirmar venda de ${money(total)}?\nEmbalagem: ${packaging.name} x ${packagingQty} = ${money(packagingCost)}\nRecebido: ${money(received)}\nPendente: ${money(total-received)}\nO estoque será atualizado.`))return;
  for(const item of items){
    const p=data.produtos.find(x=>x.id===item.productId);
    if(!p||(Number(p.estoqueAtual)||0)<item.quantity){alert(`Estoque alterado durante o registro. Venda cancelada: ${item.productName}.`);return;}
  }
  items.forEach(item=>{
    const p=data.produtos.find(x=>x.id===item.productId);
    p.estoqueAtual=(Number(p.estoqueAtual)||0)-item.quantity;
    data.estoqueMovimentos=data.estoqueMovimentos||[];
    data.estoqueMovimentos.push({id:crypto.randomUUID(),date:new Date().toISOString().slice(0,10),type:"Venda",productId:p.id,productName:item.productName,quantity:-item.quantity,reference:"Venda"});
  });
  const today=new Date().toISOString().slice(0,10);
  items.forEach(item=>{item.packagingCostAllocated=subtotal?(packagingCost*(item.lineTotal/subtotal)):0;item.netLineTotal=subtotal?item.lineTotal*(total/subtotal):0;});
  const sale={id:crypto.randomUUID(),number:"VD-"+String(Date.now()).slice(-7),customerId:customer?.id||null,customerName:customer?.nome||"Venda avulsa",customerChannel:customer?.canal||"",date:today,dueDate,items,subtotal,discount,total,method,received,pending:total-received,payments:received>0?[{amount:received,method,date:today}]:[],packagingType:packaging.name,packagingQty,packagingUnitCost:packaging.unitCost,packagingCost,createdAt:new Date().toISOString()};
  data.vendas.push(sale);
  if(discount>0){if(!data.descontos)data.descontos=[];data.descontos.push({id:"DESC-"+Date.now(),saleId:sale.id,saleNumber:sale.number,customerName:sale.customerName,date:today,type:discountType.toUpperCase(),value:discountValue,amount:discount,reason:discountReason});}
  saveData();render();alert("Venda registrada e estoque atualizado.");
}
function saleDetails(id){
  const sale=data.vendas.find(x=>x.id===id);if(!sale)return;
  let dialog=document.getElementById("sale-detail-dialog");
  if(!dialog){dialog=document.createElement("dialog");dialog.id="sale-detail-dialog";dialog.style.width="min(900px, calc(100% - 24px))";dialog.style.maxHeight="88vh";dialog.style.overflowY="auto";document.body.appendChild(dialog);}
  const items=sale.items||[],payments=sale.payments||[];
  dialog.innerHTML=`<div class="dialog-head"><div><small>DETALHES DA VENDA</small><h2>${esc(sale.number||"Venda")}</h2></div><button type="button" class="icon-btn" onclick="document.getElementById('sale-detail-dialog').close()">×</button></div>
  <div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="stat"><small>Total</small><strong>${money(sale.total)}</strong></div><div class="stat"><small>Recebido</small><strong>${money(sale.received)}</strong></div><div class="stat"><small>Pendente</small><strong>${money(sale.pending)}</strong></div></div>
  <div class="panel"><h3>Informações</h3><p><b>Cliente:</b> ${esc(sale.customerName||"Venda avulsa")}<br><b>Contato por:</b> ${esc(sale.customerChannel||"Não informado")}<br><b>Data:</b> ${esc(sale.date||"—")}<br><b>Forma de pagamento:</b> ${esc(sale.method||"—")}</p></div>
  <div class="page-intro" style="margin-top:18px"><div><h3>Produtos</h3></div></div>
  <div class="table-wrap" style="overflow-x:auto"><table class="data-table"><thead><tr><th>Produto</th><th>Qtd.</th><th>Preço un.</th><th>Total</th><th>Custo un.</th><th>Custo total</th></tr></thead><tbody>${items.map(i=>`<tr><td>${esc(i.productName)}</td><td>${Number(i.quantity)||0}</td><td>${money(i.unitPrice)}</td><td>${money(i.netLineTotal??i.lineTotal)}</td><td>${Number(i.unitCost)>0?money(i.unitCost):"Não registrado"}</td><td>${Number(i.costTotal)>0?money(i.costTotal):"Não registrado"}</td></tr>`).join("")||`<tr><td colspan="6">Nenhum item.</td></tr>`}</tbody></table></div>
  <div class="panel"><h3>Embalagem e totais</h3><p><b>Embalagem:</b> ${esc(sale.packagingType||"Não informada")} · ${Number(sale.packagingQty)||0} unidade(s) · ${money(sale.packagingCost||0)}<br><b>Subtotal:</b> ${money(sale.subtotal)}<br><b>Desconto:</b> ${money(sale.discount)}<br><b>Total:</b> ${money(sale.total)}</p></div>
  <div class="page-intro" style="margin-top:18px"><div><h3>Recebimentos</h3></div></div>
  <div class="table-wrap" style="overflow-x:auto"><table class="data-table"><thead><tr><th>Data</th><th>Forma</th><th>Valor</th></tr></thead><tbody>${payments.map(p=>`<tr><td>${esc(p.date||"—")}</td><td>${esc(p.method||"—")}</td><td>${money(p.amount)}</td></tr>`).join("")||`<tr><td colspan="3">Nenhum recebimento detalhado.</td></tr>`}</tbody></table></div>
  <div class="dialog-actions" style="margin-top:18px"><button type="button" class="btn secondary" onclick="document.getElementById('sale-detail-dialog').close()">Fechar</button></div>`;
  dialog.showModal();
}
function renderReceivables(root){
  const rows=data.vendas.filter(s=>(Number(s.pending)||0)>0);
  const total=rows.reduce((sum,s)=>sum+(Number(s.pending)||0),0);
  const today=new Date().toISOString().slice(0,10);
  root.innerHTML=`<div class="page-intro"><div><h2>A receber</h2><p>Vendas com valores pendentes, vencimentos e lembretes para copiar.</p></div></div>
  <div class="stats"><div class="stat"><small>Vendas pendentes</small><strong>${rows.length}</strong><span>Registros em aberto</span></div><div class="stat"><small>Total a receber</small><strong>${money(total)}</strong><span>Não é dinheiro disponível ainda</span></div><div class="stat"><small>Vencidas</small><strong>${rows.filter(s=>s.dueDate&&s.dueDate<today).length}</strong><span>Precisam de acompanhamento</span></div></div>
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Venda</th><th>Cliente</th><th>Data</th><th>Vencimento</th><th>Em aberto</th><th>Ações</th></tr></thead><tbody>${rows.length?rows.map(s=>`<tr><td>${esc(s.number)}</td><td>${esc(s.customerName)}</td><td>${esc(s.date||"—")}</td><td>${esc(s.dueDate||"Não definido")} ${s.dueDate&&s.dueDate<today?'<span class="pill">Vencida</span>':""}</td><td>${money(s.pending)}</td><td><button class="text-btn" onclick="receiveSalePayment('${s.id}')">Registrar pagamento</button> <button class="text-btn" onclick="copyReceivableReminder('${s.id}')">Copiar lembrete</button></td></tr>`).join(""):`<tr><td colspan="6"><div class="empty-state"><strong>Nenhum valor pendente</strong><p>As vendas fiadas ou parcialmente pagas aparecerão aqui.</p></div></td></tr>`}</tbody></table></div>`;
}
function copyReceivableReminder(id){
  const s=data.vendas.find(x=>x.id===id);if(!s)return;
  const customer=s.customerName||"tudo bem";
  const due=s.dueDate?new Date(s.dueDate+"T12:00:00").toLocaleDateString("pt-BR"):"a combinar";
  const message=`Olá, ${customer}! Tudo bem? Passando para lembrar que ficou um valor pendente de ${money(s.pending)} referente à compra ${s.number}. O vencimento combinado é ${due}. Qualquer dúvida, estou à disposição. Obrigada!`;
  if(navigator.clipboard?.writeText){navigator.clipboard.writeText(message).then(()=>alert("Lembrete copiado. Agora você pode colar e enviar pelo WhatsApp.")).catch(()=>prompt("Copie o lembrete abaixo:",message));}
  else prompt("Copie o lembrete abaixo:",message);
}
function receiveSalePayment(id){
  const s=data.vendas.find(x=>x.id===id);if(!s)return;
  const amount=numPrompt(`Venda ${s.number}\nValor pendente: ${money(s.pending)}\nQuanto foi recebido agora?`,"0");
  if(amount===null||!Number.isFinite(amount)||amount<=0||amount>s.pending){alert("Informe um valor maior que zero e até o saldo pendente.");return;}
  const method=prompt("Forma de recebimento (Pix, Dinheiro, Crédito, Débito ou Outro):","Pix");if(method===null)return;
  s.received=(Number(s.received)||0)+amount;s.pending=Math.max(0,(Number(s.total)||0)-s.received);
  s.payments=s.payments||[];s.payments.push({amount,method,date:new Date().toISOString().slice(0,10)});
  saveData();render();alert("Pagamento registrado.");
}

/* FINANCEIRO E RELATÓRIOS */
function renderFinance(root){
 const exp=data.despesas||[],inflow=data.vendas.reduce((a,v)=>a+(Number(v.received)||0),0);
 const paidPurch=data.compras.reduce((a,p)=>a+(p.installments||[]).filter(i=>i.paid).reduce((b,i)=>b+(Number(i.amount)||0),0),0);
 const paidExp=exp.filter(e=>e.paid).reduce((a,e)=>a+(Number(e.amount)||0),0),dueExp=exp.filter(e=>!e.paid).reduce((a,e)=>a+(Number(e.amount)||0),0);
 const duePurch=data.compras.reduce((a,p)=>a+(p.installments||[]).filter(i=>!i.paid).reduce((b,i)=>b+(Number(i.amount)||0),0),0);
 const moves=[...data.vendas.filter(v=>Number(v.received)>0).map(v=>({date:v.date,label:"Venda "+v.number,type:"Entrada",amount:v.received})),...data.compras.flatMap(p=>(p.installments||[]).filter(i=>i.paid).map(i=>({date:i.paidAt||p.date,label:"Compra "+p.number,type:"Saída",amount:i.amount}))),...exp.filter(e=>e.paid).map(e=>({date:e.date,label:e.description,type:"Saída",amount:e.amount}))].sort((a,b)=>(b.date||"").localeCompare(a.date||""));
 root.innerHTML=`<div class="page-intro"><div><h2>Financeiro</h2><p>Controle de entradas recebidas, pagamentos e despesas.</p></div><button class="btn primary" onclick="addExpense()">＋ Lançar despesa</button></div>
 <div class="stats"><div class="stat"><small>Saldo calculado</small><strong>${money(inflow-paidPurch-paidExp)}</strong><span>Entradas recebidas menos saídas pagas</span></div><div class="stat"><small>Vendas recebidas</small><strong>${money(inflow)}</strong><span>Valores efetivamente recebidos</span></div><div class="stat"><small>Compras pagas</small><strong>${money(paidPurch)}</strong><span>Parcelas marcadas como pagas</span></div><div class="stat"><small>Total a pagar</small><strong>${money(duePurch+dueExp)}</strong><span>Compras e despesas pendentes</span></div></div>
 <div class="page-intro" style="margin-top:24px"><div><h2>Despesas manuais</h2><p>Embalagens, entregas, taxas e outros gastos.</p></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead><tbody>${exp.map(e=>`<tr><td>${e.date}</td><td>${esc(e.description)}</td><td>${esc(e.category)}</td><td>${money(e.amount)}</td><td>${e.paid?"Paga":"Pendente"}</td><td><button class="text-btn" onclick="editExpense('${e.id}')">Editar</button> <button class="text-btn" onclick="toggleExpensePaid('${e.id}')">${e.paid?"Reabrir":"Marcar paga"}</button> <button class="text-btn" onclick="deleteExpense('${e.id}')">Excluir</button></td></tr>`).join("")||`<tr><td colspan="6">Nenhuma despesa manual registrada.</td></tr>`}</tbody></table></div>
 <div class="page-intro" style="margin-top:24px"><div><h2>Movimentações</h2><p>Entradas e saídas já confirmadas.</p></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Descrição</th><th>Tipo</th><th>Valor</th></tr></thead><tbody>${moves.map(m=>`<tr><td>${m.date||"—"}</td><td>${esc(m.label)}</td><td>${m.type}</td><td>${money(m.amount)}</td></tr>`).join("")||`<tr><td colspan="4">Nenhuma movimentação.</td></tr>`}</tbody></table></div>`;
}
function addExpense(){
 const description=prompt("Descrição da despesa:");if(!description||!description.trim())return;
 const category=prompt("Categoria (Embalagem, Entrega, Taxa ou Outra):","Outra")||"Outra";
 const amount=numPrompt("Valor da despesa (R$):","0");if(amount===null||!Number.isFinite(amount)||amount<=0){alert("Informe um valor maior que zero.");return;}
 const date=prompt("Data (AAAA-MM-DD):",new Date().toISOString().slice(0,10));if(!date)return;
 const paid=confirm("Essa despesa já foi paga? OK = sim; Cancelar = pendente.");
 if(!data.despesas)data.despesas=[];data.despesas.push({id:"DESP-"+Date.now(),description:description.trim(),category:category.trim(),amount,date,paid});saveData();render();
}
function editExpense(id){
 const e=(data.despesas||[]).find(x=>x.id===id);if(!e)return;
 const description=prompt("Descrição da despesa:",e.description||"");if(description===null||!description.trim())return;
 const category=prompt("Categoria:",e.category||"Outra");if(category===null)return;
 const amount=numPrompt("Valor da despesa (R$):",String(e.amount??0));if(amount===null||!Number.isFinite(amount)||amount<=0){alert("Valor inválido.");return;}
 const date=prompt("Data (AAAA-MM-DD):",e.date||new Date().toISOString().slice(0,10));if(date===null)return;
 if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)){alert("Data inválida.");return;}
 if(!confirm("Salvar a correção desta despesa?"))return;
 e.description=description.trim();e.category=category.trim();e.amount=amount;e.date=date;saveData();render();
}
function toggleExpensePaid(id){const e=(data.despesas||[]).find(x=>x.id===id);if(!e)return;e.paid=!e.paid;saveData();render();}
function deleteExpense(id){if(!confirm("Excluir esta despesa?"))return;data.despesas=(data.despesas||[]).filter(x=>x.id!==id);saveData();render();}
function renderPayables(root){
 const purchases=data.compras.flatMap(p=>(p.installments||[]).filter(i=>!i.paid).map(i=>({p,i})));
 const expenses=(data.despesas||[]).filter(e=>!e.paid);
 const totalPurch=purchases.reduce((a,r)=>a+(Number(r.i.amount)||0),0);
 const totalExp=expenses.reduce((a,e)=>a+(Number(e.amount)||0),0);
 root.innerHTML=`<div class="page-intro"><div><h2>A pagar</h2><p>Parcelas pendentes das compras e despesas manuais.</p></div><button class="btn" onclick="setPage('compras')">Ver compras</button></div>
 <div class="stats"><div class="stat"><small>Parcelas de compras</small><strong>${purchases.length}</strong><span>${money(totalPurch)}</span></div><div class="stat"><small>Despesas pendentes</small><strong>${expenses.length}</strong><span>${money(totalExp)}</span></div><div class="stat"><small>Total em aberto</small><strong>${money(totalPurch+totalExp)}</strong><span>Compras e despesas</span></div></div>
 <div class="page-intro" style="margin-top:24px"><div><h2>Parcelas de compras</h2></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Compra</th><th>Fornecedor</th><th>Parcela</th><th>Vencimento</th><th>Valor</th><th>Ação</th></tr></thead><tbody>${purchases.map(r=>`<tr><td>${esc(r.p.number)}</td><td>${esc(r.p.supplierName)}</td><td>${r.i.number||1}</td><td>${r.i.dueDate||r.p.date||"—"}</td><td>${money(r.i.amount)}</td><td><button class="text-btn" onclick="payPurchaseInstallment('${r.p.id}','${r.i.id}')">Marcar paga</button></td></tr>`).join("")||`<tr><td colspan="6">Nenhuma parcela pendente.</td></tr>`}</tbody></table></div>
 <div class="page-intro" style="margin-top:24px"><div><h2>Despesas pendentes</h2></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Valor</th><th>Ação</th></tr></thead><tbody>${expenses.map(e=>`<tr><td>${e.date}</td><td>${esc(e.description)}</td><td>${esc(e.category)}</td><td>${money(e.amount)}</td><td><button class="text-btn" onclick="toggleExpensePaid('${e.id}')">Marcar paga</button></td></tr>`).join("")||`<tr><td colspan="5">Nenhuma despesa pendente.</td></tr>`}</tbody></table></div>`;
}
function payPurchaseInstallment(pid,iid){const p=data.compras.find(x=>x.id===pid),i=p?.installments?.find(x=>x.id===iid);if(!i)return;if(!confirm("Confirmar pagamento de "+money(i.amount)+" da compra "+p.number+"?"))return;i.paid=true;i.paidAt=new Date().toISOString().slice(0,10);saveData();render();}
function renderReports(root){
 const sales=data.vendas||[];
 const revenue=sales.reduce((sum,v)=>sum+(Number(v.total)||0),0);
 const manualExpenses=(data.despesas||[]).reduce((sum,e)=>sum+(Number(e.amount)||0),0);
 const ownUse=(data.retiradas||[]).reduce((sum,r)=>sum+(Number(r.totalCost)||0),0);
 const months=[...new Set(sales.map(v=>(v.date||"").slice(0,7)).filter(Boolean))];
 const fuelReserve=months.length*30;
 let goodsCost=0,packagingCost=0,estimatedCount=0;
 const productRows={};
 sales.forEach(v=>(v.items||[]).forEach(i=>{
   const qty=Number(i.quantity)||0;
   let unitCost=Number(i.unitCost)||0;
   if(!unitCost){unitCost=averageProductCost(i.productId);if(unitCost>0)estimatedCount+=qty;}
   const itemCost=Number(i.costTotal)>0?Number(i.costTotal):qty*unitCost;
   goodsCost+=itemCost;
   const key=i.productId||i.productName;
   productRows[key]=productRows[key]||{name:i.productName,qty:0,revenue:0,cost:0,packaging:0};
   productRows[key].qty+=qty;productRows[key].revenue+=Number(i.netLineTotal??i.lineTotal)||0;productRows[key].cost+=itemCost;productRows[key].packaging+=Number(i.packagingCostAllocated)||0;
 }));
 sales.forEach(v=>{packagingCost+=Number(v.packagingCost)||0;});
 const grossProfit=revenue-goodsCost-packagingCost;
 const netProfit=grossProfit-manualExpenses-fuelReserve;
 const top=Object.values(productRows).sort((a,b)=>b.qty-a.qty).slice(0,10);
 const low=data.produtos.filter(p=>(Number(p.estoqueAtual)||0)<=(Number(p.estoqueMinimo)||0));
 const costs=data.produtos.map(p=>{const sold=Object.values(productRows).find(x=>x.name===p.nome);const qty=sold?.qty||0;const packagePerUnit=qty?(sold.packaging||0)/qty:0;const base=averageProductCost(p.id);return {name:p.nome,cost:base,packagePerUnit,totalPerUnit:base+packagePerUnit};}).sort((a,b)=>a.name.localeCompare(b.name));
 root.innerHTML=`<div class="page-intro"><div><h2>Relatórios</h2><p>Lucro estimado com base nas vendas, custos cadastrados e despesas informadas.</p></div><button class="btn" onclick="downloadBackup()">Exportar backup</button></div>
 <div class="stats"><div class="stat"><small>Faturamento líquido</small><strong>${money(revenue)}</strong><span>Vendas após descontos</span></div><div class="stat"><small>Custo dos produtos</small><strong>${money(goodsCost)}</strong><span>Mercadorias efetivamente vendidas</span></div><div class="stat"><small>Lucro bruto estimado</small><strong>${money(grossProfit)}</strong><span>Após mercadoria e embalagem</span></div><div class="stat"><small>Lucro após despesas</small><strong>${money(netProfit)}</strong><span>Inclui despesas e reserva de gasolina</span></div></div>
 <div class="panel"><h3>Composição do resultado</h3><p>Faturamento: <b>${money(revenue)}</b><br>Custo das mercadorias vendidas: <b>− ${money(goodsCost)}</b><br>Embalagens usadas nas vendas: <b>− ${money(packagingCost)}</b><br>Despesas manuais registradas: <b>− ${money(manualExpenses)}</b><br>Reserva de gasolina: <b>− ${money(fuelReserve)}</b> (${months.length} mês(es) com vendas × R$ 30,00)<br>Retiradas para uso próprio (informativo): <b>${money(ownUse)}</b></p><p><b>Lucro estimado após esses custos: ${money(netProfit)}</b></p><p>Vendas antigas sem custo salvo usam uma estimativa baseada no custo médio das compras registradas. ${estimatedCount?estimatedCount+" unidade(s) foram calculadas por estimativa.":""} Para vendas novas, o custo é guardado no momento da venda. Compras de estoque não são descontadas todas de uma vez; só entra no cálculo o custo dos itens vendidos.</p></div>
 <div class="page-intro" style="margin-top:24px"><div><h2>Custo médio de aquisição por produto</h2><p>Inclui o frete rateado das compras registradas; embalagem aparece separada em cada venda.</p></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Custo com frete</th><th>Embalagem média/un.</th><th>Custo total estimado/un.</th><th>Preço de venda</th><th>Diferença estimada</th></tr></thead><tbody>${costs.map(c=>{const p=data.produtos.find(x=>x.nome===c.name);const price=Number(p?.preco)||0;return `<tr><td>${esc(c.name)}</td><td>${c.cost?money(c.cost):"Sem custo cadastrado"}</td><td>${c.packagePerUnit?money(c.packagePerUnit):"—"}</td><td>${c.cost?money(c.totalPerUnit):"Sem custo cadastrado"}</td><td>${money(price)}</td><td>${c.cost?money(price-c.totalPerUnit):"—"}</td></tr>`;}).join("")||`<tr><td colspan="6">Nenhum produto cadastrado.</td></tr>`}</tbody></table></div>
 <div class="page-intro" style="margin-top:24px"><div><h2>Produtos mais vendidos</h2><p>Quantidade, faturamento dos itens e custo estimado.</p></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Quantidade</th><th>Valor dos itens</th><th>Custo com embalagem</th><th>Margem estimada</th></tr></thead><tbody>${top.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.qty}</td><td>${money(p.revenue)}</td><td>${money(p.cost+p.packaging)}</td><td>${money(p.revenue-p.cost-p.packaging)}</td></tr>`).join("")||`<tr><td colspan="5">Ainda não há vendas.</td></tr>`}</tbody></table></div>
 <div class="page-intro" style="margin-top:24px"><div><h2>Estoque baixo</h2><p>Produtos no limite ou abaixo do mínimo.</p></div></div>
 <div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Disponível</th><th>Mínimo</th></tr></thead><tbody>${low.map(p=>`<tr><td>${esc(p.nome)}</td><td>${Number(p.estoqueAtual)||0}</td><td>${Number(p.estoqueMinimo)||0}</td></tr>`).join("")||`<tr><td colspan="3">Nenhum produto com estoque baixo.</td></tr>`}</tbody></table></div>
 <div class="panel"><h3>Observação sobre o cálculo</h3><p>Este é um controle gerencial estimado, não um demonstrativo contábil. O resultado depende de registrar corretamente custos de compra, fretes, embalagens e despesas. A reserva de gasolina é aplicada uma vez por mês em cada mês com vendas.</p></div>`;
}
/* CADASTROS */
function renderCrud(root,type){
  const c=configs[type],rows=data[type];
  root.innerHTML=`<div class="page-intro"><div><h2>${c.title}</h2><p>${c.desc}</p></div><button class="btn primary" onclick="openForm('${type}')">＋ Novo ${c.singular}</button></div>
  ${type==="produtos"?`<div class="panel"><h3>Categorias</h3><p>Adicione categorias para organizar os produtos.</p><div class="toolbar">${data.categorias.map((x,i)=>`<span class="pill">${esc(x)} <button class="text-btn" onclick="removeCategory(${i})">×</button></span>`).join(" ")} <button class="btn secondary" onclick="addCategory()">＋ Nova categoria</button></div></div>`:""}
  <div class="toolbar"><input class="search" id="table-search" placeholder="Buscar ${c.title.toLowerCase()}..." oninput="filterRows('${type}',this.value)"><span class="muted">${rows.length} registro(s)</span></div>
  <div class="table-wrap"><table class="data-table"><thead><tr>${c.columns.map(x=>`<th>${x[1]}</th>`).join("")}<th>Ações</th></tr></thead><tbody id="table-body">${tableRows(type,rows)}</tbody></table></div>`;
}
function tableRows(type,rows){
  const c=configs[type];
  if(!rows.length)return `<tr><td colspan="${c.columns.length+1}"><div class="empty-state"><strong>Nenhum cadastro ainda</strong><p>Use o botão “Novo ${c.singular}” para adicionar.</p></div></td></tr>`;
  return rows.map(r=>`<tr>${c.columns.map(col=>`<td>${esc(col[2]?col[2](r[col[0]]):r[col[0]]||"—")}</td>`).join("")}<td><div class="row-actions"><button class="text-btn" onclick="openForm('${type}','${r.id}')">Editar</button><button class="text-btn" onclick="deleteRecord('${type}','${r.id}')">Excluir</button></div></td></tr>`).join("");
}
function filterRows(type,q){
  const rows=data[type].filter(r=>Object.values(r).join(" ").toLowerCase().includes(q.toLowerCase()));
  document.getElementById("table-body").innerHTML=tableRows(type,rows);
}
function openForm(type,id=null){
  editing={type,id};const c=configs[type],record=id?data[type].find(x=>x.id===id):{};
  document.getElementById("dialog-kicker").textContent=c.title.toUpperCase();
  document.getElementById("dialog-title").textContent=id?`Editar ${c.singular}`:`Novo ${c.singular}`;
  document.getElementById("form-fields").innerHTML=c.fields.map(([key,label,kind,required])=>{
    let control="";
    if(kind==="select")control=`<select name="${key}" ${required?"required":""}><option value="">Selecione</option>${data.categorias.map(cat=>`<option ${record[key]===cat?"selected":""}>${esc(cat)}</option>`).join("")}</select>`;
    else if(kind==="channel")control=`<select name="${key}" required><option value="">Selecione</option>${["WhatsApp","Instagram"].map(x=>`<option value="${x}" ${record[key]===x?"selected":""}>${x}</option>`).join("")}</select>`;
    else if(kind==="textarea")control=`<textarea name="${key}">${esc(record[key]||"")}</textarea>`;
    else if(kind==="number")control=`<input name="${key}" type="text" inputmode="decimal" autocomplete="off" value="${esc(record[key]??"")}" ${required?"required":""} placeholder="0,00">`;
    else control=`<input name="${key}" type="${kind}" value="${esc(record[key]??"")}" ${required?"required":""}>`;
    return `<div class="field ${kind==="textarea"?"full":""}"><label>${label}${required?" *":""}</label>${control}</div>`;
  }).join("");
  document.getElementById("record-dialog").showModal();
}
const recordForm=document.getElementById("record-form");
if(recordForm)recordForm.addEventListener("submit",e=>{
  e.preventDefault();if(!editing)return;
  const c=configs[editing.type],form=new FormData(e.currentTarget),obj={};
  c.fields.forEach(([key,,kind])=>{const val=form.get(key)||"";obj[key]=kind==="number"?parseLocalizedNumber(val):String(val).trim();if(kind==="number"&&!Number.isFinite(obj[key]))obj[key]=0;});
  if(editing.id){const i=data[editing.type].findIndex(x=>x.id===editing.id);data[editing.type][i]={...data[editing.type][i],...obj};}
  else data[editing.type].push({id:crypto.randomUUID(),createdAt:new Date().toISOString(),...obj});
  saveData();document.getElementById("record-dialog").close();render();
});
function deleteRecord(type,id){
  if(type==="produtos"&&(data.compras.some(c=>(c.items||[]).some(i=>i.productId===id))||data.vendas.some(v=>v.items.some(i=>i.productId===id)))){alert("Este produto aparece em compras ou vendas. Não exclua para preservar o histórico.");return;}
  if(!confirm("Deseja realmente excluir este cadastro?"))return;
  data[type]=data[type].filter(x=>x.id!==id);saveData();render();
}
function addCategory(){
  const name=prompt("Nome da nova categoria:");if(!name||!name.trim())return;
  if(data.categorias.some(x=>x.toLowerCase()===name.trim().toLowerCase())){alert("Essa categoria já existe.");return;}
  data.categorias.push(name.trim());saveData();render();
}
function removeCategory(i){
  const name=data.categorias[i];
  if(data.produtos.some(p=>p.categoria===name)){alert("Não é possível remover: existem produtos vinculados.");return;}
  if(confirm(`Remover a categoria “${name}”?`)){data.categorias.splice(i,1);saveData();render();}
}

/* PAINEL E BACKUP */
function dashboard(){
  const total=data.produtos.length, salesTotal=data.vendas.reduce((s,v)=>s+(Number(v.total)||0),0);
  return `<div class="page-intro"><div><h2>Bem-vinda ao seu sistema.</h2><p>Resumo das movimentações, produtos, compras, vendas e valores pendentes.</p></div></div>
  <div class="stats"><div class="stat"><small>Produtos cadastrados</small><strong>${total}</strong><span>Itens no catálogo</span></div><div class="stat"><small>Categorias</small><strong>${data.categorias.length}</strong><span>Classificações</span></div><div class="stat"><small>Clientes</small><strong>${data.clientes.length}</strong><span>Cadastros realizados</span></div><div class="stat"><small>Total vendido</small><strong>${money(salesTotal)}</strong><span>Vendas registradas</span></div></div>
  <div class="quick-grid"><div class="panel"><h3>Atalhos</h3><div class="steps"><div class="step"><em>01</em><span><b>Produtos</b> · catálogo e preços</span></div><div class="step"><em>02</em><span><b>Compras</b> · pedidos e recebimentos</span></div><div class="step"><em>03</em><span><b>Vendas</b> · saída do estoque e pagamentos</span></div><div class="step"><em>04</em><span><b>A receber</b> · acompanhar valores pendentes</span></div></div></div><div class="panel"><h3>Próximo passo</h3><p>Registre uma venda de teste para verificar o cálculo, a baixa no estoque e os valores pendentes. Faça backup antes de usar com registros reais.</p><button class="btn primary" onclick="setPage('vendas')">Ir para vendas</button></div></div>`;
}
function backupPage(){
  return `<div class="page-intro"><div><h2>Backup e dados</h2><p>Exporte uma cópia dos registros deste navegador ou restaure um arquivo JSON.</p></div></div>
  <div class="panel"><h3>Baixar backup</h3><p>O arquivo inclui produtos, categorias, clientes, fornecedores, compras, vendas, descontos, retiradas, despesas e pagamentos registrados.</p><button class="btn primary" onclick="downloadBackup()">Baixar backup (.json)</button></div>
  <div class="panel"><h3>Restaurar backup</h3><p>A restauração substitui os dados atuais deste navegador. Faça um backup antes.</p><button class="btn secondary" onclick="document.getElementById('backup-file').click()">Selecionar arquivo de backup</button></div>
  <div class="panel"><h3>Dados locais</h3><p>Quando a sessão está conectada, os registros são sincronizados com sua conta na nuvem e também mantidos neste navegador. A sincronização aparece no topo da tela. Baixe backups regularmente e guarde uma cópia fora do computador.</p><button class="btn danger" onclick="clearAll()">Apagar todos os dados de teste</button></div>`;
}
function downloadBackup(){
  const payload={app:"Gestão Financeiro & Estoque",version:2,createdAt:new Date().toISOString(),data};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`backup-gestao-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(a.href);
}
const backupFileInput=document.getElementById("backup-file");
if(backupFileInput)backupFileInput.addEventListener("change",async e=>{
  const file=e.target.files[0];if(!file)return;
  try{
    const parsed=JSON.parse(await file.text());
    if(parsed.app!=="Gestão Financeiro & Estoque"||!parsed.data||!Array.isArray(parsed.data.produtos)||!Array.isArray(parsed.data.clientes))throw new Error("Arquivo incompatível");
    if(!confirm("A restauração substituirá todos os dados atuais deste navegador. Deseja continuar?"))return;
    data={...initial,...parsed.data,vendas:parsed.data.vendas||[],retiradas:parsed.data.retiradas||[],descontos:parsed.data.descontos||[],despesas:parsed.data.despesas||[],movimentacoes:parsed.data.movimentacoes||[],estoqueMovimentos:parsed.data.estoqueMovimentos||[]};saveData();render();alert("Backup restaurado.");
  }catch(err){alert("Não foi possível restaurar. Verifique se selecionou um backup válido deste sistema.");}
  e.target.value="";
});
function clearAll(){
  if(!confirm("Isso apagará todos os dados deste navegador. Deseja continuar?"))return;
  if(!confirm("Confirmação final: apagar produtos, compras, vendas, clientes, fornecedores e categorias?"))return;
  data=structuredClone(initial);saveData();render();
}

document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>setPage(b.dataset.page)));
const closeDialogButton=document.getElementById("close-dialog");
if(closeDialogButton)closeDialogButton.onclick=()=>document.getElementById("record-dialog")?.close();
const cancelDialogButton=document.getElementById("cancel-dialog");
if(cancelDialogButton)cancelDialogButton.onclick=()=>document.getElementById("record-dialog")?.close();
const todayElement=document.getElementById("today");
if(todayElement)todayElement.textContent=new Date().toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit",month:"short",year:"numeric"});
function setAuthMessage(message){
  const el=document.getElementById("auth-message");if(el)el.textContent=message||"";
}
function setSyncStatus(message){
  const el=document.getElementById("sync-status");if(el)el.textContent=message;
}
function hasLocalRecords(value){
  return ["produtos","clientes","fornecedores","compras","vendas","retiradas","descontos","despesas"].some(k=>Array.isArray(value[k])&&value[k].length>0);
}
async function saveCloudSnapshot(){
  const {error}=await window.supabaseClient.from("user_data").upsert(
    {user_id:cloudUser.id,payload:data,updated_at:new Date().toISOString()},
    {onConflict:"user_id"}
  );
  if(error)throw error;
}
async function prepareAccount(user){
  cloudUser=user;cloudReady=false;setSyncStatus("Verificando dados…");
  const {data:row,error}=await window.supabaseClient.from("user_data").select("payload").eq("user_id",user.id).maybeSingle();
  if(error)throw error;
  const local=loadData(),localHas=hasLocalRecords(local);
  if(row&&row.payload){
    const cloud={...initial,...row.payload};
    const localMatchesCloud=JSON.stringify(local)===JSON.stringify(cloud);
    if(localHas && !localMatchesCloud){
      const useCloud=confirm("Há diferenças entre os dados deste navegador e os dados salvos na nuvem.\\n\\nOK = usar a cópia da nuvem.\\nCancelar = manter os dados deste navegador e enviar uma cópia para a nuvem.");
      if(useCloud){data=cloud;localStorage.setItem(STORAGE_KEY,JSON.stringify(data));}
      else{data=local;await saveCloudSnapshot();}
    }else{
      data=cloud;
      localStorage.setItem(STORAGE_KEY,JSON.stringify(data));
    }
  }else{
    data=local;
    if(localHas){
      const migrate=confirm("Ainda não há registros na nuvem. Deseja enviar para lá os dados que já estão salvos neste navegador?");
      if(migrate)await saveCloudSnapshot();
      else{
        document.getElementById("app-shell").style.display="";
        document.getElementById("auth-gate").style.display="none";
        setSyncStatus("Somente neste navegador");setPage("inicio");return;
      }
    }else await saveCloudSnapshot();
  }
  cloudReady=true;
  document.getElementById("app-shell").style.display="";
  document.getElementById("auth-gate").style.display="none";
  setSyncStatus("Sincronizado");setPage("inicio");
}
async function signIn(){
  const username=document.getElementById("auth-username").value.trim().toLowerCase(),password=document.getElementById("auth-password").value;
  const button=document.getElementById("auth-submit");button.disabled=true;button.textContent="Entrando…";setAuthMessage("");
  try{
    const {data,error}=await window.supabaseClient.functions.invoke("login-username",{body:{username,password}});
    if(error)throw error;
    if(!data?.access_token||!data?.refresh_token)throw new Error("Login inválido");
    const {data:sessionData,error:sessionError}=await window.supabaseClient.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token});
    if(sessionError)throw sessionError;
    await prepareAccount(sessionData.user);
  }catch(error){
    console.error(error);
    setAuthMessage(error.message==="Acesso pausado para evitar substituir dados sem sua confirmação."?error.message:"Não foi possível entrar ou sincronizar. Confira o usuário e a senha e tente novamente.");
    if(cloudUser&&!cloudReady)await window.supabaseClient.auth.signOut();
    cloudUser=null;
  }finally{button.disabled=false;button.textContent="Entrar";}
}
async function initializeAuth(){
  document.getElementById("auth-form").addEventListener("submit",event=>{event.preventDefault();signIn();});
  document.getElementById("sign-out").addEventListener("click",async()=>{
    cloudReady=false;cloudUser=null;await window.supabaseClient.auth.signOut();
    document.getElementById("app-shell").style.display="none";document.getElementById("auth-gate").style.display="";
    document.getElementById("auth-password").value="";setAuthMessage("");setSyncStatus("Aguardando acesso");
  });
  try{
    const {data:sessionData,error}=await window.supabaseClient.auth.getSession();if(error)throw error;
    if(sessionData.session)await prepareAccount(sessionData.session.user);
  }catch(error){console.error(error);setSyncStatus("Falha ao conectar");setAuthMessage("Não foi possível verificar a sessão. Atualize a página e tente novamente.");}
}
initializeAuth();
