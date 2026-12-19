# Antigravity run_workflow script for provenance-enforced autoresearch:reason rounds.
# Eliminates parent async-wait spin loops, role self-authoring, and fabricated blind-judge votes.
#
# Launch via:
#   run_workflow(
#     ScriptPath="<skill_dir>/workflows/reason-round.py",
#     Args={
#       "run_dir": "autoresearch/reason-YYMMDD-HHMM",
#       "skill_dir": "<skill_dir>",  # optional (recommended); or pass "blind_judge_script"
#       "round": 1,
#       "mode": "full",            # "full" | "lightweight" | "judges_only"
#       "domain": "product",
#       "judges": 3,
#       "prev_convergence_count": 0,
#       "incumbent": None,         # "Candidate-A" on round >= 2
#       "min_score_delta": 3,
#     },
#   )
import datetime
import json
import os
import subprocess

repo_root = os.path.abspath(args.get("repo_root") or os.getcwd())
raw_run_dir = args["run_dir"]
run_dir = raw_run_dir if os.path.isabs(raw_run_dir) else os.path.abspath(os.path.join(repo_root, raw_run_dir))
os.makedirs(run_dir, exist_ok=True)

round_num = int(args.get("round", 1))
mode = str(args.get("mode", "full")).strip().lower()
if mode not in ("full", "lightweight", "judges_only"):
    raise ValueError(f"Unsupported mode: {mode} (expected full|lightweight|judges_only)")

domain = str(args.get("domain", "general")).strip()
num_judges = int(args.get("judges", 3))
no_synthesis = bool(args.get("no_synthesis", False))
min_score_delta = float(args.get("min_score_delta", 3))
prev_convergence_count = int(args.get("prev_convergence_count", 0))
incumbent = args.get("incumbent")
if incumbent is None and round_num >= 2:
    incumbent = "Candidate-A"

agent_type = str(args.get("agent_type", "research")).strip() or "research"
agent_model = args.get("model") or None
seed = args.get("seed")

raw_brief = args.get("task_brief_path") or os.path.join(run_dir, "task-brief.md")
task_brief_path = raw_brief if os.path.isabs(raw_brief) else os.path.abspath(os.path.join(repo_root, raw_brief))
task_brief = ""
if os.path.isfile(task_brief_path):
    with open(task_brief_path, "r", encoding="utf-8", errors="replace") as fh:
        task_brief = fh.read().strip()

shared_context = str(args.get("shared_context") or "").strip()
domain_criteria = str(args.get("domain_criteria") or "").strip()

DEFAULT_DOMAIN_CRITERIA = {
    "software": "Scalability, maintainability, performance, security, simplicity, and verified file:line accuracy.",
    "product": "Market fit, feasibility, differentiation & differentiator preservation (honest dual-track framing without hiding real strengths), risk, timeline, and verified file:line accuracy.",
    "business": "ROI, risk, alignment, resource requirements, reversibility.",
    "security": "Coverage, false positive rate, practicality, compliance.",
    "research": "Testability, novelty, evidence support, explanatory power, anti-leakage rigor.",
    "content": "Clarity, accuracy, engagement, completeness, actionability.",
}
criteria_text = domain_criteria or DEFAULT_DOMAIN_CRITERIA.get(domain.lower(), "Correctness, evidence grounding, feasibility, risk management, and simplicity.")


