# Tawteen Agent

AI agent that keeps UAE companies compliant with MoHRE Emiratisation targets.
Built for the Create AI Agents Championship (Best Business AI Agent).

## What is in this folder

| Path | What it does |
|---|---|
| `public/index.html` | The web app (dashboard, employees, agent chat, approvals, log). English + Arabic. |
| `public/engine.js` | Rules engine. Every number (ratio, gap, fines, plan) comes from here, never from the AI. |
| `api/agent.js` | The AI agent. Uses Claude with tool calling: it decides which tools to run, builds a plan and **proposes** actions. A person approves them in the app. |
| `tests/test.js` | Tests for the rules engine and the agent loop (`npm test`). |
| `vercel.json`, `package.json` | Deployment settings for Vercel. |

## How the agent works

1. **Trigger**: daily check button, a new data upload, or an event (an Emirati resigns).
2. **Tools** (run by the server, using the rules engine): `get_compliance_status`, `list_emiratis_not_counted`, `simulate_changes`, `build_lowest_cost_plan`, `propose_action`.
3. **Decision**: the AI model chooses the tools and the order, fixes existing staff first, then recommends hires.
4. **Human approval**: every action waits in "Waiting for your approval". Nothing runs without a person.
5. **Result**: dashboard updates, log entry, agent steps and cost per run are shown.

Privacy: names never leave the browser. The AI only sees masked IDs, job titles, levels, salaries and status flags.

## Modes

- **Live AI**: when deployed with at least one AI key (see below).
- **Simulated mode**: when opened as a local file or without any key. A scripted version of the same workflow runs on the same rules engine, and the app says clearly that it is simulated.

## AI providers (free for the prototype)

The agent tries the providers in order and moves to the next one if a free-tier limit is reached:

| Provider | Variable | Model variable | Cost |
|---|---|---|---|
| Google Gemini (aistudio.google.com) | `GEMINI_API_KEY` | `GEMINI_MODEL` (default `gemini-3.5-flash`; copy the exact name from AI Studio) | Free tier, no card |
| Groq (console.groq.com) | `GROQ_API_KEY` | `GROQ_MODEL` (default `openai/gpt-oss-120b`) | Free tier, no card |
| Anthropic (later, paid) | `ANTHROPIC_API_KEY` | `ANTHROPIC_MODEL` | Paid |

Optional: `LLM_ORDER=gemini,groq` to choose the order.

Free tiers may use prompts to improve the provider's products. This prototype only sends fictional sample data, and names are always masked. For real customer data, switch to a paid tier.

## Deploy (free) on Vercel

1. Upload this whole folder to your private GitHub repository (keep the folder structure).
2. Go to vercel.com, sign up with GitHub, click **Add New → Project**, choose the repository, click **Deploy**.
3. In the project: **Settings → Environment Variables**, add `GEMINI_API_KEY` and `GROQ_API_KEY`.
4. Click **Redeploy**. Your link looks like `https://tawteen-agent.vercel.app`.

## Known limits (prototype)

- Sample data is fictional. Nafis posting, WhatsApp and email are simulated.
- Targets after 31 Dec 2026 are estimates until MoHRE confirms them.
- Data is kept in the browser session only; there are no user accounts yet.
