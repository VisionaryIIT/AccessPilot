import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  useNavigate,
} from "react-router-dom";
import {
  Accessibility,
  ArrowRight,
  Globe,
  ShieldCheck,
  Sparkles,
  LayoutDashboard,
  ScanLine,
  CodeXml,
  ChartNoAxesCombined,
  Check,
  ArrowUpRight,
  LockKeyhole,
} from "lucide-react";
import { MotionConfig, motion } from "framer-motion";
import { api, message } from "./api";
const Dashboard = React.lazy(() =>
  import("./Results").then((m) => ({ default: m.Dashboard })),
);
const Report = React.lazy(() =>
  import("./Results").then((m) => ({ default: m.Report })),
);
import "@fontsource-variable/manrope";
import "./style.css";
function Brand() {
  return (
    <Link to="/" className="brand">
      <span>
        <Accessibility size={26} />
      </span>
      AccessPilot
    </Link>
  );
}
function Header() {
  return (
    <header>
      <nav className="wrap flex items-center justify-between">
        <Brand />
        <div className="hidden md:flex gap-9">
          <a href="/#features">Features</a>
          <a href="/#workflow">How it works</a>
          <a href="/#standards">Standards</a>
        </div>
        <div className="flex items-center gap-6">
          {sessionStorage.signedIn ? (
            <button
              onClick={async () => {
                try {
                  await api.post("/auth/logout");
                } catch {
                  alert("Sign out failed. Please retry.");
                  return;
                }
                sessionStorage.removeItem("signedIn");
                location.assign("/");
              }}
            >
              Sign out
            </button>
          ) : (
            <Link className="signin" to="/login">
              Sign in
            </Link>
          )}
          <Link className="btn dark" to="/dashboard">
            <LayoutDashboard size={16} /> Dashboard
          </Link>
        </div>
      </nav>
    </header>
  );
}
export function Start() {
  const [error, set] = useState(""),
    [limit, choose] = useState(1),
    [busy, pending] = useState(false),
    go = useNavigate();
  async function start(e) {
    e.preventDefault();
    let url = e.target.url.value.trim();
    if (!url.includes("://")) url = "https://" + url;
    try {
      const u = new URL(url);
      if (!u.hostname.includes(".") || !/^https?:$/.test(u.protocol))
        throw Error();
    } catch {
      return set("Enter a valid public website address.");
    }
    pending(true);
    set("");
    try {
      go(
        "/audit/" +
          (await api.post("/scans", { url, pageLimit: limit })).data._id,
      );
    } catch (e) {
      set(message(e));
      pending(false);
    }
  }
  return (
    <>
      <form className="start" onSubmit={start}>
        <Globe className="shrink-0" size={22} />
        <input
          aria-label="Website URL"
          name="url"
          placeholder="Enter your website URL"
          required
          inputMode="url"
        />
        <button className="btn" disabled={busy}>
          {busy ? "Validating…" : "Start Free Audit"} <ArrowRight size={19} />
        </button>
      </form>
      <label className="scope">
        Audit scope{" "}
        <select value={limit} onChange={(e) => choose(Number(e.target.value))}>
          <option value="1">Single page</option>
          <option value="2">Crawl up to 2 pages</option>
          <option value="3">Crawl up to 3 pages</option>
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
const steps = [
  [
    ScanLine,
    "Detect barriers",
    "Run axe-core in Chromium to find missing labels, contrast issues and more.",
  ],
  [
    CodeXml,
    "Understand & repair",
    "See the affected HTML beside a suggested fix and learn who it helps.",
  ],
  [
    ChartNoAxesCombined,
    "Verify changes",
    "Rescan after deployment and compare resolved, remaining and new rules.",
  ],
];
function Home() {
  return (
    <>
      <section className="hero">
        <div className="gridbg" />
        <motion.div
          initial={{ y: 8 }}
          animate={{ y: 0 }}
          className="relative wrap"
        >
          <div className="badge">
            <Sparkles size={16} /> AI-powered accessibility audits
          </div>
          <h1>
            Your website works for
            <br />
            <em>everyone.</em> Does it?
          </h1>
          <p className="lead">
            Find accessibility issues, understand their impact, and get
            <br className="hidden md:block" /> AI-powered code fixes you can
            verify.
          </p>
          <Start />
          <div className="trust">
            <Check /> Free to use <i /> <Check /> No sign-up required <i />{" "}
            <Check /> WCAG checks
          </div>
          <Preview />
        </motion.div>
      </section>
      <section id="workflow" className="wrap section">
        <div className="eyebrow">How it works</div>
        <h2>From first scan to verified fix</h2>
        <div id="features" className="grid md:grid-cols-3 gap-5">
          {steps.map(([Icon, name, text]) => (
            <article key={name}>
              <Icon />
              <h3>{name}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="wrap section" id="standards">
        <ShieldCheck />
        <h2>Make every website accessible.</h2>
        <p>
          A missing label can turn checkout into guesswork for someone using a
          screen reader. AccessPilot checks automatable rules across WCAG 2.0,
          2.1 and 2.2, plus accessibility best practices. Automated checks
          cannot establish compliance. Include real users and manual keyboard
          and screen reader testing.
        </p>
        <a
          className="inline-flex items-center gap-2 mt-5"
          href="https://www.w3.org/TR/WCAG22/"
        >
          Explore WCAG 2.2 <ArrowUpRight size={16} />
        </a>
      </section>
    </>
  );
}
function Preview() {
  return (
    <div className="preview">
      <div className="bar">
        <div className="flex gap-2">
          <b />
          <b />
          <b />
        </div>
        <span>
          <LockKeyhole size={13} /> AccessPilot &nbsp; / &nbsp; Repair
          playground
        </span>
        <small>Example</small>
      </div>
      <div className="p-6 md:p-9">
        <div className="flex flex-wrap gap-3 items-center mb-6">
          <span className="tag critical">Critical</span>
          <h2>Image missing alternative text</h2>
          <small className="md:ml-auto">WCAG 1.1.1</small>
        </div>
        <div className="grid md:grid-cols-2 gap-5">
          <div className="sample">
            <strong>Original HTML</strong>
            <pre>
              <span>−</span> &lt;img src="summit.jpg"&gt;
            </pre>
          </div>
          <div className="sample good">
            <strong>
              <Sparkles size={16} /> Suggested fix
            </strong>
            <pre>
              <span>+</span> &lt;img src="summit.jpg" <br /> alt="Snow-covered
              summit"&gt;
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
import Login from "./Login";
function Account() {
  const [ok, set] = React.useState(false);
  const go = useNavigate();
  React.useEffect(() => {
    api
      .get("/account")
      .then(() => set(true))
      .catch(() => go("/login", { replace: true }));
  }, [go]);
  return ok ? <Dashboard /> : <p role="status">Checking account…</p>;
}
function App() {
  return (
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <Header />
        <main>
          <React.Suspense
            fallback={
              <p role="status" className="text-center p-10">
                Loading workspace…
              </p>
            }
          >
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/account" element={<Account />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/audit/:id" element={<Report />} />
              <Route path="/login" element={<Login />} />
              <Route path="*" element={<Link to="/">Back home</Link>} />
            </Routes>
          </React.Suspense>
        </main>
        <footer className="wrap flex flex-wrap items-center justify-between gap-5">
          <Brand />
          Make Every Website Accessible. <Link to="/dashboard">Dashboard</Link>
        </footer>
      </MotionConfig>
    </BrowserRouter>
  );
}
async function mount() {
  sessionStorage.removeItem("token");
  try {
    const { data } = await api.get("/auth/me", { timeout: 5000 });
    if (data.authenticated) sessionStorage.signedIn = "yes";
    else sessionStorage.removeItem("signedIn");
  } catch {}
  createRoot(document.getElementById("root")).render(<App />);
}
mount();
