# Vigilante Receipts

Aplicativo web em Next.js para login de vigilantes e preparação de um painel de recibos.

## O que já existe

- Login por e-mail e senha usando Supabase Auth.
- Cadastro de conta usando Supabase Auth.
- Painel autenticado em `/dashboard`.
- Geração básica de PDF por meio de `pdf-lib`.
- Configuração inicial de PWA com `next-pwa` e `public/manifest.json`.
- Estilos com TailwindCSS.

## Estrutura atual

```text
vigilante-receipts/
├─ lib/
│  ├─ pdfGenerator.js
│  └─ supabaseClient.js
├─ pages/
│  ├─ _app.js
│  ├─ dashboard.js
│  └─ index.js
├─ public/
│  └─ manifest.json
├─ styles/
│  └─ globals.css
├─ next.config.js
├─ package.json
├─ postcss.config.js
└─ tailwind.config.js
```

## Como iniciar localmente

```bash
cd C:/Users/Paulo/.gemini/antigravity/scratch/vigilante-receipts
npm install
npm run dev
```

O app fica disponível em `http://localhost:3000`.

## Variáveis de ambiente

Crie ou atualize `.env.local` com:

```env
NEXT_PUBLIC_SUPABASE_URL=YOUR_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_KEY
```

## Próximos passos

- Criar cadastro/listagem de clientes.
- Criar edição de cliente.
- Ligar o gerador de PDF a uma tela de recibo.
- Adicionar ícones reais ao PWA.
- Melhorar o layout do recibo para impressão térmica.
