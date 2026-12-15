# Page Reader

Photograph a page. The app finds the questions on it, answers each one with a short explanation, and reads the answers aloud.

It runs on your own computer with your own API key, or with a free model and no key at all. There are no packages to install.

## Try it in a minute

You need [Node.js](https://nodejs.org) 20.12 or newer.

```
git clone https://github.com/ymandoesnotexist/educationalassistant
cd educationalassistant
npm start
```

Open http://localhost:8787 and tap **Try sample**. With no key set, the app is in demo mode: the sample answers are pre-written and no AI is used.

## Connect a real model

Copy `.env.example` to `.env`, fill in **one** option, and restart the app.

| Option | Cost | What to put in `.env` |
| --- | --- | --- |
| [Ollama](https://ollama.com) | Free. Runs on your computer, and photos never leave it | `PROVIDER=ollama` (first run `ollama pull qwen3-vl:8b`) |
| [Gemini](https://aistudio.google.com/apikey) | Has a free tier | `GEMINI_API_KEY=...` |
| [OpenRouter](https://openrouter.ai/keys) | Has free models, with daily limits | `OPENROUTER_API_KEY=...` |
| [Claude](https://platform.claude.com) | Paid | `ANTHROPIC_API_KEY=...` |
| Anything OpenAI-compatible | Varies | `PROVIDER=custom`, `BASE_URL`, `API_KEY`, `MODEL` |

Then tap **Try sample** again. This time the sample page really goes to your model, so it's a quick way to check your setup.

Model names change over time. If yours is "not found", set `MODEL` to a current one that accepts images. Small and free models make more mistakes.

## Buttons

- **Capture & Read**: read what the camera sees.
- **Choose photo**: read a photo you already have. No camera needed.
- **Live**: reads a page when you hold it still, then waits for you to turn the page. It turns itself off after 30 pages, or if a request fails.
- **Forget pages**: Live skips questions it has already answered. This clears that list.

## Use it on your phone

Phone browsers only allow the camera over HTTPS. The simplest way is a tunnel:

1. Put `ACCESS_CODE=some-long-code` in `.env` and restart.
2. Run a tunnel to port 8787, for example `cloudflared tunnel --url http://localhost:8787`.
3. Open the HTTPS address it prints, and enter your code when asked.

Without a tunnel, set `HOST=0.0.0.0` and open `http://your-computer-ip:8787`. The live camera won't work that way, but **Choose photo** will.

## Privacy and safety

- Your key stays in `.env` on your computer. It is never sent to the browser, and Git ignores the file. Never commit it.
- Photos go to the service you choose, under its terms. Google uses free-tier Gemini content to improve its products. Use Ollama to keep photos on your computer.
- By default only your own computer can use the app. Anywhere else needs the access code, because each request uses your key.

AI gets things wrong, so check anything important. This is a study aid: follow your school's rules, and don't use it on tests or graded work where AI isn't allowed.

## How it's built

```
server.mjs          web server and access checks
src/providers.mjs   prompt, AI services, reply parsing
public/             the page itself (the only folder the browser can see)
test/               run with: npm test
```

To add a service with an OpenAI-compatible API, add one entry to `PROVIDERS` in `src/providers.mjs`.
