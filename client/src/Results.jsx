import React, { useState, useEffect } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import {
  Copy,
  Download,
  RefreshCw,
  LoaderCircle,
  ChevronRight,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
} from "recharts";
import hljs from "highlight.js/lib/core";
import xml from "highlight.js/lib/languages/xml";
import css from "highlight.js/lib/languages/css";
import "highlight.js/styles/github-dark.css";
import { api, message, date } from "./api";
import { Start } from "./main";
hljs.registerLanguage("xml", xml);
hljs.registerLanguage("css", css);
function useData(path) {
  const [data, set] = useState(null),
    [error, fail] = useState("");
  useEffect(() => {
    let stopped = false,
      t;
    set(null);
    fail("");
    async function get() {
      try {
        const { data } = await api.get(path);
        if (stopped) return;
        set(data);
        if (data.status === "running") t = setTimeout(get, 1800);
      } catch (e) {
        if (!stopped) fail(message(e));
      }
    }
    get();
    return () => {
      stopped = true;
      clearTimeout(t);
    };
  }, [path]);
  return [data, error];
}
function Status({ error, stage }) {
  return (
    <section className="wrap section text-center" role="status">
      {!error && <LoaderCircle className="animate-spin mx-auto" />}
      <h1>{error || stage || "Loading…"}</h1>
      {error && (
        <Link className="btn" to="/">
          New audit
        </Link>
      )}
    </section>
  );
}
function Stats({ items }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 my-6">
      {Object.entries(items).map(([k, v]) => (
        <div className="panel capitalize" key={k}>
          {k}
          <h2>{v}</h2>
        </div>
      ))}
    </div>
  );
}
export function Dashboard() {
  const [all, error] = useData("/scans");
  if (error || !all) return <Status error={error} />;
  const done = all.filter((s) => s.status === "complete").reverse();
  const sum = (f) => done.reduce((n, s) => n + f(s), 0);
  const scores = done.map((s, j) => ({
    name: "#" + (j + 1),
    score: s.accessibilityScore,
  }));
  const bars = ["critical", "serious", "moderate", "minor"].map((name) => ({
    name,
    count: sum((s) => s.severitySummary[name]),
  }));
  const common = {};
  for (const s of done)
    for (const rule of s.rules || []) common[rule] = (common[rule] || 0) + 1;
  return (
    <section className="wrap section">
      <div className="eyebrow">
        {sessionStorage.signedIn ? "Account" : "Guest"} workspace · Latest 100
        scans
      </div>
      <h1>Audit dashboard</h1>
      {!sessionStorage.signedIn && (
        <Link to="/login">Sign in to access your account history →</Link>
      )}
      <Start />
      {!all.length ? (
        <div className="panel text-center">
          <h2 className="subheading">No audits yet</h2>
          <p>Scan a public page to see your first report here.</p>
        </div>
      ) : (
        <>
          <Stats
            items={{
              Scans: all.length,
              "Average score": done.length
                ? Math.round(sum((s) => s.accessibilityScore) / done.length)
                : "—",
              Violations: sum((s) => s.totalViolations),
              "Rules resolved": sum((s) => s.comparison?.resolved.length || 0),
            }}
          />
          {!!done.length && (
            <>
              <div className="grid md:grid-cols-2 gap-4">
                <div className="panel min-w-0">
                  <h3>Score history</h3>
                  <ResponsiveContainer width="100%" height={210}>
                    <AreaChart data={scores}>
                      <XAxis dataKey="name" />
                      <YAxis domain={[0, 100]} />
                      <Tooltip />
                      <Area
                        dataKey="score"
                        stroke="#6246ed"
                        fill="#e8e4ff"
                        dot
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div className="panel min-w-0">
                  <h3>Violations by impact</h3>
                  <ResponsiveContainer width="100%" height={210}>
                    <BarChart data={bars}>
                      <XAxis fontSize={11} dataKey="name" />
                      <Tooltip />
                      <Bar
                        dataKey="count"
                        fill="#6246ed"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <p className="my-5">
                Most frequent rules by scan ·{" "}
                {Object.entries(common)
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 4)
                  .map(([k, v]) => k + " (" + v + ")")
                  .join(" · ") || "None"}
              </p>
            </>
          )}
          <h2>Scan history</h2>
          {all.map((s) => (
            <Link className="panel row" key={s._id} to={"/audit/" + s._id}>
              <strong>{s.targetUrl}</strong>
              <small>{date(s.createdAt)}</small>
              <span>{s.status}</span>
              {s.status === "complete" && (
                <span>
                  {s.accessibilityScore}/100 · {s.totalViolations} violations
                </span>
              )}
              <ChevronRight />
            </Link>
          ))}
        </>
      )}
    </section>
  );
}
function Code({ value, label, copy }) {
  const [status, set] = useState("Copy");
  return (
    <div className="min-w-0">
      <div className="row">
        <strong>{label}</strong>
        {copy && (
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(value);
                set("Copied");
              } catch {
                set("Select text to copy");
              }
            }}
          >
            <Copy size={15} />
            {status}
          </button>
        )}
      </div>
      <pre className="hljs">
        <code
          dangerouslySetInnerHTML={{
            __html: hljs.highlight(value, {
              language: value.trim().startsWith("<") ? "xml" : "css",
            }).value,
          }}
        />
      </pre>
    </div>
  );
}
function Finding({ i }) {
  const r = i.repair;
  return (
    <details className="panel">
      <summary>
        <span className={"tag " + i.impact}>{i.impact}</span>{" "}
        <strong>{i.title}</strong> · {i.count}
      </summary>
      <div className="mt-5">
        <a href={i.helpUrl} target="_blank" rel="noreferrer">
          {i.ruleId} · {i.wcagTags.join(" ") || "Best practice"} ↗
        </a>
        <p>{i.description}</p>
        <h3>{r.priority}</h3>
        <p>{r.why}</p>
        <h3>Repair playground</h3>
        <div className="grid md:grid-cols-2 gap-4">
          <Code label="Original HTML" value={r.originalCode} />
          {r.suggestedCode ? (
            <Code
              label={r.aiGenerated ? "AI suggestion" : "Example fix"}
              value={r.suggestedCode}
              copy
            />
          ) : (
            <p>Context-specific repair required. Follow the guidance below.</p>
          )}
        </div>
        <p className="whitespace-pre-line">{r.explanation}</p>
        <small>
          Suggestions are unverified. Adapt to the page, deploy and rescan.
        </small>
        <h3>
          Affected elements · first {i.affectedElements.length} of {i.count}
        </h3>
        {i.affectedElements.map((n, j) => (
          <details key={j}>
            <summary>
              {n.page} · {n.selector}
            </summary>
            <pre>{n.html}</pre>
            <p>{n.hint}</p>
          </details>
        ))}
      </div>
    </details>
  );
}
function Comparison({ c, score }) {
  return (
    <article>
      <h3>
        Verification · {c.delta >= 0 ? "+" : ""}
        {c.delta} points {c.percent != null && "(" + c.percent + "%)"}
      </h3>
      {[
        ["Previous", c.before],
        ["Latest", score],
      ].map(([name, n]) => (
        <div key={name}>
          {name} {n}
          <progress max="100" value={n} />
        </div>
      ))}
      <div className="grid md:grid-cols-3 gap-4 mt-5">
        {["resolved", "remaining", "introduced"].map((k) => (
          <div key={k}>
            <strong className="capitalize">
              {k} · {c[k].length}
            </strong>
            <p>{c[k].join(", ") || "None"}</p>
          </div>
        ))}
      </div>
    </article>
  );
}
export function Report() {
  const { id } = useParams(),
    go = useNavigate(),
    path = "/scans/" + id;
  const [s, error] = useData(path),
    [busy, set] = useState(false),
    [err, fail] = useState("");
  async function action(pdf) {
    set(true);
    fail("");
    try {
      if (pdf) {
        const { data } = await api.get(path + "/report", {
          responseType: "blob",
        });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(data);
        a.download = "AccessPilot-" + id + ".pdf";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      } else go("/audit/" + (await api.post(path + "/verify")).data._id);
    } catch (e) {
      fail(message(e));
    } finally {
      set(false);
    }
  }
  if (error || s?.status !== "complete" || s._id !== id)
    return <Status error={error || s?.error} stage={s?.stage} />;
  return (
    <section className="wrap section">
      <Link to="/dashboard">← Dashboard</Link>
      <h1>{s.targetUrl}</h1>
      <div className="row">
        <span>
          {date(s.createdAt)} · {s.pagesScanned} page(s) ·{" "}
          {(s.scanDuration / 1000).toFixed(1)}s
        </span>
        <button disabled={busy} onClick={() => action(true)}>
          <Download size={17} />
          Download PDF
        </button>
        <button className="btn" disabled={busy} onClick={() => action(false)}>
          <RefreshCw size={17} />
          Rescan & verify
        </button>
      </div>
      <p role="alert">{err}</p>
      <div className="panel flex flex-col md:flex-row gap-8 items-center my-6">
        <div
          className="ringScore"
          style={{ "--score": s.accessibilityScore + "%" }}
        >
          <strong>
            {s.accessibilityScore}
            <small>/100</small>
          </strong>
        </div>
        <div>
          <div className="eyebrow">
            Automated audit score · {s.source} summary
          </div>
          <h3>
            {s.totalViolations} affected element instances across{" "}
            {s.issues.length} rules
          </h3>
          <p>{s.summary}</p>
        </div>
      </div>
      {s.scanType === "crawl" && (
        <details className="panel">
          <summary>Pages scanned ({s.pagesScanned})</summary>
          {s.urls.map((u) => (
            <p key={u}>{u}</p>
          ))}
        </details>
      )}
      {s.comparison && (
        <Comparison c={s.comparison} score={s.accessibilityScore} />
      )}
      <Stats items={s.severitySummary} />
      <h2>Repair opportunities</h2>
      {s.issues.map((i) => (
        <Finding key={i._id} i={i} />
      ))}
      <p className="mt-6">
        {s.staticOnly &&
          "Static HTML audit. Site scripts and unapproved hosts were blocked. "}{" "}
        {s.incomplete} rules need manual review. Automated testing cannot
        establish WCAG compliance. Some resources may be blocked or missing.
      </p>
    </section>
  );
}
