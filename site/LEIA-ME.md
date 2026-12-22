# Narrador de Impacto na Vercel

O mesmo app do claude.ai, como site. A pasta `narrador/` continua sendo a fonte; o site só junta `narrador/` com
`site/shim.js` (que imita o `window.claude`) e duas funções em `api/`.

```
narrador/        o app (igual ao artefato do claude.ai)
site/shim.js     faz o app achar a IA, o download e o login aqui em vez do claude.ai
site/build.mjs   monta public/ (o que a Vercel serve)
api/entrar.mjs   login por senha (cookie assinado)
api/ia.mjs       ponte com a API da Anthropic (ou da Groq), em fluxo; a chave fica só aqui
vercel.json      build, tempo máximo da IA (300 s) e cabeçalhos
```

## Variáveis na Vercel (Settings → Environment Variables)

| Nome | Para quê |
|---|---|
| `ANTHROPIC_API_KEY` | chave da API (console.anthropic.com). O gasto sai do saldo de API dessa conta. Se existir, tem prioridade sobre a da Groq. |
| `GROQ_API_KEY` | alternativa à de cima (console.groq.com). Basta uma das duas. |
| `GROQ_MODELO_MAXIMO`, `GROQ_MODELO_PADRAO`, `GROQ_MODELO_RAPIDO`, `GROQ_MODELO_VISAO` (opcionais) | trocam os modelos da Groq usados em cada nível. |
| `APP_PASSWORD` | senha de entrada. Sem ela ninguém entra. Trocar a senha desconecta todo mundo. |
| `MODELO_MAXIMO` (opcional) | modelo do botão **Máxima**. Padrão `claude-opus-5-5`. |
| `MODELO_PADRAO` (opcional) | modelo usado nas tarefas normais. Padrão `claude-sonnet-5-5`. |
| `MODELO_RAPIDO` (opcional) | modelo das tarefas leves. Padrão `claude-haiku-5-5`. |

Depois de mudar variável, faça um novo deploy (Deployments → ⋯ → Redeploy).

## No celular

`site/manifest.webmanifest` e `site/icones/` deixam o site instalável: no iPhone, Compartilhar → Adicionar à Tela de Início;
no Android, menu ⋮ → Adicionar à tela inicial. Abre em tela cheia, com ícone próprio.

## Rodar no computador

```
ANTHROPIC_API_KEY=sk-ant-... APP_PASSWORD=uma-senha node site/dev-server.mjs   # http://localhost:3000
node site/teste/teste-site.cjs                                                    # teste completo, sem chave real
```

## O que muda em relação ao claude.ai

- **IA:** vem da chave acima, não do plano Claude de quem usa.
- **Dados:** ficam no navegador de quem usa (nada na nuvem). Backup em Perfil → Exportar.
- **vidIQ:** não existe aqui. O formulário de viral usa vídeo, slides e prints.
- **Transcrição do vídeo:** igual; o modelo (96 MB) baixa do Hugging Face na primeira vez e fica no cache do navegador.

## Quando cada pessoa for usar a própria chave

Toda a conversa com a IA passa por uma função só, `transporte()` em `site/shim.js`. Para trocar:

1. peça a chave na tela de entrada e guarde em `localStorage`;
2. em `transporte()`, chame `https://api.anthropic.com/v1/messages` direto do navegador com os cabeçalhos
   `x-api-key`, `anthropic-version: 2023-06-01` e `anthropic-dangerous-direct-browser-access: true`
   (traduzindo `tier` para o modelo, como `api/ia.mjs` faz);
3. a resposta em fluxo tem o mesmo formato, então o resto do `shim.js` não muda;
4. aí `api/ia.mjs` e a senha deixam de ser necessários.
