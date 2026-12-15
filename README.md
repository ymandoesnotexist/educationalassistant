# Page Reader

Photograph a page. The app finds the questions on it, answers each one with a short explanation, and reads the answers aloud.

It runs on your own computer with your own API key, or with a free model and no key at all. There are no packages to install.

## Step 1: Run the demo (no key needed)

1. Install [Node.js](https://nodejs.org), version 20.12 or newer.
2. On this GitHub page, click **Code**, then **Download ZIP**, and unzip it.
3. Open a terminal in the unzipped folder:
   - **Windows:** open the folder, click the address bar, type `cmd`, and press Enter.
   - **Mac:** open the Terminal app, type `cd` and a space, drag the folder onto the window, and press Enter.
4. Run `node server.mjs`
5. Open http://localhost:8787 and click **Try sample**.

This is demo mode. The sample answers are pre-written and no AI is used. To stop the app, press Ctrl+C in the terminal.

If you use Git, you can replace steps 2 and 3 with:

```
git clone https://github.com/ymandoesnotexist/educationalassistant
cd educationalassistant
```

## Step 2: Get a key

An API key is like a password that lets this app use an AI service. Everyone gets their own. Don't use keys you find posted online: they belong to someone else. You only need **one** of these.

### Gemini (easiest free option)

1. Go to https://aistudio.google.com/apikey and sign in with a Google account.
2. Accept the terms. Google may create a first key for you. If not, click **Create API key**.
3. Copy the key.

The free tier has usage limits, and Google uses free-tier content to improve its products. Don't send anything private.

### OpenRouter (free models)

1. Create an account at https://openrouter.ai
2. Go to https://openrouter.ai/keys and create a key.
3. Copy it right away. It may only be shown once.

Free models have daily limits. If you get an error about data policy, allow free models at https://openrouter.ai/settings/privacy. Some of them may train on what you send.

### Ollama (free, private, no key)

This runs the AI on your own computer, so photos never leave it. It needs about 6 GB of disk space and a reasonably fast computer.

1. Install it from https://ollama.com
2. In a terminal, run `ollama pull qwen3-vl:8b`

On a slower computer, use `qwen3-vl:2b` (about 2 GB, but it makes more mistakes).

### Claude (paid)

1. Create an account at https://platform.claude.com
2. Add credits at https://platform.claude.com/settings/billing. This is separate from a Claude subscription.
3. Create a key at https://platform.claude.com/keys/api-keys and copy it right away.

## Step 3: Put your key in the `.env` file

Your key goes in **one** file, named `.env`, in the main project folder next to `server.mjs`. You don't need to edit any code.

1. In the terminal, in the project folder, make the file and open it:

   **Windows**
   ```
   copy .env.example .env
   notepad .env
   ```

   **Mac**
   ```
   cp .env.example .env
   open -e .env
   ```

   **Linux**
   ```
   cp .env.example .env
   nano .env
   ```

2. Find the line for your service. Delete the `#` at the start and paste your key after the `=`, with no spaces or quotes:

   | Service | The finished line |
   | --- | --- |
   | Gemini | `GEMINI_API_KEY=your-key` |
   | OpenRouter | `OPENROUTER_API_KEY=your-key` |
   | Claude | `ANTHROPIC_API_KEY=your-key` |
   | Ollama | `PROVIDER=ollama` (for the small model, also add `MODEL=qwen3-vl:2b`) |

3. Save the file. If the app is running, press Ctrl+C to stop it, then run `node server.mjs` again.
4. The terminal should now name your service, for example `Using: Gemini`. Open http://localhost:8787 and click **Try sample**. This time the page really goes to the AI, so it tests your key.

**Never upload `.env` or share it.** Git ignores it automatically, but uploading files through the GitHub website does not. If a key ever leaks, delete it on the service's website and make a new one.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| Still says demo mode | The file must be named exactly `.env` (not `.env.txt`), the `#` must be gone, and the app must be restarted |
| "The API key was rejected" | Copy the key again, with no spaces or quotes |
| "Rate limit or quota reached" | Wait, or switch to another service. For Claude, check that you have credits |
| "Model was not found" | Model names change. Add a line `MODEL=` with a current model that accepts images |
| "Could not reach Ollama" | Start the Ollama app |
| "Port 8787 is already in use" | Add a line `PORT=8788` and open http://localhost:8788 |
| No camera | Click **Choose photo** instead |

You can also use any other OpenAI-compatible service that accepts images: set `PROVIDER=custom`, `BASE_URL`, `API_KEY` and `MODEL`.

## Buttons

- **Capture & Read**: read what the camera sees.
- **Choose photo**: read a photo you already have. No camera needed.
- **Live**: reads a page when you hold it still, then waits for you to turn the page. It turns itself off after 30 pages, or if a request fails.
- **Forget pages**: Live skips questions it has already answered. This clears that list.

## Use it on your phone (optional)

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

## License

[MIT](LICENSE). Free to use, change and share.
