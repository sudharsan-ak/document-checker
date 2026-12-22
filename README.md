# Document checker

A web page that checks a renters insurance PDF against what an apartment requires, before the renter sends it. It is for renters who want to know whether their policy will meet the requirements, or what to fix or check first.

## Run it

You need [Node.js](https://nodejs.org/) 24 (tested with 24.13.1).

1. Install: `npm install`
2. Optional: create a file named `.env` in this folder with your [Groq](https://console.groq.com/) key: `GROQ_API_KEY=your_key_here`
3. Start: `npm start`

Then open http://localhost:3000. Set the `PORT` environment variable to use another port.

For development, `npm run dev` reloads the page on changes. `npm test` runs the tests with no network and no key.

## Run it without a Groq key

Skip step 2. The nine sample PDFs still work, using AI answers that were recorded from real calls. The page labels these "Saved AI answer" with the model and date.

Any other PDF shows "AI unavailable", and you can type the values from your policy. The same checks run on what you type.

The same happens when a key has reached its limit. On the free plan used here, the limit was 100 requests a day.

## Three demo cases

The sample buttons fill in the requirements for you: Jordan Lee, 123 Main Street, Apt 204, Dallas, TX 75201, at least $100,000 liability, active on January 1, 2027, lease ending December 31, 2027, and Maple Court Apartments as interested party.

| Case | What to click | What to expect |
|---|---|---|
| It catches a real problem | **Low coverage**, then **Try the corrected policy** | "Needs fixing": liability is $50,000 and $100,000 is required. The corrected policy shows "Ready: passed all 6 checks". |
| It doesn't raise a false alarm | **Same address** | "Ready". The policy says "123 Main St #204" and the lease says "123 Main Street, Apt 204". Change the unit on the left to 205 and it becomes "Needs fixing". |
| It doesn't guess | **Missing amount**, then type 50000 and click **Check again** | "Check this yourself": the liability amount is on a page that isn't there. After typing, "Needs fixing", marked "Confirmed by you". |

## All nine samples

They are made-up documents, in [samples/](samples/). The last six are under **More samples**. `npm run samples` rebuilds them.

| Sample file | What is different | Expected result |
|---|---|---|
| `low-coverage.pdf` | Liability is $50,000 | Needs fixing: liability |
| `same-address.pdf` | Address written as "123 Main St #204" | Ready |
| `missing-amount.pdf` | Liability says "see attached page" | Check this yourself: liability |
| `low-coverage-corrected.pdf` | Nothing wrong | Ready |
| `wrong-unit.pdf` | Unit 240 | Needs fixing: address |
| `no-unit.pdf` | No unit number | Check this yourself: address |
| `expired.pdf` | Policy ended 03/15/2026 | Needs fixing: dates |
| `wrong-address.pdf` | 125 Main Street | Needs fixing: address |
| `car-insurance.pdf` | An auto policy | Needs fixing: policy type |

The requirements and expected results are also in [samples/expected.json](samples/expected.json).

## How it works

1. **Code reads the PDF.** A library extracts the text, and it is rebuilt into lines by position.
2. **AI finds and quotes values.** It returns each value with the exact line it came from. It never gives a verdict.
3. **Code checks the quotes.** A quote must be a real line of the document and must contain the value. A liability quote must say "liability" or "Coverage E". If another "personal liability" or "Coverage E" line shows a different amount, liability is not trusted.
4. **Code decides.** Plain rules compare the confirmed values with the requirements: policy type, name, address, liability, dates and interested party.
5. **A person confirms what's unclear.** You type the missing value, and the same rules run on it.

The result is "Ready", "Needs fixing" or "Check this yourself". A long policy does not fit in one AI request, so code picks the pages that look like the summary and the page says how many were read. The quote checks still search every page.

| Folder | Contents |
|---|---|
| `checks/` | The rules that decide. No AI. Used by both the page and the tests. |
| `server/` | PDF reading, page selection, the AI call, quote checks, the API |
| `web/` | The page (React and TypeScript) |
| `samples/` | Made-up policies and expected results |

Main dependencies: React, Vite, Express and pdfjs-dist. The AI model is `openai/gpt-oss-120b` on Groq.

## Implemented, mocked and deferred

**Implemented:** PDF reading, AI extraction, quote checks, the six checks, typed values, long policy handling and the web page.

**Mocked:**
- Saved AI answers, used for the samples when there is no key or the call fails. They are labeled on the page.
- The sample policies, names, addresses and requirements are made up.

**Deferred:** scanned PDFs, reading requirements from a lease, other document types, running inside a company's upload portal, accounts, storage, sending documents and fraud checks.

## Test results

Results from December 22, 2026.

**Our samples.** `npm run live` sends the nine samples to the real model, with `missing-amount.pdf` five times. All 13 runs matched the expected result. These are clean documents that we made, so this shows the workflow runs. It is not a measure of accuracy.

**Two public sample policies from real insurers**, which are not included in this repository:

| Policy | Result | Notes |
|---|---|---|
| Lemonade, Ohio, 63 pages | Ready, all 5 checks | The values matched the summary pages. The AI read 7 of 63 pages. Page selection was written after seeing this file, so it was not a blind test. |
| Goodcover, New York, 46 pages | **Check this yourself**, where the right answer is Ready | First run with no code changes. Liability and dates were read correctly but rejected: the liability amount sits in a table apart from its label, and the AI quoted only part of the dates line. A person had to confirm them. |

No interested party was required for either.

## Known limits

- **Scans** have no readable text. You have to type the values.
- **Tables** where the label and the amount are on different lines are not confirmed. The check for a second liability amount cannot see them either, and it only looks for "personal liability" and "Coverage E".
- **Long policies** are only partly read by the AI. A change on a page it did not read can be missed, apart from the liability lines above.
- **Mailing address:** the AI can quote a mailing address instead of the insured property address. Compare the highlighted line.
- **Partial lines:** a quote that is only part of a line is rejected, so a correct value can come out as unclear.
- **No rate limit.** Anyone who can open the page can use up the Groq quota.
- **No fraud check.** It does not tell whether a document is genuine or was edited.
- **"Ready" does not guarantee acceptance.** It only means the checks shown here passed.

## Privacy

When a key is set, the text of the PDF, including names and addresses, is sent to Groq. The app does not save uploaded files and does not log their text. Use sample documents only.

## How AI was used

- **In the app:** a model extracts values and quotes them. Code decides.
- **While building:** AI helped with planning, the screen mockups and writing the code, one step at a time with review between steps.
- **How the output was checked:** automated tests using made-up AI answers, live runs against expected results, browser tests of the page, and reading the code.

Passing tests were not enough. An early version removed every hyphen from unit numbers, so unit 1-12 matched unit 11-2. All tests passed at the time. Code review caught it, and there is now a test for it.

## Time spent

__________
