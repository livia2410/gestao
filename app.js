const STORAGE_KEY = "gestao_etapa1_dados";
const initial = {
  produtos: [], categorias: ["Body splash","Hidratantes","Perfumes","Maquiagem","Outros"],
  clientes: [], fornecedores: [], compras: [], vendas: [], despesas: [], retiradas: []
};
let data = loadData();
let currentPage = "inicio";
let editing = null;

function loadData(){
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if(!saved)return structuredClone(initial);
    const parsed=JSON.parse(saved);
    return {...initial,...parsed,
      produtos:Array.isArray(parsed.produtos)?parsed.produtos:[],
      categorias:Array.isArray(parsed.categorias)?parsed.categorias:[...initial.categorias],
      clientes:Array.isArray(parsed.clientes)?parsed.clientes:[],
      fornecedores:Array.isArray(parsed.fornecedores)?parsed.fornecedores:[],
      compras:Array.isArray(parsed.compras)?parsed.compras:[],
      vendas:Array.isArray(parsed.vendas)?parsed.vendas:[],
      despesas:Array.isArray(parsed.despesas)?parsed.despesas:[],
      retiradas:Array.isArray(parsed.retiradas)?parsed.retiradas:[]
    };
  } catch(e){ return structuredClone(initial); }
}
function saveData(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
function money(v){ return Number(v||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"}); }
function esc(v=""){ return String(v).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function numPrompt(message, fallback="0"){
  const raw=prompt(message,fallback);
  if(raw===null)return null;
  const text=String(raw).trim().replace(/\s/g,"");
  const normalized=text.includes(",")?text.replace(/\./g,"").replace(",","."):text;
  const value=Number(normalized);
  return Number.isFinite(value)?value:NaN;
}
const configs = {
  produtos:{title:"Produtos",singular:"produto",desc:"Cadastre os itens do catálogo e controle o estoque.",fields:[
    ["nome","Nome do produto","text",true],["categoria","Categoria","select",true],["preco","Preço de venda (R$)","number",true],
    ["estoqueMinimo","Estoque mínimo","number",false],["estoqueAtual","Estoque atual","number",false],["descricao","Descrição / observações","textarea",false]
  ],columns:[["nome","Produto"],["categoria","Categoria"],["preco","Preço de venda",v=>money(v)],["estoqueMinimo","Estoque mínimo"],["estoqueAtual","Estoque atual",v=>Number(v||0)]]},
  clientes:{title:"Clientes",singular:"cliente",desc:"Mantenha os dados dos compradores.",fields:[
    ["nome","Nome do cliente","text",true],["telefone","Telefone / WhatsApp","tel",false],["observacoes","Observações","textarea",false]
  ],columns:[["nome","Cliente"],["telefone","Telefone"],["observacoes","Observações"]]},
  fornecedores:{title:"Fornecedores",singular:"fornecedor",desc:"Registre quem fornece suas mercadorias.",fields:[
    ["nome","Nome do fornecedor","text",true],["telefone","Telefone / contato","tel",false],["observacoes","Observações","textarea",false]
  ],columns:[["nome","Fornecedor"],["telefone","Contato"],["observacoes","Observações"]]}
};

function setPage(page){
  currentPage=page;
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  const titles={inicio:"Visão geral",financeiro:"Financeiro",estoque:"Estoque",compras:"Compras",vendas:"Vendas",clientes:"Clientes",fornecedores:"Fornecedores",receber:"A receber",pagar:"A pagar",despesas:"Despesas",relatorios:"Relatórios",backup:"Backup e dados"};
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
  if(currentPage==="despesas") return renderExpenses(root);
  if(currentPage==="relatorios") return renderReports(root);
  if(currentPage==="inicio") return root.innerHTML=dashboard();
  if(currentPage==="backup") return root.innerHTML=backupPage();
  root.innerHTML=`<div class="empty-state"><strong>Módulo não encontrado</strong><p>Volte à visão geral e tente novamente.</p></div>`;
}

/* COMPRAS E ESTOQUE */
function renderPurchases(root){
  const purchases=[...data.compras].sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||""));
  root.innerHTML=`<div class="page-intro"><div><h2>Compras</h2><p>Registre pedidos, custos, frete, pagamentos e recebimentos.</p></div><button class="btn primary" onclick="newPurchase()">＋ Adicionar compra</button></div>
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
    return `<tr><td><b>${esc(p.number||"Compra")}</b><br><span class="muted">${units} unidade(s)</span></td><td>${esc(p.supplierName||"—")}</td><td>${p.date?new Date(p.date+"T12:00:00").toLocaleDateString("pt-BR"):"—"}</td><td>${money(p.total)}</td><td><span class="pill">${got}/${units} recebidas</span></td><td><span class="pill">${pay}</span></td><td><div class="row-actions"><button class="text-btn" onclick="purchaseDetails('${p.id}')">Detalhes</button><button class="text-btn" onclick="receivePurchase('${p.id}')">Receber</button><button class="text-btn" onclick="deletePurchase('${p.id}')">Excluir</button></div></td></tr>`;
  }).join("");
}
function filterPurchases(q){
  const rows=data.compras.filter(p=>((p.number||"")+" "+(p.supplierName||"")).toLowerCase().includes(q.toLowerCase()));
  document.getElementById("purchase-body").innerHTML=purchaseRows(rows);
}
function newPurchase(){
  if(!data.fornecedores.length){alert("Cadastre um fornecedor antes de registrar uma compra.");setPage("fornecedores");return;}
  if(!data.produtos.length){alert("Cadastre pelo menos um produto antes de registrar uma compra.");setPage("produtos");return;}
  const supplierOptions=data.fornecedores.map((s,i)=>`${i+1}. ${s.nome}`).join("\n");
  const supplierIndex=Number(prompt("Escolha o número do fornecedor:\n"+supplierOptions))-1;
  const supplier=data.fornecedores[supplierIndex];if(!supplier)return;
  const date=prompt("Data da compra (AAAA-MM-DD):",new Date().toISOString().slice(0,10));if(!date)return;
  const itemOptions=data.produtos.map((p,i)=>`${i+1}. ${p.nome}`).join("\n");
  const items=[];let addMore=true;
  while(addMore){
    const index=Number(prompt("Escolha o número do produto:\n"+itemOptions))-1;
    const product=data.produtos[index];if(!product)break;
    const quantity=numPrompt(`Quantidade comprada de ${product.nome}:`);if(quantity===null)break;
    const unitCost=numPrompt("Custo de aquisição por unidade (R$):","0");
    if(!Number.isInteger(quantity)||quantity<1||unitCost===null||!Number.isFinite(unitCost)||unitCost<0){alert("Quantidade ou custo inválido.");continue;}
    items.push({productId:product.id,productName:product.nome,quantity,received:0,unitCost,realUnitCost:0});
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
  const lines=(p.items||[]).map(i=>`${i.productName}: ${i.quantity} comprada(s), ${i.received} recebida(s), custo com frete ${money(i.realUnitCost)}`).join("\n");
  const pays=(p.installments||[]).map(i=>`Parcela ${i.number}: ${money(i.amount)} — ${i.paid?"Paga":"Pendente"}`).join("\n");
  alert(`Compra ${p.number}\nFornecedor: ${p.supplierName}\nData: ${p.date}\nSubtotal: ${money(p.subtotal)}\nFrete: ${money(p.freight)}\nTotal: ${money(p.total)}\n\nPRODUTOS\n${lines}\n\nPAGAMENTOS (${p.method})\n${pays}`);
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
  const product=data.produtos.find(x=>x.id===item.productId);
  if(product)product.estoqueAtual=(Number(product.estoqueAtual)||0)+qty;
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
  });
  data.compras=data.compras.filter(x=>x.id!==id);saveData();render();alert("Compra excluída.");
}
function renderStock(root){
  const rows=data.produtos, withdrawals=[...(data.retiradas||[])].sort((a,b)=>(b.date||"").localeCompare(a.date||""));
  const units=rows.reduce((s,p)=>s+(Number(p.estoqueAtual)||0),0);
  const onWay=data.compras.reduce((s,p)=>s+(p.items||[]).reduce((a,i)=>a+Math.max(0,(Number(i.quantity)||0)-(Number(i.received)||0)),0),0);
  root.innerHTML=`<div class="page-intro"><div><h2>Estoque</h2><p>O estoque aumenta quando a mercadoria é recebida e diminui quando uma venda ou retirada é confirmada.</p></div><div><button class="btn" onclick="setPage('compras')">Ver compras</button> <button class="btn primary" onclick="registerOwnUse()">Retirar para uso próprio</button></div></div>
  <div class="stats"><div class="stat"><small>Produtos cadastrados</small><strong>${rows.length}</strong><span>Itens no catálogo</span></div><div class="stat"><small>Unidades disponíveis</small><strong>${units}</strong><span>Mercadorias recebidas</span></div><div class="stat"><small>Unidades a caminho</small><strong>${onWay}</strong><span>Pedidos não recebidos</span></div><div class="stat"><small>Retiradas registradas</small><strong>${withdrawals.length}</strong><span>Uso próprio</span></div></div>
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Categoria</th><th>Disponível</th><th>Estoque mínimo</th><th>Status</th></tr></thead><tbody>${rows.length?rows.map(p=>{const n=Number(p.estoqueAtual)||0,min=Number(p.estoqueMinimo)||0;return `<tr><td>${esc(p.nome)}</td><td>${esc(p.categoria)}</td><td><b>${n}</b></td><td>${min}</td><td><span class="pill">${n<=min?"Estoque baixo":"Normal"}</span></td></tr>`}).join(""):`<tr><td colspan="5"><div class="empty-state"><strong>Nenhum produto cadastrado</strong><p>Cadastre produtos antes de registrar compras.</p></div></td></tr>`}</tbody></table></div>
  <div class="panel"><h3>Histórico de retiradas para uso próprio</h3><p>As retiradas reduzem o estoque, mas não são vendas nem dinheiro recebido.</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Produto</th><th>Quantidade</th><th>Custo unitário</th><th>Custo total</th><th>Observação</th></tr></thead><tbody>${withdrawals.length?withdrawals.map(r=>`<tr><td>${r.date||"—"}</td><td>${esc(r.productName)}</td><td>${Number(r.quantity)||0}</td><td>${money(r.unitCost)}</td><td>${money(r.totalCost)}</td><td>${esc(r.reason||"—")}</td></tr>`).join(""):`<tr><td colspan="6"><div class="empty-state"><strong>Nenhuma retirada registrada</strong><p>As retiradas aparecerão aqui depois de confirmadas.</p></div></td></tr>`}</tbody></table></div></div>`;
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
  if(cost===null||!Number.isFinite(cost)||cost<0){alert("Custo inválido.");return;}

  const reason=prompt("Observação (opcional):")||"";

  if(!confirm(`Confirmar retirada de ${quantity} unidade(s) de ${product.nome}?`))return;

  product.estoqueAtual=Number(product.estoqueAtual||0)-quantity;

  if(!data.retiradas)data.retiradas=[];

  data.retiradas.push({
    id:"RET-"+Date.now(),
    productId:product.id,
    productName:product.nome,
    quantity,
    unitCost:cost,
    totalCost:quantity*cost,
    date:localDate(),
    reason
  });

  saveData();
  alert("Retirada registrada e estoque atualizado!");
  render();
}
/* VENDAS */
function renderSales(root){
  const sales=[...data.vendas].sort((a,b)=>(b.createdAt||"").localeCompare(a.createdAt||""));
  const total=sales.reduce((s,v)=>s+(Number(v.total)||0),0);
  const received=sales.reduce((s,v)=>s+(Number(v.received)||0),0);
  const pending=sales.reduce((s,v)=>s+(Number(v.pending)||0),0);
  root.innerHTML=`<div class="page-intro"><div><h2>Vendas</h2><p>Registre vendas, dê baixa no estoque e acompanhe pagamentos.</p></div><button class="btn primary" onclick="newSale()">＋ Nova venda</button></div>
  <div class="stats"><div class="stat"><small>Vendas registradas</small><strong>${sales.length}</strong><span>Pedidos concluídos</span></div><div class="stat"><small>Total vendido</small><strong>${money(total)}</strong><span>Valor das vendas</span></div><div class="stat"><small>Já recebido</small><strong>${money(received)}</strong><span>Pagamentos informados</span></div><div class="stat"><small>A receber</small><strong>${money(pending)}</strong><span>Valores pendentes</span></div></div>
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Venda</th><th>Cliente</th><th>Data</th><th>Total</th><th>Recebido</th><th>Pendente</th><th>Ações</th></tr></thead><tbody>${sales.length?sales.map(s=>`<tr><td><b>${esc(s.number)}</b><br><span class="muted">${s.items.length} produto(s)</span></td><td>${esc(s.customerName)}</td><td>${new Date(s.date+"T12:00:00").toLocaleDateString("pt-BR")}</td><td>${money(s.total)}</td><td>${money(s.received)}</td><td>${money(s.pending)}</td><td><button class="text-btn" onclick="saleDetails('${s.id}')">Detalhes</button></td></tr>`).join(""):`<tr><td colspan="7"><div class="empty-state"><strong>Nenhuma venda registrada</strong><p>Quando fizer uma venda, ela aparecerá aqui.</p></div></td></tr>`}</tbody></table></div>`;
}
function newSale(){
  if(!data.produtos.length){alert("Cadastre produtos antes de vender.");setPage("produtos");return;}
  const customerOptions=["0. Venda sem cadastro",...data.clientes.map((c,i)=>`${i+1}. ${c.nome}`)].join("\n");
  const customerIndex=Number(prompt("Escolha o cliente:\n"+customerOptions,"0"));
  if(!Number.isInteger(customerIndex)||customerIndex<0||customerIndex>data.clientes.length)return;
  const customer=customerIndex===0?null:data.clientes[customerIndex-1];
  const productOptions=data.produtos.map((p,i)=>`${i+1}. ${p.nome} — ${money(p.preco)} (estoque: ${Number(p.estoqueAtual)||0})`).join("\n");
  const items=[];let more=true;
  while(more){
    const index=Number(prompt("Escolha o produto:\n"+productOptions))-1;
    const product=data.produtos[index];if(!product)break;
    const quantity=numPrompt(`Quantidade de ${product.nome}:`,"1");
    if(quantity===null)break;
    const available=Number(product.estoqueAtual)||0;
    if(!Number.isInteger(quantity)||quantity<1){alert("Quantidade inválida.");continue;}
    const already=items.filter(i=>i.productId===product.id).reduce((s,i)=>s+i.quantity,0);
    if(quantity+already>available){alert(`Estoque insuficiente de ${product.nome}. Disponível: ${available}.`);continue;}
    items.push({productId:product.id,productName:product.nome,quantity,unitPrice:Number(product.preco)||0,lineTotal:quantity*(Number(product.preco)||0)});
    more=confirm("Deseja adicionar outro produto nesta venda?");
  }
  if(!items.length)return;
  const subtotal=items.reduce((s,i)=>s+i.lineTotal,0);
  
  const discountType = prompt(`Subtotal: ${money(subtotal)}

Digite R para desconto em reais ou P para porcentagem:`, "R");
  if(discountType===null)return;
  const discountMode=discountType.trim().toUpperCase();
  if(!["R","P"].includes(discountMode)){alert("Escolha R para reais ou P para porcentagem.");return;}
  const discountValue=numPrompt("Informe o valor do desconto:","0");
  if(discountValue===null||!Number.isFinite(discountValue)||discountValue<0){alert("Desconto inválido.");return;}
  if(discountMode==="P"&&discountValue>100){alert("A porcentagem não pode ultrapassar 100%.");return;}
  const discount=discountMode==="P"?subtotal*discountValue/100:discountValue;
  if(discount>subtotal){alert("O desconto não pode ser maior que o subtotal.");return;}
  const total=subtotal-discount;
  const method=prompt("Forma de pagamento: Pix, Dinheiro, Crédito, Débito, Fiado ou Outro","Pix");
  if(method===null)return;
  const received=numPrompt(`Total da venda: ${money(total)}\nQuanto foi recebido agora? (0 se ficou tudo pendente)` ,method.toLowerCase()==="fiado"?"0":String(total));
  if(received===null||!Number.isFinite(received)||received<0||received>total){alert("Valor recebido inválido.");return;}
  if(!confirm(`Confirmar venda de ${money(total)}?\nRecebido: ${money(received)}\nPendente: ${money(total-received)}\nO estoque será atualizado.`))return;
  for(const item of items){
    const p=data.produtos.find(x=>x.id===item.productId);
    if(!p||(Number(p.estoqueAtual)||0)<item.quantity){alert(`Estoque alterado durante o registro. Venda cancelada: ${item.productName}.`);return;}
  }
  items.forEach(item=>{const p=data.produtos.find(x=>x.id===item.productId);p.estoqueAtual=(Number(p.estoqueAtual)||0)-item.quantity;});
  const today=new Date().toISOString().slice(0,10);
  data.vendas.push({id:crypto.randomUUID(),number:"VD-"+String(Date.now()).slice(-7),customerId:customer?.id||null,customerName:customer?.nome||"Venda avulsa",date:today,items,subtotal,discount,total,method,received,pending:total-received,createdAt:new Date().toISOString()});
  saveData();render();alert("Venda registrada e estoque atualizado.");
}
function saleDetails(id){
  const s=data.vendas.find(x=>x.id===id);if(!s)return;
  const lines=s.items.map(i=>`${i.productName}: ${i.quantity} x ${money(i.unitPrice)} = ${money(i.lineTotal)}`).join("\n");
  alert(`Venda ${s.number}\nCliente: ${s.customerName}\nData: ${s.date}\n\n${lines}\n\nSubtotal: ${money(s.subtotal)}\nDesconto: ${money(s.discount)}\nTotal: ${money(s.total)}\nForma: ${s.method}\nRecebido: ${money(s.received)}\nPendente: ${money(s.pending)}`);
}
function renderReceivables(root){
  const rows=data.vendas.filter(s=>(Number(s.pending)||0)>0);
  const total=rows.reduce((sum,s)=>sum+(Number(s.pending)||0),0);
  root.innerHTML=`<div class="page-intro"><div><h2>A receber</h2><p>Vendas com valores ainda pendentes.</p></div></div>
  <div class="stats"><div class="stat"><small>Vendas pendentes</small><strong>${rows.length}</strong><span>Registros em aberto</span></div><div class="stat"><small>Total a receber</small><strong>${money(total)}</strong><span>Não é dinheiro disponível ainda</span></div></div>
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Venda</th><th>Cliente</th><th>Data</th><th>Em aberto</th><th>Ação</th></tr></thead><tbody>${rows.length?rows.map(s=>`<tr><td>${esc(s.number)}</td><td>${esc(s.customerName)}</td><td>${s.date}</td><td>${money(s.pending)}</td><td><button class="text-btn" onclick="receiveSalePayment('${s.id}')">Registrar pagamento</button></td></tr>`).join(""):`<tr><td colspan="5"><div class="empty-state"><strong>Nenhum valor pendente</strong><p>As vendas fiadas ou parcialmente pagas aparecerão aqui.</p></div></td></tr>`}</tbody></table></div>`;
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

/* FINANCEIRO, DESPESAS, PAGAMENTOS E RELATÓRIOS */
function localDate(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
function paidPurchaseTotal(){return data.compras.reduce((s,p)=>s+(p.installments||[]).filter(i=>i.paid).reduce((a,i)=>a+(Number(i.amount)||0),0),0);}
function paidExpenseTotal(){return (data.despesas||[]).filter(e=>e.paid).reduce((s,e)=>s+(Number(e.amount)||0),0);}
function salesReceivedTotal(){return data.vendas.reduce((s,v)=>s+(Number(v.received)||0),0);}
function renderFinance(root){
  const received=salesReceivedTotal(),purchasesPaid=paidPurchaseTotal(),expensesPaid=paidExpenseTotal(),balance=received-purchasesPaid-expensesPaid;
  const receivable=data.vendas.reduce((s,v)=>s+(Number(v.pending)||0),0);
  const payable=data.compras.reduce((s,p)=>s+(p.installments||[]).filter(i=>!i.paid).reduce((a,i)=>a+(Number(i.amount)||0),0),0)+(data.despesas||[]).filter(e=>!e.paid).reduce((s,e)=>s+(Number(e.amount)||0),0);
  root.innerHTML=`<div class="page-intro"><div><h2>Financeiro</h2><p>Resumo das movimentações registradas. O saldo é calculado, não é consulta bancária.</p></div><button class="btn primary" onclick="setPage('despesas')">＋ Registrar despesa</button></div>
  <div class="stats"><div class="stat"><small>Recebido em vendas</small><strong>${money(received)}</strong><span>Valores informados como recebidos</span></div><div class="stat"><small>Compras pagas</small><strong>${money(purchasesPaid)}</strong><span>Parcelas marcadas como pagas</span></div><div class="stat"><small>Despesas pagas</small><strong>${money(expensesPaid)}</strong><span>Gastos quitados</span></div><div class="stat"><small>Saldo calculado</small><strong>${money(balance)}</strong><span>Entradas recebidas menos saídas pagas</span></div></div>
  <div class="stats"><div class="stat"><small>A receber</small><strong>${money(receivable)}</strong><span>Vendas pendentes</span></div><div class="stat"><small>A pagar</small><strong>${money(payable)}</strong><span>Compras e despesas</span></div><div class="stat"><small>Despesas cadastradas</small><strong>${(data.despesas||[]).length}</strong><span>Registros</span></div><div class="stat"><small>Retiradas próprias</small><strong>${(data.retiradas||[]).length}</strong><span>Separadas das despesas</span></div></div>
  <div class="panel"><h3>Como interpretar</h3><p>O saldo considera recebimentos de vendas menos parcelas de compras e despesas marcadas como pagas. Não inclui saldo inicial, transferências, taxas não lançadas ou movimentações externas. Confira com o caixa e comprovantes.</p><div class="toolbar"><button class="btn secondary" onclick="setPage('pagar')">Contas a pagar</button><button class="btn secondary" onclick="setPage('receber')">Contas a receber</button><button class="btn secondary" onclick="setPage('relatorios')">Relatórios</button></div></div>`;
}
function renderExpenses(root){
  const rows=[...(data.despesas||[])].sort((a,b)=>(b.date||"").localeCompare(a.date||"")),total=rows.reduce((s,e)=>s+(Number(e.amount)||0),0),pending=rows.filter(e=>!e.paid).reduce((s,e)=>s+(Number(e.amount)||0),0);
  root.innerHTML=`<div class="page-intro"><div><h2>Despesas</h2><p>Registre embalagens, entregas, taxas e outros gastos da loja.</p></div><button class="btn primary" onclick="newExpense()">＋ Nova despesa</button></div>
  <div class="stats"><div class="stat"><small>Despesas registradas</small><strong>${rows.length}</strong><span>Lançamentos</span></div><div class="stat"><small>Total lançado</small><strong>${money(total)}</strong><span>Pagas e pendentes</span></div><div class="stat"><small>Em aberto</small><strong>${money(pending)}</strong><span>A pagar</span></div><div class="stat"><small>Já pagas</small><strong>${money(total-pending)}</strong><span>Saídas quitadas</span></div></div>
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Valor</th><th>Status</th><th>Ações</th></tr></thead><tbody>${rows.length?rows.map(e=>`<tr><td>${e.date||"—"}</td><td>${esc(e.description)}</td><td>${esc(e.category)}</td><td>${money(e.amount)}</td><td><span class="pill">${e.paid?"Paga":"Pendente"}</span></td><td><div class="row-actions">${e.paid?"":`<button class="text-btn" onclick="payExpense('${e.id}')">Marcar paga</button>`}<button class="text-btn" onclick="deleteExpense('${e.id}')">Excluir</button></div></td></tr>`).join(""):`<tr><td colspan="6"><div class="empty-state"><strong>Nenhuma despesa registrada</strong><p>Use “Nova despesa” para começar.</p></div></td></tr>`}</tbody></table></div>`;
}
function newExpense(){
  const description=prompt("Descrição da despesa (ex.: embalagens, entrega, taxa):");if(description===null||!description.trim())return;
  const categories=["Embalagens","Entrega","Taxas","Marketing","Aluguel","Transporte","Outros"];
  const categoryIndex=Number(prompt("Categoria:\n"+categories.map((c,i)=>(i+1)+". "+c).join("\n"),"7"))-1,category=categories[categoryIndex];
  if(!category){alert("Categoria inválida.");return;}
  const amount=numPrompt("Valor da despesa (R$):","0");if(amount===null||!Number.isFinite(amount)||amount<=0){alert("Informe um valor maior que zero.");return;}
  const date=prompt("Data da despesa (AAAA-MM-DD):",localDate());if(date===null||!/^\d{4}-\d{2}-\d{2}$/.test(date)){alert("Data inválida.");return;}
  const paid=confirm("A despesa já foi paga? OK = sim; Cancelar = ficará pendente.");
  const method=paid?(prompt("Forma de pagamento (Pix, Dinheiro, Débito, Crédito ou Outro):","Pix")||"Outro"):null;
  if(!confirm("Registrar despesa de "+money(amount)+" — "+description.trim()+"?"))return;
  data.despesas.push({id:crypto.randomUUID(),description:description.trim(),category,amount,date,paid,method,paidAt:paid?localDate():null,createdAt:new Date().toISOString()});
  saveData();render();alert("Despesa registrada.");
}
function payExpense(id){
  const e=(data.despesas||[]).find(x=>x.id===id);if(!e||e.paid)return;
  const method=prompt("Forma de pagamento (Pix, Dinheiro, Débito, Crédito ou Outro):","Pix");if(method===null)return;
  if(!confirm("Confirmar pagamento de "+money(e.amount)+"?"))return;
  e.paid=true;e.method=method;e.paidAt=localDate();saveData();render();alert("Despesa marcada como paga.");
}
function deleteExpense(id){
  const e=(data.despesas||[]).find(x=>x.id===id);if(!e)return;
  if(!confirm("Excluir a despesa "+e.description+"?"))return;
  data.despesas=data.despesas.filter(x=>x.id!==id);saveData();render();
}
function renderPayables(root){
  const rows=[];
  data.compras.forEach(p=>(p.installments||[]).forEach(i=>{if(!i.paid)rows.push({kind:"Compra",description:(p.number||"Compra")+" — "+(p.supplierName||"Fornecedor"),date:i.dueDate||p.date,amount:Number(i.amount)||0,pid:p.id,iid:i.id});}));
  (data.despesas||[]).filter(e=>!e.paid).forEach(e=>rows.push({kind:"Despesa",description:e.description,date:e.date,amount:Number(e.amount)||0,eid:e.id}));
  rows.sort((a,b)=>(a.date||"").localeCompare(b.date||""));const total=rows.reduce((s,r)=>s+r.amount,0);
  root.innerHTML=`<div class="page-intro"><div><h2>A pagar</h2><p>Parcelas de compras e despesas ainda não quitadas.</p></div></div><div class="stats"><div class="stat"><small>Contas pendentes</small><strong>${rows.length}</strong><span>Compras e despesas</span></div><div class="stat"><small>Total a pagar</small><strong>${money(total)}</strong><span>Valores em aberto</span></div></div>
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Tipo</th><th>Descrição</th><th>Data</th><th>Valor</th><th>Ação</th></tr></thead><tbody>${rows.length?rows.map(r=>`<tr><td>${r.kind}</td><td>${esc(r.description)}</td><td>${r.date||"—"}</td><td>${money(r.amount)}</td><td>${r.kind==="Compra"?`<button class="text-btn" onclick="payPurchaseInstallment('${r.pid}','${r.iid}')">Marcar paga</button>`:`<button class="text-btn" onclick="payExpense('${r.eid}')">Marcar paga</button>`}</td></tr>`).join(""):`<tr><td colspan="5"><div class="empty-state"><strong>Nenhuma conta pendente</strong><p>Compras e despesas em aberto aparecerão aqui.</p></div></td></tr>`}</tbody></table></div>`;
}
function payPurchaseInstallment(pid,iid){
  const p=data.compras.find(x=>x.id===pid),i=p?.installments?.find(x=>x.id===iid);if(!i||i.paid)return;
  const method=prompt("Forma de pagamento (Pix, Dinheiro, Débito, Crédito, Boleto ou Outro):",p.method||"Pix");if(method===null)return;
  if(!confirm("Confirmar pagamento da parcela de "+money(i.amount)+"?"))return;
  i.paid=true;i.paidAt=localDate();i.method=method;saveData();render();alert("Parcela marcada como paga.");
}
function renderReports(root){
  const sales=data.vendas,subtotal=sales.reduce((s,v)=>s+(Number(v.subtotal)||Number(v.total)||0),0),discounts=sales.reduce((s,v)=>s+(Number(v.discount)||0),0),net=sales.reduce((s,v)=>s+(Number(v.total)||0),0),own=(data.retiradas||[]).reduce((s,r)=>s+(Number(r.totalCost)||0),0);
  const stats={};sales.forEach(v=>(v.items||[]).forEach(i=>{const k=i.productId||i.productName;stats[k]=stats[k]||{name:i.productName,qty:0,revenue:0};stats[k].qty+=Number(i.quantity)||0;stats[k].revenue+=Number(i.lineTotal)||0;}));
  const top=Object.values(stats).sort((a,b)=>b.qty-a.qty).slice(0,8);
  root.innerHTML=`<div class="page-intro"><div><h2>Relatórios</h2><p>Resumo de vendas, descontos, despesas e retiradas.</p></div><button class="btn secondary" onclick="downloadBackup()">Exportar dados</button></div>
  <div class="stats"><div class="stat"><small>Subtotal das vendas</small><strong>${money(subtotal)}</strong><span>Antes dos descontos</span></div><div class="stat"><small>Descontos concedidos</small><strong>${money(discounts)}</strong><span>Somados das vendas</span></div><div class="stat"><small>Vendas líquidas</small><strong>${money(net)}</strong><span>Após descontos</span></div><div class="stat"><small>Despesas pagas</small><strong>${money(paidExpenseTotal())}</strong><span>Gastos quitados</span></div></div>
  <div class="stats"><div class="stat"><small>Custo informado em retiradas</small><strong>${money(own)}</strong><span>Uso próprio, separado</span></div><div class="stat"><small>Vendas registradas</small><strong>${sales.length}</strong><span>Pedidos concluídos</span></div><div class="stat"><small>Despesas cadastradas</small><strong>${(data.despesas||[]).length}</strong><span>Pagas e pendentes</span></div><div class="stat"><small>A receber</small><strong>${money(sales.reduce((s,v)=>s+(Number(v.pending)||0),0))}</strong><span>Vendas pendentes</span></div></div>
  <div class="panel"><h3>Produtos mais vendidos</h3><div class="table-wrap"><table class="data-table"><thead><tr><th>Produto</th><th>Unidades</th><th>Valor bruto dos itens</th></tr></thead><tbody>${top.length?top.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.qty}</td><td>${money(p.revenue)}</td></tr>`).join(""):`<tr><td colspan="3"><div class="empty-state"><strong>Sem vendas registradas</strong><p>Os produtos vendidos aparecerão aqui.</p></div></td></tr>`}</tbody></table></div></div>
  <div class="panel"><h3>Sobre o lucro</h3><p>Este relatório não calcula lucro líquido. Para isso, é necessário relacionar o custo real de cada unidade vendida, taxas e despesas. Os valores apresentados são totais registrados, não uma apuração contábil.</p></div>`;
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
    else if(kind==="textarea")control=`<textarea name="${key}">${esc(record[key]||"")}</textarea>`;
    else control=`<input name="${key}" type="${kind}" ${kind==="number"?'min="0" step="0.01"':""} value="${esc(record[key]??"")}" ${required?"required":""} ${kind==="number"?'placeholder="0,00"':""}>`;
    return `<div class="field ${kind==="textarea"?"full":""}"><label>${label}${required?" *":""}</label>${control}</div>`;
  }).join("");
  document.getElementById("record-dialog").showModal();
}
const recordForm=document.getElementById("record-form");
if(recordForm)recordForm.addEventListener("submit",e=>{
  e.preventDefault();if(!editing)return;
  const c=configs[editing.type],form=new FormData(e.currentTarget),obj={};
  c.fields.forEach(([key,,kind])=>{const val=form.get(key)||"";obj[key]=kind==="number"?(Number(String(val).replace(",","."))||0):String(val).trim();});
  if(editing.id){const i=data[editing.type].findIndex(x=>x.id===editing.id);data[editing.type][i]={...data[editing.type][i],...obj};}
  else data[editing.type].push({id:crypto.randomUUID(),createdAt:new Date().toISOString(),...obj});
  saveData();document.getElementById("record-dialog").close();render();
});
function deleteRecord(type,id){
  if(type==="produtos"&&(data.compras.some(c=>(c.items||[]).some(i=>i.productId===id))||data.vendas.some(v=>v.items.some(i=>i.productId===id))||(data.retiradas||[]).some(r=>r.productId===id))){alert("Este produto aparece em compras ou vendas. Não exclua para preservar o histórico.");return;}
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
  return `<div class="page-intro"><div><h2>Bem-vinda ao seu sistema.</h2><p>Cadastros, compras, estoque e vendas em ambiente de testes.</p></div><span class="pill">SISTEMA EM TESTES</span></div>
  <div class="stats"><div class="stat"><small>Produtos cadastrados</small><strong>${total}</strong><span>Itens no catálogo</span></div><div class="stat"><small>Categorias</small><strong>${data.categorias.length}</strong><span>Classificações</span></div><div class="stat"><small>Clientes</small><strong>${data.clientes.length}</strong><span>Cadastros realizados</span></div><div class="stat"><small>Total vendido</small><strong>${money(salesTotal)}</strong><span>Vendas registradas</span></div></div>
  <div class="quick-grid"><div class="panel"><h3>Atalhos</h3><div class="steps"><div class="step"><em>01</em><span><b>Produtos</b> · catálogo e preços</span></div><div class="step"><em>02</em><span><b>Compras</b> · pedidos e recebimentos</span></div><div class="step"><em>03</em><span><b>Vendas</b> · saída do estoque e pagamentos</span></div><div class="step"><em>04</em><span><b>A receber</b> · acompanhar valores pendentes</span></div></div></div><div class="panel"><h3>Próximo passo</h3><p>Registre uma venda de teste para verificar o cálculo, a baixa no estoque e os valores pendentes. Faça backup antes de usar com registros reais.</p><button class="btn primary" onclick="setPage('vendas')">Ir para vendas</button></div></div>`;
}
function backupPage(){
  return `<div class="page-intro"><div><h2>Backup e dados</h2><p>Exporte uma cópia dos registros deste navegador ou restaure um arquivo JSON.</p></div></div>
  <div class="panel"><h3>Baixar backup</h3><p>O arquivo inclui cadastros, compras, vendas, despesas, retiradas e pagamentos registrados.</p><button class="btn primary" onclick="downloadBackup()">Baixar backup (.json)</button></div>
  <div class="panel"><h3>Restaurar backup</h3><p>A restauração substitui os dados atuais deste navegador. Faça um backup antes.</p><button class="btn secondary" onclick="document.getElementById('backup-file').click()">Selecionar arquivo de backup</button></div>
  <div class="panel"><h3>Dados locais</h3><p>Os dados ficam neste navegador e dispositivo. Limpar os dados do navegador pode apagá-los. Esta versão não possui servidor, sincronização entre dispositivos ou autenticação segura. Não use como único registro do negócio.</p><button class="btn danger" onclick="clearAll()">Apagar todos os dados de teste</button></div>`;
}
function downloadBackup(){
  const payload={app:"Gestão Financeiro & Estoque",version:3,createdAt:new Date().toISOString(),data};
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
    data={...initial,...parsed.data,vendas:Array.isArray(parsed.data.vendas)?parsed.data.vendas:[],despesas:Array.isArray(parsed.data.despesas)?parsed.data.despesas:[],retiradas:Array.isArray(parsed.data.retiradas)?parsed.data.retiradas:[]};saveData();render();alert("Backup restaurado.");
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
setPage("inicio");
