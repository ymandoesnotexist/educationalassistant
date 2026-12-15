# Page Reader

An audio teacher for your iPhone. Take a photo of a page and listen: it answers each question out loud and explains why. If you already wrote an answer, it tells you whether you got it right, and what the right answer is if you didn't.

You use your own AI key. Free ones work, but **a premium model is strongly recommended** (see below). It also works on Android and computers.

## Recommended: use a premium AI model

The app is only as good as the AI behind it. Free models are fine for trying it out. For real studying, connect a paid one with your own API key.

| | Free models | Premium models |
| --- | --- | --- |
| Getting answers right | More mistakes, especially on hard questions | Generally much better |
| Handwriting, diagrams and messy pages | Often struggle | Generally much better |
| Limits | Can run out partway through studying | Much higher |
| Cost | Free | You pay the AI company for what you use |

Good choices:

- **Claude:** add `ANTHROPIC_API_KEY`. That's all: the app already picks a strong model.
- **Gemini, paid:** turn on billing for your Gemini key, then add `MODEL` set to a stronger model, such as `gemini-4-argon` (most capable) or `gemini-3.8-flash`.
- **Any other premium service** that is OpenAI-compatible and accepts images: add `PROVIDER` set to `custom`, plus `BASE_URL`, `API_KEY` and `MODEL`.

**Where to add these:** on Render, open your app and go to **Environment**. On a computer, put them in your `.env` file (Step 3 below).

Check the company's prices first, and set a spending limit if it offers one. An AI subscription, such as Claude Pro, usually doesn't include API use. Even premium models make mistakes, so check anything important.

## Set it up on your iPhone (no computer needed)

GitHub only stores the code. To use it on a phone, the code has to run somewhere, so these steps put your own private copy on [Render](https://render.com), which has a free plan.

1. **Get a key.** This setup starts with Gemini, because you can try it for free and upgrade later. Go to https://aistudio.google.com/apikey, sign in with Google, accept the terms, and copy your key.
2. **Start your copy.** Tap this button and sign in or create a Render account:

   [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/ymandoesnotexist/educationalassistant)

3. **Fill in the two boxes.**
   - `GEMINI_API_KEY`: paste your key.
   - `ACCESS_CODE`: make up a long password. It stops strangers from using your key. Don't leave it empty.
4. **Open your app.** When Render finishes, open the address it gives you (it ends in `.onrender.com`) in Safari.
5. **Add it to your home screen.** Tap Share, then **Add to Home Screen**.
6. **Try it.** Open it, allow the camera, tap **Try sample**, and enter your access code.

Good to know:

- The free plan goes to sleep after 15 minutes without use, so the first load can take about a minute.
- No sound? Turn up the volume and turn off Silent Mode.
- To use a different AI service, open your app on Render, go to **Environment**, remove `GEMINI_API_KEY`, and add the line for your service from the table in Step 3 below. Ollama won't work here, because it runs on your own computer.
- Want better answers? Switch to a [premium model](#recommended-use-a-premium-ai-model). With Gemini, you can also add `EFFORT` set to `medium` or `high`, which is slower but can be more accurate.
- If you copied (forked) this repo and changed the code, edit the link behind the button so it points to your copy.

**Never put your key in a GitHub file.** It belongs only in Render's settings, or in `.env` on your own computer.

# Run it on a computer instead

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

### Claude (recommended, paid)

1. Create an account at https://platform.claude.com
2. Add credits at https://platform.claude.com/settings/billing. This is separate from a Claude subscription.
3. Create a key at https://platform.claude.com/keys/api-keys and copy it right away.

### Gemini (easiest to try for free, with paid upgrades)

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

## Use your computer's copy from your phone (advanced)

Phone browsers only allow the camera over HTTPS, so you need a tunnel:

1. Put `ACCESS_CODE=some-long-code` in `.env` and restart.
2. Run a tunnel to port 8787, for example `cloudflared tunnel --url http://localhost:8787`.
3. Open the HTTPS address it prints, and enter your code when asked.

## Privacy and safety

- Your key stays in Render's settings, or in `.env` on your computer. It is never sent to the browser.
- Photos go to the service you choose, under its terms. Google uses free-tier Gemini content to improve its products. Use Ollama to keep photos on your computer.
- By default only your own computer can use the app. Anywhere else needs the access code, because each request uses your key.

AI gets things wrong, so check anything important. This is a study aid: follow your school's rules, and don't use it on tests or graded work where AI isn't allowed.

## How it's built

```
render.yaml         setup for the Render button
server.mjs          web server and access checks
src/providers.mjs   prompt, AI services, reply parsing
public/             the page itself (the only folder the browser can see)
test/               run with: npm test
```

To add a service with an OpenAI-compatible API, add one entry to `PROVIDERS` in `src/providers.mjs`.

## License

[MIT](LICENSE). Free to use, change and share.
