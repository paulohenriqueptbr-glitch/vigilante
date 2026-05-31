import { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { createClient } from "@supabase/supabase-js";
import { gerarRecibo } from "../../lib/pdfGenerator";

// Initialize a separate supabase client for public page to avoid session leakage if any
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseAnonKey);

export default function ReceiptPage() {
  const router = useRouter();
  const { id } = router.query;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState(null);

  useEffect(() => {
    if (!id) return;

    async function fetchReceipt() {
      try {
        // Query payment by ID
        const { data: paymentData, error: paymentError } = await supabase
          .from("payments")
          .select("id, amount, paid_at, payment_month, client_id")
          .eq("id", id)
          .single();

        if (paymentError) {
          throw new Error("Recibo não encontrado ou acesso não autorizado.");
        }

        // Query client by client_id
        const { data: clientData, error: clientError } = await supabase
          .from("clients")
          .select("nome, endereco, rua, bairro, numero")
          .eq("id", paymentData.client_id)
          .single();

        if (clientError) {
          throw new Error("Dados do cliente não encontrados.");
        }

        setReceipt({
          id: paymentData.id,
          amount: paymentData.amount,
          paidAt: new Date(paymentData.paid_at).toLocaleString("pt-BR"),
          month: paymentData.payment_month,
          clientName: clientData.nome,
          clientAddress: clientData.endereco || `${clientData.rua || ""}, ${clientData.numero || ""} - ${clientData.bairro || ""}`,
        });
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    fetchReceipt();
  }, [id]);

  const handleDownloadPDF = async () => {
    if (!receipt) return;
    try {
      const blob = await gerarRecibo({
        nome: receipt.clientName,
        endereco: receipt.clientAddress,
        valor: receipt.amount,
        data: receipt.paidAt.split(" ")[0],
        numero: receipt.id.slice(0, 8).toUpperCase(),
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `recibo-${receipt.clientName.replace(/\s+/g, "-").toLowerCase()}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert("Erro ao gerar PDF: " + err.message);
    }
  };

  const handleShareWhatsApp = () => {
    if (!receipt) return;
    const text = `Olá, ${receipt.clientName}! Segue o comprovante de pagamento referente ao mês ${receipt.month}.\n\nVisualizar recibo: ${window.location.href}`;
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(url, "_blank");
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 text-white">
        <div className="text-center">
          <div className="mb-4 h-12 w-12 animate-spin rounded-full border-4 border-cyan-500 border-t-transparent mx-auto"></div>
          <p className="text-lg font-medium text-slate-300">Carregando recibo...</p>
        </div>
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 text-white">
        <div className="w-full max-w-md rounded-2xl bg-white/5 border border-white/10 p-8 text-center backdrop-blur shadow-2xl">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-500/20 text-red-400">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="h-8 w-8">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Ops! Ocorreu um erro</h2>
          <p className="text-slate-400 mb-6">{error || "Não foi possível carregar as informações."}</p>
          <button
            onClick={() => router.push("/")}
            className="w-full rounded-lg bg-slate-800 py-3 font-semibold text-white hover:bg-slate-700 transition"
          >
            Voltar para o Início
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 py-8 text-slate-900">
      {/* Receipt Thermal Cupom Style */}
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 relative overflow-hidden">
        {/* Decorative top jagged edge */}
        <div className="absolute top-0 left-0 right-0 h-2 bg-slate-100 flex overflow-hidden">
          {Array.from({ length: 24 }).map((_, i) => (
            <div key={i} className="w-4 h-4 bg-white rotate-45 -translate-y-2 shrink-0"></div>
          ))}
        </div>

        <div className="text-center mt-4">
          <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 shadow-inner">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="h-7 w-7">
              <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
            </svg>
          </div>
          <h1 className="text-xl font-extrabold text-slate-800 tracking-wider">RECIBO DE PAGAMENTO</h1>
          <p className="text-xs text-slate-500 font-mono mt-1">Nº: {receipt.id.slice(0, 8).toUpperCase()}</p>
        </div>

        <div className="my-6 border-t border-dashed border-slate-300"></div>

        <div className="space-y-4 font-mono text-sm text-slate-700">
          <div>
            <span className="block text-xs font-sans text-slate-400 font-semibold uppercase tracking-wider">Cliente</span>
            <span className="font-bold text-slate-900 text-base">{receipt.clientName}</span>
          </div>

          <div>
            <span className="block text-xs font-sans text-slate-400 font-semibold uppercase tracking-wider">Endereço</span>
            <span className="text-slate-800">{receipt.clientAddress}</span>
          </div>

          <div>
            <span className="block text-xs font-sans text-slate-400 font-semibold uppercase tracking-wider">Mês Referência</span>
            <span className="font-bold text-slate-900">{receipt.month}</span>
          </div>

          <div>
            <span className="block text-xs font-sans text-slate-400 font-semibold uppercase tracking-wider">Data de Pagamento</span>
            <span>{receipt.paidAt}</span>
          </div>
        </div>

        <div className="my-6 border-t border-dashed border-slate-300"></div>

        <div className="bg-slate-50 rounded-xl p-4 text-center border border-slate-100">
          <span className="block text-xs text-slate-400 font-semibold uppercase tracking-wider mb-1">Valor Recebido</span>
          <span className="text-3xl font-black text-slate-900">
            {Number(receipt.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
          </span>
        </div>

        <div className="mt-6 text-center text-xs text-slate-400 font-medium">
          <p>Serviço de Segurança e Vigilância</p>
          <p className="mt-1 font-mono">Obrigado pelo seu pagamento!</p>
        </div>
      </div>

      {/* Buttons */}
      <div className="mt-8 flex w-full max-w-sm flex-col gap-3">
        <button
          onClick={handleDownloadPDF}
          className="flex items-center justify-center gap-2 rounded-xl bg-cyan-600 py-3.5 font-bold text-white shadow-lg shadow-cyan-500/20 hover:bg-cyan-500 transition-all hover:scale-[1.02] active:scale-[0.98]"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="h-5 w-5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
          </svg>
          Baixar PDF do Recibo
        </button>

        <button
          onClick={handleShareWhatsApp}
          className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 font-bold text-white shadow-lg shadow-emerald-500/20 hover:bg-emerald-500 transition-all hover:scale-[1.02] active:scale-[0.98]"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24" className="h-5 w-5">
            <path d="M12.012 2c-5.506 0-9.989 4.478-9.99 9.984a9.96 9.96 0 0 0 1.335 4.963L2 22l5.21-1.366a9.929 9.929 0 0 0 4.805 1.234h.005c5.507 0 9.99-4.478 9.99-9.985C22.01 6.479 17.52 2 12.012 2zm4.857 14.153c-.267.755-1.53 1.378-2.128 1.458-.5.068-1.154.088-3.328-.813-2.78-1.152-4.577-3.987-4.717-4.172-.136-.185-1.112-1.48-1.112-2.825 0-1.344.704-2.006.955-2.271.25-.265.654-.332.906-.332.186 0 .352.006.502.013.152.007.356-.027.553.447.202.49.69 1.688.75 1.81.062.12.102.261.02.423-.08.162-.121.281-.242.422-.12.143-.255.32-.363.43-.122.123-.25.258-.108.502.143.243.633 1.042 1.36 1.69.934.832 1.72 1.09 1.962 1.212.242.123.382.102.523-.061.14-.162.602-.7.763-.94.161-.24.321-.2.542-.12.221.082 1.405.663 1.646.784.24.12.4.18.46.28.06.1.06.58-.207 1.335z"/>
          </svg>
          Enviar via WhatsApp
        </button>

        <button
          onClick={() => window.print()}
          className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 py-3 font-semibold text-slate-200 hover:bg-slate-700 transition"
        >
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="h-5 w-5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.821V21h10.56v-7.179m-10.56 0a2.386 2.386 0 0 1-1.68-.697 2.25 2.25 0 0 1-.698-1.62V8.584c0-1.18.913-2.164 2.09-2.201a51.964 51.964 0 0 1 11.04 0c1.178.037 2.09 1.022 2.09 2.201v3.418c0 .602-.239 1.18-.698 1.62a2.386 2.386 0 0 1-1.68.697m-10.56 0h10.56M16.5 7.5h.008v.008H16.5V7.5Z" />
          </svg>
          Imprimir Cupom
        </button>
      </div>
    </div>
  );
}
