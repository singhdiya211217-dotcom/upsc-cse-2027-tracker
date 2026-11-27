# Syllabus extraction report (Phase 0)

This report covers how the two supplied PDFs were read and what still needs review. Nothing here has been imported into a database yet. Import and the review screen are part of Phase 2A.

## Files in this folder

| File | Contents |
|---|---|
| `compilation.raw.txt` | Full text of Source A, page by page (`===== PAGE n =====`), ligatures decoded, `•` = section bullet |
| `compilation.outline.txt` | Same text reshaped: `# ` = section heading, `  - ` = topic, `~ ` = loose text (titles, footers) |
| `history-optional.raw.md` | Verbatim transcription of Source B with page markers |
| `../tools/pdftext.ps1` | The extractor used (PowerShell + inline C#, no external dependencies) |

## How the text was obtained

This machine had no PDF tooling, so `tools/pdftext.ps1` parses the PDF directly: it inflates content streams, decodes text through each font's ToUnicode map and rebuilds lines from text-positioning operators.

Source A's fonts leave five ligature glyphs unmapped. They were identified from context and decoded:

| Glyph code | Text | Example |
|---|---|---|
| 415 | ti | Characteris**ti**cs |
| 425 | tt | Ba**tt**le |
| 332 | ft | Cra**ft**s |
| 427 | tti | A**tti**tude |
| 414 | tf | Por**tf**olio |
| 0 | section bullet | (heading marker) |

## Source A — `SYLLABUS-COMPILATION-book-complete.pdf`

- 65 pages, titled "UPSC Explained Syllabus for 2023-2024 — For Pre cum Mains" (a coaching compilation, **not** the UPSC notification).
- Raw counts: **~425 section headings, ~2,650 topic lines** (before cleanup and de-duplication).
- Page 1 = cover, page 65 = advertisement. Both are excluded from import.

| PDF pages | Section (footer label) | Proposed subject |
|---|---|---|
| 2–3 | Ancient History | History |
| 4–6 | Medieval History | History |
| 7 | Modern History | History |
| 8 | Post-Independence Consolidation (source spells "INDEPENENCE") | History |
| 9–10 | World History | History |
| 11–13 | Indian Culture | Indian Culture |
| 14–20 | Geography – Physical Geography | Geography |
| 21 | Physical Geography of India | Geography |
| 22 | Human Geography | Geography |
| 23–25 | Economic Geography of India | Geography |
| 26–27 | Indian Society | Indian Society |
| 28–32 | Indian Polity | Polity |
| 33–36 | Governance | Governance & Social Justice |
| 37–38 | Social Justice | Governance & Social Justice |
| 39–42 | International Relations | International Relations |
| 43–45 | Indian Economy | Economy |
| 46–47 | Agriculture in India | Economy |
| 48 | Industrial Sector | Economy |
| 49 | Infrastructure in India | Economy |
| 50–51 | S&T – Biology, Chemistry, Physics | Science & Tech |
| 52 | Biotechnology | Science & Tech |
| 53 | Human Health & Diseases; Space Sector | Science & Tech |
| 54 | Defence | Science & Tech |
| 55 | Technologies in India; Intellectual Property Rights | Science & Tech |
| 56–59 | Environment and Ecology | Environment & Ecology |
| 60 | Internal Security | Internal Security |
| 61 | Disaster Management | Disaster Management |
| 62–64 | Ethics, Integrity and Aptitude | Ethics |

### Issues to resolve in the Phase 2A review screen

1. **Word-split artifacts.** The PDF positions some words in pieces, which leaves stray spaces ("Nat ive", "Pa llavas", "Sa yyid"). The importer will propose repairs from a dictionary; you approve them.
2. **Shallow, uneven depth.** Most content is heading → topic. Geography also uses pseudo-headings ("Types", "Erosional Landforms:", "Depositional Landforms") that are really a third level. These will be flagged, not guessed.
3. **Items split across lines/bullets.** Examples: "Arrival of Indo-Greeks, Shakas," / "Parthians & Kushana" (p3), "Mauryan Administration, Economy," / "Society and Art". They are flagged for a merge decision.
4. **Headings with zero topics.** Many headings on p28 (Preamble terms), p44 (scheme names), p47 (subsidy types), p53–56 have no children. They will import as leaf topics.
5. **Truncated text in the source.** p10 ends "The Significance of Capitalism in the" with nothing after. This is flagged, not completed.
6. **Footer text merged into the last topic on a page** (for example "Congress Sessions MODERN HISTORY 06"). The importer strips footer labels and page numbers.
7. **No Prelims/Mains tagging in the source.** The stage mapping comes from the approved default rule (see DECISIONS.md D-012).
8. **Missing content:** CSAT, Essay, GS-IV case studies. These are added from official UPSC wording, tagged *Official – pending verification* (D-013).
9. **Dated source.** The compilation is labelled 2023-2024. It is treated as a study taxonomy only.

## Source B — `upsc-history-optional-syllabus-pdf-1737722676876 (1).pdf`

- 3 pages, NEXT IAS reproduction. **Paper I: 24 units. Paper II: 27 units.**
- Paper I units use arrow bullets, with 1–7 bullets per unit. Paper II units 1–15 are run-on paragraphs. Units 16–27 use (i)…(v) numbering.
- Splitting rule (D-014): each semicolon-separated phrase becomes a subtopic, and each subtopic keeps its original line as its source reference.

### Source typos (to be corrected on display, with the original kept — D-015)

| Location | Printed | Corrected |
|---|---|---|
| P-I 6 | Buddism | Buddhism |
| P-I 6 | Mecedonian | Macedonian |
| P-I 7 | sungas | Sungas |
| P-I 11 | Tamil Bhakit movement | Tamil Bhakti movement |
| P-I 11 | The Chaluky as of Kalyana | The Chalukyas of Kalyana |
| P-I 14 | Skankaracharya | Shankaracharya |
| P-I 16 | Firuz Tugluq | Firuz Tughluq |
| P-I 17 | literaute | literature |
| P-I 19 | Provincial architectural | Provincial architecture |
| P-II 3 | direct contol | direct control |
| P-II 6 | Dayanada Saraswati | Dayananda Saraswati |
| P-II 7 | casuses of failure | causes of failure |

### Items to verify against the official notification (not changed)

- P-II 13: "The linguistic reorganisation of States (1935-1947)". The date range looks odd for post-1947 reorganisation, but it is kept exactly as printed until checked against the official text.
- P-I 14: "Madhva and Brahma Mimansa". Kept as printed.