def resolve_blind_judge_script():
    candidates = []
    explicit = args.get("blind_judge_script")
    if explicit:
        p = explicit if os.path.isabs(explicit) else os.path.abspath(os.path.join(repo_root, explicit))
        candidates.append(p)
        if os.path.isfile(p):
            return p
    skill_dir = args.get("skill_dir")
    if skill_dir:
        sdir = skill_dir if os.path.isabs(skill_dir) else os.path.abspath(os.path.join(repo_root, skill_dir))
        p = os.path.join(sdir, "scripts", "blind-judge.mjs")
        candidates.append(p)
        if os.path.isfile(p):
            return p
    env_skill_dir = os.environ.get("AUTORESEARCH_SKILL_DIR")
    if env_skill_dir:
        p = os.path.join(os.path.abspath(os.path.expanduser(env_skill_dir)), "scripts", "blind-judge.mjs")
        candidates.append(p)
        if os.path.isfile(p):
            return p
    if "__file__" in globals():
        script_dir = os.path.dirname(os.path.abspath(__file__))
        candidates.extend([
            os.path.abspath(os.path.join(script_dir, "..", "scripts", "blind-judge.mjs")),
            os.path.abspath(os.path.join(script_dir, "..", "blind-judge.mjs")),
        ])
    home_dir = os.path.expanduser("~")
    candidates.extend([
        os.path.join(repo_root, "scripts", "blind-judge.mjs"),
        os.path.join(repo_root, ".agents", "skills", "autoresearch", "scripts", "blind-judge.mjs"),
        os.path.join(repo_root, ".claude", "skills", "autoresearch", "scripts", "blind-judge.mjs"),
        os.path.join(repo_root, "antigravity-plugin", "skills", "autoresearch", "scripts", "blind-judge.mjs"),
        os.path.join(home_dir, ".gemini", "config", "plugins", "autoresearch", "skills", "autoresearch", "scripts", "blind-judge.mjs"),
        os.path.join(home_dir, ".gemini", "antigravity", "skills", "autoresearch", "scripts", "blind-judge.mjs"),
        os.path.join(home_dir, ".agents", "skills", "autoresearch", "scripts", "blind-judge.mjs"),
        os.path.join(home_dir, ".claude", "skills", "autoresearch", "scripts", "blind-judge.mjs"),
    ])
    seen = set()
    deduped = []
    for c in candidates:
        if not c or c in seen:
            continue
        seen.add(c)
        deduped.append(c)
        if os.path.isfile(c):
            return c
    raise FileNotFoundError(
        "Could not locate scripts/blind-judge.mjs "
        '(pass Args={"skill_dir": "<skill_dir>"} or Args={"blind_judge_script": "<path>"}). '
        f"Checked: {deduped}"
    )


resolved_blind_judge_script = resolve_blind_judge_script() if mode != "lightweight" else None


def utc_now_iso():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def read_text(path_str):
    p = path_str if os.path.isabs(path_str) else os.path.abspath(os.path.join(repo_root, path_str))
    with open(p, "r", encoding="utf-8", errors="replace") as fh:
        return fh.read().strip()


def write_text(path_str, content):
    os.makedirs(os.path.dirname(path_str), exist_ok=True)
    with open(path_str, "w", encoding="utf-8") as fh:
        fh.write(content.rstrip() + "\n")


def append_tsv_row(tsv_path, rnd, cand_label, verdict_text, conv_count, desc):
    os.makedirs(os.path.dirname(tsv_path), exist_ok=True)
    if not os.path.exists(tsv_path) or os.path.getsize(tsv_path) == 0:
        with open(tsv_path, "w", encoding="utf-8") as fh:
            fh.write("round\ttimestamp\tcandidate_label\tjudge_verdict\tconvergence_count\tdescription\n")
    clean_desc = " ".join(str(desc).replace("\t", " ").splitlines()).strip()
    row = f"{rnd}\t{utc_now_iso()}\t{cand_label}\t{verdict_text}\t{conv_count}\t{clean_desc}\n"
    with open(tsv_path, "a", encoding="utf-8") as fh:
        fh.write(row)


def run_node_json(cmd):
    proc = subprocess.run(cmd, cwd=repo_root, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"Command failed ({proc.returncode}): {' '.join(cmd)}\nSTDERR: {proc.stderr}\nSTDOUT: {proc.stdout}")
    return json.loads(proc.stdout)


def make_agent(prompt, schema, role):
    kw = {"schema": schema, "role": role, "type_name": agent_type, "workspace": "inherit"}
    if agent_model:
        kw["model"] = agent_model
    return agent(prompt, **kw)


