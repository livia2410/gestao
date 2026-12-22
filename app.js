const titles = {
  inicio: "Visão geral", financeiro: "Financeiro", estoque: "Estoque",
  vendas: "Vendas", compras: "Compras", clientes: "Clientes",
  receber: "A receber", pagar: "A pagar", relatorios: "Relatórios",
  backup: "Backup e dados", config: "Configurações"
};

const navButtons = document.querySelectorAll(".nav-item");
const views = document.querySelectorAll(".view");
const pageTitle = document.getElementById("pageTitle");

navButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const target = button.dataset.view;
    navButtons.forEach((item) => item.classList.toggle("active", item === button));
    views.forEach((view) => view.classList.toggle("active", view.id === `view-${target}`));
    pageTitle.textContent = titles[target] || "Sistema";
    document.getElementById("sidebar").classList.remove("open");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
});

document.getElementById("menuToggle").addEventListener("click", () => {
  document.getElementById("sidebar").classList.toggle("open");
});

const now = new Date();
document.getElementById("today").textContent = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short", day: "2-digit", month: "short", year: "numeric"
}).format(now);

document.getElementById("exportBtn").addEventListener("click", () => {
  const localData = {
    tipo: "exportacao-local-inicial",
    versao: "0.1.0",
    geradoEm: new Date().toISOString(),
    aviso: "Este arquivo não é o backup completo do sistema.",
    ambiente: "teste",
    configuracoes: {}
  };
  const blob = new Blob([JSON.stringify(localData, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `gestao-dados-locais-${now.toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  document.getElementById("backupMessage").textContent = "Arquivo de demonstração exportado. Ainda não contém compras, vendas ou estoque.";
});

// Esta etapa não armazena dados financeiros. Os módulos serão conectados
// somente depois da definição e dos testes das estruturas de dados.
