import type { Command } from "commander";
import type { Output } from "./program.ts";

/** One workflow guide shown in `lubu help` and printable via `lubu help <id>`. */
export interface HelpGuide {
  readonly id: string;
  readonly summary: string;
  /** Standalone guide body, or null when the guide lives on the matching command's help. */
  readonly body: string | null;
}

const QUESTION_GUIDE = `Guide: solving a standalone question, upsolve or list item

1. Create the solution file in ~/comp (optional: add a README.md with the problem URL).
   - Codeforces / AtCoder / CSES / gempro URLs in README.md let lubu infer the problem.

2. Record each submission right after sending it (before editing again):
   lubu submit sol.cpp wa -t 3 --problem cf:2154B
   lubu submit sol.cpp ac --time 46ms --memory 256kb --problem cf:2154B
   lubu submit a.cpp ac --problem https://cses.fi/problemset/task/1072

   In Vim, run :Submit inside the buffer (saves automatically):
   :Submit wa -t 3 --problem cf:2154B
   :Submit ac --time 46ms --memory 256kb

   Note: after the first submit of a file in ~/comp, lubu remembers its problem id
   for subsequent attempts of that same file, so --problem can be omitted.

3. Commit the solution in ~/comp (records the AC if not already submitted):
   lubu commit
   lubu commit --dry-run
   lubu commit path/to/folder --site cses --name "Two Knights" --link <url>
   lubu commit path/to/folder --site gempro --list "Lista 1" --name "Problema A"

4. Sync official judge metadata, verdict, time and memory:
   lubu sync judges
   lubu log -n 10`;

const STUDY_GUIDE = `Guide: updating your skill model and study plan

1. Sync submissions, ratings and problem catalogs from the judges:
   lubu sync judges
   lubu sync gempro

2. Classify solved and attempted problems with the taxonomy (via agy):
   lubu classify
   lubu classify --dry-run --report

3. Estimate CF-scale difficulty for unrated problems (gempro, local, unrated CF/AtCoder):
   lubu estimate
   lubu estimate --pilot 20 --report

4. Compute your skill estimates per taxonomy node and save a snapshot:
   lubu skills
   lubu skills --dimension idea --min-evidence 3
   lubu skills --dimension pitfall   (recurring pitfalls from lubu eval and lubu review)

5. View or generate a deterministic study plan:
   lubu plan
   lubu plan --new --report
   lubu plan --skip 3
   lubu review --recall 7   (answer a pending review item: remembered or forgot)`;

const VIM_GUIDE = `Guide: using :Submit in Vim

The :Submit command in ~/dotfiles/vim/.vimrc saves the current buffer and runs
\`lubu submit <current-file> <args>\` without leaving Vim.

Usage:
  :Submit <verdict> [options]
  :Submit                        show inline help in Vim
  :Submit --help                 show inline help in Vim

Examples:
  :Submit ac
  :Submit wa -t 3
  :Submit ac --time 46ms --memory 256kb
  :Submit wa -t 5 --submission https://atcoder.jp/contests/abc380/submissions/12345
  :Submit tle --problem D --note "O(n^2) on worst case"

Tips:
  - Press <Tab> after :Submit to complete verdicts and flags.
  - During an open contest (lubu contest start ...), files named a.cpp, b.cpp,
    c1.cpp (or a/main.cpp) infer the problem automatically.
  - Run :Submit right after submitting to the judge, before editing the code again.`;

/** Workflow guides shown in `lubu help`. */
export const GUIDES: readonly HelpGuide[] = [
  {
    id: "contest",
    summary: "running a live or virtual contest (CF, AtCoder/ABC, gempro)",
    body: null,
  },
  {
    id: "question",
    summary: "solving a standalone question, upsolve or list item",
    body: QUESTION_GUIDE,
  },
  {
    id: "study",
    summary: "syncing judges, classifying, estimating skills and generating a plan",
    body: STUDY_GUIDE,
  },
  {
    id: "vim",
    summary: "recording submissions from Vim with :Submit",
    body: VIM_GUIDE,
  },
];

const STANDALONE_GUIDES = new Map<string, string>(
  GUIDES.flatMap((g) => (g.body === null ? [] : [[g.id, g.body]])),
);