def runtime_conversation_id(ag):
    raw = getattr(ag, "conversation_id", None)
    if isinstance(raw, str):
        cleaned = raw.strip()
        return cleaned or None
    return None


CANDIDATE_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "markdown": {"type": "string"},
        "key_tradeoffs": {"type": "array", "items": {"type": "string"}},
        "unverified_rule_deltas": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["title", "markdown"],
}

CRITIC_SCHEMA = {
    "type": "object",
    "properties": {
        "blocking_issues": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "title": {"type": "string"},
                    "evidence": {"type": "string"},
                    "required_fix": {"type": "string"},
                },
                "required": ["id", "title", "evidence", "required_fix"],
            },
        },
        "minor_issues": {"type": "array", "items": {"type": "string"}},
        "side_findings": {"type": "array", "items": {"type": "string"}},
        "unverified_rule_deltas": {"type": "array", "items": {"type": "string"}},
        "critique_markdown": {"type": "string"},
    },
    "required": ["blocking_issues", "minor_issues", "side_findings", "critique_markdown"],
}

JUDGE_SCHEMA = {
    "type": "object",
    "properties": {
        "winner": {"type": "string"},
        "ranking": {"type": "array", "items": {"type": "string"}},
        "scores": {"type": "object", "additionalProperties": {"type": "number"}},
        "margin_class": {"type": "string", "enum": ["decisive", "marginal"]},
        "justification": {"type": "string"},
    },
    "required": ["winner", "ranking", "scores", "margin_class", "justification"],
}

shared_block = f"## Task Brief & Scope Anchor\n{task_brief}\n"
if shared_context:
    shared_block += f"\n## Shared Grounded Context\n{shared_context}\n"

tsv_path = os.path.join(run_dir, "reason-results.tsv")
provenance_log = {
    "round": round_num,
    "mode": mode,
    "provenance_tier": "workflow_verified",
    "agents": {},
}


