import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import supabase from "../lib/supabaseClient";
import { gerarRecibo } from "../lib/pdfGenerator";

const TABS = ["Clientes", "Cadastrar", "Relatório", "Cobranças"];
const DIAS_FILTRO = ["Todos", "01", "05", "10", "15", "20", "25", "30"];

const MESES_PT = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"
];

function getMonthLabel(yyyy_mm) {
  const [y, m] = yyyy_mm.split("-");
  return `${MESES_PT[Number(m) - 1]} de ${y}`;
}

function addMonths(yyyy_mm, delta) {
  const [y, m] = yyyy_mm.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return d.toISOString().slice(0, 7);
}

function generateMonthOptions(around) {
  const opts = [];
  for (let i = -2; i <= 6; i++) {
    const m = addMonths(around, i);
    opts.push({ value: m, label: getMonthLabel(m) });
  }
  return opts;
}

export default function DashboardPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("Clientes");
  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  
  // Data States
  const [clientes, setClientes] = useState([]);
  const [payments, setPayments] = useState([]);
  
  // Search and Filter States
  const [busca, setBusca] = useState("");
  const [filtroDia, setFiltroDia] = useState("Todos");
  const [filtroStatus, setFiltroStatus] = useState("Todos"); // "Todos", "Pago", "Pendente"

  // Add Client Form States
  const [nome, setNome] = useState("");
  const [rua, setRua] = useState("");
  const [bairro, setBairro] = useState("");
  const [numero, setNumero] = useState("");
  const [telefone, setTelefone] = useState("");
  const [diaPagamento, setDiaPagamento] = useState("05");
  const [valor, setValor] = useState("");

  // Edit Client Form States
  const [editingId, setEditingId] = useState("");
  const [editNome, setEditNome] = useState("");
  const [editRua, setEditRua] = useState("");
  const [editBairro, setEditBairro] = useState("");
  const [editNumero, setEditNumero] = useState("");
  const [editTelefone, setEditTelefone] = useState("");
  const [editDiaPagamento, setEditDiaPagamento] = useState("");
  const [editValor, setEditValor] = useState("");

  // Success Modal States
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [recentPayment, setRecentPayment] = useState(null);
  const [recentClient, setRecentClient] = useState(null);

  // Advance Payment Modal States
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentModalClient, setPaymentModalClient] = useState(null);
  const [selectedPaymentMonth, setSelectedPaymentMonth] = useState("");
  const [selectedPaymentMonths, setSelectedPaymentMonths] = useState([]);

  // Report Month Filter
  const [reportMonth, setReportMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [reportPayments, setReportPayments] = useState(null); // null = use current `payments`
  const [loadingReport, setLoadingReport] = useState(false);

  const currentMonth = useMemo(() => {
    return new Date().toISOString().slice(0, 7); // Format: 'YYYY-MM'
  }, []);

  const currentMonthName = useMemo(() => {
    return new Date().toLocaleString("pt-BR", { month: "long", year: "numeric" });
  }, []);

  // Filter clients based on search query, day of payment, and payment status
  const clientesFiltrados = useMemo(() => {
    return clientes.filter((c) => {
      // 1. Search filter (name, address, telephone)
      const q = busca.trim().toLowerCase();
      const enderecoCompleto = `${c.rua || ""} ${c.numero || ""} ${c.bairro || ""}`.toLowerCase();
      const matchesSearch = !q || c.nome.toLowerCase().includes(q) || enderecoCompleto.includes(q) || String(c.telefone || "").toLowerCase().includes(q);

      // 2. Day filter
      const matchesDay = filtroDia === "Todos" || Number(c.dia_pagamento) === Number(filtroDia);

      // 3. Status filter
      const hasPaid = payments.some((p) => p.client_id === c.id);
      const matchesStatus = filtroStatus === "Todos" || (filtroStatus === "Pago" && hasPaid) || (filtroStatus === "Pendente" && !hasPaid);

      return matchesSearch && matchesDay && matchesStatus;
    });
  }, [busca, filtroDia, filtroStatus, clientes, payments]);

  // Reports Computations — use reportPayments if available, else current payments
  const activeReportPayments = reportMonth === currentMonth ? payments : (reportPayments || []);
  const totalClientes = clientes.length;
  const totalMensal = clientes.reduce((acc, c) => acc + Number(c.valor || 0), 0);
  const totalRecebido = activeReportPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
  const totalPendente = totalMensal - totalRecebido;
  const progressoArrecadacao = totalMensal > 0 ? (totalRecebido / totalMensal) * 100 : 0;
  const ticketMedio = totalClientes ? totalMensal / totalClientes : 0;

  const parseCurrency = (input) => {
    const cleaned = String(input || "").replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
    return Number(cleaned);
  };

  useEffect(() => {
    let active = true;
    async function init() {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;
      if (sessionError || !data.session) return router.replace("/");
      const user = data.session.user;
      setUserId(user.id);
      setEmail(user.email || "");

      // 1. Fetch Clients
      const { data: clientsData, error: clientsError } = await supabase
        .from("clients")
        .select("id, nome, endereco, rua, bairro, numero, telefone, dia_pagamento, valor, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (!active) return;
      if (clientsError) {
        setError(`Não foi possível carregar clientes: ${clientsError.message}`);
        setLoading(false);
        return;
      }
      setClientes(clientsData || []);

      // 2. Fetch Payments for current month
      const { data: paymentsData, error: paymentsError } = await supabase
        .from("payments")
        .select("id, client_id, amount, paid_at, payment_month")
        .eq("user_id", user.id)
        .eq("payment_month", currentMonth);

      if (!active) return;
      if (paymentsError) {
        setError(`Não foi possível carregar pagamentos: ${paymentsError.message}`);
      } else {
        setPayments(paymentsData || []);
      }

      setLoading(false);
    }
    init();
    return () => {
      active = false;
    };
  }, [router, currentMonth]);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/");
  }

  async function handleAddCliente(e) {
    e.preventDefault();
    setSaving(true);
    setError("");

    const valorNumerico = parseCurrency(valor);
    const diaPagamentoNumerico = Number(diaPagamento);

    if (!nome.trim() || !rua.trim() || !bairro.trim() || !numero.trim() || Number.isNaN(diaPagamentoNumerico) || diaPagamentoNumerico < 1 || diaPagamentoNumerico > 31 || Number.isNaN(valorNumerico) || valorNumerico <= 0) {
      setError("Preencha nome, rua, bairro, número, dia de pagamento (1 a 31) e valor válido.");
      setSaving(false);
      return;
    }

    const enderecoCompleto = `${rua.trim()}, ${numero.trim()} - ${bairro.trim()}`;

    const { data, error: insertError } = await supabase
      .from("clients")
      .insert({
        user_id: userId,
        nome: nome.trim(),
        endereco: enderecoCompleto,
        rua: rua.trim(),
        bairro: bairro.trim(),
        numero: numero.trim(),
        telefone: telefone.trim(),
        dia_pagamento: diaPagamentoNumerico,
        valor: valorNumerico,
      })
      .select("id, nome, endereco, rua, bairro, numero, telefone, dia_pagamento, valor, created_at")
      .single();

    if (insertError) {
      setError(`Não foi possível salvar: ${insertError.message}`);
      setSaving(false);
      return;
    }

    setClientes((prev) => [data, ...prev]);
    setNome("");
    setRua("");
    setBairro("");
    setNumero("");
    setTelefone("");
    setDiaPagamento("05");
    setValor("");
    setSaving(false);
    setActiveTab("Clientes");
  }

  function startEdit(cliente) {
    setEditingId(cliente.id);
    setEditNome(cliente.nome);
    setEditRua(cliente.rua || "");
    setEditBairro(cliente.bairro || "");
    setEditNumero(cliente.numero || "");
    setEditTelefone(cliente.telefone || "");
    setEditDiaPagamento(String(cliente.dia_pagamento || ""));
    setEditValor(String(cliente.valor));
    setError("");
  }

  function cancelEdit() {
    setEditingId("");
    setEditNome("");
    setEditRua("");
    setEditBairro("");
    setEditNumero("");
    setEditTelefone("");
    setEditDiaPagamento("");
    setEditValor("");
  }

  async function saveEdit(id) {
    const valorNumerico = parseCurrency(editValor);
    const diaPagamentoNumerico = Number(editDiaPagamento);

    if (!editNome.trim() || !editRua.trim() || !editBairro.trim() || !editNumero.trim() || Number.isNaN(diaPagamentoNumerico) || diaPagamentoNumerico < 1 || diaPagamentoNumerico > 31 || Number.isNaN(valorNumerico) || valorNumerico <= 0) {
      setError("Preencha nome, rua, bairro, número, dia de pagamento (1 a 31) e valor válido.");
      return;
    }

    const enderecoCompleto = `${editRua.trim()}, ${editNumero.trim()} - ${editBairro.trim()}`;

    const { data, error: updateError } = await supabase
      .from("clients")
      .update({
        nome: editNome.trim(),
        endereco: enderecoCompleto,
        rua: editRua.trim(),
        bairro: editBairro.trim(),
        numero: editNumero.trim(),
        telefone: editTelefone.trim(),
        dia_pagamento: diaPagamentoNumerico,
        valor: valorNumerico,
      })
      .eq("id", id)
      .select("id, nome, endereco, rua, bairro, numero, telefone, dia_pagamento, valor, created_at")
      .single();

    if (updateError) {
      return setError(`Não foi possível atualizar: ${updateError.message}`);
    }

    setClientes((prev) => prev.map((c) => (c.id === id ? data : c)));
    cancelEdit();
  }

  async function handleDeleteCliente(id) {
    if (!confirm("Tem certeza que deseja excluir este cliente?")) return;
    const prev = clientes;
    setClientes((items) => items.filter((c) => c.id !== id));
    
    const { error: deleteError } = await supabase.from("clients").delete().eq("id", id);
    if (deleteError) {
      setClientes(prev);
      setError("Não foi possível excluir o cliente.");
    }
  }

  // Open advance payment modal
  function handleOpenPaymentModal(cliente) {
    setPaymentModalClient(cliente);
    setSelectedPaymentMonth(currentMonth);
    setSelectedPaymentMonths([currentMonth]);
    setShowPaymentModal(true);
  }

  // Toggle month selection for multi-month advance payment
  function togglePaymentMonth(month) {
    setSelectedPaymentMonths((prev) => {
      if (prev.includes(month)) {
        return prev.filter((m) => m !== month);
      }
      return [...prev, month].sort();
    });
  }

  // Register payment in database (supports multiple months)
  async function handleConfirmarPagamento() {
    if (!paymentModalClient || selectedPaymentMonths.length === 0) return;
    setSaving(true);
    setError("");

    const monthsToInsert = selectedPaymentMonths.filter((m) => {
      // skip months already paid
      return !payments.some((p) => p.client_id === paymentModalClient.id && p.payment_month === m);
    });

    if (monthsToInsert.length === 0) {
      setError("Todos os meses selecionados já estão pagos.");
      setSaving(false);
      return;
    }

    const inserts = monthsToInsert.map((month) => ({
      client_id: paymentModalClient.id,
      user_id: userId,
      amount: paymentModalClient.valor,
      payment_month: month,
    }));

    const { data, error: paymentError } = await supabase
      .from("payments")
      .insert(inserts)
      .select();

    if (paymentError) {
      setError(`Erro ao confirmar pagamento: ${paymentError.message}`);
      setSaving(false);
      return;
    }

    // Only add payments that belong to the current month view
    const currentMonthPayments = data.filter((p) => p.payment_month === currentMonth);
    if (currentMonthPayments.length > 0) {
      setPayments((prev) => [...prev, ...currentMonthPayments]);
    }

    setRecentPayment(data[0]);
    setRecentClient(paymentModalClient);
    setShowPaymentModal(false);
    setShowSuccessModal(true);
    setSaving(false);
  }

  // Delete/Reverse a payment
  async function handleEstornarPagamento(paymentId) {
    if (!confirm("Tem certeza que deseja estornar este pagamento?")) return;
    const prev = payments;
    setPayments((items) => items.filter((p) => p.id !== paymentId));

    const { error: deleteError } = await supabase.from("payments").delete().eq("id", paymentId);
    if (deleteError) {
      setPayments(prev);
      setError("Erro ao estornar pagamento: " + deleteError.message);
    }
  }

  // Fetch payments for a specific month (for reports)
  const fetchReportPayments = useCallback(async (month) => {
    if (month === currentMonth) {
      setReportPayments(null); // use the existing `payments` state
      return;
    }
    setLoadingReport(true);
    const { data, error: fetchError } = await supabase
      .from("payments")
      .select("id, client_id, amount, paid_at, payment_month")
      .eq("user_id", userId)
      .eq("payment_month", month);

    if (fetchError) {
      setError(`Erro ao carregar pagamentos: ${fetchError.message}`);
    } else {
      setReportPayments(data || []);
    }
    setLoadingReport(false);
  }, [currentMonth, userId]);

  // Download PDF file locally
  async function handleBaixarRecibo(payment, client) {
    try {
      const blob = await gerarRecibo({
        nome: client.nome,
        endereco: client.endereco || `${client.rua || ""}, ${client.numero || ""} - ${client.bairro || ""}`,
        valor: payment.amount,
        data: new Date(payment.paid_at).toLocaleDateString("pt-BR"),
        numero: String(payment.id).slice(0, 8).toUpperCase(),
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `recibo-${client.nome.replace(/\s+/g, "-").toLowerCase()}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError("Erro ao gerar arquivo de recibo: " + err.message);
    }
  }

  // Share receipt link via WhatsApp
  function handleShareReceipt(payment, client) {
    const url = `${window.location.origin}/receipt/${payment.id}`;
    const text = `Olá, ${client.nome}! Segue o seu recibo referente à mensalidade de vigilância de ${currentMonthName}. Veja aqui: ${url}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, "_blank");
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <div className="text-center">
          <div className="mb-4 h-12 w-12 animate-spin rounded-full border-4 border-cyan-500 border-t-transparent mx-auto"></div>
          <p className="text-lg font-medium text-slate-400">Carregando painel...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-slate-100 font-sans">
      <div className="mx-auto max-w-5xl">
        
        {/* Header Section */}
        <header className="flex flex-col gap-4 mb-8 sm:flex-row sm:items-center sm:justify-between bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-cyan-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
            </div>
            <div>
              <h1 className="text-2xl font-black text-white tracking-wide">Vigilantes</h1>
              <p className="text-sm text-slate-400">{email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 px-5 py-2.5 text-sm font-bold text-slate-200 transition-all border border-slate-700 self-start sm:self-center"
          >
            Sair do App
          </button>
        </header>

        {/* Info/Error notification */}
        {error && (
          <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200 shadow-md">
            {error}
          </div>
        )}

        {/* Tab Navigation */}
        <nav className="flex flex-wrap gap-2 mb-6 bg-slate-900 border border-slate-800 rounded-2xl p-2 shadow-lg">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`flex-1 min-w-[100px] text-center rounded-xl px-4 py-3 text-sm font-bold transition-all duration-200 ${
                activeTab === tab
                  ? "bg-cyan-600 text-white shadow-md shadow-cyan-500/10 scale-[1.02]"
                  : "text-slate-400 hover:text-white hover:bg-slate-800/50"
              }`}
            >
              {tab}
            </button>
          ))}
        </nav>

        {/* Dashboard Content */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl relative overflow-hidden">
          
          {/* TAB 1: CLIENTES */}
          {activeTab === "Clientes" && (
            <section>
              <div className="flex flex-col gap-4 md:flex-row md:items-center justify-between mb-6">
                {/* Search Bar */}
                <div className="relative flex-1">
                  <input
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Buscar por nome, rua, bairro ou telefone..."
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-4 py-3 pl-11 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 transition-all"
                  />
                  <svg className="absolute left-4 top-3.5 h-4 w-4 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                
                {/* Filters */}
                <div className="flex flex-wrap gap-2">
                  <select
                    value={filtroDia}
                    onChange={(e) => setFiltroDia(e.target.value)}
                    className="rounded-xl bg-slate-950 border border-slate-800 px-4 py-3 text-sm text-slate-300 font-semibold focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="Todos">Dia Cobrança: Todos</option>
                    <option value="1">Dia 01</option>
                    <option value="5">Dia 05</option>
                    <option value="10">Dia 10</option>
                    <option value="15">Dia 15</option>
                    <option value="20">Dia 20</option>
                    <option value="25">Dia 25</option>
                    <option value="30">Dia 30</option>
                  </select>

                  <select
                    value={filtroStatus}
                    onChange={(e) => setFiltroStatus(e.target.value)}
                    className="rounded-xl bg-slate-950 border border-slate-800 px-4 py-3 text-sm text-slate-300 font-semibold focus:border-cyan-500 focus:outline-none"
                  >
                    <option value="Todos">Status: Todos</option>
                    <option value="Pago">Status: Pagos</option>
                    <option value="Pendente">Status: Pendentes</option>
                  </select>
                </div>
              </div>

              {/* Clients List */}
              <ul className="space-y-4">
                {clientesFiltrados.map((cliente) => {
                  const paymentForClient = payments.find((p) => p.client_id === cliente.id);
                  const isPaid = !!paymentForClient;

                  return (
                    <li key={cliente.id} className="border border-slate-800 bg-slate-950 rounded-2xl p-5 transition-all hover:border-slate-700/80 shadow-md">
                      {editingId === cliente.id ? (
                        /* Edit mode form */
                        <div className="space-y-4">
                          <h3 className="font-bold text-white mb-2">Editar Cliente</h3>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <input value={editNome} onChange={(e) => setEditNome(e.target.value)} placeholder="Nome do Cliente" className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500" />
                            <input value={editTelefone} onChange={(e) => setEditTelefone(e.target.value)} placeholder="Telefone / WhatsApp" className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500" />
                            <input value={editRua} onChange={(e) => setEditRua(e.target.value)} placeholder="Rua / Logradouro" className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500" />
                            <div className="grid grid-cols-2 gap-2">
                              <input value={editNumero} onChange={(e) => setEditNumero(e.target.value)} placeholder="Número" className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500" />
                              <input value={editBairro} onChange={(e) => setEditBairro(e.target.value)} placeholder="Bairro" className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500" />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <select value={editDiaPagamento} onChange={(e) => setEditDiaPagamento(e.target.value)} className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500">
                                <option value="1">Dia 01</option>
                                <option value="5">Dia 05</option>
                                <option value="10">Dia 10</option>
                                <option value="15">Dia 15</option>
                                <option value="20">Dia 20</option>
                                <option value="25">Dia 25</option>
                                <option value="30">Dia 30</option>
                              </select>
                              <input value={editValor} onChange={(e) => setEditValor(e.target.value)} placeholder="Valor (R$)" className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500" />
                            </div>
                          </div>
                          <div className="flex gap-2 mt-2">
                            <button onClick={() => saveEdit(cliente.id)} className="rounded-xl bg-cyan-600 hover:bg-cyan-500 px-4 py-2.5 text-sm font-bold text-white">Salvar Alterações</button>
                            <button onClick={cancelEdit} className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-sm font-bold text-slate-300">Cancelar</button>
                          </div>
                        </div>
                      ) : (
                        /* Normal display mode */
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="space-y-1">
                            <div className="flex items-center gap-3">
                              <span className="font-extrabold text-white text-lg tracking-wide">{cliente.nome}</span>
                              <span className={`text-xs px-2.5 py-1 rounded-full font-extrabold uppercase tracking-wider ${
                                isPaid ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                              }`}>
                                {isPaid ? "Pago" : "Pendente"}
                              </span>
                            </div>
                            <p className="text-slate-400 text-sm">{cliente.rua || ""}, {cliente.numero || ""} - {cliente.bairro || ""}</p>
                            <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-500 pt-1">
                              <span>Cobrança: Dia {cliente.dia_pagamento}</span>
                              {cliente.telefone && <span>Whats: {cliente.telefone}</span>}
                              <span className="text-cyan-400 font-bold">
                                Valor: {Number(cliente.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                              </span>
                            </div>
                          </div>
                          
                          {/* Action Buttons */}
                          <div className="flex flex-wrap gap-2 self-start sm:self-center">
                            {!isPaid ? (
                              <button
                                onClick={() => handleOpenPaymentModal(cliente)}
                                className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white transition-all shadow-md shadow-emerald-600/10"
                              >
                                Confirmar Pagamento
                              </button>
                            ) : (
                              <>
                                <button
                                  onClick={() => handleBaixarRecibo(paymentForClient, cliente)}
                                  className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2.5 text-sm font-semibold text-white border border-slate-700"
                                >
                                  PDF
                                </button>
                                <button
                                  onClick={() => handleShareReceipt(paymentForClient, cliente)}
                                  className="rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2.5 text-sm font-semibold text-emerald-400 border border-slate-700"
                                >
                                  Enviar Whats
                                </button>
                                <button
                                  onClick={() => handleEstornarPagamento(paymentForClient.id)}
                                  className="rounded-xl bg-slate-900 hover:bg-red-900/30 px-3 py-2.5 text-sm font-semibold text-red-400 border border-slate-800 transition-colors"
                                >
                                  Estornar
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => startEdit(cliente)}
                              className="rounded-xl bg-slate-900 hover:bg-slate-850 px-3.5 py-2.5 text-sm font-semibold text-amber-400 border border-slate-800"
                            >
                              Editar
                            </button>
                            <button
                              onClick={() => handleDeleteCliente(cliente.id)}
                              className="rounded-xl bg-slate-900 hover:bg-slate-850 px-3.5 py-2.5 text-sm font-semibold text-red-400 border border-slate-800"
                            >
                              Excluir
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}

                {clientesFiltrados.length === 0 && (
                  <li className="py-12 text-center text-slate-500 font-medium">
                    Nenhum cliente encontrado com os filtros atuais.
                  </li>
                )}
              </ul>
            </section>
          )}

          {/* TAB 2: CADASTRAR */}
          {activeTab === "Cadastrar" && (
            <section className="max-w-2xl mx-auto">
              <h2 className="text-xl font-extrabold text-white mb-6">Cadastrar Novo Cliente</h2>
              <form onSubmit={handleAddCliente} className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-slate-400 mb-1">Nome Completo</label>
                  <input
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Ex: João da Silva"
                    className="w-full rounded-xl bg-slate-950 border border-slate-850 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-bold text-slate-400 mb-1">Rua / Av.</label>
                    <input
                      required
                      value={rua}
                      onChange={(e) => setRua(e.target.value)}
                      placeholder="Ex: Rua das Flores"
                      className="w-full rounded-xl bg-slate-950 border border-slate-850 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-sm font-bold text-slate-400 mb-1">Número</label>
                      <input
                        required
                        value={numero}
                        onChange={(e) => setNumero(e.target.value)}
                        placeholder="Ex: 123"
                        className="w-full rounded-xl bg-slate-950 border border-slate-850 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-slate-400 mb-1">Bairro</label>
                      <input
                        required
                        value={bairro}
                        onChange={(e) => setBairro(e.target.value)}
                        placeholder="Ex: Centro"
                        className="w-full rounded-xl bg-slate-950 border border-slate-850 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-sm font-bold text-slate-400 mb-1">Telefone (WhatsApp)</label>
                    <input
                      value={telefone}
                      onChange={(e) => setTelefone(e.target.value)}
                      placeholder="Ex: (82) 99999-9999"
                      className="w-full rounded-xl bg-slate-950 border border-slate-850 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-400 mb-1">Dia de Cobrança</label>
                    <select
                      value={diaPagamento}
                      onChange={(e) => setDiaPagamento(e.target.value)}
                      className="w-full rounded-xl bg-slate-950 border border-slate-850 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500 font-bold"
                    >
                      <option value="1">Dia 01</option>
                      <option value="5">Dia 05</option>
                      <option value="10">Dia 10</option>
                      <option value="15">Dia 15</option>
                      <option value="20">Dia 20</option>
                      <option value="25">Dia 25</option>
                      <option value="30">Dia 30</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-400 mb-1">Valor Mensal (R$)</label>
                    <input
                      required
                      value={valor}
                      onChange={(e) => setValor(e.target.value)}
                      placeholder="Ex: 30,00"
                      className="w-full rounded-xl bg-slate-950 border border-slate-850 px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500 font-bold"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full rounded-xl bg-cyan-600 hover:bg-cyan-500 py-3.5 font-bold text-white shadow-lg shadow-cyan-600/10 mt-6 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50"
                >
                  {saving ? "Salvando..." : "Cadastrar Cliente"}
                </button>
              </form>
            </section>
          )}

          {/* TAB 3: RELATÓRIO */}
          {activeTab === "Relatório" && (
            <section className="space-y-8">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-800 pb-4 gap-4">
                <h2 className="text-xl font-extrabold text-white">Relatório Geral de Mensalidades</h2>
                
                {/* Month Navigation */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => { const m = addMonths(reportMonth, -1); setReportMonth(m); fetchReportPayments(m); }}
                    className="rounded-lg bg-slate-800 hover:bg-slate-700 p-2 text-slate-300 border border-slate-700 transition"
                    title="Mês anterior"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" /></svg>
                  </button>
                  <span className="text-sm text-cyan-400 font-bold uppercase tracking-wider min-w-[160px] text-center">
                    {getMonthLabel(reportMonth)}
                  </span>
                  <button
                    onClick={() => { const m = addMonths(reportMonth, 1); setReportMonth(m); fetchReportPayments(m); }}
                    className="rounded-lg bg-slate-800 hover:bg-slate-700 p-2 text-slate-300 border border-slate-700 transition"
                    title="Próximo mês"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" /></svg>
                  </button>
                  {reportMonth !== currentMonth && (
                    <button
                      onClick={() => { setReportMonth(currentMonth); fetchReportPayments(currentMonth); }}
                      className="rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 px-3 py-2 text-xs font-bold text-cyan-400 border border-cyan-600/30 transition"
                    >
                      Hoje
                    </button>
                  )}
                </div>
              </div>

              {loadingReport ? (
                <div className="py-12 text-center">
                  <div className="mb-4 h-8 w-8 animate-spin rounded-full border-4 border-cyan-500 border-t-transparent mx-auto"></div>
                  <p className="text-sm text-slate-400">Carregando relatório...</p>
                </div>
              ) : (
                <>
                  {/* Progress Bar */}
                  <div className="bg-slate-950 border border-slate-850 rounded-2xl p-5 shadow-inner">
                    <div className="flex justify-between text-sm font-bold text-slate-400 mb-2">
                      <span>Progresso de Arrecadação</span>
                      <span className="text-emerald-400">{progressoArrecadacao.toFixed(1)}%</span>
                    </div>
                    <div className="w-full h-3.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${Math.min(progressoArrecadacao, 100)}%` }}
                        className="h-full bg-gradient-to-r from-cyan-500 to-emerald-500 rounded-full transition-all duration-500"
                      ></div>
                    </div>
                  </div>

                  {/* Grid Statistics */}
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5">
                      <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">Total Clientes</p>
                      <p className="mt-2 text-3xl font-black text-white">{totalClientes}</p>
                    </article>

                    <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5">
                      <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">Total Previsto</p>
                      <p className="mt-2 text-3xl font-black text-slate-300">
                        {totalMensal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                      </p>
                    </article>

                    <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5 border-emerald-900/30 bg-emerald-950/5">
                      <p className="text-xs text-emerald-500/80 font-bold uppercase tracking-wider">Arrecadado</p>
                      <p className="mt-2 text-3xl font-black text-emerald-400">
                        {totalRecebido.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                      </p>
                    </article>

                    <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5 border-amber-900/30 bg-amber-950/5">
                      <p className="text-xs text-amber-500/80 font-bold uppercase tracking-wider">Pendente</p>
                      <p className="mt-2 text-3xl font-black text-amber-400">
                        {totalPendente.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                      </p>
                    </article>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5">
                      <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">Ticket Médio</p>
                      <p className="mt-2 text-2xl font-black text-slate-200">
                        {ticketMedio.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} / cliente
                      </p>
                    </article>

                    <article className="rounded-2xl border border-slate-800 bg-slate-950 p-5">
                      <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">Pagamentos Confirmados</p>
                      <p className="mt-2 text-2xl font-black text-slate-200">
                        {activeReportPayments.length} de {totalClientes} cobranças
                      </p>
                    </article>
                  </div>

                  {/* Detailed payment list for selected month */}
                  {activeReportPayments.length > 0 && (
                    <div className="rounded-2xl border border-slate-800 bg-slate-950 overflow-hidden">
                      <div className="bg-slate-900 border-b border-slate-800 px-5 py-3 text-xs font-bold uppercase tracking-wider text-slate-400">
                        Pagamentos registrados em {getMonthLabel(reportMonth)}
                      </div>
                      <ul className="divide-y divide-slate-800">
                        {activeReportPayments.map((p) => {
                          const client = clientes.find((c) => c.id === p.client_id);
                          return (
                            <li key={p.id} className="flex items-center justify-between px-5 py-3 hover:bg-slate-900/40 transition">
                              <div>
                                <p className="font-bold text-white text-sm">{client?.nome || "Cliente removido"}</p>
                                <p className="text-xs text-slate-500">{new Date(p.paid_at).toLocaleDateString("pt-BR")}</p>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="text-sm font-bold text-emerald-400">
                                  {Number(p.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                                </span>
                                {reportMonth === currentMonth && (
                                  <button
                                    onClick={() => handleEstornarPagamento(p.id)}
                                    className="rounded-lg bg-red-500/10 hover:bg-red-500/20 px-2.5 py-1.5 text-xs font-bold text-red-400 border border-red-500/20 transition"
                                    title="Estornar este pagamento"
                                  >
                                    Estornar
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* TAB 4: COBRANÇAS */}
          {activeTab === "Cobranças" && (
            <section className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-800 pb-4">
                <h2 className="text-xl font-extrabold text-white">Cronograma de Cobranças Mensais</h2>
                <span className="text-sm text-slate-400 font-medium">Filtre por dia para organizar sua rota</span>
              </div>

              {/* Quick Day Selector */}
              <div className="flex flex-wrap gap-2">
                {DIAS_FILTRO.map((dia) => (
                  <button
                    key={dia}
                    type="button"
                    onClick={() => setFiltroDia(dia)}
                    className={`rounded-xl px-4 py-2 text-xs font-extrabold uppercase tracking-wider transition ${
                      filtroDia === dia
                        ? "bg-cyan-600 text-white shadow"
                        : "bg-slate-950 border border-slate-850 text-slate-400 hover:text-white"
                    }`}
                  >
                    {dia === "Todos" ? "Todos" : `Dia ${dia}`}
                  </button>
                ))}
              </div>

              {/* Agenda list */}
              <div className="rounded-2xl border border-slate-800 bg-slate-950 overflow-hidden shadow-lg">
                <div className="bg-slate-900 border-b border-slate-850 px-5 py-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                  Lista de Rota e Cobrança
                </div>
                <ul className="divide-y divide-slate-850">
                  {clientesFiltrados.map((c) => {
                    const paymentForClient = payments.find((p) => p.client_id === c.id);
                    const isPaid = !!paymentForClient;

                    return (
                      <li key={c.id} className="flex flex-col sm:flex-row sm:items-center justify-between px-5 py-4 hover:bg-slate-900/40 transition">
                        <div>
                          <p className="font-bold text-white">{c.nome}</p>
                          <p className="text-xs text-slate-400 mt-0.5">{c.rua || ""}, {c.numero || ""} - {c.bairro || ""}</p>
                          <span className="inline-block mt-2 text-[10px] font-extrabold uppercase tracking-widest text-cyan-500 font-mono bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-900/30">
                            Vence dia {c.dia_pagamento}
                          </span>
                        </div>
                        <div className="text-left sm:text-right mt-3 sm:mt-0">
                          <p className="text-base font-extrabold text-white">
                            {Number(c.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                          </p>
                          <span className={`inline-block mt-1.5 text-xs font-black uppercase tracking-wider ${
                            isPaid ? "text-emerald-400" : "text-amber-400"
                          }`}>
                            {isPaid ? "● Pago" : "○ Pendente"}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                  {clientesFiltrados.length === 0 && (
                    <li className="px-5 py-12 text-center text-sm text-slate-500 font-medium">
                      Nenhum cliente para este dia ou rota selecionada.
                    </li>
                  )}
                </ul>
              </div>
            </section>
          )}

        </div>
      </div>

      {/* Modal de Sucesso após pagamento */}
      {showSuccessModal && recentPayment && recentClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 text-slate-900 transform transition-all duration-300 scale-100">
            
            {/* Shield Icon */}
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 shadow-inner">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor" className="h-6 w-6">
                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
              </svg>
            </div>

            <h3 className="text-center text-xl font-black tracking-wide text-slate-800 uppercase">Pagamento Registrado!</h3>
            <p className="text-center text-sm text-slate-500 mt-1">O recibo foi gerado com sucesso.</p>

            <div className="my-5 rounded-xl bg-slate-50 p-4 border border-slate-100 font-mono text-sm space-y-2 text-slate-700">
              <p><span className="text-slate-400 font-sans text-xs uppercase font-bold tracking-wide block">Cliente</span> {recentClient.nome}</p>
              <p><span className="text-slate-400 font-sans text-xs uppercase font-bold tracking-wide block">Valor</span> {Number(recentPayment.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</p>
              <p><span className="text-slate-400 font-sans text-xs uppercase font-bold tracking-wide block">Referência</span> {recentPayment.payment_month}</p>
            </div>

            <div className="flex flex-col gap-2">
              <button
                onClick={() => handleBaixarRecibo(recentPayment, recentClient)}
                className="w-full rounded-xl bg-cyan-600 hover:bg-cyan-500 py-3 font-bold text-white transition shadow-md shadow-cyan-600/10 flex items-center justify-center gap-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
                Baixar PDF
              </button>

              <button
                onClick={() => handleShareReceipt(recentPayment, recentClient)}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-3 font-bold text-white transition shadow-md shadow-emerald-600/10 flex items-center justify-center gap-2"
              >
                <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24" className="w-4 h-4">
                  <path d="M12.012 2c-5.506 0-9.989 4.478-9.99 9.984a9.96 9.96 0 0 0 1.335 4.963L2 22l5.21-1.366a9.929 9.929 0 0 0 4.805 1.234h.005c5.507 0 9.99-4.478 9.99-9.985C22.01 6.479 17.52 2 12.012 2zm4.857 14.153c-.267.755-1.53 1.378-2.128 1.458-.5.068-1.154.088-3.328-.813-2.78-1.152-4.577-3.987-4.717-4.172-.136-.185-1.112-1.48-1.112-2.825 0-1.344.704-2.006.955-2.271.25-.265.654-.332.906-.332.186 0 .352.006.502.013.152.007.356-.027.553.447.202.49.69 1.688.75 1.81.062.12.102.261.02.423-.08.162-.121.281-.242.422-.12.143-.255.32-.363.43-.122.123-.25.258-.108.502.143.243.633 1.042 1.36 1.69.934.832 1.72 1.09 1.962 1.212.242.123.382.102.523-.061.14-.162.602-.7.763-.94.161-.24.321-.2.542-.12.221.082 1.405.663 1.646.784.24.12.4.18.46.28.06.1.06.58-.207 1.335z"/>
                </svg>
                Enviar por WhatsApp
              </button>

              <button
                onClick={() => setShowSuccessModal(false)}
                className="w-full rounded-xl bg-slate-100 hover:bg-slate-200 py-2.5 font-bold text-slate-700 transition"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Pagamento Adiantado */}
      {showPaymentModal && paymentModalClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 text-slate-900">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-cyan-100 text-cyan-600">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>

            <h3 className="text-center text-lg font-black text-slate-800">Confirmar Pagamento</h3>
            <p className="text-center text-sm text-slate-500 mt-1">Cliente: <strong>{paymentModalClient.nome}</strong></p>
            <p className="text-center text-xs text-slate-400 mt-0.5">
              Valor por mês: {Number(paymentModalClient.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
            </p>

            <div className="mt-5 mb-2">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Selecione o(s) mês(es) de referência:</p>
              <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                {generateMonthOptions(currentMonth).map((opt) => {
                  const alreadyPaid = payments.some((p) => p.client_id === paymentModalClient.id && p.payment_month === opt.value);
                  const isSelected = selectedPaymentMonths.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={alreadyPaid}
                      onClick={() => togglePaymentMonth(opt.value)}
                      className={`rounded-xl px-3 py-2.5 text-xs font-bold transition-all border ${
                        alreadyPaid
                          ? "bg-emerald-50 text-emerald-500 border-emerald-200 cursor-not-allowed opacity-60"
                          : isSelected
                            ? "bg-cyan-600 text-white border-cyan-600 shadow-md shadow-cyan-600/20 scale-[1.03]"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:border-cyan-400 hover:bg-cyan-50"
                      }`}
                    >
                      {alreadyPaid ? "✓ " : ""}{opt.label}
                    </button>
                  );
                })}
              </div>
              {selectedPaymentMonths.length > 1 && (
                <p className="text-xs text-cyan-600 font-bold mt-3 text-center">
                  Total: {(selectedPaymentMonths.length * paymentModalClient.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} ({selectedPaymentMonths.length} meses)
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2 mt-4">
              <button
                onClick={handleConfirmarPagamento}
                disabled={saving || selectedPaymentMonths.length === 0}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-3 font-bold text-white transition shadow-md shadow-emerald-600/10 disabled:opacity-50"
              >
                {saving ? "Salvando..." : `Confirmar ${selectedPaymentMonths.length > 1 ? `${selectedPaymentMonths.length} Pagamentos` : "Pagamento"}`}
              </button>
              <button
                onClick={() => setShowPaymentModal(false)}
                className="w-full rounded-xl bg-slate-100 hover:bg-slate-200 py-2.5 font-bold text-slate-600 transition"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
