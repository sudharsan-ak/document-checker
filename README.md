# Document checker

Checks a renters insurance PDF against what an apartment requires, **before** the renter sends it. It says whether the policy is ready, what to fix, or what it couldn't confirm.

**Live demo:** https://document-checker-xkcj.onrender.com (free hosting, so the first load can take about a minute)

![Start screen](images/start.png)

![Results for the Missing amount sample](images/result.png)

## Run it

You need [Node.js](https://nodejs.org/) 24.

```
npm install
npm start
```

Open http://localhost:3000. Run the tests with `npm test`. They need no key and no network.

**No API key is needed for the samples.** They use saved AI answers, labeled on the page. To check other PDFs with live AI, add a free [Groq](https://console.groq.com/) key to a `.env` file before starting:

```
GROQ_API_KEY=your_key_here
```

Without a key, or when its limit is reached, you can type the values from your policy and the same checks run.

## Try these three cases

Each button loads a sample policy and fills in the requirements.

| Click | Expect | Shows |
|---|---|---|
| **Low coverage**, then **Try the corrected policy** | Needs fixing, then Ready | It catches a real problem |
| **Same address** | Ready. "123 Main St #204" matches "123 Main Street, Apt 204" | It doesn't raise a false alarm |
| **Missing amount**, then type `50000` and click **Check again** | Check this yourself, then Needs fixing | It doesn't guess |

Six more are under **More samples**. All sample PDFs are in [samples/](samples/), with their requirements and expected results in [expected.json](samples/expected.json).

## How it works

1. **Code** reads the PDF into lines of text.
2. **AI** finds each value and quotes the line it came from. It never gives a verdict.
3. **Code** confirms the quote is really in the PDF and contains the value. If not, the value isn't trusted.
4. **Code** compares the values with the requirements: policy type, name, address, liability, dates and interested party.
5. **A person** types anything unclear, and the same checks run again.

The rules are in `checks/`, the PDF reading and AI call are in `server/`, and the page is in `web/`. Built with React, TypeScript, Express and pdfjs-dist, using `openai/gpt-oss-120b` on Groq.

## Implemented, mocked and deferred

- **Implemented:** everything in the five steps above, plus long policies.
- **Mocked:** the saved AI answers (recorded from real calls) and all sample policies, people and requirements.
- **Deferred:** scanned PDFs, reading requirements from a lease, other document types and running inside a company's upload portal.

## Test results

- **Our samples:** 13 of 13 live runs gave the expected result. We made these documents, so this is not an accuracy rate.
- **Two public samples from real insurers** (not included here):
  - Lemonade, 63 pages: Ready, which was correct. Long policy support was added after this file first failed.
  - Goodcover, 46 pages: Check this yourself, when the right answer was Ready. The values were right, but the tool couldn't confirm the liability amount or dates from the lines quoted.

## Known limits

- "Ready" means these checks passed. It doesn't guarantee acceptance or prove the policy is genuine.
- On long policies, the AI reads only the pages that look like the summary. The page shows how many.
- The AI may quote a mailing address instead of the insured address, so compare the highlighted line.
- Tables with the label and amount on different lines need a person to confirm them.
- There is no rate limit, so heavy use can run out the free AI quota.

**Privacy:** with a key set, the PDF's text, including names and addresses, is sent to Groq. Files aren't saved. Use sample documents only.

## How AI was used

AI helped with the planning, screen designs, code and reviews. The output was checked with automated tests, live runs, browser tests and code review.

Tests alone weren't enough. An early version ignored hyphens in unit numbers, so unit 1-12 matched unit 11-2 while every test passed. An AI-assisted code review caught it, and it now has its own test.

No code from earlier projects was reused.

## Time and next steps

- **Brainstorming, planning and design:** about 1 hour
- **Building and testing:** 2 hours 15 minutes
- **Written explanation and video:** 30 minutes

**Next:** confirm amounts in tables, always use the insured address, and find out how often renters have documents rejected and whether they would check first.