async def run_blind_panel(cand_paths):
    blind_judge_script = resolved_blind_judge_script or resolve_blind_judge_script()
    mapping_path = os.path.join(run_dir, f"r{round_num}-mapping.json")
    packet_path = os.path.join(run_dir, f"r{round_num}-packet.md")

    prep_cmd = ["node", blind_judge_script, "prepare"]
    for cname, cpath in cand_paths.items():
        prep_cmd.extend(["--cand", f"{cname}={cpath}"])
    prep_cmd.extend(["--out-mapping", mapping_path, "--out-packet", packet_path])
    if seed is not None:
        prep_cmd.extend(["--seed", str(seed)])
    prep = run_node_json(prep_cmd)
    packet_md = read_text(packet_path)
    packet_sha256 = prep["packet_sha256"]
    labels = sorted(prep["mapping"].keys())

    phase(f"Round {round_num} Blind Judge Panel ({num_judges} judges)")

    async def run_single_judge(judge_idx):
        j_prompt = (
            f"You are Blind Judge #{judge_idx} in an isolated zero-history evaluation panel.\n"
            f"Do NOT modify any files. You may inspect repository files read-only to verify concrete file:line claims.\n"
            f"Domain: {domain}\n"
            f"Evaluation Criteria: {criteria_text}\n\n"
            f"{shared_block}\n"
            f"## Anonymized Candidates (evaluate ONLY these labels: {', '.join(labels)})\n"
            f"{packet_md}\n\n"
            f"Instructions:\n"
            f"1. Score EVERY label in {labels} on a 0-100 scale in `scores`.\n"
            f"2. Produce a strict `ranking` ordering all labels from best to worst and set `winner` to `ranking[0]`.\n"
            f"3. Set `margin_class` to strictly `'decisive'` (substantive superiority) or `'marginal'` (minor polish/narrow delta).\n"
            f"4. Give a concise, evidence-grounded `justification`.\n"
            f"Return strictly via finish matching the JSON schema."
        )
        j_agent = make_agent(j_prompt, JUDGE_SCHEMA, role=f"R{round_num} Blind Judge {judge_idx}")
        verdict = await j_agent
        conv_id = runtime_conversation_id(j_agent)
        conv_id_source = "runtime" if conv_id else "unavailable"
        vote_record = {
            "judge": judge_idx,
            "winner": verdict["winner"],
            "ranking": verdict["ranking"],
            "scores": verdict["scores"],
            "margin_class": verdict["margin_class"],
            "justification": verdict["justification"],
            "recorded_at": utc_now_iso(),
            "packet_sha256": packet_sha256,
            "conversation_id": conv_id,
            "conversation_id_source": conv_id_source,
            "judge_source": "antigravity-run-workflow",
        }
        vote_file = os.path.join(run_dir, f"r{round_num}-judge-{judge_idx}.json")
        write_text(vote_file, json.dumps(vote_record, indent=2, ensure_ascii=False))
        return vote_record

    try:
        votes = await parallel(list(range(1, num_judges + 1)), run_single_judge)
    except Exception as exc:
        log(f"Blind judge panel failed cleanly without fabrication: {exc}")
        raise

    votes_path = os.path.join(run_dir, f"r{round_num}-votes.json")
    write_text(votes_path, json.dumps(votes, indent=2, ensure_ascii=False))
    provenance_log["agents"]["judges"] = [
        {
            "judge": v["judge"],
            "conversation_id": v["conversation_id"],
            "conversation_id_source": v["conversation_id_source"],
            "recorded_at": v["recorded_at"],
        }
        for v in votes
    ]

    tally_cmd = [
        "node",
        blind_judge_script,
        "tally",
        mapping_path,
        "--votes-dir",
        run_dir,
        "--round",
        str(round_num),
        "--expected-judges",
        str(num_judges),
        "--require-provenance",
    ]
    if incumbent:
        tally_cmd.extend(["--incumbent", str(incumbent), "--min-score-delta", str(min_score_delta)])

    tally_res = run_node_json(tally_cmd)
    effective_winner = tally_res.get("effective_incumbent") or tally_res["winner"]
    if round_num == 1:
        next_conv = 1
    elif incumbent and (effective_winner == incumbent or tally_res.get("material_upgrade") is False):
        next_conv = prev_convergence_count + 1
    else:
        next_conv = 1

    # Append TSV deterministically via blind-judge.mjs using the same verified per-judge files.
    append_cmd = list(tally_cmd) + [
        "--append-tsv",
        tsv_path,
        "--convergence-count",
        str(next_conv),
        "--description",
        f"R{round_num} workflow-verified blind panel ({effective_winner}, agree={tally_res.get('agreement_rate')})",
    ]
    tally_final = run_node_json(append_cmd)
    tally_path = os.path.join(run_dir, f"r{round_num}-tally.json")
    write_text(tally_path, json.dumps(tally_final, indent=2, ensure_ascii=False))

    return {
        "mapping_path": mapping_path,
        "packet_path": packet_path,
        "votes_path": votes_path,
        "tally_path": tally_path,
        "tally": tally_final,
        "next_convergence_count": next_conv,
    }


result_payload = {"round": round_num, "mode": mode, "run_dir": run_dir}

if mode == "judges_only":
    raw_cands = args.get("candidates")
    if isinstance(raw_cands, dict) and len(raw_cands) >= 2:
        cand_paths = {
            k: (v if os.path.isabs(v) else os.path.abspath(os.path.join(repo_root, v)))
            for k, v in raw_cands.items()
        }
    else:
        cand_paths = {}
        for cname, arg_key in (
            ("Candidate-A", "candidate_a_path"),
            ("Candidate-B", "candidate_b_path"),
            ("Candidate-AB", "candidate_ab_path"),
        ):
            if args.get(arg_key):
                p = args[arg_key]
                cand_paths[cname] = p if os.path.isabs(p) else os.path.abspath(os.path.join(repo_root, p))
    if len(cand_paths) < 2:
        raise ValueError("judges_only mode requires at least 2 candidates via candidates dict or candidate_*_path args")
    panel = await run_blind_panel(cand_paths)
    result_payload.update(panel)