function renderGuidesFooter(): string {
  const width = Math.max(...GUIDES.map((g) => g.id.length)) + 2;
  const lines = GUIDES.map((g) => `  ${g.id.padEnd(width)}${g.summary}`);
  return [
    "Guides:",
    ...lines,
    "",
    'Run "lubu help <command|guide>" for detailed help and examples.',
  ].join("\n");
}

const COMMAND_HELP: Readonly<Record<string, string>> = {
  "": renderGuidesFooter(),

  contest: `Workflow (live or virtual contest):
  0. Create the contest folder in ~/comp (see "Folder layout" below):
     mkdir -p ~/comp/contest/cf/2297
     lubu listen        (or let Competitive Companion create it, with samples)

  1. Start the contest before submitting:
     lubu contest start 2154
     lubu contest start atcoder:abc380
     lubu contest start https://atcoder.jp/contests/abc380 --virtual
     lubu contest start "saturday practice" --site cf

  2. Submit each attempt before editing the file again (terminal or Vim :Submit):
     lubu submit b.cpp wa -t 3
     :Submit ac --time 98ms --memory 3584kb

     Files named a.cpp, b.cpp, c1.cpp (or a/main.cpp) infer the problem from
     the open contest automatically. Use --problem B if the file has another name.

  3. Close the contest, review failures, commit solutions and sync official judge data:
     lubu contest stop
     lubu review
     lubu commit
     lubu sync judges
     lubu log

Folder layout (L8): lubu reads site, contest and problem from the path alone
  contest/<site>/<contest>/<problem>.<ext>

  <site>     lowercase site id: cf, atcoder, codechef, gempro, cses, dmoj, ...
  <contest>  the judge's contest code, as in its URL: 2297 (codeforces.com/
             contest/2297), abc488 (AtCoder), START268B (CodeChef). Not the
             round number (Round 1141) and not a sequential folder number.
  <problem>  cf and atcoder: the problem letter in lowercase (a.cpp, d1.cpp);
             other sites: the problem code (INCMEX.cpp)

  Example: Codeforces Round 1141 (Div. 2), contest 2297
    contest/cf/2297/a.cpp b.cpp c.cpp d1.cpp d2.cpp  one solution per problem
    contest/cf/2297/samples/a/1.in, 1.out            samples (lubu listen)
    contest/cf/2297/writeup.md, notes.draw           notes, committed with it
    contest/cf/2297/gen.cpp, brute.cpp               helpers: not a letter,
                                                     never committed
  AtCoder ABC 488: contest/atcoder/abc488/a.cpp ... g.cpp

  Then lubu commit needs no identity flags; only the title and date may need
  them:
    lubu commit contest/cf/2297 --name "codeforces round 1141 div.2"
    lubu commit contest/cf/2297 --except writeup.md --date 2026-12-15

Examples:
  lubu contest start 2154
  lubu contest start atcoder:abc380 --virtual
  lubu contest stop`,

  "contest start": `Examples:
  lubu contest start 2154
  lubu contest start cf:2154 --virtual
  lubu contest start atcoder:abc380
  lubu contest start https://atcoder.jp/contests/abc380
  lubu contest start https://www.codechef.com/DSAMONDAY034
  lubu contest start "regional warmup" --site gempro

Contest URLs (www., query and #fragment are ignored):
  Codeforces  codeforces.com/contest/<id>, codeforces.com/gym/<id>   -> cf:<id>
  AtCoder     atcoder.jp/contests/<code>                            -> atcoder:<code>
  Gempro      judge.gempro.group/contests/<code>                    -> gempro:<code>
  CodeChef    codechef.com/<CODE> (or /<CODE>/problems/<P>)         -> codechef:<CODE>
  DMOJ        dmoj.ca/contest/<code>                                -> dmoj:<code>
  VJudge      vjudge.net/contest/<id>                               -> vjudge:<id>
  QOJ         qoj.ac/contest/<id>                                   -> qoj:<id>
  Kattis      <sub>.kattis.com/contests/<code>                      -> kattis:<code>
  Other sites (cses, uva, usaco, spoj, ...): use <site>:<code> or a name with --site.
  A problem, profile or practice page is refused.

Notes:
  - Only one contest can be open at a time.
  - Every \`lubu submit\` until \`lubu contest stop\` is linked to this participation.`,

  "contest stop": `Examples:
  lubu contest stop

Notes:
  - Closes the currently open contest and prints a summary of attempts per problem.`,

  submit: `Problem inference order (when --problem is omitted):
  1. Letter of the filename (a.cpp, b.cpp, a/main.cpp) inside the open contest.
  2. Link in the README.md next to the file (or in its ~/comp unit).
  3. Problem of the previous attempt for the same ~/comp file.
  4. Interactive prompt (or error when there is no TTY, e.g. from Vim).

Examples:
  lubu submit a.cpp ac
  lubu submit b.cpp wa -t 3
  lubu submit c.cpp ac --time 46ms --memory 256kb
  lubu submit sol.cpp tle --problem cf:2154B --note "missing pruning"
  lubu submit c.cpp wa --submission https://codeforces.com/contest/2154/submission/123456

Notes:
  - Saves a snapshot of the file as-is on disk: run BEFORE editing again.
  - Pass --submission <id|URL> when you have two consecutive failures on the same
    problem within 10 minutes so \`lubu sync judges\` can match them unambiguously.
  - In Vim, use \`:Submit <verdict> [options]\` (see \`lubu help vim\`).`,

  commit: `Examples:
  lubu commit
  lubu commit --dry-run
  lubu commit contest/cf/2297 --name "codeforces round 1141 div.2"
  lubu commit contest/atcoder/abc380 --name "ABC 380" --virtual
  lubu commit contest/cf/2154 --except writeup.md --date 2026-12-15
  lubu commit cses/two-knights --site cses --name "Two Knights" --link <url> --yes
  lubu commit gempro/lista1/a --site gempro --list "Lista 1" --name "A"
  lubu commit contest/cf/2154 --problem sol.cpp=cf:2154C

Notes:
  - Commits one unit at a time (contest, standalone question or list item) with
    standard subject and git trailers, staging the main sources, README.md,
    writeup.md and *.draw files.
  - In the L8 layout (contest/<site>/<contest>/<problem>.<ext>), infers site,
    contest and exact problem ids directly from the path without flags. See
    "lubu help contest" for how to name the folder.
  - A writeup.md with only the template of lubu listen and an empty *.draw
    are left out with a warning ("default writeup left out: <path>"), also with
    --yes. The untracked ones that still hold only the template are
    deleted after the commit, so they do not pile up in git status (never on
    --dry-run, a refused confirmation, a tracked file or a file named in
    --except). To write them first, answer n to the confirmation, edit them
    and run lubu commit again.
  - A committed writeup.md with an empty video: in its header warns that the
    unit has no video; it is committed anyway.
  - Refuses to run if there are already staged changes in ~/comp.
  - Records one AC attempt per committed problem without duplicating existing ACs.
  - Flags --name, --list, --contest, --virtual, --except, --problem and --link
    apply to a single unit: pass its folder path.`,

  log: `Examples:
  lubu log
  lubu log -n 50
  lubu log --problem cf:2154B

Notes:
  - Lists recent attempts newest first and shows the open contest if any.`,

  review: `Examples:
  lubu review
  lubu review cf:2154
  lubu review --list               (my latest live or virtual contest)
  lubu review cf:2154 --list       (all my participations in a contest)
  lubu review 2154 --list
  lubu review cf:2154B --list      (all my attempts of a problem)
  lubu review 2154B --list
  lubu review --attempt 42 --cause ov --note "forgot long long"
  lubu review --attempt 43 --fix ov --note "used long long"
  lubu review --recall 7
  lubu review --recall 7 --remembered
  lubu review --recall 7 --forgot --note "missed the DP state"

Notes:
  - A target is <site>:<code>, a URL, a contest number or name, or a problem like 2154B.
    A problem the database knows wins over a contest with the same id; an older id that
    has an alias (see lubu fix resolve) works too.
  - Without a target only the latest live or virtual participation is looked at, so old
    failures show up only when you name their contest or problem.
  - Pending, while there is no failure cause recorded (unknown counts as one): a WA, TLE,
    MLE, RE or PE (failure without cause); a submission the judge has and I never
    recorded, without a note (not captured); a verdict other than the one I gave, without
    a note (verdict differs). For a problem with a failure before its first AC, that AC
    is also pending until it has a fix cause (AC without fix). Oldest first, each attempt
    once, as in lubu log.
  - With a terminal, walks through pending attempts one by one and saves each answer right
    away: Enter skips, ? lists causes, q stops keeping earlier answers. Causes accept a
    fixed code (misread, wrong-idea, implementation, unknown), a pit-* id, the id without
    pit-, or a unique prefix. After a problem's failures, the AC asks what fixed it,
    offering the last failure cause recorded for that problem as default (= accepts it).
    Non-failure pending items without fix ask only for a note and keep uncaptured = 1.
  - Without a terminal, pass --attempt <id> --cause <cause> [--note <text>] for a failure,
    --attempt <id> --fix <cause> [--note <text>] for an AC, or --list to inspect.
  - --recall <id> answers a pending review item printed by lubu plan, recording a row in
    problem_recall and completing the item in one transaction without an attempt. With a
    terminal it accepts y/s (remembered), n (forgot) or Enter to cancel, plus an optional
    note; without one pass --remembered or --forgot (with optional --note). --recall
    cannot be combined with a target, --list, --attempt, --cause or --fix.
  - --list only reads: nothing is asked or saved.`,

  sync: `Examples:
  lubu sync judges
  lubu sync judges --only codeforces,atcoder
  lubu sync judges --refresh --report
  lubu sync gempro

Notes:
  - Completes locally submitted attempts with official judge verdicts, time,
    memory and failed test numbers (matching by submission id or unique ±10 min match).
  - Configure handles in <data-dir>/config.yaml (\`handles: {codeforces, atcoder}\`).`,

  "sync judges": `Examples:
  lubu sync judges
  lubu sync judges --only atcoder
  lubu sync judges --cf-handle myhandle --atcoder-handle myhandle
  lubu sync judges --refresh --report

Notes:
  - Sources: codeforces, atcoder, cses, gempro.
  - Responses are cached on disk (24h catalogs, 1h personal data); --refresh ignores cache.`,

  "sync gempro": `Examples:
  lubu sync gempro
  lubu sync gempro --refresh --report

Notes:
  - Public contests, lists and problems need no login.
  - Personal submissions use LUBU_GEMPRO_USER + LUBU_GEMPRO_PASSWORD (or LUBU_GEMPRO_TOKEN)
    from the environment.`,

  import: `Examples:
  lubu import comp
  lubu import comp --report
  lubu import comp --path ~/comp --ref HEAD`,

  "import comp": `Examples:
  lubu import comp
  lubu import comp --report
  lubu import comp --path /path/to/comp --ref main

Notes:
  - Reads only git history (never modifies ~/comp) and is idempotent.
  - --report lists excluded files and ambiguous folders with override suggestions.`,

  taxonomy: `Examples:
  lubu taxonomy
  lubu taxonomy --dimension idea
  lubu taxonomy --dimension pitfall`,

  classify: `Examples:
  lubu classify
  lubu classify --only cses,cf --limit 20
  lubu classify --dry-run --report
  lubu classify --tier strong --model gemini-4-neon-high

Notes:
  - Uses agy (override binary with LUBU_AGY_BIN) and skips already-classified problems
    unless --force is passed.`,

  skills: `Examples:
  lubu skills
  lubu skills --dimension idea --min-evidence 3
  lubu skills --dry-run --report
  lubu skills --dimension pitfall
  lubu skills --dimension pitfall --min-evidence 2

Notes:
  - Estimates skill per taxonomy node on the CF rating scale and saves a snapshot
    unless --dry-run is given.
  - --dimension pitfall lists the pitfalls that lubu eval found in my attempts and the
    causes I recorded with lubu review, by a recency-weighted count (6-month half-life,
    once per attempt). It is not a rating: nothing is saved, and --min-evidence filters
    by attempts.
  - The cause of a failure beats the evaluation of that attempt: a pit-* node replaces
    its pitfalls, misread, wrong-idea and implementation count nothing, and unknown
    keeps them.
  - When notes: is set and notes_block.auto is true in config.yaml, lubu skills without
    --dry-run also updates the generated block in linked vault notes (default: false).`,

  plan: `Examples:
  lubu plan
  lubu plan --new
  lubu plan --new --report
  lubu plan --dry-run --report
  lubu plan --skip 2

Notes:
  - Without flags, reconciles completed items and lists pending ones.
  - Customize size, mix and contestOffset in <data-dir>/config.yaml.
  - A last line "recurring pitfalls" warns about up to 3 pitfalls seen in at least 2
    attempts, by lubu eval or by the causes of lubu review. It does not change the items.
  - With notes: configured, lubu plan --new writes Propostas/<YYYY-MM-DD>.md (adding -2,
    -3, ... when taken), and lubu plan / --skip / --new keep existing generated_by: lubu
    proposal notes in sync (dry-run never writes). Regenerate all of them with
    lubu vault export --proposals.`,

  notes: `Examples:
  lubu notes
  lubu notes --dimension idea
  lubu notes --missing
  lubu notes --missing --dimension idea --min-evidence 3

Notes:
  - Set the vault folder in <data-dir>/config.yaml, e.g. notes: ~/infos/vault. A note is
    linked to taxonomy nodes by a lubu: key in its YAML frontmatter, e.g. lubu: [dijkstra]
    (one id or a list). Unknown or obsolete ids are warnings; an obsolete id links its
    replacement.
  - Skips dot folders and the top Análises/ and Propostas/ folders. It only reads the
    vault and never writes to it.
  - --missing lists the nodes with evidence in the skill model and no note, lowest
    estimate first (subject or idea; computed live, no snapshot is saved).
  - With notes set, lubu skills and the weak-topic items of lubu plan show each node's
    note on an extra line.`,

  vault: `Examples:
  lubu vault export --analyses
  lubu vault export --analyses --problem cf:2293B
  lubu vault export --proposals
  lubu vault export --notes
  lubu vault export --analyses --proposals --notes --dry-run

Notes:
  - Regenerates the notes owned by lubu inside the vault configured by notes: in
    <data-dir>/config.yaml, and updates the generated block in linked technique notes.
    Writes are atomic and never run git in the vault.`,

  "vault export": `Examples:
  lubu vault export --analyses
  lubu vault export --analyses --problem cf:2293B
  lubu vault export --proposals
  lubu vault export --notes
  lubu vault export --analyses --proposals --notes --dry-run

Notes:
  - --analyses regenerates Análises/<site>/<code>.md from every evaluation stored in
    the database (attempt-eval, attempt-hint and attempt-stress).
  - --proposals regenerates Propostas/<YYYY-MM-DD>.md from plan_item, matching existing
    generated_by: lubu notes by their frontmatter item_ids.
  - --notes updates the block between <!-- lubu:start --> and <!-- lubu:end --> in
    every note with lubu: in its frontmatter (appending a blank line and the block
    when absent). Everything outside the markers stays byte-identical; hand edits
    inside the markers are overwritten without warning. Malformed, duplicated or
    fenced-code markers refuse the whole note without writing.
  - Configure problem count and automatic update on lubu skills in config.yaml via
    notes_block: {problems: 10, auto: false}.
  - --problem <id> exports a single problem with --analyses (follows problem aliases).
  - --dry-run reports created, changed and unchanged notes without writing anything.
  - Writes are atomic (temporary file + rename) and never run git. Without notes:
    configured, the command exits non-zero.`,

  estimate: `Examples:
  lubu estimate
  lubu estimate --only gempro,local --limit 10
  lubu estimate --dry-run --report
  lubu estimate --pilot 20 --report

Notes:
  - Estimates CF-scale difficulty for unrated problems via agy (CSES is excluded).
  - --pilot runs a blind accuracy check on solved rated CF/AtCoder problems.`,

  eval: `Examples:
  lubu eval cf:2293B
  lubu eval cf:2293B --agent claude --model opus --effort high
  lubu eval contest/cf/2293/b.cpp --writeup contest/cf/2293/writeup.md
  lubu eval 42 --dry-run
  lubu eval cf:2293B --force
  lubu eval cf:2293B --no-verify  (do not compile or run the code)
  lubu eval cf:2293B --hint 1    (direction: which invariant to look at)
  lubu eval cf:2293B --hint 2     (region, edge case or pitfall)
  lubu eval cf:2293B --hint 3     (conceptual sketch of the fix)
  lubu eval cf:2293B --stress     (look for a small input that breaks the code)
  lubu eval cf:2293B --stress --force  (try again with other seeds)

Notes:
  - --stress looks for a counterexample of a C++ attempt with WA, RE or TLE. The
    agent reads the statement (never stored) and writes a generator and a brute
    force, or one direct input; they run here against your stored code, with
    growing sizes, until it fails: at most 500 cases, 2 s per run and 2 min in
    all. It prints the input, the size, the seed and Socratic questions, never the
    fix. The expected output is as good as the agent's brute force, which is
    checked on samples/<problem>/ when there are any. Finding nothing is a normal
    result. It needs bwrap, and does not go with --hint or --no-verify. The
    writeup.md is not used.
  - --hint <1|2|3> asks for a progressive hint instead of the full evaluation. A
    hint never has code. With a terminal it asks for your answer to the question
    it gives back and offers the next level (level 3 only if you say yes);
    without one it prints only the level you asked for. Each level is cached.
  - Evaluates a stored attempt (by attempt id, problem id or file path) and its
    unit writeup.md with complexity, taxonomy pitfalls, writeup logical gaps and
    Socratic questions (never outputs corrected code).
  - First compiles the stored C++ with warnings and the address and undefined
    sanitizers, runs it on samples/<problem>/ of the unit (see lubu listen) and
    gives the agent the result: PASS, WA, RE or TLE. Sanitizers are slow, so the
    times and TLE are indicative. --no-verify skips this, --dry-run and --hint do
    not compile, and a cached answer does not compile again (--force does).
  - Everything is compiled and run inside bwrap: no network, no home folder.
    Without bwrap the check is skipped with a warning and the evaluation goes on.
    Other executables: LUBU_CXX_BIN (default g++, must be in /usr) and
    LUBU_BWRAP_BIN (default bwrap).
  - Supports agy (default: gemini-4-neon-high) and claude (default: opus, high;
    binary via LUBU_CLAUDE_BIN). Configure defaults in config.yaml under agents.eval.`,

  fix: `Examples:
  lubu fix list
  lubu fix list --site cf
  lubu fix resolve local:cf-round-1065-div-3-a cf:2171A
  lubu fix label cf:2154B binary-search --secondary greedy

Notes:
  - Repair tools for what the import could not tell: lubu fix list shows the provisional
    problems, lubu fix resolve ties one to its real problem, lubu fix label sets the
    labels of a problem by hand.`,

  "fix label": `Examples:
  lubu fix label cf:2154B
  lubu fix label cf:2154B binary-search idea-monotonicity
  lubu fix label cf:2154B dp-classic --secondary greedy two-pointers
  lubu fix label cf:2154B --secondary prefix-sums
  lubu fix label cf:2154B --clear

Notes:
  - <problem-id> is <site>:<code>; an older id that has an alias (see lubu fix resolve)
    works too. The nodes are ids of the taxonomy (lubu taxonomy), of any dimension:
    subject, idea or pitfall. The ones listed first are primary, the ones after --secondary
    are secondary. Both have confidence 1.
  - You state the whole manual set of the problem: it replaces the manual labels it had
    before, and writes only what changed. Labels from the agent and the judge tags are
    never touched; the manual ones win over them when the skill model reads the labels.
  - Refuses, changing nothing and naming the node: an unknown node, a deprecated one (the
    message gives the replacement), a repeated one, more than 3 primaries in a dimension,
    and a primary that is an ancestor of another primary. A secondary has no such limit.
  - Prints the manual labels before and after, and how many rows were added and removed.
  - Without nodes, prints the labels of the problem by source (manual, agent, judge-tag)
    and writes nothing. --clear deletes only the manual labels, and takes no nodes.
  - There is no way yet to deny a label of another source.`,

  "fix resolve": `Examples:
  lubu fix resolve local:cf-round-1065-div-3-a cf:2171A --dry-run
  lubu fix resolve local:cf-round-1065-div-3-a cf:2171A
  lubu fix resolve local:cf-round-1065-div-3-a cf:2171A --write-override --dry-run
  lubu fix resolve local:cf-round-1065-div-3-a cf:2171A --write-override --reason "same statement"
  lubu fix resolve local:cses-weird-algorithm cses:1068
  lubu fix resolve local:round-189-b https://codeforces.com/contest/189/problem/B

Notes:
  - <local-id> is a provisional problem (see lubu fix list). <target> is the real one:
    <site>:<code>, a number like 2171A, or the problem URL. Both go in full.
  - Does what lubu sync judges does for a match it found: moves the attempts, labels and
    plan items to the target, raises the identity to exact, records the alias with source
    lubu-fix and deletes the provisional problem. Importing the comp again does not bring
    it back.
  - A target the database does not have is created: from catalog_problem when the catalog
    has it, else with the data of its id (lubu sync judges fills the rest). No contest is
    made up.
  - Refuses, changing nothing, an id that is not local:, an unknown or already resolved
    one, a local: problem without a lookup, and a local: target.
  - --dry-run prints what would move and writes nothing.
  - --write-override also appends to data/comp-overrides.yaml one entry (path, problem,
    reason) for each comp file tied to the provisional problem (the relative source_ref
    of its comp, commit and submit attempts), so the identity survives a database made
    from scratch. Comments, order and the other entries stay as they are. The file is
    written last, through a temporary file and a rename; if that fails, nothing changes
    in the database. An equal entry is not repeated; an entry for the same file with
    another identity refuses the command before anything changes; a problem with no comp
    file is refused too. --reason <text> sets the reason (default: lubu fix resolve
    <local-id>) and --overrides <file> picks another file. Both need --write-override.
    The file is not committed.
  - There is no undo. Without --write-override only the database changes.`,

  "fix list": `Examples:
  lubu fix list
  lubu fix list --site cf
  lubu fix list --method cses-name
  lubu fix list --site cf --method cf-round

Notes:
  - Lists the provisional problems (local:<...>) that wait for an identity: the ones with
    a problem_lookup row. A local: problem without it is really local and is not listed.
  - Each line has the id, the site aimed at (- when unknown), the lookup method, the
    contest name and division, the letter and the name; below it, the source_ref of
    each attempt. The total per site and method comes last.
  - --site takes cf, atcoder, cses, codechef, gempro, dmoj, spoj, kattis, qoj, uva,
    usaco, vjudge or teamscode. --method takes cf-round, cses-name, codechef-contest,
    problem-name, contest-name, gempro or manual. Another value fails with the list.
  - The database does not keep why lubu sync judges left a problem unresolved, so no
    reason is shown. The command only reads: it never changes a row.`,

  listen: `Examples:
  lubu listen
  lubu listen --once
  lubu listen --port 27121 --path ~/comp --once
  lubu listen --question        (upsolve or practice: everything becomes a question)

Notes:
  - Listens on 127.0.0.1 (default port 10043) for Competitive Companion POSTs.
  - Contest links (Codeforces contest/gym, AtCoder, CodeChef) create the L8
    folder contest/<site>/<contest>/, with samples under samples/<problem>/
    and a writeup.md template (with video:) if absent.
  - Codeforces problemset links, other judges, and every link with --question
    create questions/<slug>/ (name without the "C. " or "E - " letter), with
    samples under samples/main/ and a README.md (title + refs: "<url>") if
    absent, so lubu submit and lubu commit know the problem. A README.md that
    already links another problem makes lubu listen refuse it, writing nothing.
  - Every folder also gets an empty sketch.draw for the visual notes, if absent.
  - Never creates or overwrites solution files and never runs git.`,
};