else:
    # Phase 1: Candidate-A (either reuse existing incumbent file or cold-start Author-A)
    cand_a_path = os.path.join(run_dir, f"r{round_num}-candidate-a.md")
    if args.get("candidate_a_path"):
        cand_a_md = read_text(args["candidate_a_path"])
        write_text(cand_a_path, cand_a_md)
        provenance_log["agents"]["author_a"] = {"reused_from": args["candidate_a_path"]}
    else:
        phase(f"Round {round_num} Author-A")
        a_prompt = (
            f"You are Author-A (cold-start) in an autoresearch:reason refinement round.\n"
            f"Do NOT modify any repository files. Verify any file:line references read-only against the codebase.\n"
            f"Domain: {domain}\nCriteria: {criteria_text}\n\n"
            f"{shared_block}\n"
            f"Produce a decision-dense, concrete proposal strictly within the Scope Anchor (target <= 250 lines).\n"
            f"Return strictly via finish matching the JSON schema."
        )
        a_agent = make_agent(a_prompt, CANDIDATE_SCHEMA, role=f"R{round_num} Author-A")
        a_res = await a_agent
        cand_a_md = a_res["markdown"]
        write_text(cand_a_path, cand_a_md)
        a_conv_id = runtime_conversation_id(a_agent)
        provenance_log["agents"]["author_a"] = {
            "conversation_id": a_conv_id,
            "conversation_id_source": "runtime" if a_conv_id else "unavailable",
            "recorded_at": utc_now_iso(),
        }

    # Phase 2: Adversarial Code-Verifying Critic
    phase(f"Round {round_num} Adversarial Critic")
    round3_rubric = ""
    if round_num >= 3:
        round3_rubric = (
            "6. Round >= 3 Falsifiable-Evidence Rubric: NEVER promote pure polish, naming, doc/formatting nits, "
            "or speculative micro-optimizations to `blocking_issues` — put them in `minor_issues`. "
            "Every item in `blocking_issues` MUST include concrete falsifiable failure evidence "
            "(software/security: exact `file:line` + concrete failure/repro trace; "
            "research: concrete metric, math, or split-integrity counterexample; "
            "product/business/content: concrete constraint, capability, or data citation); "
            "otherwise demote it to `minor_issues`. "
            "Keep ALL genuine blocker classes eligible (correctness/concurrency/data-loss/auth/security, "
            "broken test/API contracts, factual `file:line` contradictions, anti-leakage/Goodhart/split-integrity flaws, "
            "Scope Anchor omissions, and Defensive Value Erosion). "
            "Return `blocking_issues: []` honestly if no true blocker with falsifiable evidence remains.\n"
        )
    c_prompt = (
        f"You are an Adversarial Code-Verifying Critic (cold-start). Never compliment.\n"
        f"Do NOT modify any repository files. Actively read the referenced source files to verify EVERY file:line, API contract, auth/state boundary, and metric claim in Candidate-A.\n"
        f"Domain: {domain}\nCriteria: {criteria_text}\n\n"
        f"{shared_block}\n"
        f"## Candidate-A\n{cand_a_md}\n\n"
        f"Rules:\n"
        f"1. Put genuine architectural flaws, correctness/concurrency/data-loss/auth/security bugs, broken test/API contracts, factual file:line contradictions, anti-leakage/Goodhart/split-integrity flaws, Scope Anchor omissions, or Defensive Value Erosion within Scope Anchor into `blocking_issues`.\n"
        f"2. Put editorial polish / naming / doc / formatting nits into `minor_issues`.\n"
        f"3. Route out-of-scope codebase bugs strictly into `side_findings` — NEVER into `blocking_issues`.\n"
        f"4. Tag any unbacktested executable/quantitative rule delta in `unverified_rule_deltas`.\n"
        f"5. In Round 1, find >= 3 concrete issues if they exist; in Round >= 2, return `blocking_issues: []` honestly if no true blockers remain.\n"
        f"{round3_rubric}"
        f"Return strictly via finish matching the JSON schema."
    )
    c_agent = make_agent(c_prompt, CRITIC_SCHEMA, role=f"R{round_num} Critic")
    c_res = await c_agent
    critique_path = os.path.join(run_dir, f"r{round_num}-critique.md")
    write_text(critique_path, c_res["critique_markdown"])
    write_text(os.path.join(run_dir, f"r{round_num}-critique.json"), json.dumps(c_res, indent=2, ensure_ascii=False))
    c_conv_id = runtime_conversation_id(c_agent)
    provenance_log["agents"]["critic"] = {
        "conversation_id": c_conv_id,
        "conversation_id_source": "runtime" if c_conv_id else "unavailable",
        "recorded_at": utc_now_iso(),
        "blocking_count": len(c_res.get("blocking_issues") or []),
    }

    blocking = c_res.get("blocking_issues") or []
    result_payload.update({
        "candidate_a_path": cand_a_path,
        "critique_path": critique_path,
        "blocking_count": len(blocking),
        "side_findings": c_res.get("side_findings") or [],
        "unverified_rule_deltas": c_res.get("unverified_rule_deltas") or [],
    })

    if mode == "lightweight":
        # Lightweight product/doc track: 1 code-verifying Critic + targeted revision (no 3-judge ceremony).
        final_path = os.path.join(run_dir, f"r{round_num}-final.md")
        if len(blocking) == 0:
            write_text(final_path, cand_a_md)
            append_tsv_row(tsv_path, round_num, "Candidate-A", "lightweight-clean", 1, "Lightweight Critic found 0 blocking issues")
            result_payload.update({"status": "CONVERGED_LIGHTWEIGHT", "winner": "Candidate-A", "final_path": final_path})
        else:
            phase(f"Round {round_num} Lightweight Revision")
            b_prompt = (
                f"You are Author-B producing the final revised plan in Lightweight Reason mode.\n"
                f"Do NOT modify any repository files. Verify any new file:line references read-only.\n"
                f"Domain: {domain}\n\n"
                f"{shared_block}\n"
                f"## Candidate-A\n{cand_a_md}\n\n"
                f"## Adversarial Critique ({len(blocking)} BLOCKING issues)\n{c_res['critique_markdown']}\n\n"
                f"Fix EVERY `[BLOCKING]` issue within Scope Anchor while preserving Candidate-A's verified strengths and core differentiators. Do NOT expand into Out-of-Scope `side_findings`. Target <= 250 lines.\n"
                f"Return strictly via finish matching the JSON schema."
            )
            b_agent = make_agent(b_prompt, CANDIDATE_SCHEMA, role=f"R{round_num} Lightweight Reviser")
            b_res = await b_agent
            write_text(final_path, b_res["markdown"])
            b_conv_id = runtime_conversation_id(b_agent)
            provenance_log["agents"]["author_b"] = {
                "conversation_id": b_conv_id,
                "conversation_id_source": "runtime" if b_conv_id else "unavailable",
                "recorded_at": utc_now_iso(),
            }
            append_tsv_row(
                tsv_path,
                round_num,
                "Candidate-B",
                f"lightweight-revised ({len(blocking)} blockers fixed)",
                1,
                b_res.get("title") or "Lightweight revision after code-verifying Critic",
            )
            result_payload.update({"status": "CONVERGED_LIGHTWEIGHT", "winner": "Candidate-B", "final_path": final_path})
    elif round_num >= 2 and len(blocking) == 0:
        # Pre-Judge Short-Circuit (Round >= 2, 0 blocking issues)
        next_conv = prev_convergence_count + 1
        append_tsv_row(tsv_path, round_num, "Candidate-A", "winner (no-blocking)", next_conv, "Pre-Judge Short-Circuit: Critic reported 0 [BLOCKING] issues")
        result_payload.update({
            "status": "CONVERGED_NO_BLOCKING",
            "winner": "Candidate-A",
            "next_convergence_count": next_conv,
        })
    else:
        # Phase 3: Author-B
        phase(f"Round {round_num} Author-B")
        b_prompt = (
            f"You are Author-B (cold-start) in an autoresearch:reason round.\n"
            f"Do NOT modify any repository files. Verify any file:line references read-only.\n"
            f"Domain: {domain}\nCriteria: {criteria_text}\n\n"
            f"{shared_block}\n"
            f"## Candidate-A\n{cand_a_md}\n\n"
            f"## Adversarial Critique\n{c_res['critique_markdown']}\n\n"
            f"Produce Candidate-B fixing every `[BLOCKING]` critique within Scope Anchor while preserving A's strengths (target <= 250 lines). Ignore Out-of-Scope side findings.\n"
            f"Return strictly via finish matching the JSON schema."
        )
        b_agent = make_agent(b_prompt, CANDIDATE_SCHEMA, role=f"R{round_num} Author-B")
        b_res = await b_agent
        cand_b_path = os.path.join(run_dir, f"r{round_num}-candidate-b.md")
        cand_b_md = b_res["markdown"]
        write_text(cand_b_path, cand_b_md)
        b_conv_id = runtime_conversation_id(b_agent)
        provenance_log["agents"]["author_b"] = {
            "conversation_id": b_conv_id,
            "conversation_id_source": "runtime" if b_conv_id else "unavailable",
            "recorded_at": utc_now_iso(),
        }
        cand_paths = {"Candidate-A": cand_a_path, "Candidate-B": cand_b_path}
        result_payload["candidate_b_path"] = cand_b_path

        # Phase 4: Synthesizer
        if not no_synthesis:
            phase(f"Round {round_num} Synthesizer")
            s_prompt = (
                f"You are Synthesizer (cold-start) in an autoresearch:reason round.\n"
                f"Do NOT modify any repository files.\n"
                f"Domain: {domain}\nCriteria: {criteria_text}\n\n"
                f"{shared_block}\n"
                f"## Candidate-A\n{cand_a_md}\n\n"
                f"## Candidate-B\n{cand_b_md}\n\n"
                f"Produce Candidate-AB merging the verified strengths of A and B cleanly within Scope Anchor (target <= 250 lines).\n"
                f"Return strictly via finish matching the JSON schema."
            )
            s_agent = make_agent(s_prompt, CANDIDATE_SCHEMA, role=f"R{round_num} Synthesizer")
            s_res = await s_agent
            cand_ab_path = os.path.join(run_dir, f"r{round_num}-candidate-ab.md")
            write_text(cand_ab_path, s_res["markdown"])
            s_conv_id = runtime_conversation_id(s_agent)
            provenance_log["agents"]["synthesizer"] = {
                "conversation_id": s_conv_id,
                "conversation_id_source": "runtime" if s_conv_id else "unavailable",
                "recorded_at": utc_now_iso(),
            }
            cand_paths["Candidate-AB"] = cand_ab_path
            result_payload["candidate_ab_path"] = cand_ab_path

        # Phase 5: Blind Judge Panel (provenance-enforced)
        panel = await run_blind_panel(cand_paths)
        result_payload["status"] = "ROUND_COMPLETE"
        result_payload.update(panel)

prov_path = os.path.join(run_dir, f"r{round_num}-provenance.json")
write_text(prov_path, json.dumps(provenance_log, indent=2, ensure_ascii=False))
result_payload["provenance_path"] = prov_path

log(f"reason-round.py finished R{round_num} ({mode}): status={result_payload.get('status')}")
print(json.dumps(result_payload, indent=2, ensure_ascii=False))