function findCommand(root: Command, path: readonly string[]): Command | null {
  let current: Command = root;
  for (const segment of path) {
    const next = current.commands.find((c) => c.name() === segment);
    if (next === undefined) return null;
    current = next;
  }
  return current;
}

function attachRecursively(command: Command, prefix: string): void {
  const text = COMMAND_HELP[prefix];
  if (text !== undefined) command.addHelpText("after", `\n${text}`);
  for (const sub of command.commands) {
    const key = prefix === "" ? sub.name() : `${prefix} ${sub.name()}`;
    attachRecursively(sub, key);
  }
}

/** Attaches examples and workflow notes to the root program and its commands. */
export function attachCommandHelp(program: Command): void {
  attachRecursively(program, "");
}

/** Replaces the default `help` subcommand with one that knows both commands and guides. */
export function registerHelpCommand(program: Command, io: Output): void {
  program.helpCommand(false);
  program
    .command("help [topic...]")
    .description("display help and examples for a command or workflow guide")
    .action((topic: string[], _options: unknown, command: Command) => {
      const first = topic[0];
      if (first === undefined) {
        program.outputHelp();
        return;
      }
      if (topic.length === 1) {
        const body = STANDALONE_GUIDES.get(first);
        if (body !== undefined) {
          io.out(`${body}\n`);
          return;
        }
      }
      const target = findCommand(program, topic);
      if (target !== null) {
        target.outputHelp();
        return;
      }
      const commands = program.commands.map((c) => c.name()).filter((name) => name !== "help");
      const guides = GUIDES.map((g) => g.id);
      command.error(
        `unknown help topic "${topic.join(" ")}"\n` +
          `Available commands: ${commands.join(", ")}\n` +
          `Available guides: ${guides.join(", ")}`,
      );
    });
}
